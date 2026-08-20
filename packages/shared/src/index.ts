export interface ValidateLibraryRootRequest {
  rootPath: string;
}

export interface InitLibraryRequest {
  targetPath: string;
}

export interface InitLibraryResponse {
  success: boolean;
  videoPath: string;
  mediaPath: string;
}


export interface ValidateLibraryRootResponse {
  rootPath: string;
}

export interface ScanLibraryRequest {
  rootPath: string;
  page?: number;
  pageSize?: number;
  query?: string;
  sortBy?: string;
}

export interface ScannedClip {
  mediaPath: string;
  metadataPath?: string;
  metadata?: JsonObject;
}

export interface ScannedVideo {
  relativePath: string;
  mainVideoPath: string;
  hasMainVideo?: boolean;
  metadataPath?: string;
  metadata?: JsonObject;
  thumbnailPath?: string;
  clipsMetadataPath?: string;
  clips: ScannedClip[];
}

export interface ScanLibraryResponse {
  rootPath: string;
  videos: ScannedVideo[];
  totalCount?: number;
  page?: number;
  pageSize?: number;
}

export type JsonPrimitive = boolean | number | string | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
export interface JsonObject {
  [key: string]: JsonValue;
}

export interface GetVideoDetailRequest {
  rootPath: string;
  videoRelativePath: string;
}

export interface DetailedClip extends ScannedClip {
  metadata?: JsonObject;
}

export interface VideoDetail {
  relativePath: string;
  mainVideoPath: string;
  hasMainVideo?: boolean;
  metadata?: JsonObject;
  thumbnailPath?: string;
  clipsMetadataPath?: string;
  clips: DetailedClip[];
  width?: number;
  height?: number;
  framerate?: string;
}

export interface GetVideoDetailResponse {
  rootPath: string;
  video: VideoDetail;
}

export interface PutClipMetadataRequest {
  rootPath: string;
  videoRelativePath: string;
  clipMediaPath: string;
  metadata: JsonObject;
}

export interface PutClipMetadataResponse {
  metadataPath: string;
  metadata: JsonObject;
}

export interface PutVideoMetadataRequest {
  rootPath: string;
  videoRelativePath: string;
  metadata: JsonObject;
}

export interface PutVideoMetadataResponse {
  metadataPath: string;
  metadata: JsonObject;
}

export interface SaveSplitPlanRequest {
  rootPath: string;
  videoRelativePath: string;
  segments: {
    start: number;
    end: number;
    tags: string[];
    notes?: string;
    rating?: number;
  }[];
}

export interface SaveSplitPlanResponse {
  splitPlanPath: string;
  success: boolean;
}

// ─── Media (Tinder-style) browser types ──────────────────────────────────────

export interface ScanMediaRequest {
  rootPath: string;
}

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

export interface ScanMediaResponse {
  rootPath: string;
  items: ScannedMediaItem[];
}

// ─── Error codes ──────────────────────────────────────────────────────────────

export type LibraryRootValidationErrorCode =
  | "INVALID_LIBRARY_ROOT"
  | "LIBRARY_ROOT_NOT_FOUND"
  | "LIBRARY_ROOT_NOT_ACCESSIBLE"
  | "LIBRARY_SCAN_FAILED"
  | "INVALID_VIDEO_PATH"
  | "VIDEO_NOT_FOUND"
  | "INVALID_METADATA_JSON"
  | "METADATA_READ_FAILED"
  | "INVALID_CLIP_PATH"
  | "CLIP_NOT_FOUND"
  | "MEDIA_NOT_FOUND"
  | "METADATA_WRITE_FAILED"
  | "INVALID_MEDIA_TYPE"
  | "THUMBNAIL_GENERATION_FAILED"
  | "MEDIA_SCAN_FAILED"
  | "FRAME_CAPTURE_FAILED"
  | "CONFIG_READ_FAILED"
  | "CONFIG_WRITE_FAILED"
  | "FILE_ALREADY_EXISTS";

export interface ApiErrorResponse {
  error: LibraryRootValidationErrorCode;
  message: string;
  path?: string;
}

export interface DeleteClipRequest {
  rootPath: string;
  videoRelativePath: string;
  clipMediaPath: string;
}

export interface DeleteClipResponse {
  success: boolean;
}

export interface CreateVideoPlaceholderRequest {
  rootPath: string;
  title: string;
  artist?: string;
  tags?: string[];
  notes?: string;
  rating?: number;
}

export interface CreateVideoPlaceholderResponse {
  success: boolean;
  videoRelativePath: string;
}

export interface DeleteVideoRequest {
  rootPath: string;
  videoRelativePath: string;
  deleteMainVideoOnly?: boolean;
}

export interface DeleteVideoResponse {
  success: boolean;
  deletedMainVideoOnly?: boolean;
}

export interface DeleteMediaRequest {
  rootPath: string;
  mediaRelativePath: string;
}

export interface DeleteMediaResponse {
  success: boolean;
}

export interface CaptureFrameRequest {
  rootPath: string;
  mediaPath: string;
  timestamp: number;
  mediaRootPath?: string;
}

export interface CaptureFrameResponse {
  success: boolean;
  savedPath: string;
}

// ─── Library Configuration Types ──────────────────────────────────────────────

export interface LibraryConfigField {
  name: string;
  type: "video" | "clip";
  isMulti: boolean;
  values: string[];
}

export interface LibraryConfig {
  fields: LibraryConfigField[];
}

export interface GetLibraryConfigRequest {
  rootPath: string;
}

export interface GetLibraryConfigResponse {
  config: LibraryConfig;
}

export interface PutLibraryConfigRequest {
  rootPath: string;
  config: LibraryConfig;
}

