import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { POSE_ARCHETYPES, type LoopRegion, type SavedLoopRegion, type VideoFrameAnnotation } from "../types";
import { formatClock } from "../timecode";
import { Filmstrip } from "./Filmstrip";

interface TimelineRailProps {
  rootPath: string;
  mediaPath: string;
  currentTime: number;
  duration: number;
  fps: number;
  isPlaying: boolean;
  loopRegion: LoopRegion;
  frames: Record<number, VideoFrameAnnotation>;
  savedLoops: SavedLoopRegion[];
  activeLoopId: string | null;
  isLoopFocused: boolean;
  zoomLevel: number;
  onZoomChange: (z: number) => void;
  showFilmstrip: boolean;
  videoAspect: number;
  onSeek: (t: number) => void;
  onPause: () => void;
  onResume: () => void;
  onSetLoopRange: (start: number, end: number) => void;
  onSelectLoop: (id: string) => void;
}

const FILMSTRIP_H = 40;
export const TIMELINE_MAX_ZOOM = 16;

/**
 * Scrub track: saved-loop lane (single click toggles a loop), optional filmstrip, the rail
 * with loop window/handles, pose markers and the playhead. Ctrl+wheel zooms the timeline;
 * "focus" maps the whole width to the active loop.
 */
export function TimelineRail({
  rootPath,
  mediaPath,
  currentTime,
  duration,
  fps,
  isPlaying,
  loopRegion,
  frames,
  savedLoops,
  activeLoopId,
  isLoopFocused,
  zoomLevel,
  onZoomChange,
  showFilmstrip,
  videoAspect,
  onSeek,
  onPause,
  onResume,
  onSetLoopRange,
  onSelectLoop,
}: TimelineRailProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<{ time: number; x: number } | null>(null);
  const safeFps = fps > 0 ? fps : 24;

  const hasRange = loopRegion.startTime !== null && loopRegion.endTime !== null;
  const loopStart = hasRange ? Math.min(loopRegion.startTime!, loopRegion.endTime!) : null;
  const loopEnd = hasRange ? Math.max(loopRegion.startTime!, loopRegion.endTime!) : null;
  const isLoopMode = loopRegion.enabled && loopStart !== null && loopEnd !== null;
  const isFocus = Boolean(isLoopFocused && isLoopMode && loopEnd! > loopStart!);

  const viewStart = isFocus ? loopStart! : 0;
  const viewEnd = isFocus ? loopEnd! : duration;
  const viewDuration = Math.max(0.001, viewEnd - viewStart);

  const timeToPct = useCallback(
    (t: number) => Math.max(0, Math.min(100, ((t - viewStart) / viewDuration) * 100)),
    [viewStart, viewDuration]
  );
  const clientXToTime = useCallback(
    (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return viewStart;
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return viewStart + pct * viewDuration;
    },
    [viewStart, viewDuration]
  );

  // ── Frame ticks (when zoomed or focused) ──
  const ticks = useMemo(() => {
    if (duration <= 0) return [];
    const visibleFrames = viewDuration * safeFps;
    // Pixel budget: aim for a tick every ~8px of track at the current zoom.
    const trackPx = (scrollRef.current?.clientWidth ?? 1000) * (isFocus ? 1 : zoomLevel);
    if (!isFocus && zoomLevel <= 1) return [];
    const rawStep = Math.max(1, visibleFrames / (trackPx / 8));
    const steps = [1, 2, 5, 10, 25, 50, 100, 250];
    const step = steps.find((s) => s >= rawStep) ?? 500;
    const startF = Math.ceil(viewStart * safeFps / step) * step;
    const endF = Math.floor(viewEnd * safeFps);
    const majorEvery = step * 5;
    const out: { frame: number; pct: number; major: boolean; label: string }[] = [];
    for (let f = startF; f <= endF && out.length < 2000; f += step) {
      const rel = isFocus ? f - Math.floor(viewStart * safeFps) : f;
      out.push({
        frame: f,
        pct: timeToPct(f / safeFps),
        major: f % majorEvery === 0,
        label: isFocus ? `L+${rel}` : `${f}`,
      });
    }
    return out;
  }, [duration, viewDuration, viewStart, viewEnd, safeFps, isFocus, zoomLevel, timeToPct]);

  // Keep the playhead in view while zoomed.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || zoomLevel <= 1 || isFocus || duration <= 0) return;
    const x = (timeToPct(currentTime) / 100) * el.scrollWidth;
    if (x < el.scrollLeft + 40 || x > el.scrollLeft + el.clientWidth - 40) {
      el.scrollLeft = Math.max(0, x - el.clientWidth / 2);
    }
  }, [currentTime, zoomLevel, isFocus, duration, timeToPct]);

  // Ctrl/Cmd + wheel zooms the timeline (non-passive so the page doesn't zoom).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const next = Math.max(1, Math.min(TIMELINE_MAX_ZOOM, zoomLevel * (e.deltaY < 0 ? 1.25 : 0.8)));
      onZoomChange(parseFloat(next.toFixed(2)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomLevel, onZoomChange]);

  // ── Scrubbing (pauses during drag, resumes after) ──
  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || duration <= 0) return;
    const wasPlaying = isPlaying;
    if (wasPlaying) onPause();
    onSeek(clientXToTime(e.clientX));
    const move = (ev: PointerEvent) => onSeek(clientXToTime(ev.clientX));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (wasPlaying) onResume();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // ── Loop handle / window drags (frame-snapped; disabled in focus mode) ──
  const startDrag = (e: React.PointerEvent, kind: "in" | "out" | "span") => {
    e.stopPropagation();
    if (isFocus || e.button !== 0 || duration <= 0 || loopStart === null || loopEnd === null) return;
    const originX = e.clientX;
    const s0 = loopStart;
    const e0 = loopEnd;
    const move = (ev: PointerEvent) => {
      if (kind === "span") {
        const rect = trackRef.current?.getBoundingClientRect();
        if (!rect) return;
        const deltaFrames = Math.round(((ev.clientX - originX) / rect.width) * viewDuration * safeFps);
        const span = Math.max(1, Math.round((e0 - s0) * safeFps));
        const total = Math.round(duration * safeFps);
        const startF = Math.max(0, Math.min(total - span, Math.round(s0 * safeFps) + deltaFrames));
        onSetLoopRange(startF / safeFps, (startF + span) / safeFps);
        return;
      }
      const f = Math.round(clientXToTime(ev.clientX) * safeFps);
      if (kind === "in") {
        const endF = Math.round(e0 * safeFps);
        onSetLoopRange(Math.max(0, Math.min(f, endF - 1)) / safeFps, e0);
      } else {
        const startF = Math.round(s0 * safeFps);
        onSetLoopRange(s0, Math.min(duration, Math.max(f, startF + 1) / safeFps));
      }
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const markerFrames = useMemo(
    () =>
      Object.keys(frames)
        .map(Number)
        .filter((f) => {
          const t = f / safeFps;
          return t >= viewStart && t <= viewEnd;
        }),
    [frames, safeFps, viewStart, viewEnd]
  );

  const progressPct = timeToPct(currentTime);
  const loopStartPct = loopStart !== null ? timeToPct(loopStart) : null;
  const loopEndPct = loopEnd !== null ? timeToPct(loopEnd) : null;
  const currentFrame = Math.floor(currentTime * safeFps);

  return (
    <div
      ref={scrollRef}
      className="w-full overflow-x-auto overflow-y-hidden custom-scrollbar select-none"
      onMouseLeave={() => setHover(null)}
    >
      <div className="relative" style={{ width: isFocus ? "100%" : `${Math.max(1, zoomLevel) * 100}%` }}>
        {/* ── Saved loops lane ── */}
        <div className="relative h-4">
          {duration > 0 &&
            savedLoops.map((loop) => {
              const left = timeToPct(loop.startTime);
              const right = timeToPct(loop.endTime);
              if (right <= 0 || left >= 100 || right - left <= 0) return null;
              const isActive = loop.id === activeLoopId;
              const color = loop.color || "#3b82f6";
              return (
                <button
                  key={loop.id}
                  type="button"
                  onClick={() => onSelectLoop(loop.id)}
                  title={`${loop.name} · F${Math.floor(loop.startTime * safeFps)}–${Math.ceil(loop.endTime * safeFps)} · ${
                    isActive ? "click to stop looping" : "click to loop"
                  }`}
                  className="absolute top-0.5 bottom-0.5 flex items-center px-1 overflow-hidden text-[9px] font-mono font-semibold text-white cursor-pointer transition-opacity"
                  style={{
                    left: `${left}%`,
                    width: `max(6px, ${right - left}%)`,
                    backgroundColor: isActive ? color : `${color}66`,
                    outline: isActive ? "1px solid var(--text-primary)" : undefined,
                    opacity: isActive ? 1 : 0.85,
                  }}
                >
                  <span className="truncate">{loop.name}</span>
                </button>
              );
            })}
        </div>

        {/* ── Scrub area: filmstrip + rail ── */}
        <div
          ref={trackRef}
          onPointerDown={handleTrackPointerDown}
          onMouseMove={(e) => {
            const rect = trackRef.current?.getBoundingClientRect();
            if (!rect || duration <= 0) return;
            setHover({ time: clientXToTime(e.clientX), x: e.clientX - rect.left });
          }}
          className="group relative touch-none cursor-pointer"
          style={{ height: (showFilmstrip ? FILMSTRIP_H : 0) + 22 }}
        >
          {showFilmstrip && duration > 0 && (
            <div className="absolute left-0 right-0 top-0" style={{ height: FILMSTRIP_H }}>
              <Filmstrip
                rootPath={rootPath}
                mediaPath={mediaPath}
                viewStart={viewStart}
                viewEnd={viewEnd}
                aspect={videoAspect}
                height={FILMSTRIP_H}
              />
            </div>
          )}

          {/* Frame ticks */}
          {ticks.map((t) => (
            <div
              key={t.frame}
              className="absolute top-0 bottom-0 pointer-events-none border-l"
              style={{
                left: `${t.pct}%`,
                borderColor: t.major ? "var(--border-strong)" : "var(--border-subtle)",
              }}
            >
              {t.major && (
                <span className="absolute bottom-0 left-0.5 text-[9px] font-mono text-[var(--text-tertiary)]">{t.label}</span>
              )}
            </div>
          ))}

          {/* Rail */}
          <div className="absolute left-0 right-0 bottom-[7px] h-2 bg-[var(--surface-3)] group-hover:h-2.5 transition-all">
            <div className="h-full bg-[var(--accent)]" style={{ width: `${progressPct}%` }} />
          </div>

          {/* Loop window + handles */}
          {loopStartPct !== null && loopEndPct !== null && (
            <>
              <div
                onPointerDown={(e) => startDrag(e, "span")}
                title={isFocus ? undefined : "Drag to slide the loop"}
                className={`absolute top-0 bottom-0 border-x-2 ${
                  isFocus ? "" : "cursor-grab active:cursor-grabbing"
                } ${loopRegion.enabled ? "bg-[var(--accent-muted)] border-[var(--accent)]" : "bg-[var(--surface-4)]/40 border-[var(--border-strong)]"}`}
                style={{ left: `${loopStartPct}%`, width: `${Math.max(0.3, loopEndPct - loopStartPct)}%` }}
              />
              {!isFocus && (
                <>
                  <div
                    onPointerDown={(e) => startDrag(e, "in")}
                    title={`Loop in · F${Math.floor(loopStart! * safeFps)} (drag)`}
                    className="absolute bottom-[3px] -translate-x-full h-4 w-2 bg-[var(--text-primary)] cursor-ew-resize touch-none"
                    style={{ left: `${loopStartPct}%` }}
                  />
                  <div
                    onPointerDown={(e) => startDrag(e, "out")}
                    title={`Loop out · F${Math.ceil(loopEnd! * safeFps) - 1} (drag)`}
                    className="absolute bottom-[3px] h-4 w-2 bg-[var(--text-primary)] cursor-ew-resize touch-none"
                    style={{ left: `${loopEndPct}%` }}
                  />
                </>
              )}
            </>
          )}

          {/* Pose markers */}
          {markerFrames.map((f) => {
            const ann = frames[f];
            const meta = POSE_ARCHETYPES[ann?.archetype ?? "key"] ?? POSE_ARCHETYPES.key;
            const selected = f === currentFrame;
            const note = ann?.note?.trim();
            return (
              <button
                key={f}
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onSeek(f / safeFps)}
                title={`F${f} · ${meta.shortLabel}${ann?.strokes.length ? " · sketch" : ""}${note ? ` · ${note}` : ""}`}
                aria-label={`Frame ${f} ${meta.shortLabel}`}
                className="absolute bottom-[4px] -translate-x-1/2 h-3.5 w-3.5 flex items-center justify-center cursor-pointer"
                style={{ left: `${timeToPct(f / safeFps)}%` }}
              >
                <span
                  className="block h-2.5 w-2.5 rotate-45 border"
                  style={{
                    backgroundColor: selected ? "var(--text-primary)" : meta.color,
                    borderColor: selected ? meta.color : "rgba(0,0,0,0.6)",
                  }}
                />
                {note && <span className="absolute -top-1 right-0 h-1 w-1 bg-[var(--text-primary)]" />}
              </button>
            );
          })}

          {/* Playhead */}
          <div
            className="absolute top-0 bottom-0 w-px bg-[var(--text-primary)] pointer-events-none"
            style={{ left: `${progressPct}%` }}
          >
            <div className="absolute bottom-[3px] -translate-x-1/2 h-4 w-2.5 bg-[var(--text-primary)] border border-black/40" />
          </div>

          {/* Hover readout */}
          {hover && (
            <div
              className="absolute -top-0.5 -translate-x-1/2 -translate-y-full px-1.5 py-0.5 bg-[var(--surface-0)] border border-[var(--border-default)] text-[10px] font-mono text-[var(--text-primary)] pointer-events-none whitespace-nowrap z-10"
              style={{ left: hover.x }}
            >
              {formatClock(hover.time)}{" "}
              <span className="text-[var(--accent)]">
                {isLoopMode && loopStart !== null
                  ? `L+${Math.max(0, Math.floor((hover.time - loopStart) * safeFps))}`
                  : `F${Math.floor(hover.time * safeFps)}`}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
