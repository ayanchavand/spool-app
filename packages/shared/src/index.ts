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
  force?: boolean;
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

export interface ScanMediaRequest {
  rootPath: string;
  force?: boolean;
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

export type LibraryConfigFieldType = "video" | "clip" | "folder";

export interface AttributeGroup {
  id: string;
  name: string;
  description?: string;
  targetType?: LibraryConfigFieldType | "all";
  icon?: string;
  enabled?: boolean;
}

export interface LibraryConfigField {
  name: string;
  type: LibraryConfigFieldType;
  isMulti: boolean;
  values: string[];
  leafOnly?: boolean;
  group?: string;
  enabled?: boolean;
}

export interface LibraryConfig {
  fields: LibraryConfigField[];
  groups?: AttributeGroup[];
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
  libraryRoot?: string;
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

export type CanvasNodeType = "image" | "video" | "text" | "palette";

export interface CanvasGroup {
  id: string;
  title: string;
  color?: string;
}

export interface CanvasCrop {
  /** Normalized X offset (0..1) */
  x: number;
  /** Normalized Y offset (0..1) */
  y: number;
  /** Normalized width (0..1) */
  width: number;
  /** Normalized height (0..1) */
  height: number;
}

export interface CanvasNode {
  id: string;
  type: CanvasNodeType;
  /** Relative path in the Reference Library (for media/video nodes) */
  relativePath?: string;
  /** Content for text note nodes or title for palette nodes */
  text?: string;
  /** Color swatches array (hex strings) for palette nodes */
  colors?: string[];
  /** X position on infinite canvas */
  x: number;
  /** Y position on infinite canvas */
  y: number;
  /** Width in pixels */
  width: number;
  /** Height in pixels */
  height: number;
  /** Original uncropped width in pixels */
  origWidth?: number;
  /** Original uncropped height in pixels */
  origHeight?: number;
  /** Rotation angle in degrees */
  rotation?: number;
  /** Optional non-destructive crop bounds (normalized 0..1) */
  crop?: CanvasCrop;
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
  /** Horizontal mirror flip */
  flipH?: boolean;
  /** Vertical mirror flip */
  flipV?: boolean;
  /** Grayscale / desaturate toggle */
  grayscale?: boolean;
  /** Contrast boost percentage (e.g. 100 default, 160 for high contrast check) */
  contrast?: number;
  /** Color inversion toggle */
  invert?: boolean;
  /** Node opacity (0.1 to 1.0, default 1.0) */
  opacity?: number;
  /** Transient loading/downloading state */
  loading?: boolean;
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

export interface RebuildSidecarsRequest {
  rootPath: string;
}

export interface RebuildSidecarsResponse {
  success: boolean;
  purgedCount: number;
  repopulatedCount: number;
  elapsedMs: number;
}

// ─── Media Organization & Folder Management Types (refvault_media) ──────────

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

// ─── Timed Gesture Drawing / Croquis Mode Types ──────────────────────────────

export type GestureTimerMode = "fixed" | "schedule";
export type GestureSourceType = "all" | "tags" | "board" | "folder" | "favorites";

export interface GestureScheduleStep {
  durationSec: number;
  count: number;
  label?: string;
}

export interface GestureSchedulePreset {
  id: string;
  name: string;
  description: string;
  totalEstimatedSec: number;
  steps: GestureScheduleStep[];
}

export interface GestureSessionConfig {
  sourceType: GestureSourceType;
  selectedTags?: string[];
  tagMatchMode?: "all" | "any";
  boardId?: string;
  folderPath?: string;
  mediaTypes?: ("image" | "video" | "gif")[];
  timerMode: GestureTimerMode;
  fixedIntervalSec: number;
  totalPoseCount?: number; // 0 or undefined for unlimited
  schedulePresetId?: string;
  customSchedule?: GestureScheduleStep[];
  restIntervalSec?: number;
  autoFlip?: boolean;
  autoGrayscale?: boolean;
  soundEnabled?: boolean;
  soundType?: "chime" | "bell" | "woodblock";
  soundVolume?: number;
}

export interface GesturePoseItem {
  id: string;
  relativePath: string;
  type: "image" | "video" | "gif";
  title?: string;
  tags?: string[];
  width?: number;
  height?: number;
  aspectRatio?: number;
}

export interface GesturePoseRecord {
  poseIndex: number;
  item: GesturePoseItem;
  durationSec: number;
  timeSpentSec: number;
  skipped: boolean;
  timestamp: string;
}

export interface GestureSessionSummary {
  startedAt: string;
  endedAt: string;
  totalDurationSec: number;
  completedPosesCount: number;
  records: GesturePoseRecord[];
  config: GestureSessionConfig;
}

// ─── Pinterest Import Types ──────────────────────────────────────────────────

export interface PinterestPinItem {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  thumbnailUrl: string;
  sourceUrl?: string;
  link?: string;
  pinner?: string;
  width?: number;
  height?: number;
}

export interface PinterestPreviewRequest {
  url: string;
}

export interface PinterestPreviewResponse {
  url: string;
  boardName: string;
  boardSlug: string;
  username: string;
  authorName?: string;
  description?: string;
  coverImageUrl?: string;
  pinCount: number;
  previewPins: PinterestPinItem[];
}

export interface PinterestImportRequest {
  rootPath: string;
  url: string;
  targetFolder?: string;
  createCanvasBoard?: boolean;
  canvasBoardName?: string;
  tags?: string[];
  maxPins?: number;
  preferOriginalQuality?: boolean;
}

export interface PinterestImportResponse {
  jobId: string;
  success: boolean;
  message: string;
}

export interface PinterestImportProgress {
  jobId: string;
  status: "pending" | "fetching_pins" | "downloading" | "creating_board" | "completed" | "failed" | "cancelled";
  boardName: string;
  targetFolder: string;
  totalPins: number;
  downloadedCount: number;
  failedCount: number;
  currentPinTitle?: string;
  currentPinThumb?: string;
  createdCanvasBoardId?: string;
  error?: string;
  downloadedItems: {
    relativePath: string;
    title: string;
    thumbnailUrl?: string;
  }[];
}

export interface CancelPinterestImportRequest {
  jobId: string;
}

// ─── Blender Bridge Integration Types ────────────────────────────────────────

export type BlenderImportMode = "PLANE" | "EMPTY" | "CAMERA" | "IMAGE_EDITOR" | "DEFAULT";

export interface BlenderItem {
  id: string;
  rootPath: string;
  mediaPath: string;
  title: string;
  mediaType: "image" | "video" | "gif" | "clip" | string;
  importMode?: BlenderImportMode | string;
  scale?: number;
  timestamp: number;
}

export interface BlenderSendRequest {
  rootPath: string;
  mediaPath: string;
  title?: string;
  mediaType?: "image" | "video" | "gif" | "clip" | string;
  importMode?: BlenderImportMode | string;
  scale?: number;
}

export interface BlenderSendResponse {
  success: boolean;
  item: BlenderItem;
  connectedClients: number;
  message?: string;
}

export interface BlenderPollResponse {
  items: BlenderItem[];
  timestamp: number;
}

export interface BlenderStatusResponse {
  connected: boolean;
  clientCount: number;
  lastSeenAgoSec: number;
  queueLength: number;
  serverTime?: number;
}

export interface BlenderHeartbeatRequest {
  clientVersion?: string;
  blenderVersion?: string;
}

export interface BlenderHeartbeatResponse {
  success: boolean;
  timestamp: number;
}

// ─── Web Media Import Types ──────────────────────────────────────────────────

export interface ImportMediaFromUrlRequest {
  rootPath: string;
  url: string;
  targetFolder?: string;
  fileName?: string;
  tags?: string[];
}

export interface ImportMediaFromUrlResponse {
  success: boolean;
  relativePath: string;
  fileName: string;
  mediaType: "image" | "gif" | "video" | string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  sourceUrl: string;
}

// ─── System & Desktop Configuration Types ────────────────────────────────────

export interface BinaryInfo {
  ffmpegPath: string;
  ffmpegAvailable: boolean;
  ffprobePath: string;
  ffprobeAvailable: boolean;
  platform: string;
  arch: string;
}

export interface SystemHealthInfo {
  status: string;
  version: string;
  platform: string;
  arch: string;
  configDir: string;
  defaultLibraryRoot: string;
  binaries: BinaryInfo;
}

export interface AppSystemConfig {
  lastLibraryRoot: string;
  recentLibraries: string[];
  port: number;
  theme: string;
}

// ─── Project Favorites Types ──────────────────────────────────────────────────

export interface ProjectFavoritesData {
  favorites: string[];
  updatedAt: string;
}

export interface GetFavoritesRequest {
  rootPath: string;
}

export interface GetFavoritesResponse {
  rootPath: string;
  favorites: string[];
  updatedAt: string;
}

export interface ToggleFavoriteRequest {
  rootPath: string;
  mediaPath: string;
  favorite?: boolean;
}

export interface ToggleFavoriteResponse {
  success: boolean;
  rootPath: string;
  favorites: string[];
  isFavorite: boolean;
}

export interface SetFavoritesRequest {
  rootPath: string;
  favorites: string[];
}

export interface SetFavoritesResponse {
  success: boolean;
  rootPath: string;
  favorites: string[];
}

