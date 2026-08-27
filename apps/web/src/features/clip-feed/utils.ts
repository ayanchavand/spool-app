import type { FeedMediaType } from "./types";

export function buildMediaUrl(rootPath: string, relativePath: string): string {
  return `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(relativePath)}`;
}

export function buildThumbnailUrl(rootPath: string, relativePath: string): string {
  return `/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(relativePath)}`;
}

export function calculateStandardizedDimensions(
  originalWidth?: number,
  originalHeight?: number,
  maxSize: number = 720
): { width: number; height: number } {
  if (!originalWidth || !originalHeight || originalWidth <= 0 || originalHeight <= 0) {
    return { width: maxSize, height: Math.round(maxSize * (9 / 16)) };
  }

  const aspect = originalWidth / originalHeight;
  if (aspect >= 1) {
    const width = Math.min(originalWidth, maxSize);
    const height = Math.max(60, Math.round(width / aspect));
    return { width, height };
  } else {
    const height = Math.min(originalHeight, maxSize);
    const width = Math.max(60, Math.round(height * aspect));
    return { width, height };
  }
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

const MAX_ASPECT_RATIO_CACHE_SIZE = 2000;

class BoundedAspectRatioCache extends Map<string, number> {
  override set(key: string, value: number): this {
    if (this.size >= MAX_ASPECT_RATIO_CACHE_SIZE && !this.has(key)) {
      const firstKey = this.keys().next().value;
      if (firstKey !== undefined) {
        this.delete(firstKey);
      }
    }
    return super.set(key, value);
  }
}

/** Module-level aspect ratio cache — persists across card renders without triggering re-renders (bounded to 2,000 entries) */
export const feedAspectRatioCache = new BoundedAspectRatioCache();

export function clearFeedAspectRatioCache(): void {
  feedAspectRatioCache.clear();
}

/**
 * Extracts folder categorization names from a relative media file path.
 * E.g.: "refvault_media/images/breast_only/photo.jpg" -> ["breast_only"]
 * E.g.: "refvault_media/images/portraits/summer/photo.jpg" -> ["portraits/summer", "portraits", "summer"]
 * E.g.: "refvault_media/images/photo.jpg" -> []
 */
export function extractFolderCategories(mediaPath: string): string[] {
  if (!mediaPath) return [];
  const normalized = mediaPath.replace(/\\/g, "/");
  const lastSlash = normalized.lastIndexOf("/");
  if (lastSlash === -1) return [];

  const dir = normalized.substring(0, lastSlash);
  let parts = dir.split("/").filter(Boolean);

  // 1. Strip project media root containers
  if (parts.length > 0 && parts[0]) {
    const firstLower = parts[0].toLowerCase();
    if (
      firstLower === "refvault_media" ||
      firstLower === "refvault_videos" ||
      firstLower === "media"
    ) {
      parts = parts.slice(1);
    }
  }

  // 2. Strip media type subfolder container (images / gifs / videos / clips)
  if (parts.length > 0 && parts[0]) {
    const firstLower = parts[0].toLowerCase();
    if (
      firstLower === "images" ||
      firstLower === "gifs" ||
      firstLower === "videos" ||
      firstLower === "clips"
    ) {
      parts = parts.slice(1);
    }
  }

  if (parts.length === 0) return [];

  const categories: string[] = [];
  const fullSubfolder = parts.join("/");
  categories.push(fullSubfolder);

  for (const part of parts) {
    if (!categories.includes(part)) {
      categories.push(part);
    }
  }

  return categories;
}
