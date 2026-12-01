import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CanvasViewport } from "@reference-vault/shared";

/**
 * Canvas camera with an imperative fast path.
 *
 * During continuous movement (wheel, pan, pinch, glide animations) the camera is
 * written straight to the DOM (`transform` on the world layer) and to a tiny
 * external store, so the big canvas component and its nodes do NOT re-render
 * per frame. React state (`viewport`) is committed only when movement settles,
 * or mid-gesture when the view leaves the region that was rendered (culling).
 *
 * Components that must track the camera live (zoom readout, mini-map) read it
 * through `useLiveViewport(store)`.
 */

/** Wheel behaviour: "mouse" (wheel zooms) or "trackpad" (scroll pans, pinch zooms). */
export type CanvasNavMode = "mouse" | "trackpad";

export interface ViewportStore {
  get: () => CanvasViewport;
  subscribe: (listener: () => void) => () => void;
}

export interface WorldRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far beyond the visible area (as a fraction of the view size) nodes stay rendered. */
const CULL_MARGIN = 0.75;
/** Idle time after the last camera change before React state is committed. */
const SETTLE_MS = 140;

/** World-space rectangle that should be rendered for a committed viewport. */
export function getCullRect(v: CanvasViewport, width: number, height: number): WorldRect {
  const zoom = Math.max(v.zoom, 0.01);
  const w = Math.max(1, width) / zoom;
  const h = Math.max(1, height) / zoom;
  const left = -v.x / zoom;
  const top = -v.y / zoom;
  return {
    left: left - w * CULL_MARGIN,
    top: top - h * CULL_MARGIN,
    right: left + w * (1 + CULL_MARGIN),
    bottom: top + h * (1 + CULL_MARGIN),
  };
}

function viewRect(v: CanvasViewport, width: number, height: number): WorldRect {
  const zoom = Math.max(v.zoom, 0.01);
  const left = -v.x / zoom;
  const top = -v.y / zoom;
  return { left, top, right: left + width / zoom, bottom: top + height / zoom };
}

function contains(outer: WorldRect, inner: WorldRect): boolean {
  return (
    inner.left >= outer.left &&
    inner.top >= outer.top &&
    inner.right <= outer.right &&
    inner.bottom <= outer.bottom
  );
}

