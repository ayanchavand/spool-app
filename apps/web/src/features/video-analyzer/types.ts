import type {
  VideoDrawingPoint,
  VideoDrawingStroke,
  VideoDrawingTool,
  VideoFrameAnnotation,
  VideoAnnotationsData,
  PoseArchetype,
  SavedLoopRegion,
} from "@reference-vault/shared";

export type {
  VideoDrawingPoint,
  VideoDrawingStroke,
  VideoDrawingTool,
  VideoFrameAnnotation,
  VideoAnnotationsData,
  PoseArchetype,
  SavedLoopRegion,
};

export interface PoseArchetypeMeta {
  id: PoseArchetype;
  label: string;
  shortLabel: string;
  color: string;
  badgeClass: string;
  description: string;
}

export const POSE_ARCHETYPES: Record<PoseArchetype, PoseArchetypeMeta> = {
  key: {
    id: "key",
    label: "Key / Extreme",
    shortLabel: "Key",
    color: "#ef4444",
    badgeClass: "bg-red-500/20 text-red-400 border-red-500/40",
    description: "Main storytelling pose, golden pose, or movement extreme",
  },
  breakdown: {
    id: "breakdown",
    label: "Breakdown / Passing",
    shortLabel: "Breakdown",
    color: "#3b82f6",
    badgeClass: "bg-blue-500/20 text-blue-400 border-blue-500/40",
    description: "Transition pose describing the arc, weight pivot, and path of action",
  },
  anticipation: {
    id: "anticipation",
    label: "Anticipation / Overshoot",
    shortLabel: "Antic",
    color: "#22c55e",
    badgeClass: "bg-emerald-500/20 text-emerald-400 border-emerald-500/40",
    description: "Energy preparation, recoil, follow-through, or apex overshoot",
  },
  contact: {
    id: "contact",
    label: "Contact / Impact",
    shortLabel: "Contact",
    color: "#06b6d4",
    badgeClass: "bg-cyan-500/20 text-cyan-400 border-cyan-500/40",
    description: "Point of contact (foot plant, hand strike, surface impact)",
  },
};

export type PlaybackCadence = 1 | 2 | 3;

export interface CompositionGuidesConfig {
  centerCrosshair: boolean;
  ruleOfThirds: boolean;
  horizonLine: boolean;
  horizonY: number; // 0..1 relative to video height
}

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

export const LOOP_COLOR_PALETTE = [
  "#3b82f6", // Sapphire Blue
  "#10b981", // Emerald Green
  "#f59e0b", // Amber
  "#ec4899", // Magenta
  "#8b5cf6", // Purple
  "#06b6d4", // Cyan
  "#f97316", // Orange
  "#14b8a6", // Teal
];

export const ANALYZER_DRAWING_COLORS = [
  { hex: "#ef4444", name: "Key Red" },
  { hex: "#3b82f6", name: "Breakdown Blue" },
  { hex: "#06b6d4", name: "Landmark Cyan" },
  { hex: "#fbbf24", name: "Centerline Amber" },
  { hex: "#22c55e", name: "Gesture Green" },
  { hex: "#ec4899", name: "Silhouette Magenta" },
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
