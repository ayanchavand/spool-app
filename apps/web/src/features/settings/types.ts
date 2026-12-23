import type {
  LibraryConfig,
  LibraryConfigField,
  LibraryConfigFieldType,
  AttributeGroup,
  ProjectInfo,
} from "@reference-vault/shared";

export type TabType = "all" | "features" | "project" | "metadata" | "display" | "media-wall";

export interface SettingsProps {
  videoLibraryPath: string;
  activeProject?: ProjectInfo | null;
  libraryConfig: LibraryConfig;
  onUpdateLibraryConfig(newConfig: LibraryConfig): void;
  onProjectRenamed?: (newProject: ProjectInfo) => void;
  onSelectProject?: (project: ProjectInfo) => void;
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

