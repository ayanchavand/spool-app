/**
 * The one rule that ties a frame number to a picture: frame n is what is on screen at
 * time n / fps. The clip sent to Blender follows it too (TrimLoopToTemp on the server).
 *
 * Browsers round times, so landing exactly on a frame's start often shows the frame before
 * it. Every seek and every time → frame conversion therefore leans 1 ms into the frame.
 */
export const FRAME_MARGIN = 0.001;

export const frameAt = (time: number, fps: number) =>
  Math.floor((time + FRAME_MARGIN) * (fps > 0 ? fps : 24));

export const seekVideo = (video: HTMLVideoElement, time: number) => {
  video.currentTime = time + FRAME_MARGIN;
};

/** Rounded NTSC rates (23.98, 29.97, ...) as the exact fraction they stand for. */
export function exactFps(fps: number): number {
  const base = [24, 30, 48, 60, 120].find((b) => Math.abs(fps - (b * 1000) / 1001) < 0.006);
  return base ? (base * 1000) / 1001 : fps;
}

/** 23.976023976 → "23.976", 24 → "24" */
export const formatFps = (fps: number) => String(Number(fps.toFixed(3)));