/** Subscribe to the live (per-frame) camera. */
export function useLiveViewport(store: ViewportStore): CanvasViewport {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

export interface UseCanvasViewportOptions {
  canvasRef: React.RefObject<HTMLDivElement | null>;
  worldLayerRef: React.RefObject<HTMLDivElement | null>;
  /** Called once the camera comes to rest after a gesture or animation. */
  onSettle: (v: CanvasViewport) => void;
}

export function useCanvasViewport({ canvasRef, worldLayerRef, onSettle }: UseCanvasViewportOptions) {
  const initial: CanvasViewport = { x: 0, y: 0, zoom: 1 };
  const [viewport, setViewportState] = useState<CanvasViewport>(initial);
  const [isMoving, setIsMoving] = useState(false);

  const viewportRef = useRef<CanvasViewport>(initial);
  const committedRef = useRef<CanvasViewport>(initial);
  const listenersRef = useRef(new Set<() => void>());
  const onSettleRef = useRef(onSettle);
  onSettleRef.current = onSettle;
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const movingRef = useRef(false);
  const animRef = useRef<number | null>(null);

  const store = useMemo<ViewportStore>(
    () => ({
      get: () => viewportRef.current,
      subscribe: (listener) => {
        listenersRef.current.add(listener);
        return () => {
          listenersRef.current.delete(listener);
        };
      },
    }),
    []
  );

  const containerSize = useCallback(() => {
    const el = canvasRef.current;
    return { width: el?.clientWidth || window.innerWidth, height: el?.clientHeight || window.innerHeight };
  }, [canvasRef]);

  const applyToDom = useCallback(
    (v: CanvasViewport) => {
      const world = worldLayerRef.current;
      if (world) world.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.zoom})`;
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.style.backgroundPosition = `${v.x}px ${v.y}px`;
        canvas.style.backgroundSize = `${36 * v.zoom}px ${36 * v.zoom}px`;
      }
    },
    [canvasRef, worldLayerRef]
  );

  const notify = useCallback(() => {
    listenersRef.current.forEach((l) => l());
  }, []);

  const commit = useCallback((v: CanvasViewport) => {
    committedRef.current = v;
    setViewportState(v);
  }, []);

  const clearSettleTimer = () => {
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  };

  /** Commit the live camera to React state and report it. */
  const settleNow = useCallback(() => {
    clearSettleTimer();
    const v = viewportRef.current;
    if (movingRef.current) {
      movingRef.current = false;
      setIsMoving(false);
    }
    commit(v);
    onSettleRef.current(v);
  }, [commit]);

  /** Write a camera frame without re-rendering; React catches up when movement stops. */
  const writeFrame = useCallback(
    (v: CanvasViewport) => {
      viewportRef.current = v;
      applyToDom(v);
      notify();
      if (!movingRef.current) {
        movingRef.current = true;
        setIsMoving(true);
      }
      // Keep culling correct mid-gesture: re-render once the view leaves the rendered area.
      const { width, height } = containerSize();
      const rendered = getCullRect(committedRef.current, width, height);
      if (!contains(rendered, viewRect(v, width, height))) commit(v);
    },
    [applyToDom, notify, containerSize, commit]
  );

  const stopAnimation = useCallback(() => {
    if (animRef.current !== null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
  }, []);

  /** Continuous-gesture update (wheel / pan / pinch): settles after a short idle. */
  const setLive = useCallback(
    (v: CanvasViewport) => {
      writeFrame(v);
      clearSettleTimer();
      settleTimerRef.current = setTimeout(settleNow, SETTLE_MS);
    },
    [writeFrame, settleNow]
  );

  /** Discrete jump (board load, layout compensation): commit immediately, no settle callback. */
  const setNow = useCallback(
    (v: CanvasViewport) => {
      stopAnimation();
      clearSettleTimer();
      viewportRef.current = v;
      applyToDom(v);
      notify();
      if (movingRef.current) {
        movingRef.current = false;
        setIsMoving(false);
      }
      commit(v);
    },
    [stopAnimation, applyToDom, notify, commit]
  );

  /** Smooth glide to `target` (ease-out cubic), committing once at the end. */
  const animateTo = useCallback(
    (target: CanvasViewport, durationMs = 260) => {
      stopAnimation();
      clearSettleTimer();
      const start = { ...viewportRef.current };
      if (
        Math.abs(start.x - target.x) < 0.5 &&
        Math.abs(start.y - target.y) < 0.5 &&
        Math.abs(start.zoom - target.zoom) < 0.001
      ) {
        viewportRef.current = target;
        applyToDom(target);
        notify();
        settleNow();
        return;
      }
      const reduceMotion =
        typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const duration = reduceMotion ? 0 : durationMs;
      const t0 = performance.now();
      const ease = (t: number) => 1 - Math.pow(1 - t, 3);

      const frame = (now: number) => {
        const p = duration <= 0 ? 1 : Math.min(1, (now - t0) / duration);
        const k = ease(p);
        writeFrame(
          p < 1
            ? {
                x: Math.round(start.x + (target.x - start.x) * k),
                y: Math.round(start.y + (target.y - start.y) * k),
                zoom: Number((start.zoom + (target.zoom - start.zoom) * k).toFixed(4)),
              }
            : target
        );
        if (p < 1) {
          animRef.current = requestAnimationFrame(frame);
        } else {
          animRef.current = null;
          settleNow();
        }
      };
      animRef.current = requestAnimationFrame(frame);
    },
    [stopAnimation, applyToDom, notify, settleNow, writeFrame]
  );

  // A commit renders the committed camera into the DOM; if frames were written
  // since, re-apply the live camera so the view never jumps back for a frame.
  useLayoutEffect(() => {
    if (viewportRef.current !== committedRef.current) applyToDom(viewportRef.current);
  });

  useEffect(() => {
    return () => {
      stopAnimation();
      clearSettleTimer();
    };
  }, [stopAnimation]);

  return {
    /** Committed camera (re-renders on settle). */
    viewport,
    /** Live camera (always current; read in event handlers). */
    viewportRef,
    /** True from the first frame of a gesture/animation until it settles. */
    isMoving,
    store,
    setLive,
    setNow,
    animateTo,
    stopAnimation,
    settleNow,
  };
}
