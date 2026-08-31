import type {
  LibraryConfig,
  LibraryConfigField,
  ProjectInfo,
  SortMediaAspectPreset,
} from "@reference-vault/shared";

export type TabType = "all" | "features" | "project" | "metadata" | "display" | "media-wall" | "censor";

export interface SettingsProps {
  videoLibraryPath: string;
  activeProject?: ProjectInfo | null;
  libraryConfig: LibraryConfig;
  onUpdateLibraryConfig(newConfig: LibraryConfig): void;
  onProjectRenamed?: (newProject: ProjectInfo) => void;
}

export interface PresetSchema {
  name: string;
  type: "video" | "clip";
  isMulti: boolean;
  values: string[];
  description: string;
}

export interface SortPresetOption {
  id: SortMediaAspectPreset;
  title: string;
  badge: string;
  defaultFolder: string;
  icon: string;
  description: string;
  ruleSummary: string;
}
