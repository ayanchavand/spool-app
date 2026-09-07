import type { JsonObject } from "./common.js";

export interface ValidateLibraryRootRequest {
  rootPath: string;
}

export interface ValidateLibraryRootResponse {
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
