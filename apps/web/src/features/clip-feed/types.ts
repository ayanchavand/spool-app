export type FeedMediaType = "video" | "image" | "gif" | "clip";
export type GridDensity = "compact" | "balanced" | "showcase";
export type SortOption =
  | "shuffle"
  | "title-asc"
  | "title-desc"
  | "type"
  | "aspect-wide"
  | "aspect-tall";

export interface FeedMediaItem {
  id: string;
  title: string;
  mediaType: FeedMediaType;
  mediaPath: string;
  mediaUrl: string;
  thumbnailUrl: string;
  aspectRatio: number;
  sizeSpan: "small" | "big";
  tags: string[];
  attributes?: Record<string, string | string[]>;
  folderPath?: string;
  videoRelPath?: string;
}

/** Key used in localStorage for hover delay preference (ms) */
export const HOVER_DELAY_STORAGE_KEY = "rv_clip_hover_delay_ms";
/** Default hover delay before video preview starts streaming */
export const DEFAULT_HOVER_DELAY_MS = 3000;
