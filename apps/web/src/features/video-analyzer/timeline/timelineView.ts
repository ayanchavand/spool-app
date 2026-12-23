import type { SavedLoopRegion } from "../types";

/** The part of the video the timeline shows, in seconds. `null` stands for the whole video. */
export interface TimeWindow {
  start: number;
  end: number;
}

/** Closest zoom: this many frames across the whole timeline. */
const MIN_VISIBLE_FRAMES = 12;

export const frameCount = (duration: number, fps: number) => Math.max(1, Math.round(duration * fps));

/** Keeps a window inside the video and above the closest zoom; the full range becomes `null`. */
export function clampWindow(start: number, end: number, duration: number, fps: number): TimeWindow | null {
  if (duration <= 0) return null;
  const span = Math.max(Math.min(MIN_VISIBLE_FRAMES / fps, duration), end - start);
  if (span >= duration * 0.999) return null;
  const from = Math.max(0, Math.min(duration - span, start));
  return { start: from, end: from + span };
}

/** Zooms by `factor` (< 1 zooms in) while `anchor` stays where it is on screen. */
export function zoomWindow(view: TimeWindow, factor: number, anchor: number, duration: number, fps: number) {
  const span = view.end - view.start;
  const minSpan = Math.min(MIN_VISIBLE_FRAMES / fps, duration);
  const nextSpan = Math.max(minSpan, Math.min(duration, span * factor));
  const ratio = span > 0 ? (anchor - view.start) / span : 0.5;
  const start = anchor - ratio * nextSpan;
  return clampWindow(start, start + nextSpan, duration, fps);
}

/** The window that shows a loop with a little room on both sides. */
export function loopWindow(start: number, end: number, duration: number, fps: number) {
  const pad = Math.max((end - start) * 0.05, 1 / fps);
  return clampWindow(Math.max(0, start - pad), Math.min(duration, end + pad), duration, fps);
}

export function sameWindow(a: TimeWindow | null, b: TimeWindow | null) {
  if (!a || !b) return a === b;
  return Math.abs(a.start - b.start) < 1e-3 && Math.abs(a.end - b.end) < 1e-3;
}

/**
 * Ruler spacing in frames. Steps divide one second evenly (24 fps: 1, 2, 3, 4, 6, 8, 12, 24)
 * so every whole second gets a label at any zoom.
 */
export function rulerSteps(pxPerFrame: number, fps: number): { label: number; tick: number } {
  const second = Math.max(1, Math.round(fps));
  const steps: number[] = [];
  for (let d = 1; d <= second; d++) if (second % d === 0) steps.push(d);
  for (const s of [2, 5, 10, 30, 60, 120, 300, 600, 1800, 3600]) steps.push(second * s);
  const label = steps.find((s) => s * pxPerFrame >= 52) ?? steps[steps.length - 1]!;
  const tick = steps.find((s) => label % s === 0 && s * pxPerFrame >= 6) ?? label;
  return { label, tick };
}

/** Puts overlapping loops on separate rows, keeping each loop in the first row it fits. */
export function packLoops(loops: Pick<SavedLoopRegion, "id" | "startTime" | "endTime">[]) {
  const rowEnds: number[] = [];
  const rowOf = new Map<string, number>();
  for (const loop of [...loops].sort((a, b) => a.startTime - b.startTime || b.endTime - a.endTime)) {
    let row = rowEnds.findIndex((end) => end <= loop.startTime + 1e-6);
    if (row === -1) row = rowEnds.length;
    rowEnds[row] = loop.endTime;
    rowOf.set(loop.id, row);
  }
  return { rowOf, rows: Math.max(1, rowEnds.length) };
}
