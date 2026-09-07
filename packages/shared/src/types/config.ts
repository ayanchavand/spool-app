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
