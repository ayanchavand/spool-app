import type { MediaFolderNode, ScannedMediaItem } from "@reference-vault/shared";

export type MediaViewMode = "grid" | "table";
export type MediaTypeFilter = "all" | "images" | "videos" | "gifs";
export type SmartBucketFilter = "all" | "uncategorized" | "empty_folders" | null;

export interface OrganizerMediaItem extends ScannedMediaItem {
  id: string;
  filename: string;
  title: string;
  folderCategory: string; // e.g. "images/concepts" or "images"
  /** Lowercased path + tags, precomputed so search does not lowercase per keystroke. */
  searchText: string;
  mediaUrl: string;
  thumbnailUrl: string;
}

export interface FolderTreeSelectTarget {
  type: "folder" | "smart_bucket";
  path: string; // relative path e.g. "images/concepts" or "uncategorized"
  mediaType?: "images" | "videos" | "gifs" | "all";
}
