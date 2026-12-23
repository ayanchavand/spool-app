import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { frameAt } from "../frameTime";
import { formatClock } from "../timecode";
import { POSE_ARCHETYPES, poseOf, type LoopRegion, type SavedLoopRegion, type VideoFrameAnnotation } from "../types";
import { PoseGlyph } from "./PoseGlyph";
import { clampWindow, frameCount, packLoops, rulerSteps, zoomWindow, type TimeWindow } from "./timelineView";

const RULER_H = 22;
const MARKS_H = 28;
/** Room left and right of the time range, so marks and the frame flag are never cut off. */
const INSET = 18;
/** Id of the range that is being picked but isn't saved as a loop yet. */
const WORKING_LOOP = "__working__";

interface TimelineTracksProps {
  currentTime: number;
  duration: number;
  fps: number;
  isPlaying: boolean;
  frames: Record<number, VideoFrameAnnotation>;
  loopRegion: LoopRegion;
  savedLoops: SavedLoopRegion[];
  activeLoopId: string | null;
  view: TimeWindow | null;
  onViewChange: (view: TimeWindow | null) => void;
  onSeek: (time: number) => void;
  onTogglePlay: () => void;
  onSetLoopRange: (start: number, end: number) => void;
  onSelectLoop: (id: string) => void;
}

/** Runs only the latest call per screen refresh, so fast drags don't queue up video seeks. */
function useFrameThrottle() {
  const pending = useRef<{ raf: number; run: () => void } | null>(null);
  useEffect(() => () => void (pending.current && cancelAnimationFrame(pending.current.raf)), []);
  return useMemo(
    () => ({
      schedule(run: () => void) {
        if (pending.current) {
          pending.current.run = run;
          return;
        }
        const raf = requestAnimationFrame(() => {
          const job = pending.current;
          pending.current = null;
          job?.run();
        });
        pending.current = { raf, run };
      },
      flush() {
        const job = pending.current;
        if (!job) return;
        cancelAnimationFrame(job.raf);
        pending.current = null;
        job.run();
      },
    }),
    []
  );
}

