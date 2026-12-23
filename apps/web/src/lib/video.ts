/** Parses a probed framerate such as "29.97 fps", "24", or a raw "30000/1001" fraction. */
export function parseFramerate(raw: string | number | undefined | null): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 && raw <= 240 ? raw : null;
  const text = raw.replace(/fps/i, "").trim();
  const fraction = text.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  const value = fraction
    ? Number(fraction[2]) > 0
      ? Number(fraction[1]) / Number(fraction[2])
      : NaN
    : parseFloat(text);
  return Number.isFinite(value) && value > 0 && value <= 240 ? value : null;
}

/**
 * Maps a media file path to its library video folder, which is what the video detail
 * endpoint expects: `<folder>/main.mp4` and `<folder>/clips/<clip>` both map to `<folder>`.
 * Returns null for media that isn't part of a library video (e.g. loose media files).
 */
export function videoFolderForMediaPath(mediaPath: string): string | null {
  const parts = mediaPath.split("/").filter(Boolean);
  const fileName = parts[parts.length - 1] ?? "";
  if (parts.length >= 2 && /^main\.[^./]+$/i.test(fileName)) {
    return parts.slice(0, -1).join("/");
  }
  if (parts.length >= 3 && parts[parts.length - 2] === "clips") {
    return parts.slice(0, -2).join("/");
  }
  return null;
}
