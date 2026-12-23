/** MM:SS (or H:MM:SS) display time. */
export function formatClock(t: number): string {
  const safeT = Math.max(0, t);
  const mins = Math.floor(safeT / 60);
  const secs = Math.floor(safeT % 60);
  const pad = (n: number) => n.toString().padStart(2, "0");
  if (mins >= 60) return `${Math.floor(mins / 60)}:${pad(mins % 60)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

/** MM:SS:FF timecode at the given frame rate. */
export function formatTimecode(t: number, fps: number): string {
  const f = fps > 0 ? fps : 24;
  const fpsInt = Math.max(1, Math.round(f));
  const totalF = Math.floor(t * f);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(Math.floor(totalF / (60 * fpsInt)))}:${pad(Math.floor((totalF % (60 * fpsInt)) / fpsInt))}:${pad(totalF % fpsInt)}`;
}

export const frameOf = (t: number, fps: number) => Math.floor(t * (fps > 0 ? fps : 24));