/** Follows the pointer until it is released, even outside the window. */
function trackPointer(onMove: (e: PointerEvent) => void, onEnd: () => void) {
  const end = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    onEnd();
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

/**
 * The dope sheet: a frame ruler, a lane for pose marks and a lane for loops.
 *
 * Frame n is a cell from n / fps to (n + 1) / fps. Marks and the playhead sit in the middle
 * of their cell; loops run from the left edge of their first frame to the right edge of
 * their last one. Dragging anywhere but on the active loop scrubs, one whole frame at a time.
 */
export function TimelineTracks(props: TimelineTracksProps) {
  const { currentTime, duration, fps, isPlaying, frames, loopRegion, savedLoops, activeLoopId, view, onViewChange } =
    props;
  const latest = useRef(props);
  latest.current = props;

  const areaRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [hoverFrame, setHoverFrame] = useState<number | null>(null);
  const throttle = useFrameThrottle();

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    const ro = new ResizeObserver(update);
    ro.observe(el);
    update();
    return () => ro.disconnect();
  }, []);

  const total = frameCount(duration, fps);
  const start = view?.start ?? 0;
  const end = view?.end ?? Math.max(duration, 1 / fps);
  const span = end - start;
  const pxPerFrame = width / (span * fps);
  const currentFrame = Math.min(total - 1, frameAt(currentTime, fps));
  const hasRange = loopRegion.startTime !== null && loopRegion.endTime !== null;
  const loopStart = hasRange ? Math.min(loopRegion.startTime!, loopRegion.endTime!) : 0;
  const loopEnd = hasRange ? Math.max(loopRegion.startTime!, loopRegion.endTime!) : 0;

  const pct = useCallback((time: number) => ((time - start) / span) * 100, [start, span]);

  const timeAtX = useCallback((clientX: number) => {
    const { duration: dur, view: v } = latest.current;
    const rect = trackRef.current!.getBoundingClientRect();
    const from = v?.start ?? 0;
    const to = v?.end ?? dur;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return from + ratio * (to - from);
  }, []);

  const frameAtX = useCallback(
    (clientX: number) => {
      const { duration: dur, fps: rate } = latest.current;
      return Math.max(0, Math.min(frameCount(dur, rate) - 1, frameAt(timeAtX(clientX), rate)));
    },
    [timeAtX]
  );

  // ── Keep the playhead on screen, unless the user just panned away from it ──
  const followRef = useRef(true);
  useEffect(() => {
    if (!view) return;
    const t = currentFrame / fps;
    const visible = t >= view.start && t < view.end;
    if (visible) {
      followRef.current = true;
      return;
    }
    if (!followRef.current && isPlaying) return;
    const size = view.end - view.start;
    const from = t - size * (isPlaying ? 0.05 : 0.5);
    onViewChange(clampWindow(from, from + size, duration, fps));
    // Only when the playhead moves: panning the view must not pull it back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentFrame, isPlaying]);

  // ── Wheel: zoom at the pointer; sideways or with Shift: pan ──
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const { duration: dur, fps: rate, view: v, onViewChange: change } = latest.current;
      if (dur <= 0) return;
      e.preventDefault();
      const current = v ?? { start: 0, end: dur };
      const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey;
      if (sideways) {
        const delta = ((e.deltaX || e.deltaY) / trackRef.current!.clientWidth) * (current.end - current.start);
        followRef.current = false;
        setHoverFrame(null);
        if (v) change(clampWindow(v.start + delta, v.end + delta, dur, rate));
        return;
      }
      // Trackpad pinches arrive as Ctrl+wheel with much smaller steps.
      const factor = Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * (e.ctrlKey ? 0.01 : 0.002))));
      change(zoomWindow(current, factor, timeAtX(e.clientX), dur, rate));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [timeAtX]);

  // ── Scrubbing: pauses while dragging and carries on afterwards ──
  const handleScrubStart = (e: React.PointerEvent) => {
    if (e.button !== 0 || duration <= 0) return;
    const seekTo = (frame: number) => latest.current.onSeek(frame / latest.current.fps);
    const resume = isPlaying;
    if (resume) latest.current.onTogglePlay();
    // Pressing a mark goes exactly to it, even when several frames share a pixel.
    const mark = (e.target as HTMLElement).closest<HTMLElement>("[data-mark-frame]");
    seekTo(mark ? Number(mark.dataset.markFrame) : frameAtX(e.clientX));
    const originX = e.clientX;
    let moved = false;
    trackPointer(
      (ev) => {
        if (!moved && Math.abs(ev.clientX - originX) < 3) return;
        moved = true;
        const frame = frameAtX(ev.clientX);
        setHoverFrame(frame);
        throttle.schedule(() => seekTo(frame));
      },
      () => {
        throttle.flush();
        if (resume) latest.current.onTogglePlay();
      }
    );
  };

  // ── Loops: click switches one on or off; the active one can be moved and resized ──
  const handleLoopPointerDown = useCallback(
    (e: React.PointerEvent, id: string, part: "body" | "in" | "out") => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const { loopRegion: region, activeLoopId: activeId, fps: rate, duration: dur } = latest.current;
      const editable = id === WORKING_LOOP || id === activeId;
      const originX = e.clientX;
      const lastFrame = frameCount(dur, rate);
      const from = Math.round(Math.min(region.startTime ?? 0, region.endTime ?? 0) * rate);
      const to = Math.round(Math.max(region.startTime ?? 0, region.endTime ?? 0) * rate);
      let moved = false;

      const move = (ev: PointerEvent) => {
        if (!moved && Math.abs(ev.clientX - originX) < 3) return;
        moved = true;
        if (!editable) return;
        const { view: v } = latest.current;
        const seconds = (v?.end ?? dur) - (v?.start ?? 0);
        const delta = Math.round(((ev.clientX - originX) / trackRef.current!.clientWidth) * seconds * rate);
        let a = from;
        let b = to;
        if (part === "in") a = Math.max(0, Math.min(to - 1, from + delta));
        else if (part === "out") b = Math.min(lastFrame, Math.max(from + 1, to + delta));
        else {
          a = Math.max(0, Math.min(lastFrame - (to - from), from + delta));
          b = a + (to - from);
        }
        throttle.schedule(() => {
          const { onSetLoopRange, onSeek, isPlaying: playing } = latest.current;
          onSetLoopRange(a / rate, b / rate);
          // While trimming, show the frame that is about to become the first or last one.
          if (!playing && part !== "body") onSeek((part === "in" ? a : b - 1) / rate);
        });
      };
      trackPointer(move, () => {
        throttle.flush();
        if (!moved && part === "body" && id !== WORKING_LOOP) latest.current.onSelectLoop(id);
      });
    },
    [throttle]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Home") props.onSeek(0);
    else if (e.key === "End") props.onSeek((total - 1) / fps);
    else return;
    e.preventDefault();
  };

  // ── Loop rows ──
  const loops = useMemo(() => {
    const items: (SavedLoopRegion & { working?: boolean })[] = savedLoops.map((l) =>
      l.id === activeLoopId && hasRange ? { ...l, startTime: loopStart, endTime: loopEnd } : l
    );
    if (hasRange && !activeLoopId) {
      items.push({ id: WORKING_LOOP, name: "New loop", startTime: loopStart, endTime: loopEnd, working: true });
    }
    return items;
  }, [savedLoops, activeLoopId, hasRange, loopStart, loopEnd]);
  const { rowOf, rows } = useMemo(() => packLoops(loops), [loops]);
  const rowH = rows <= 3 ? 18 : Math.max(7, Math.floor(54 / rows));
  const loopsH = rows * rowH + 6;

  const markOnPlayhead = frames[currentFrame] ? currentFrame : null;
  const playheadLeft = pct((currentFrame + 0.5) / fps);
  const showCells = pxPerFrame >= 7;
  // The ruler number the playhead's flag would cover halfway.
  const labelStep = rulerSteps(pxPerFrame || 1, fps).label;
  const nearestLabel = Math.round(currentFrame / labelStep) * labelStep;
  const coveredLabel = Math.abs(nearestLabel - currentFrame) * pxPerFrame < 34 ? nearestLabel : null;
  const inLoop = loopRegion.enabled && hasRange;
  const hoverInLoop =
    inLoop && hoverFrame !== null && hoverFrame / fps >= loopStart - 1e-6 && (hoverFrame + 0.5) / fps < loopEnd;

  return (
    <div className="flex border border-[var(--border-subtle)] bg-[var(--surface-0)]">
      {/* Lane names */}
      <div
        aria-hidden="true"
        className="hidden sm:flex w-14 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--surface-1)] text-[11px] text-[var(--text-tertiary)]"
      >
        <span className="flex items-center px-2" style={{ height: RULER_H }}>
          Frame
        </span>
        <span className="flex items-center px-2 border-t border-[var(--border-subtle)]" style={{ height: MARKS_H }}>
          Marks
        </span>
        <span className="flex items-center px-2 border-t border-[var(--border-subtle)]" style={{ height: loopsH }}>
          Loops
        </span>
      </div>

      <div
        ref={areaRef}
        role="slider"
        tabIndex={0}
        aria-label="Timeline"
        aria-valuemin={0}
        aria-valuemax={total - 1}
        aria-valuenow={currentFrame}
        aria-valuetext={`Frame ${currentFrame} of ${total}`}
        onPointerDown={handleScrubStart}
        // Clicking must not take keyboard focus: the shortcuts work without it.
        onMouseDown={(e) => e.preventDefault()}
        onPointerMove={(e) => setHoverFrame(frameAtX(e.clientX))}
        onPointerLeave={() => setHoverFrame(null)}
        onKeyDown={handleKeyDown}
        className="relative min-w-0 flex-1 overflow-hidden touch-none cursor-pointer"
        style={{ height: RULER_H + MARKS_H + loopsH }}
      >
        {/* Lane backgrounds */}
        <div className="absolute inset-x-0 top-0 bg-[var(--surface-2)]" style={{ height: RULER_H }} />
        <div
          className="absolute inset-x-0 border-y border-[var(--border-subtle)]"
          style={{ top: RULER_H, height: MARKS_H }}
        />

        <div ref={trackRef} className="absolute inset-y-0" style={{ left: INSET, right: INSET }}>
          {width > 0 && duration > 0 && (
            <>
              <Ruler
                start={start}
                end={end}
                fps={fps}
                total={total}
                pxPerFrame={pxPerFrame}
                hiddenLabel={coveredLabel}
              />

              {/* The frame under the playhead, once frames are wide enough to see */}
              {showCells && (
                <div
                  className="absolute inset-y-0 bg-[var(--accent-muted)] pointer-events-none"
                  style={{ left: `${pct(currentFrame / fps)}%`, width: pxPerFrame }}
                />
              )}

              {/* Everything outside the running loop steps back */}
              {inLoop &&
                [
                  { left: -INSET, right: `${100 - pct(loopStart)}%` },
                  { left: `${pct(loopEnd)}%`, right: -INSET },
                ].map((side, i) => (
                  <div
                    key={i}
                    className="absolute top-0 z-[5] bg-[var(--surface-0)] opacity-55 pointer-events-none"
                    style={{ ...side, height: RULER_H + MARKS_H }}
                  />
                ))}

              <Marks
                frames={frames}
                fps={fps}
                start={start}
                end={end}
                pxPerFrame={pxPerFrame}
                currentFrame={markOnPlayhead}
              />

              <Loops
                loops={loops}
                rowOf={rowOf}
                rowH={rowH}
                activeId={activeLoopId ?? (hasRange ? WORKING_LOOP : null)}
                isLooping={loopRegion.enabled}
                fps={fps}
                start={start}
                end={end}
                pxPerFrame={pxPerFrame}
                onPointerDown={handleLoopPointerDown}
              />

              {/* Pointer position */}
              {hoverFrame !== null && hoverFrame !== currentFrame && (
                <div
                  className="absolute inset-y-0 z-20 w-px bg-[var(--text-tertiary)] pointer-events-none"
                  style={{ left: `${pct((hoverFrame + 0.5) / fps)}%` }}
                >
                  <span
                    className={`absolute top-0.5 whitespace-nowrap px-1.5 bg-[var(--surface-4)] font-mono text-[11px] leading-[18px] text-[var(--text-primary)] ${
                      pct(hoverFrame / fps) > 85 ? "right-0" : "left-0"
                    }`}
                  >
                    {hoverFrame}
                    <span className="text-[var(--text-secondary)]">
                      {" "}
                      {formatClock(hoverFrame / fps)}
                      {hoverInLoop && ` · loop ${hoverFrame - Math.round(loopStart * fps)}`}
                    </span>
                  </span>
                </div>
              )}

              {/* Playhead: passes behind the marks and in front of the loops */}
              <div
                className="absolute inset-y-0 z-[6] w-0.5 -translate-x-1/2 bg-[var(--accent)] pointer-events-none"
                style={{ left: `${playheadLeft}%` }}
              />
              <div
                className="absolute bottom-0 z-30 w-0.5 -translate-x-1/2 bg-[var(--accent)] pointer-events-none"
                style={{ left: `${playheadLeft}%`, height: loopsH }}
              />
              <div className="absolute top-0 z-30 w-0 pointer-events-none" style={{ left: `${playheadLeft}%` }}>
                <span className="absolute top-0 left-1/2 -translate-x-1/2 px-1.5 bg-[var(--accent)] font-mono text-[11px] font-bold leading-[18px] text-[var(--accent-text)]">
                  {currentFrame}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Frame numbers, with the time next to each whole second. */
const Ruler = memo(function Ruler({
  start,
  end,
  fps,
  total,
  pxPerFrame,
  hiddenLabel,
}: {
  start: number;
  end: number;
  fps: number;
  total: number;
  pxPerFrame: number;
  hiddenLabel: number | null;
}) {
  const { label, tick } = rulerSteps(pxPerFrame, fps);
  const second = Math.max(1, Math.round(fps));
  const bleed = INSET / pxPerFrame;
  const first = Math.max(0, Math.ceil((start * fps - bleed) / tick) * tick);
  const last = Math.min(total - 1, end * fps + bleed);
  const marks: React.ReactNode[] = [];
  for (let f = first; f <= last; f += tick) {
    const isLabel = f % label === 0;
    marks.push(
      <div
        key={f}
        className={`absolute border-l pointer-events-none ${
          isLabel ? "border-[var(--border-strong)]" : "border-[var(--border-default)]"
        }`}
        style={{
          left: `${((f / fps - start) / (end - start)) * 100}%`,
          top: isLabel ? 0 : RULER_H - 6,
          height: isLabel ? RULER_H : 6,
        }}
      >
        {isLabel && f !== hiddenLabel && (
          <span className="absolute left-1 top-0 whitespace-nowrap font-mono text-[11px] leading-[20px] text-[var(--text-secondary)]">
            {f}
            {f > 0 && f % second === 0 && label * pxPerFrame >= 64 && (
              <span className="text-[var(--text-tertiary)]"> {f / second}s</span>
            )}
          </span>
        )}
      </div>
    );
  }
  return <>{marks}</>;
});

/** Pose marks; a bar under a mark means the frame has a sketch. Notes show where they fit. */
const Marks = memo(function Marks({
  frames,
  fps,
  start,
  end,
  pxPerFrame,
  currentFrame,
}: {
  frames: Record<number, VideoFrameAnnotation>;
  fps: number;
  start: number;
  end: number;
  pxPerFrame: number;
  currentFrame: number | null;
}) {
  const sorted = useMemo(
    () =>
      Object.keys(frames)
        .map(Number)
        .sort((a, b) => a - b),
    [frames]
  );
  const bleed = INSET / pxPerFrame;

  return (
    <div className="absolute inset-x-0 z-10" style={{ top: RULER_H, height: MARKS_H }}>
      {sorted.length === 0 && (
        <span className="absolute inset-y-0 left-0 flex items-center text-[11px] text-[var(--text-tertiary)] pointer-events-none">
          Go to a pose and press Key or Breakdown to mark it
        </span>
      )}
      {sorted.map((frame, i) => {
        if (frame < start * fps - bleed || frame > end * fps + bleed) return null;
        const ann = frames[frame]!;
        const type = poseOf(ann);
        const label = type ? POSE_ARCHETYPES[type].shortLabel : "no pose";
        const note = ann.note?.trim();
        const hasSketch = ann.strokes.length > 0;
        const isCurrent = frame === currentFrame;
        const room = ((sorted[i + 1] ?? Infinity) - frame) * pxPerFrame - 22;
        return (
          <button
            key={frame}
            type="button"
            tabIndex={-1}
            data-mark-frame={frame}
            aria-label={`Go to frame ${frame}, ${label}`}
            title={[
              `Frame ${frame}: ${label}`,
              hasSketch && "has a sketch",
              note,
            ]
              .filter(Boolean)
              .join(" · ")}
            className={`absolute inset-y-0 w-4 -translate-x-1/2 flex items-center justify-center cursor-pointer hover:brightness-125 ${
              isCurrent ? "z-10" : ""
            }`}
            style={{ left: `${(((frame + 0.5) / fps - start) / (end - start)) * 100}%` }}
          >
            <PoseGlyph type={type} current={isCurrent} />
            {hasSketch && (
              <span className="absolute bottom-0.5 left-1/2 h-0.5 w-2 -translate-x-1/2 bg-[var(--text-secondary)]" />
            )}
            {note && room > 30 && (
              <span
                className="absolute left-full top-1/2 -translate-y-1/2 truncate text-left text-[11px] text-[var(--text-secondary)] pointer-events-none"
                style={{ maxWidth: Math.min(180, room) }}
              >
                {note}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
});

const Loops = memo(function Loops({
  loops,
  rowOf,
  rowH,
  activeId,
  isLooping,
  fps,
  start,
  end,
  pxPerFrame,
  onPointerDown,
}: {
  loops: (SavedLoopRegion & { working?: boolean })[];
  rowOf: Map<string, number>;
  rowH: number;
  activeId: string | null;
  isLooping: boolean;
  fps: number;
  start: number;
  end: number;
  pxPerFrame: number;
  onPointerDown: (e: React.PointerEvent, id: string, part: "body" | "in" | "out") => void;
}) {
  return (
    <div className="absolute inset-x-0 bottom-0 z-10" style={{ top: RULER_H + MARKS_H + 3 }}>
      {loops.length === 0 && (
        <span className="absolute inset-y-0 left-0 flex items-center pb-[3px] text-[11px] text-[var(--text-tertiary)] pointer-events-none">
          Press I at the first frame and O at the last one to make a loop
        </span>
      )}
      {loops.map((loop) => {
        if (loop.endTime < start || loop.startTime > end) return null;
        const isActive = loop.id === activeId;
        const count = Math.max(1, Math.round((loop.endTime - loop.startTime) * fps));
        const firstFrame = Math.round(loop.startTime * fps);
        const width = Math.max(6, count * pxPerFrame - 1);
        const color = loop.working ? "var(--accent)" : loop.color || "#3b82f6";
        return (
          <div
            key={loop.id}
            data-loop={loop.id}
            className={`absolute ${isActive ? "z-10" : ""}`}
            style={{
              left: `${((loop.startTime - start) / (end - start)) * 100}%`,
              width,
              top: (rowOf.get(loop.id) ?? 0) * rowH,
              height: rowH - 2,
            }}
          >
            <div
              onPointerDown={(e) => onPointerDown(e, loop.id, "body")}
              title={`${loop.name}: frames ${firstFrame}–${firstFrame + count - 1}${
                loop.working ? "\nDrag to move" : isActive ? "\nDrag to move, click to stop looping" : "\nClick to loop"
              }`}
              className={`h-full overflow-hidden border text-[11px] leading-[14px] text-[var(--text-primary)] ${
                isActive ? "cursor-grab active:cursor-grabbing" : "cursor-pointer hover:brightness-125"
              } ${loop.working ? "border-dashed" : ""}`}
              style={{
                borderColor: color,
                backgroundColor: `color-mix(in srgb, ${color} ${isActive && isLooping ? 45 : 18}%, var(--surface-0))`,
              }}
            >
              {rowH >= 14 && width > 34 && (
                <span
                  className="flex h-full items-center gap-1.5 px-1.5 whitespace-nowrap"
                  // Keep the name readable when the loop starts left of the visible part.
                  style={{ paddingLeft: Math.max(6, (start - loop.startTime) * fps * pxPerFrame + 6) }}
                >
                  <span className="truncate">{loop.name}</span>
                  {width > 110 && <span className="font-mono text-[var(--text-secondary)]">{count}f</span>}
                </span>
              )}
            </div>
            {isActive &&
              (["in", "out"] as const).map((part) => (
                <div
                  key={part}
                  data-loop-handle={part}
                  onPointerDown={(e) => onPointerDown(e, loop.id, part)}
                  title={part === "in" ? "Drag to change the first frame" : "Drag to change the last frame"}
                  className={`group absolute -inset-y-px w-3 cursor-ew-resize touch-none ${
                    part === "in" ? "right-full" : "left-full"
                  }`}
                >
                  <span
                    className={`absolute inset-y-0 w-1.5 bg-[var(--text-primary)] group-hover:bg-[var(--accent)] ${
                      part === "in" ? "right-0" : "left-0"
                    }`}
                  />
                </div>
              ))}
          </div>
        );
      })}
    </div>
  );
});
