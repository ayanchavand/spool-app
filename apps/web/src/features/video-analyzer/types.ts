import type {
  VideoDrawingPoint,
  VideoDrawingStroke,
  VideoDrawingTool,
  VideoFrameAnnotation,
  VideoAnnotationsData,
} from "@reference-vault/shared";

export type {
  VideoDrawingPoint,
  VideoDrawingStroke,
  VideoDrawingTool,
  VideoFrameAnnotation,
  VideoAnnotationsData,
};

export interface OnionSkinConfig {
  enabled: boolean;
  mode?: "frames" | "keyframes"; // Ghost adjacent frames or adjacent annotated keyframes
  prevFrames: number; // Number of previous frames/keyframes to ghost (1 to 5)
  nextFrames: number; // Number of next frames/keyframes to ghost (1 to 5)
  prevColor: string; // Default "#f43f5e" (warm rose/red)
  nextColor: string; // Default "#06b6d4" (cool cyan)
  opacity: number; // 0.1 .. 0.8 (default 0.35)
}

export interface LoopRegion {
  enabled: boolean;
  startTime: number | null;
  endTime: number | null;
}

export const ANALYZER_DRAWING_COLORS = [
  { hex: "#ef4444", name: "Rhythm Red" },
  { hex: "#06b6d4", name: "Landmark Cyan" },
  { hex: "#fbbf24", name: "Centerline Amber" },
  { hex: "#22c55e", name: "Gesture Green" },
  { hex: "#ec4899", name: "Silhouette Magenta" },
  { hex: "#7fb0bf", name: "Arc Slate Teal" },
  { hex: "#ffffff", name: "Pure White" },
  { hex: "#18181b", name: "Dark Charcoal" },
];

export const ANALYZER_STROKE_SIZES = [
  { size: 2, label: "Fine (2px)", dot: 4 },
  { size: 4, label: "Medium (4px)", dot: 6 },
  { size: 8, label: "Bold (8px)", dot: 9 },
  { size: 16, label: "Broad (16px)", dot: 13 },
];

export const COMMON_FPS_PRESETS = [
  { label: "12 fps (Animation 2s)", value: 12 },
  { label: "23.976 fps", value: 23.976 },
  { label: "24 fps (Cinema)", value: 24 },
  { label: "25 fps (PAL)", value: 25 },
  { label: "29.97 fps", value: 29.97 },
  { label: "30 fps (Standard)", value: 30 },
  { label: "60 fps (High Speed)", value: 60 },
];
