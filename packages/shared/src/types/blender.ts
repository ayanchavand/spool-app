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
  /** Set for analyzed videos: the clip runs at this framerate and markers count from its frame 0. */
  fps?: number;
  frameCount?: number;
  markers?: BlenderMarker[];
  analyzed?: boolean;
}

export interface BlenderMarker {
  frame: number;
  name: string;
}

/** One marked frame of the video analyzer. */
export interface BlenderFrameMark {
  archetype?: string;
  note?: string;
  sketch?: boolean;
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
