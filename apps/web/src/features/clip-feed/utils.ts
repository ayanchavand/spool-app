import type { FeedMediaType } from "./types";

export function buildMediaUrl(rootPath: string, relativePath: string): string {
  return `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(relativePath)}`;
}

export function buildThumbnailUrl(rootPath: string, relativePath: string): string {
  return `/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(relativePath)}`;
}

export function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export function getInitialAspectRatio(item: { mediaPath: string; mediaType: string; aspectRatio?: number }): number {
  if (item.aspectRatio && typeof item.aspectRatio === "number" && item.aspectRatio > 0) {
    return item.aspectRatio;
  }

  const lowerPath = item.mediaPath.toLowerCase();

  if (
    lowerPath.includes("vertical") ||
    lowerPath.includes("portrait") ||
    lowerPath.includes("mobile") ||
    lowerPath.includes("story") ||
    lowerPath.includes("reel") ||
    lowerPath.includes("tiktok") ||
    lowerPath.includes("9x16") ||
    lowerPath.includes("9_16") ||
    lowerPath.includes("9-16")
  ) {
    return 9 / 16;
  }

  if (
    lowerPath.includes("square") ||
    lowerPath.includes("1x1") ||
    lowerPath.includes("1_1") ||
    lowerPath.includes("1-1")
  ) {
    return 1;
  }

  if (lowerPath.includes("4x3") || lowerPath.includes("4_3") || lowerPath.includes("4-3")) {
    return 4 / 3;
  }

  if (item.mediaType === "video" || item.mediaType === "clip") {
    return 16 / 9;
  }

  let hash = 0;
  for (let i = 0; i < lowerPath.length; i++) {
    hash = (hash << 5) - hash + lowerPath.charCodeAt(i);
    hash |= 0;
  }
  const choices = [4 / 3, 3 / 4, 1, 16 / 9, 9 / 16];
  return choices[Math.abs(hash) % choices.length]!;
}

export function formatAspectRatio(ratio: number): string {
  if (Math.abs(ratio - 16 / 9) < 0.05) return "16:9";
  if (Math.abs(ratio - 9 / 16) < 0.05) return "9:16";
  if (Math.abs(ratio - 4 / 3) < 0.05) return "4:3";
  if (Math.abs(ratio - 3 / 4) < 0.05) return "3:4";
  if (Math.abs(ratio - 1) < 0.05) return "1:1";
  return ratio > 1 ? `${ratio.toFixed(1)}:1` : `1:${(1 / ratio).toFixed(1)}`;
}

/** Module-level aspect ratio cache — persists across card renders without triggering re-renders */
export const feedAspectRatioCache = new Map<string, number>();
