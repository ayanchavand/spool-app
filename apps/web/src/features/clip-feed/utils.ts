import type { FeedMediaType } from "./types";
import { apiUrl } from "../../lib/api";

/**
 * Builds the API streaming endpoint URL for a given media file in a vault project.
 */
export function buildMediaUrl(rootPath: string, relativePath: string): string {
  return apiUrl(`/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(relativePath)}`);
}

/**
 * Builds the API thumbnail endpoint URL for a given media file.
 */
export function buildThumbnailUrl(rootPath: string, relativePath: string): string {
  return apiUrl(`/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(relativePath)}`);
}

/**
 * Calculates display dimensions clamped to `maxSize` while strictly preserving
 * the natural aspect ratio, with a minimum dimension clamp of 60px.
 * Falls back to 16:9 if original dimensions are missing or non-positive.
 */
export function calculateStandardizedDimensions(
  originalWidth?: number,
  originalHeight?: number,
  maxSize: number = 380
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

/**
 * Randomizes an array in-place using the Fisher-Yates (Knuth) algorithm
 * and returns a new shallow-copied shuffled array.
 */
export function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

/**
 * Derives an initial aspect ratio (width / height) before media metadata loads
 * to avoid Cumulative Layout Shift (CLS). Evaluates explicit metadata, filename
 * keywords (portrait, vertical, 9x16, square, 4x3), media type defaults (16:9 for video),
 * and finally a deterministic hash over canonical photo/video aspect ratios.
 */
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

/**
 * Formats a numeric aspect ratio into standard human-readable ratio notation
 * (e.g. "16:9", "9:16", "4:3", "3:4", "1:1") or rounded decimal notation (e.g. "2.4:1").
 */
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

export interface FolderBreadcrumb {
  label: string;
  path: string;
}

/**
 * Extracts structured folder breadcrumb segments from a relative media path.
 * ONLY folders located inside the "refvault_media" folder are extracted.
 * E.g.: "refvault_media/cyberpunk/props/weapons/gun.png"
 * -> [{ label: "cyberpunk", path: "cyberpunk" }, { label: "props", path: "cyberpunk/props" }, { label: "weapons", path: "cyberpunk/props/weapons" }]
 * Files directly in refvault_media or outside refvault_media return []
 */
export function extractFolderBreadcrumb(mediaPath: string): FolderBreadcrumb[] {
  if (!mediaPath) return [];
  const normalized = mediaPath.replace(/\\/g, "/").replace(/^\/+/, "").replace(/^\.\//, "");
  const lastSlash = normalized.lastIndexOf("/");
  if (lastSlash === -1) return [];

  const dir = normalized.substring(0, lastSlash);
  const parts = dir.split("/").filter(Boolean);

  if (parts.length === 0) return [];

  // Strictly check that the path is inside refvault_media
  const firstLower = parts[0]!.toLowerCase();
  if (firstLower !== "refvault_media") {
    return [];
  }

  const subParts = parts.slice(1);
  if (subParts.length === 0) return [];

  const breadcrumbs: FolderBreadcrumb[] = [];
  let currentPath = "";

  for (const segment of subParts) {
    if (!segment) continue;
    currentPath = currentPath ? `${currentPath}/${segment}` : segment;
    breadcrumbs.push({
      label: segment,
      path: currentPath,
    });
  }

  return breadcrumbs;
}

/**
 * Extracts all folder category paths an item belongs to (for hierarchical filtering).
 * E.g.: "refvault_media/images/cyberpunk/props/weapons/gun.png"
 * -> ["cyberpunk", "cyberpunk/props", "cyberpunk/props/weapons"]
 */
export function extractFolderCategories(mediaPath: string): string[] {
  const breadcrumbs = extractFolderBreadcrumb(mediaPath);
  return breadcrumbs.map((b) => b.path);
}

/**
 * Separates path-derived folder hierarchy from genuine user-assigned custom tags.
 */
export function splitFolderAndCustomTags(
  mediaPath: string,
  rawTags: string[] = []
): {
  folderBreadcrumbs: FolderBreadcrumb[];
  folderPath: string | null;
  customTags: string[];
} {
  const folderBreadcrumbs = extractFolderBreadcrumb(mediaPath);
  const folderPath =
    folderBreadcrumbs.length > 0
      ? folderBreadcrumbs[folderBreadcrumbs.length - 1]?.path ?? null
      : null;

  // Build a lookup set of all folder paths & segments to filter out from rawTags
  const folderStrings = new Set<string>();
  folderBreadcrumbs.forEach((b) => {
    folderStrings.add(b.path.toLowerCase());
    folderStrings.add(b.label.toLowerCase());
  });

  const customTags = (rawTags || []).filter(
    (tag) => !folderStrings.has(tag.trim().toLowerCase())
  );

  return {
    folderBreadcrumbs,
    folderPath,
    customTags,
  };
}
