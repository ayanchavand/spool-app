import React, { useCallback, useEffect, useRef, useState } from "react";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 5;

const clampZoom = (z: number) => parseFloat(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z)).toFixed(2));

/**
 * Viewport zoom (wheel, 0.5x-5x) and pan (Space+drag, middle mouse, or plain drag while
 * zoomed in outside draw mode) for the analyzer stage.
 */
export function useViewportTransform(
  viewportRef: React.RefObject<HTMLDivElement | null>,
  isDrawMode: boolean
) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const panStartRef = useRef({ mouseX: 0, mouseY: 0, panX: 0, panY: 0 });

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((prev) => clampZoom(prev * (e.deltaY < 0 ? 1.15 : 0.87)));
    };
    vp.addEventListener("wheel", handleWheel, { passive: false });
    return () => vp.removeEventListener("wheel", handleWheel);
  }, [viewportRef]);

  // Space held in draw mode switches the pointer to panning.
  useEffect(() => {
    const isTyping = () => {
      const el = document.activeElement as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTyping()) return;
      if (e.code === "Space" && !e.repeat && isDrawMode) setIsSpacePressed(true);
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setIsSpacePressed(false);
        setIsPanning(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [isDrawMode]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      const wantsPan =
        e.button === 1 || (e.button === 0 && isSpacePressed) || (e.button === 0 && !isDrawMode && zoom > 1);
      if (!wantsPan) return;
      e.preventDefault();
      setIsPanning(true);
      panStartRef.current = { mouseX: e.clientX, mouseY: e.clientY, panX: pan.x, panY: pan.y };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    [isSpacePressed, isDrawMode, zoom, pan]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!isPanning) return;
      const s = panStartRef.current;
      setPan({ x: s.panX + e.clientX - s.mouseX, y: s.panY + e.clientY - s.mouseY });
    },
    [isPanning]
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!isPanning) return;
      setIsPanning(false);
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // pointer already released
      }
    },
    [isPanning]
  );

  const reset = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const zoomBy = useCallback((delta: number) => setZoom((z) => clampZoom(z + delta)), []);

  return {
    zoom,
    pan,
    isPanning,
    isSpacePressed,
    isTransformed: zoom !== 1 || pan.x !== 0 || pan.y !== 0,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    reset,
    zoomBy,
    pointerHandlers: { onPointerDown, onPointerMove, onPointerUp },
    cursor: isPanning ? "grabbing" : isSpacePressed ? "grab" : undefined,
  };
}
