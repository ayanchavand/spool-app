import type { BlenderFrameMark } from "./blender.js";

export interface VideoDrawingPoint {
  nx: number; // Normalized X (0..1)
  ny: number; // Normalized Y (0..1)
  pressure: number; // Pressure (0..1)
}

export type VideoDrawingTool = "pen" | "line" | "arrow" | "rect" | "ellipse" | "eraser";

export interface VideoDrawingStroke {
  id: string;
  tool: VideoDrawingTool;
  color: string;
  size: number;
  points: VideoDrawingPoint[];
}

export type PoseArchetype = "key" | "breakdown" | "anticipation" | "contact";

export interface VideoFrameAnnotation {
  frameIndex: number;
  time: number;
  note?: string;
  archetype?: PoseArchetype;
  /** A sketched or noted frame counts as a key until the user clears that mark. */
  unmarked?: boolean;
  strokes: VideoDrawingStroke[];
  updatedAt?: string;
}

export interface SavedLoopRegion {
  id: string;
  name: string;
  startTime: number;
  endTime: number;
  color?: string;
  createdAt?: string;
}

/** One tracked position of a motion track on a given frame (normalized 0..1 coords). */
export interface MotionTrackPoint {
  frameIndex: number;
  nx: number;
  ny: number;
}

/** A spacing / arc track: one point per frame following a feature (nose, hand, ball...). */
export interface MotionTrack {
  id: string;
  name: string;
  color: string;
  points: MotionTrackPoint[];
  createdAt?: string;
}

export interface VideoAnnotationsData {
  mediaPath: string;
  framerate?: number;
  duration?: number;
  updatedAt: string;
  frames: Record<number, VideoFrameAnnotation>;
  loops?: SavedLoopRegion[];
  activeLoopId?: string;
  tracks?: MotionTrack[];
}

export interface GetVideoAnnotationsRequest {
  rootPath: string;
  mediaPath: string;
}

export interface GetVideoAnnotationsResponse {
  rootPath: string;
  mediaPath: string;
  annotations: VideoAnnotationsData;
}

export interface SaveVideoAnnotationsRequest {
  rootPath: string;
  mediaPath: string;
  annotations: VideoAnnotationsData;
}

export interface SaveVideoAnnotationsResponse {
  success: boolean;
  mediaPath: string;
  updatedAt: string;
}

/**
 * Body of POST /api/blender/trim-loop-send. Without a time range the whole video is sent.
 * `overlays` maps clip frame → base64 PNG; `marks` maps full-video frame → marker.
 */
export interface TrimLoopSendRequest {
  rootPath: string;
  mediaPath: string;
  title?: string;
  startTime?: number;
  endTime?: number;
  /** Framerate of the analysis. Omit for the video's own. */
  fps?: number;
  marks?: Record<number, BlenderFrameMark>;
  importMode?: string;
  includeAnnotations?: boolean;
  holdKeyframes?: boolean;
  overlays?: Record<number, string>;
}
