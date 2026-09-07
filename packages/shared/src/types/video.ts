import type { JsonObject } from "./common.js";
import type { ScannedClip } from "./library.js";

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
