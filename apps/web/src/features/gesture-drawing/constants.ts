import type { GestureSchedulePreset, GestureSessionConfig } from "./types";

export const FIXED_INTERVAL_OPTIONS = [
  { value: 15, label: "15s — Lightning" },
  { value: 30, label: "30s — Quick Gesture" },
  { value: 45, label: "45s — Rapid Study" },
  { value: 60, label: "1 min — Standard Gesture" },
  { value: 90, label: "1.5 min — Form & Rhythm" },
  { value: 120, label: "2 min — Construction" },
  { value: 180, label: "3 min — Anatomy & Proportion" },
  { value: 300, label: "5 min — Tonal Study" },
  { value: 600, label: "10 min — Rendered Study" },
  { value: 900, label: "15 min — Deep Masterclass" },
];

export const POSE_COUNT_OPTIONS = [
  { value: 5, label: "5 Poses (Short drill)" },
  { value: 10, label: "10 Poses (Quick routine)" },
  { value: 15, label: "15 Poses (Medium workout)" },
  { value: 20, label: "20 Poses (Solid practice)" },
  { value: 30, label: "30 Poses (Intensive)" },
  { value: 50, label: "50 Poses (Marathon)" },
  { value: 0, label: "Continuous (Until stopped)" },
];

export const FIGURE_CLASS_PRESETS: GestureSchedulePreset[] = [
  {
    id: "warmup-10m",
    name: "10-Minute Warmup",
    description: "10 × 30s gestures + 5 × 1 min studies to loosen up your hand and eye.",
    totalEstimatedSec: 600,
    steps: [
      { durationSec: 30, count: 10, label: "Warmup: 30s Quick Gestures" },
      { durationSec: 60, count: 5, label: "Structure: 1m Linear Studies" },
    ],
  },
  {
    id: "standard-croquis-25m",
    name: "25-Minute Classic Croquis",
    description: "Traditional figure drawing class pacing: 30s → 1m → 5m → 10m finale.",
    totalEstimatedSec: 1500,
    steps: [
      { durationSec: 30, count: 5, label: "Phase 1: 30s Gestures" },
      { durationSec: 60, count: 5, label: "Phase 2: 1m Contour & Angles" },
      { durationSec: 300, count: 2, label: "Phase 3: 5m Tonal Massing" },
      { durationSec: 600, count: 1, label: "Phase 4: 10m Rendered Pose" },
    ],
  },
  {
    id: "anatomy-masterclass-45m",
    name: "45-Minute Anatomy Masterclass",
    description: "Comprehensive class workout with deep progressive time breakdown.",
    totalEstimatedSec: 2700,
    steps: [
      { durationSec: 30, count: 10, label: "Warmup: 30s Fast Gestures" },
      { durationSec: 60, count: 5, label: "Landmarks: 1m Skeleton & Flow" },
      { durationSec: 300, count: 2, label: "Musculature: 5m Form Building" },
      { durationSec: 600, count: 2, label: "Rendering: 10m Finished Studies" },
    ],
  },
  {
    id: "lightning-drill-5m",
    name: "5-Minute Lightning Drill",
    description: "20 × 15s rapid-fire silhouettes. Pure instinct and rhythm.",
    totalEstimatedSec: 300,
    steps: [
      { durationSec: 15, count: 20, label: "Rapid Fire: 15s Silhouettes" },
    ],
  },
  {
    id: "deep-study-60m",
    name: "60-Minute Form & Value Study",
    description: "Deep observational session: 2m warmup → 5m structure → 15m & 30m sustained studies.",
    totalEstimatedSec: 3600,
    steps: [
      { durationSec: 120, count: 2, label: "Warmup: 2m Quick Block-in" },
      { durationSec: 300, count: 2, label: "Construction: 5m Planes & Values" },
      { durationSec: 900, count: 1, label: "Sustained: 15m Proportion Study" },
      { durationSec: 1800, count: 1, label: "Master Study: 30m Fully Rendered" },
    ],
  },
];

export const DEFAULT_SESSION_CONFIG: GestureSessionConfig = {
  sourceType: "all",
  selectedTags: [],
  tagMatchMode: "any",
  mediaTypes: ["image", "video"],
  timerMode: "fixed",
  fixedIntervalSec: 60,
  totalPoseCount: 20,
  schedulePresetId: "standard-croquis-25m",
  restIntervalSec: 0,
  autoFlip: false,
  autoGrayscale: false,
  soundEnabled: true,
  soundType: "chime",
  soundVolume: 0.7,
};

export const GESTURE_CONFIG_STORAGE_KEY = "reference-vault.gesture-session-config";
export const GESTURE_HISTORY_STORAGE_KEY = "reference-vault.gesture-session-history";
