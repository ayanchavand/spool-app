import { useMemo } from "react";
import { useScanLibrary, useScanMedia } from "../../lib/queries";

export type LibraryEntryKind = "image" | "gif" | "video" | "clip";

export interface LibraryEntry {
  relativePath: string;
  filename: string;
  kind: LibraryEntryKind;
  tags: string[];
  rating?: number;
  /** For library videos/clips: the video folder's relative path (for "reveal"). */
  videoPath?: string;
}

const baseName = (p: string) => p.split("/").pop() || p;

function readTags(meta: unknown): string[] {
  const tags = (meta as { tags?: unknown } | undefined)?.tags;
  return Array.isArray(tags) ? tags.filter((t): t is string => typeof t === "string") : [];
}

function readRating(meta: unknown): number | undefined {
  const r = (meta as { rating?: unknown } | undefined)?.rating;
  return typeof r === "number" && r > 0 ? r : undefined;
}

/**
 * Filename / tags / rating for every library file, from the cached scan queries
 * (never blocks canvas rendering: empty until the queries resolve). Images carry
 * sidecar tags only; ratings exist for library videos and clips.
 */
export function useCanvasLibraryIndex(libraryRoot: string) {
  const mediaQuery = useScanMedia(libraryRoot || null);
  const libraryQuery = useScanLibrary(libraryRoot || null);
  const mediaItems = mediaQuery.data?.items;
  const videos = libraryQuery.data?.videos;

  return useMemo(() => {
    const entries: LibraryEntry[] = [];
    for (const m of mediaItems || []) {
      entries.push({
        relativePath: m.relativePath,
        filename: baseName(m.relativePath),
        kind: m.type === "gif" ? "gif" : m.type === "video" ? "video" : "image",
        tags: m.tags || [],
      });
    }
    for (const v of videos || []) {
      if (v.mainVideoPath) {
        entries.push({
          relativePath: v.mainVideoPath,
          filename: baseName(v.mainVideoPath),
          kind: "video",
          tags: readTags(v.metadata),
          rating: readRating(v.metadata),
          videoPath: v.relativePath,
        });
      }
      for (const c of v.clips || []) {
        entries.push({
          relativePath: c.mediaPath,
          filename: baseName(c.mediaPath),
          kind: "clip",
          tags: readTags(c.metadata),
          rating: readRating(c.metadata),
          videoPath: v.relativePath,
        });
      }
    }
    const byPath = new Map<string, LibraryEntry>();
    for (const e of entries) byPath.set(e.relativePath, e);
    return { entries, byPath, ready: Boolean(mediaItems || videos) };
  }, [mediaItems, videos]);
}
