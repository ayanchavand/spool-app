import { memo, useEffect, useRef } from "react";
import type { SavedLoopRegion, VideoFrameAnnotation } from "../types";
import { POSE_ARCHETYPES, poseOf } from "../types";
import { clampWindow, type TimeWindow } from "./timelineView";

interface TimelineNavigatorProps {
  currentTime: number;
  duration: number;
  fps: number;
  frames: Record<number, VideoFrameAnnotation>;
  savedLoops: SavedLoopRegion[];
  view: TimeWindow | null;
  onViewChange: (view: TimeWindow | null) => void;
}

/** The whole video in miniature. The box is what the timeline shows: drag it, or its ends. */
export function TimelineNavigator({
  currentTime,
  duration,
  fps,
  frames,
  savedLoops,
  view,
  onViewChange,
}: TimelineNavigatorProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  const box = view ?? { start: 0, end: duration };
  const pct = (t: number) => (duration > 0 ? (t / duration) * 100 : 0);

  const handlePointerDown = (e: React.PointerEvent, part: "box" | "start" | "end" | "outside") => {
    if (e.button !== 0 || duration <= 0 || !ref.current) return;
    e.stopPropagation();
    const rect = ref.current.getBoundingClientRect();
    const originX = e.clientX;
    let from = box;
    if (part === "outside") {
      const size = box.end - box.start;
      const at = ((e.clientX - rect.left) / rect.width) * duration;
      from = clampWindow(at - size / 2, at + size / 2, duration, fps) ?? box;
      onViewChange(from);
    }
    const minSpan = 12 / fps;
    const move = (ev: PointerEvent) => {
      const delta = ((ev.clientX - originX) / rect.width) * duration;
      if (part === "start") {
        onViewChange(clampWindow(Math.max(0, Math.min(from.end - minSpan, from.start + delta)), from.end, duration, fps));
      } else if (part === "end") {
        onViewChange(
          clampWindow(from.start, Math.min(duration, Math.max(from.start + minSpan, from.end + delta)), duration, fps)
        );
      } else {
        onViewChange(clampWindow(from.start + delta, from.end + delta, duration, fps));
      }
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      stopRef.current = null;
    };
    stopRef.current = stop;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  return (
    <div
      ref={ref}
      data-navigator
      title="Whole video. Drag the ends of the box to zoom, drag the box to move along."
      onPointerDown={(e) => handlePointerDown(e, "outside")}
      className="relative h-5 min-w-0 flex-1 touch-none border border-[var(--border-subtle)] bg-[var(--surface-0)]"
    >
      <Contents frames={frames} savedLoops={savedLoops} duration={duration} fps={fps} />
      <div
        className="absolute inset-y-0 w-px bg-[var(--accent)] pointer-events-none"
        style={{ left: `${pct(Math.min(duration, currentTime))}%` }}
      />
      <div
        data-navigator-box
        onPointerDown={(e) => handlePointerDown(e, "box")}
        className={`absolute -inset-y-px border border-[var(--border-strong)] bg-[var(--accent-subtle)] ${
          view ? "cursor-grab active:cursor-grabbing" : ""
        }`}
        style={{ left: `${pct(box.start)}%`, width: `max(14px, ${pct(box.end - box.start)}%)` }}
      >
        {(["start", "end"] as const).map((side) => (
          <div
            key={side}
            data-navigator-handle={side}
            onPointerDown={(e) => handlePointerDown(e, side)}
            className={`absolute inset-y-0 w-1.5 cursor-ew-resize bg-[var(--border-strong)] hover:bg-[var(--accent)] ${
              side === "start" ? "left-0" : "right-0"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

const Contents = memo(function Contents({
  frames,
  savedLoops,
  duration,
  fps,
}: Pick<TimelineNavigatorProps, "frames" | "savedLoops" | "duration" | "fps">) {
  if (duration <= 0) return null;
  const pct = (t: number) => (t / duration) * 100;
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {savedLoops.map((l) => (
        <div
          key={l.id}
          className="absolute bottom-0 h-[3px] opacity-70"
          style={{
            left: `${pct(l.startTime)}%`,
            width: `${pct(l.endTime - l.startTime)}%`,
            backgroundColor: l.color || "#3b82f6",
          }}
        />
      ))}
      {Object.entries(frames).map(([frame, ann]) => {
        const type = poseOf(ann);
        return (
          <div
            key={frame}
            className="absolute top-1 bottom-1.5 w-0.5"
            style={{
              left: `${pct((Number(frame) + 0.5) / fps)}%`,
              backgroundColor: type ? POSE_ARCHETYPES[type].color : "var(--text-tertiary)",
            }}
          />
        );
      })}
    </div>
  );
});
