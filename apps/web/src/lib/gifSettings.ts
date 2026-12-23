/**
 * The one-click GIF length (seconds), shared by the video player and canvas video
 * nodes and remembered in localStorage. The server clamps to the same range.
 */
export const GIF_DURATION_STORAGE_KEY = "rv.player.gifDuration";
export const GIF_DEFAULT_SECONDS = 3;
export const GIF_MIN_SECONDS = 0.5;
export const GIF_MAX_SECONDS = 15;

export function clampGifSeconds(value: number): number {
  if (!Number.isFinite(value)) return GIF_DEFAULT_SECONDS;
  return Math.min(GIF_MAX_SECONDS, Math.max(GIF_MIN_SECONDS, Math.round(value * 2) / 2));
}

export function readGifSeconds(): number {
  try {
    const stored = localStorage.getItem(GIF_DURATION_STORAGE_KEY);
    return stored === null ? GIF_DEFAULT_SECONDS : clampGifSeconds(parseFloat(stored));
  } catch {
    return GIF_DEFAULT_SECONDS;
  }
}

export function writeGifSeconds(value: number): number {
  const next = clampGifSeconds(value);
  try {
    localStorage.setItem(GIF_DURATION_STORAGE_KEY, String(next));
  } catch {
    /* storage unavailable: keep the in-memory value */
  }
  return next;
}
