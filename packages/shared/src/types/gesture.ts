export type GestureTimerMode = "fixed" | "schedule";
export type GestureSourceType = "all" | "tags" | "board" | "folder" | "favorites";

export interface GestureScheduleStep {
  durationSec: number;
  count: number;
  label?: string;
}

export interface GestureSchedulePreset {
  id: string;
  name: string;
  description: string;
  totalEstimatedSec: number;
  steps: GestureScheduleStep[];
}

export interface GestureSessionConfig {
  sourceType: GestureSourceType;
  selectedTags?: string[];
  tagMatchMode?: "all" | "any";
  boardId?: string;
  folderPath?: string;
  mediaTypes?: ("image" | "video" | "gif")[];
  timerMode: GestureTimerMode;
  fixedIntervalSec: number;
  totalPoseCount?: number; // 0 or undefined for unlimited
  schedulePresetId?: string;
  customSchedule?: GestureScheduleStep[];
  restIntervalSec?: number;
  autoFlip?: boolean;
  autoGrayscale?: boolean;
  soundEnabled?: boolean;
  soundType?: "chime" | "bell" | "woodblock";
  soundVolume?: number;
}

export interface GesturePoseItem {
  id: string;
  relativePath: string;
  type: "image" | "video" | "gif";
  title?: string;
  tags?: string[];
  width?: number;
  height?: number;
  aspectRatio?: number;
}

export interface GesturePoseRecord {
  poseIndex: number;
  item: GesturePoseItem;
  durationSec: number;
  timeSpentSec: number;
  skipped: boolean;
  timestamp: string;
}

export interface GestureSessionSummary {
  startedAt: string;
  endedAt: string;
  totalDurationSec: number;
  completedPosesCount: number;
  records: GesturePoseRecord[];
  config: GestureSessionConfig;
}
