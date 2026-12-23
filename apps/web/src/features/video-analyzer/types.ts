import type {
  VideoDrawingPoint,
  VideoDrawingStroke,
  VideoDrawingTool,
  VideoFrameAnnotation,
  VideoAnnotationsData,
  PoseArchetype,
  SavedLoopRegion,
  MotionTrack,
  MotionTrackPoint,
} from "@reference-vault/shared";

export type {
  MotionTrack,
  MotionTrackPoint,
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

/** The pose a frame counts as. Sketching or noting a frame makes it a key unless told otherwise. */
export function poseOf(ann: VideoFrameAnnotation | undefined): PoseArchetype | undefined {
  if (!ann) return undefined;
  if (ann.archetype && POSE_ARCHETYPES[ann.archetype]) return ann.archetype;
  if (ann.unmarked) return undefined;
  return ann.strokes?.length || ann.note?.trim() ? "key" : undefined;
}

export type PlaybackCadence = 1 | 2 | 3;

export type LetterboxRatio = "off" | "2.39" | "1.85" | "1.33" | "1" | "0.5625";

export interface CompositionGuidesConfig {
  centerCrosshair: boolean;
  ruleOfThirds: boolean;
  horizonLine: boolean;
  horizonY: number; // 0..1 relative to video height
  goldenRatio?: boolean;
  goldenSpiral?: boolean;
  /** Quarter turns (0-3) applied to the golden spiral. */
  spiralRotation?: number;
  diagonals?: boolean;
  letterbox?: LetterboxRatio;
}

export const LETTERBOX_OPTIONS: { value: LetterboxRatio; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "2.39", label: "2.39 Scope" },
  { value: "1.85", label: "1.85 Flat" },
  { value: "1.33", label: "4:3" },
  { value: "1", label: "1:1" },
  { value: "0.5625", label: "9:16" },
];

/** Non-destructive "look" adjustments applied to the video layer only. */
export interface ViewFilters {
  flipH: boolean;
  flipV: boolean;
  /** "color" = untouched; others are value studies. */
  mode: "color" | "gray" | "posterize" | "notan";
  /** Number of value bands for posterize (2-8). */
  posterizeLevels: number;
  /** Notan threshold 0..1 (luminance). */
  notanThreshold: number;
  saturation: number; // 0..2, 1 = normal
  contrast: number; // 0.5..2, 1 = normal
  brightness: number; // 0.5..1.5, 1 = normal
  invert: boolean;
}

export const DEFAULT_VIEW_FILTERS: ViewFilters = {
  flipH: false,
  flipV: false,
  mode: "color",
  posterizeLevels: 4,
  notanThreshold: 0.5,
  saturation: 1,
  contrast: 1,
  brightness: 1,
  invert: false,
};

export type InspectorTab = "frame" | "loops" | "view";

/** Drawing tools of the analyzer: the shared stroke tools plus the motion "track" tool. */
export type AnalyzerTool = VideoDrawingTool | "track";

export interface OnionSkinConfig {
  enabled: boolean;
  mode?: "frames" | "keyframes"; // Ghost adjacent frames or adjacent annotated keyframes
  /** Also ghost the real neighbouring video frames (light table), not just strokes. */
  ghostVideo?: boolean;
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
  { label: "23.976 fps", value: 24000 / 1001 },
  { label: "24 fps (Cinema)", value: 24 },
  { label: "25 fps (PAL)", value: 25 },
  { label: "29.97 fps", value: 30000 / 1001 },
  { label: "30 fps (Standard)", value: 30 },
  { label: "60 fps (High Speed)", value: 60 },
];

export const ONION_MAX_FRAMES = 5;

export const POSE_ARCHETYPE_ORDER: PoseArchetype[] = ["key", "breakdown", "anticipation", "contact"];

export const TRACK_COLOR_PALETTE = ["#fbbf24", "#f472b6", "#34d399", "#60a5fa", "#f97316", "#a78bfa"];
