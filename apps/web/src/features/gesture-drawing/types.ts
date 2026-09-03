import type {
  GestureTimerMode,
  GestureSourceType,
  GestureScheduleStep,
  GestureSchedulePreset,
  GestureSessionConfig,
  GesturePoseItem,
  GesturePoseRecord,
  GestureSessionSummary,
} from "@reference-vault/shared";

export type {
  GestureTimerMode,
  GestureSourceType,
  GestureScheduleStep,
  GestureSchedulePreset,
  GestureSessionConfig,
  GesturePoseItem,
  GesturePoseRecord,
  GestureSessionSummary,
};

export type GridOverlayType = "none" | "thirds" | "golden" | "square";

export interface GesturePracticeState {
  currentPoseIndex: number;
  totalPoses: number;
  isPaused: boolean;
  isResting: boolean;
  timeRemainingSec: number;
  currentIntervalDurationSec: number;
  currentStageLabel?: string;
  isFlippedH: boolean;
  isFlippedV: boolean;
  isGrayscale: boolean;
  isHighContrast: boolean;
  isInverted: boolean;
  gridOverlay: GridOverlayType;
  totalElapsedSec: number;
}