export interface PutLibraryConfigResponse {
  success: boolean;
  config: LibraryConfig;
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

// ─── Projects Types ──────────────────────────────────────────────────────────

export interface ProjectInfo {
  name: string;
  path: string;
}

export interface GetProjectsResponse {
  libraryRoot: string;
  projects: ProjectInfo[];
}

export interface CreateProjectRequest {
  name: string;
}

export interface CreateProjectResponse {
  success: boolean;
  project: ProjectInfo;
}

export interface RenameProjectRequest {
  projectPath: string;
  newName: string;
}

export interface RenameProjectResponse {
  success: boolean;
  project: ProjectInfo;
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

// ─── Stats Types ─────────────────────────────────────────────────────────────

export interface StorageCategoryBreakdown {
  category: string;
  count: number;
  sizeBytes: number;
}

export interface ExtensionBreakdown {
  extension: string;
  count: number;
  sizeBytes: number;
}

export interface VideoStorageInfo {
  relativePath: string;
  title: string;
  sizeBytes: number;
  clipCount: number;
}

export interface GetLibraryStatsRequest {
  rootPath: string;
}

export interface GetLibraryStatsResponse {
  rootPath: string;
  totalSizeBytes: number;
  totalFileCount: number;
  totalVideoCount: number;
  totalClipCount: number;
  totalMediaCount: number;
  totalTagCount: number;
  categories: StorageCategoryBreakdown[];
  extensions: ExtensionBreakdown[];
  largestVideos: VideoStorageInfo[];
}

// ─── PureRef Canvas / Moodboard Types ─────────────────────────────────────────

export type CanvasNodeType = "image" | "video" | "text";

export interface CanvasGroup {
  id: string;
  title: string;
  color?: string;
}

export interface CanvasNode {
  id: string;
  type: CanvasNodeType;
  /** Relative path in the Reference Library (for media/video nodes) */
  relativePath?: string;
  /** Content for text note nodes */
  text?: string;
  /** X position on infinite canvas */
  x: number;
  /** Y position on infinite canvas */
  y: number;
  /** Width in pixels */
  width: number;
  /** Height in pixels */
  height: number;
  /** Rotation angle in degrees */
  rotation?: number;
  /** Stacking order */
  zIndex: number;
  /** Font size for text notes (default: 14) */
  fontSize?: number;
  /** Bold font styling */
  bold?: boolean;
  /** Italic font styling */
  italic?: boolean;
  /** Background/accent color for text sticky note */
  color?: string;
  /** Lock position indicator */
  locked?: boolean;
  /** Optional group ID if node is grouped */
  groupId?: string;
}

export interface CanvasViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface CanvasBoardInfo {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  nodeCount: number;
}

export interface CanvasBoard {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  viewport: CanvasViewport;
  nodes: CanvasNode[];
  groups?: CanvasGroup[];
}

export interface GetBoardsRequest {
  rootPath: string;
}

export interface GetBoardsResponse {
  rootPath: string;
  boards: CanvasBoardInfo[];
}

export interface GetBoardResponse {
  board: CanvasBoard;
}

export interface SaveBoardRequest {
  rootPath: string;
  board: CanvasBoard;
}

export interface SaveBoardResponse {
  success: boolean;
  board: CanvasBoard;
}

export interface DeleteBoardRequest {
  rootPath: string;
  boardId: string;
}

export interface DeleteBoardResponse {
  success: boolean;
}

// ─── EraX NSFW Censor Types ──────────────────────────────────────────────────

export type CensorStyle =
  | "blur"
  | "pixelate"
  | "blackout"
  | "frosted_glass"
  | "stamp"
  | "vignette"
  | "heart"
  | "star"
  | "glitch"
  | "halftone"
  | "neon";

export type CensorShape = "ellipse" | "circle" | "rect";
export type CensorTarget = "all" | "genitals" | "nipples" | "anus";

export interface CensorDetection {
  box: [number, number, number, number];
  class: string;
  conf: number;
}

export interface CensorStatusResponse {
  status: "online" | "offline" | "ready_via_cli" | "missing_dependencies";
  device?: string;
  gpuName?: string;
  cudaAvailable?: boolean;
  model?: string;
  modelFile?: string;
  availableStyles?: CensorStyle[];
  availableClasses?: string[];
  usingDaemon?: boolean;
}

export interface CensorImageRequest {
  rootPath: string;
  mediaRelativePath: string;
  style?: CensorStyle;
  shape?: CensorShape;
  targets?: CensorTarget[];
  scale?: number;
  margin?: number;
  feather?: number;
  blurRadius?: number;
  pixelSize?: number;
  conf?: number;
  adaptive?: boolean;
  saveAsNew?: boolean;
}

export interface CensorImageResponse {
  success: boolean;
  censoredRelativePath: string;
  detectionsCount: number;
  elapsedMs: number;
  style: CensorStyle;
}

export interface GenerateShowcaseRequest {
  rootPath: string;
  mediaRelativePath: string;
  scale?: number;
  margin?: number;
  feather?: number;
  targets?: CensorTarget[];
}

export interface GenerateShowcaseResponse {
  success: boolean;
  gridRelativePath: string;
  styleVariants: Record<string, string>;
  elapsedMs: number;
}

export interface BatchCensorRequest {
  rootPath: string;
  mediaRelativePaths: string[];
  style?: CensorStyle;
  shape?: CensorShape;
  targets?: CensorTarget[];
  scale?: number;
  margin?: number;
  feather?: number;
  adaptive?: boolean;
}

export interface BatchCensorItemResult {
  filename: string;
  success: boolean;
  detections: number;
  elapsedSec: number;
}

export interface BatchCensorResponse {
  success: boolean;
  processedCount: number;
  totalDetections: number;
  elapsedMs: number;
  items?: BatchCensorItemResult[];
}


