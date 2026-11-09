import type { DetectedVault, ProjectInfo } from "@reference-vault/shared";

export type DynamicIslandMode = "idle" | "compact" | "expanded" | "setup" | "success";

export type DynamicIslandEventType =
  | "project_detected"
  | "drive_connected"
  | "drive_disconnected";

export interface DynamicIslandPayload {
  type: DynamicIslandEventType;
  drive: string;
  driveLabel?: string;
  vault?: DetectedVault | null;
  projects?: ProjectInfo[];
  selectedProject?: ProjectInfo | null;
  timestamp: number;
}

export interface DynamicIslandProps {
  payload: DynamicIslandPayload | null;
  onOpenProject: (project: ProjectInfo) => Promise<void> | void;
  onCreateProject?: (name: string, libraryLocation: string) => Promise<ProjectInfo>;
  onDismiss: () => void;
  onSelectProjectOption?: (project: ProjectInfo) => void;
  isOpen?: boolean;
}
