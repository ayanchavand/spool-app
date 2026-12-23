/**
 * Live <video> elements of mounted canvas video nodes, keyed by node id, so
 * commands (frame step) and export (current frame) can reach them without
 * routing every frame through React.
 */
const elements = new Map<string, HTMLVideoElement>();

export const DEFAULT_VIDEO_FPS = 24;

/** An image node showing an animated GIF; it plays and pauses like a video (node.paused). */
export function isGifNode(n: { type: string; relativePath?: string }): boolean {
  return n.type === "image" && /\.gif$/i.test(n.relativePath || "");
}
export const VIDEO_SPEEDS = [0.25, 0.5, 1] as const;

export function registerVideoElement(nodeId: string, el: HTMLVideoElement | null) {
  if (el) elements.set(nodeId, el);
  else elements.delete(nodeId);
}

export function getVideoElement(nodeId: string): HTMLVideoElement | undefined {
  return elements.get(nodeId);
}

/** Seeks `frames` frames (negative = backwards), clamped to the clip. */
export function stepVideoFrames(nodeId: string, frames: number, fps: number = DEFAULT_VIDEO_FPS): boolean {
  const el = elements.get(nodeId);
  if (!el) return false;
  el.pause();
  const dur = Number.isFinite(el.duration) ? el.duration : Infinity;
  el.currentTime = Math.min(Math.max(0, el.currentTime + frames / fps), dur);
  return true;
}

export function nextVideoSpeed(current: number | undefined): number {
  const cur = current ?? 1;
  const idx = VIDEO_SPEEDS.findIndex((s) => Math.abs(s - cur) < 0.001);
  return VIDEO_SPEEDS[(idx + 1) % VIDEO_SPEEDS.length] ?? 1;
}

export function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return "0:00.00";
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}
