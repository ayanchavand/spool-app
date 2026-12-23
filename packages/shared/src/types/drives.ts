import type { ProjectInfo } from "./projects.js";

export interface DetectedVault {
  driveRoot: string;
  vaultPath: string;
  relativePath: string;
  driveLabel?: string;
  isRemovable: boolean;
  projects?: ProjectInfo[];
}

export interface ConnectedDriveInfo {
  driveRoot: string;
  driveLabel?: string;
  isRemovable: boolean;
  hasVault: boolean;
  vaultPath?: string;
  workspaceRoot: string;
  projects?: ProjectInfo[];
}

export interface DriveStatusResponse {
  isListening: boolean;
  drives: string[];
  connectedDrives: ConnectedDriveInfo[];
  detectedVaults: DetectedVault[];
  localRoot: string;
}

export interface DriveScanResponse {
  success: boolean;
  detectedVaults: DetectedVault[];
}

export type DriveEventType = "drive_connected" | "drive_disconnected" | "vault_detected";

export interface DriveEvent {
  type: DriveEventType;
  drive: string;
  driveLabel?: string;
  vault?: DetectedVault;
  projects?: ProjectInfo[];
}

