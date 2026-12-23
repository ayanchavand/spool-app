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

export interface CreateGifRequest {
  rootPath: string;
  mediaPath: string;
  /** Start time in seconds. */
  start: number;
  /** Length in seconds (server clamps to 0.5–15, default 3). */
  duration: number;
  /** Output width in px (default 480, max 1280; never upscaled). */
  width?: number;
  /** Frames per second (default 15, max 30). */
  fps?: number;
  mediaRootPath?: string;
}

export interface CreateGifResponse {
  success: boolean;
  savedPath: string;
}

/** Converts a library GIF to a constant-frame-rate MP4 that keeps the GIF's real timing. */
export interface GifToMP4Request {
  rootPath: string;
  mediaPath: string;
  /** Output fps; omit or 0 for the GIF's native rate (1:1 frames when its delays are uniform). */
  fps?: number;
}

export interface GifToMP4Response {
  /** MP4 path relative to the library root (under .vault/gif-mp4/). */
  mediaPath: string;
  fps: number;
  nativeFps: number;
  /** True when ≥90% of frames share one delay, so native fps maps frames 1:1. */
  uniform: boolean;
  frameCount: number;
  durationS: number;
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
  /** Folder that holds the projects (one subfolder each). */
  projectsRoot: string;
  /** Project last opened. */
  activeProject: string;
  /**
   * @deprecated Pre-split field: mirrors activeProject. When sent, the server
   * treats a project path as activeProject and any other path as projectsRoot.
   */
  lastLibraryRoot: string;
  recentLibraries: string[];
  port: number;
  theme: string;
}
