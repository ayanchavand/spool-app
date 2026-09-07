export type ScannedMediaType = "image" | "gif" | "video";

export interface ScannedMediaItem {
  /** Path relative to the scanned rootPath */
  relativePath: string;
  /** Inferred media type */
  type: ScannedMediaType;
  /** Byte size of the file */
  sizeBytes: number;
  /** Inferred directory-based tags */
  tags: string[];
  /** Optional media width in pixels */
  width?: number;
  /** Optional media height in pixels */
  height?: number;
  /** Optional calculated aspect ratio (width / height) */
  aspectRatio?: number;
}

export interface ScanMediaRequest {
  rootPath: string;
  force?: boolean;
}

export interface ScanMediaResponse {
  rootPath: string;
  items: ScannedMediaItem[];
}

export interface DeleteMediaRequest {
  rootPath: string;
  mediaRelativePath: string;
}

export interface DeleteMediaResponse {
  success: boolean;
}

export interface CategorizeMediaRequest {
  rootPath: string;
  mediaRelativePath: string;
  category: string | null;
}

export interface CategorizeMediaResponse {
  success: boolean;
  newRelativePath: string;
  tags: string[];
}

export interface UpdateMediaTagsRequest {
  rootPath: string;
  mediaRelativePath: string;
  tags: string[];
}

export interface UpdateMediaTagsResponse {
  success: boolean;
  relativePath: string;
  tags: string[];
}

export interface FolderSource {
  id: string;
  title: string;
  url?: string;
}

export interface FolderMetadata {
  description: string;
  sources: FolderSource[];
  attributes?: Record<string, string | string[]>;
  enabledGroups?: string[];
  updatedAtMs?: number;
}

export interface MediaFolderNode {
  name: string;
  path: string; // e.g. "concepts/props"
  mediaType?: "images" | "videos" | "gifs" | "all" | string;
  fileCount: number;
  totalSizeBytes: number;
  subfolders: MediaFolderNode[];
  hasMetadata?: boolean;
  description?: string;
  sourcesCount?: number;
  attributes?: Record<string, string | string[]>;
  enabledGroups?: string[];
  isLeaf?: boolean;
}

export interface GetMediaFoldersResponse {
  rootPath: string;
  folders: MediaFolderNode[];
  totalFileCount: number;
  totalSizeBytes: number;
}

export interface GetFolderMetaResponse {
  rootPath: string;
  folderPath: string;
  metadata: FolderMetadata;
}

export interface UpdateFolderMetaRequest {
  rootPath: string;
  folderPath: string;
  description: string;
  sources: FolderSource[];
  attributes?: Record<string, string | string[]>;
  enabledGroups?: string[];
}

export interface UpdateFolderMetaResponse {
  success: boolean;
  folderPath: string;
  metadata: FolderMetadata;
}

export interface CreateMediaFolderRequest {
  rootPath: string;
  mediaType?: "images" | "videos" | "gifs" | string;
  parentFolder?: string; // e.g. "concepts" or "" for root of media
  folderName: string;
}

export interface CreateMediaFolderResponse {
  success: boolean;
  folderPath: string; // relative to refvault_media, e.g. "images/concepts/props"
}

export interface RenameMediaFolderRequest {
  rootPath: string;
  folderPath: string; // relative to refvault_media, e.g. "images/old_name"
  newFolderName: string; // e.g. "new_name"
}

export interface RenameMediaFolderResponse {
  success: boolean;
  oldFolderPath: string;
  newFolderPath: string;
  movedFilesCount: number;
}

export interface MoveMediaFolderRequest {
  rootPath: string;
  sourceFolderPath: string; // relative to refvault_media, e.g. "images/props"
  targetFolderPath: string; // relative to refvault_media, e.g. "images/environments" or "images"
}

export interface MoveMediaFolderResponse {
  success: boolean;
  oldFolderPath: string;
  newFolderPath: string;
  movedFilesCount: number;
}

export interface DeleteMediaFolderRequest {
  rootPath: string;
  folderPath: string; // relative to refvault_media, e.g. "images/concepts"
  mode: "delete_all" | "move_to_parent";
}

export interface DeleteMediaFolderResponse {
  success: boolean;
  deletedFilesCount: number;
  movedFilesCount: number;
}

export interface BatchMoveMediaRequest {
  rootPath: string;
  mediaRelativePaths: string[];
  targetCategory: string; // e.g. "images/characters" or "images"
}

export interface BatchMoveMediaItemResult {
  oldPath: string;
  newPath: string;
  tags: string[];
}

export interface BatchMoveMediaResponse {
  success: boolean;
  movedCount: number;
  movedItems: BatchMoveMediaItemResult[];
}

export interface MoveMediaToProjectRequest {
  sourceRootPath: string;
  targetProjectPath: string;
  mediaRelativePaths: string[];
  targetFolder?: string;
}

export interface MoveMediaToProjectResponse {
  success: boolean;
  movedCount: number;
  movedItems: string[];
}

export interface BatchDeleteMediaRequest {
  rootPath: string;
  mediaRelativePaths: string[];
}

export interface BatchDeleteMediaResponse {
  success: boolean;
  deletedCount: number;
}

export interface CleanOrphansRequest {
  rootPath: string;
}

export interface CleanOrphansResponse {
  success: boolean;
  prunedFoldersCount: number;
  removedSidecarsCount: number;
}
