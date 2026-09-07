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
