import type {
  LibraryConfig,
  LibraryConfigField,
  LibraryConfigFieldType,
  AttributeGroup,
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
  type: LibraryConfigFieldType;
  isMulti: boolean;
  values: string[];
  description: string;
  leafOnly?: boolean;
  group?: string;
}

export interface PresetGroupPack {
  id: string;
  name: string;
  description: string;
  icon: string;
  targetType: LibraryConfigFieldType | "all";
  group: AttributeGroup;
  fields: PresetSchema[];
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
