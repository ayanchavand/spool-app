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

export interface VideoAnnotationsData {
  mediaPath: string;
  framerate?: number;
  duration?: number;
  updatedAt: string;
  frames: Record<number, VideoFrameAnnotation>;
  loops?: SavedLoopRegion[];
  activeLoopId?: string;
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
