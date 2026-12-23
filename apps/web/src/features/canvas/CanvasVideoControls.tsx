import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ImagePlay, Loader2, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import type { CanvasNode } from "@reference-vault/shared";
import { ApiError, createGif } from "../../lib/api";
import { GIF_MAX_SECONDS, GIF_MIN_SECONDS, readGifSeconds } from "../../lib/gifSettings";
import { queryKeys } from "../../lib/queries";
import { useToast } from "../../components/ui/ToastProvider";
import {
  DEFAULT_VIDEO_FPS,
  formatVideoTime,
  getVideoElement,
  nextVideoSpeed,
  stepVideoFrames,
} from "./canvasVideoRegistry";

export interface CanvasVideoControlsProps {
  node: CanvasNode;
  /** Library the node's relativePath is relative to (needed to export a GIF). */
  libraryRoot: string;
  uiScale: number;
  fps?: number;
  onUpdate: (node: CanvasNode) => void;
}

/**
 * Per-node video study controls: play/pause, hover scrubber, frame step, speed,
 * loop in/out points and mute. Playback settings persist on the node; the
 * playhead itself never does.
 */
export function CanvasVideoControls({ node, libraryRoot, uiScale, fps = DEFAULT_VIDEO_FPS, onUpdate }: CanvasVideoControlsProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const [duration, setDuration] = useState(0);
  const scrubbingRef = useRef(false);
  const paused = Boolean(node.paused);
  const muted = node.muted !== false;
  const rate = node.playbackRate ?? 1;

  // Drive the playhead imperatively: no React render per frame.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = getVideoElement(node.id);
      if (el) {
        const d = Number.isFinite(el.duration) ? el.duration : 0;
        if (d !== duration) setDuration(d);
        if (fillRef.current && d > 0) fillRef.current.style.width = `${(el.currentTime / d) * 100}%`;
        if (timeRef.current) timeRef.current.textContent = formatVideoTime(el.currentTime);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [node.id, duration]);

  const seekFromEvent = (e: React.PointerEvent) => {
    const el = getVideoElement(node.id);
    const track = trackRef.current;
    if (!el || !track || !Number.isFinite(el.duration)) return;
    const r = track.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(1, r.width)));
    el.currentTime = frac * el.duration;
  };

  const patch = (p: Partial<CanvasNode>) => onUpdate({ ...node, ...p });
  const setLoopPoint = (which: "in" | "out") => {
    const el = getVideoElement(node.id);
    if (!el) return;
    const t = Number(el.currentTime.toFixed(3));
    if (which === "in") patch({ loopStart: t, loopEnd: node.loopEnd !== undefined && node.loopEnd <= t ? undefined : node.loopEnd });
    else patch({ loopEnd: t, loopStart: node.loopStart !== undefined && node.loopStart >= t ? undefined : node.loopStart });
  };
  const hasLoop = node.loopStart !== undefined || node.loopEnd !== undefined;

  // GIF export: the node may move / resize while ffmpeg runs, so swap using its latest state.
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [isCreatingGif, setIsCreatingGif] = useState(false);
  const latestNodeRef = useRef(node);
  latestNodeRef.current = node;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const gifRange = (): { start: number; duration: number } | null => {
    const el = getVideoElement(node.id);
    if (!el) return null;
    // An IN/OUT loop is the obvious selection; otherwise the saved length from the playhead.
    if (node.loopStart !== undefined || node.loopEnd !== undefined) {
      const start = node.loopStart ?? 0;
      const end = node.loopEnd ?? (Number.isFinite(el.duration) ? el.duration : start + readGifSeconds());
      const length = Math.min(GIF_MAX_SECONDS, Math.max(GIF_MIN_SECONDS, end - start));
      return { start, duration: Number(length.toFixed(3)) };
    }
    return { start: el.currentTime, duration: readGifSeconds() };
  };

  const handleCreateGif = async () => {
    const range = gifRange();
    if (!range || !node.relativePath || isCreatingGif) return;
    setIsCreatingGif(true);
    try {
      const res = await createGif({
        rootPath: libraryRoot,
        mediaPath: node.relativePath,
        start: range.start,
        duration: range.duration,
        // Roughly match the node's on-canvas size so the GIF stays sharp (server caps at 1280).
        width: Math.min(1280, Math.max(480, Math.round(node.width))),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.media(libraryRoot) });
      if (!mountedRef.current) return; // node was deleted meanwhile: GIF is still in the library
      const latest = latestNodeRef.current;
      onUpdate({
        ...latest,
        type: "image",
        relativePath: res.savedPath,
        paused: undefined,
        muted: undefined,
        playbackRate: undefined,
        loopStart: undefined,
        loopEnd: undefined,
      });
      showToast({ type: "success", title: "Swapped for GIF", message: `${range.duration}s GIF saved to the media library.` });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to create GIF.";
      showToast({ type: "error", title: "GIF Failed", message: msg });
    } finally {
      if (mountedRef.current) setIsCreatingGif(false);
    }
  };
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const pct = (t: number) => (duration > 0 ? `${Math.min(100, Math.max(0, (t / duration) * 100))}%` : "0%");

  return (
    <div
      className="rv-video-controls"
      style={{ transform: `scale(${uiScale})`, width: `${100 / uiScale}%` }}
      onPointerDown={stop}
      onDoubleClick={stop}
      onContextMenu={stop}
    >
      <div
        ref={trackRef}
        className="rv-video-scrub"
        title="Drag to scrub"
        onPointerDown={(e) => {
          e.stopPropagation();
          scrubbingRef.current = true;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          seekFromEvent(e);
        }}
        onPointerMove={(e) => scrubbingRef.current && seekFromEvent(e)}
        onPointerUp={(e) => {
          scrubbingRef.current = false;
          try {
            (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
          } catch {
            /* already released */
          }
        }}
      >
        {hasLoop && (
          <div
            className="rv-video-scrub-loop"
            style={{
              left: pct(node.loopStart ?? 0),
              width: `calc(${pct(node.loopEnd ?? duration)} - ${pct(node.loopStart ?? 0)})`,
            }}
          />
        )}
        <div ref={fillRef} className="rv-video-scrub-fill" />
      </div>
      <div className="rv-video-buttons">
        <button type="button" title="Play / pause (K)" onClick={() => patch({ paused: !paused })}>
          {paused ? <Play size={12} /> : <Pause size={12} />}
        </button>
        <button type="button" title="Previous frame (,)" onClick={() => stepVideoFrames(node.id, -1, fps) && !paused && patch({ paused: true })}>
          <ChevronLeft size={12} />
        </button>
        <button type="button" title="Next frame (.)" onClick={() => stepVideoFrames(node.id, 1, fps) && !paused && patch({ paused: true })}>
          <ChevronRight size={12} />
        </button>
        <span ref={timeRef} className="rv-video-time font-mono">
          0:00.00
        </span>
        <button type="button" className="font-mono" title="Playback speed (J)" onClick={() => patch({ playbackRate: nextVideoSpeed(rate) })}>
          {rate}×
        </button>
        <button type="button" className={node.loopStart !== undefined ? "rv-active" : ""} title="Set loop in-point (Alt+[)" onClick={() => setLoopPoint("in")}>
          IN
        </button>
        <button type="button" className={node.loopEnd !== undefined ? "rv-active" : ""} title="Set loop out-point (Alt+])" onClick={() => setLoopPoint("out")}>
          OUT
        </button>
        {hasLoop && (
          <button type="button" title="Clear loop points" onClick={() => patch({ loopStart: undefined, loopEnd: undefined })}>
            <X size={11} />
          </button>
        )}
        <button type="button" title="Mute / unmute (N)" onClick={() => patch({ muted: !muted })}>
          {muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
        </button>
        <button
          type="button"
          title={
            isCreatingGif
              ? "Creating GIF…"
              : hasLoop
                ? "Replace with a GIF of the IN–OUT loop (saved to media library)"
                : `Replace with a ${readGifSeconds()}s GIF from here (saved to media library)`
          }
          aria-label="Replace video with GIF"
          disabled={isCreatingGif}
          onClick={handleCreateGif}
        >
          {isCreatingGif ? <Loader2 size={12} className="animate-spin" /> : <ImagePlay size={12} />}
        </button>
      </div>
    </div>
  );
}
