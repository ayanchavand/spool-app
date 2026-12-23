import React, { FormEvent, useState, useMemo } from "react";
import {
  Sliders,
  Plus,
  Edit,
  X,
  Folder,
  Film,
  FolderTree,
  CheckSquare,
  Layers,
  Sparkles,
  Check,
  AlertCircle,
  RefreshCw,
  RotateCcw,
  Loader2,
  User,
  Trees,
  Sword,
  Camera,
  Box,
  Shield,
  Flame,
  Tag,
  Power,
  Trash2,
  ChevronDown,
  ChevronRight,
  Package,
} from "lucide-react";
import { Button, Input, Badge, Dialog, useToast } from "../../../components/ui";
import { ApiError, putLibraryConfig, rebuildSidecars, scanMedia } from "../../../lib/api";
import { useLibraryConfig } from "../../../lib/queries";
import { PRESET_GROUP_PACKS, PRESET_SCHEMAS } from "../constants";
import { FieldCategoryRow } from "./FieldCategoryRow";
import type { LibraryConfig, LibraryConfigField, AttributeGroup } from "@reference-vault/shared";
import type { PresetGroupPack, PresetSchema } from "../types";

interface CategoriesSettingsTabProps {
  videoLibraryPath: string;
  libraryConfig: LibraryConfig;
  onUpdateLibraryConfig: (newConfig: LibraryConfig) => void;
}

const ICON_MAP: Record<string, React.ComponentType<{ className?: string; size?: number }>> = {
  User: User,
  Trees: Trees,
  Sword: Sword,
  Camera: Camera,
  Box: Box,
  Shield: Shield,
  Flame: Flame,
  Tag: Tag,
  FolderTree: FolderTree,
  Sliders: Sliders,
  Sparkles: Sparkles,
};

function getGroupIcon(iconName?: string) {
  if (iconName && ICON_MAP[iconName]) {
    return ICON_MAP[iconName];
  }
  return Package;
}

export function CategoriesSettingsTab({
  videoLibraryPath,
  libraryConfig,
  onUpdateLibraryConfig,
}: CategoriesSettingsTabProps) {
  const { showToast } = useToast();

  // Saving replaces the whole stored config, so never allow it until the real
  // config has loaded; otherwise a failed load would overwrite it with one entry.
  const configQuery = useLibraryConfig(videoLibraryPath || null);
  const configReady = !videoLibraryPath || configQuery.isSuccess;

  // Field Edit State
  const [editingField, setEditingField] = useState<LibraryConfigField | null>(null);
  const [editingOriginalName, setEditingOriginalName] = useState<string | null>(null);
  const [newValueInput, setNewValueInput] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [isSavingField, setIsSavingField] = useState(false);
  const [isSeedingPresets, setIsSeedingPresets] = useState(false);

  // Group Management State
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<AttributeGroup | null>(null);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [isSavingGroup, setIsSavingGroup] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Sidecar / Tag Rebuild state
  const [isRebuildingSidecars, setIsRebuildingSidecars] = useState(false);
  const [isRebuildConfirmOpen, setIsRebuildConfirmOpen] = useState(false);
  const [rebuildResultSummary, setRebuildResultSummary] = useState<string | null>(null);

  const groups = useMemo(() => libraryConfig.groups || [], [libraryConfig.groups]);

  const toggleGroupCollapse = (groupId: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  const handleStartAdd = (prefillGroupId?: string): void => {
    setEditingOriginalName(null);
    setEditingField({
      name: "",
      type: "folder",
      isMulti: true,
      values: [],
      leafOnly: true,
      group: prefillGroupId || "",
    });
    setNewValueInput("");
    setFieldError(null);
  };

  const handleStartEdit = (field: LibraryConfigField): void => {
    setEditingOriginalName(field.name);
    setEditingField({ ...field, values: [...field.values] });
    setNewValueInput("");
    setFieldError(null);
  };

  const handleAddValue = (): void => {
    if (!newValueInput.trim()) return;
    const val = newValueInput.trim();
    if (editingField!.values.includes(val)) {
      setFieldError("Value already exists in this category.");
      return;
    }
    setEditingField({
      ...editingField!,
      values: [...editingField!.values, val],
    });
    setNewValueInput("");
    setFieldError(null);
  };

  const handleRemoveValue = (val: string): void => {
    setEditingField({
      ...editingField!,
      values: editingField!.values.filter((v) => v !== val),
    });
  };

  const handleSaveField = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!editingField || !configReady) return;
    const name = editingField.name.trim();
    if (!name) {
      setFieldError("Field category name is required.");
      return;
    }
    if (editingField.values.length === 0) {
      setFieldError("Please add at least one predefined value.");
      return;
    }

    const otherFields = libraryConfig.fields.filter((f) => f.name !== editingOriginalName);
    if (otherFields.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
      setFieldError("A category with this name already exists.");
      return;
    }

    setIsSavingField(true);
    setFieldError(null);

    const newField: LibraryConfigField = {
      ...editingField,
      name,
      group: editingField.group?.trim() || undefined,
    };

    let updatedFields: LibraryConfigField[] = [];
    if (editingOriginalName === null) {
      updatedFields = [...libraryConfig.fields, newField];
    } else {
      updatedFields = libraryConfig.fields.map((f) =>
        f.name === editingOriginalName ? newField : f
      );
    }

    const updatedConfig: LibraryConfig = {
      ...libraryConfig,
      fields: updatedFields,
    };

    try {
      const res = await putLibraryConfig({ rootPath: videoLibraryPath, config: updatedConfig });
      onUpdateLibraryConfig(res.config);
      setEditingField(null);
      setEditingOriginalName(null);
      showToast({
        type: "success",
        title: editingOriginalName ? "Category Updated" : "Category Created",
        message: `Successfully saved category "${name}".`,
      });
    } catch (cause) {
      const msg = cause instanceof ApiError ? cause.message : "Failed to save field configuration.";
      setFieldError(msg);
      showToast({
        type: "error",
        title: "Save Failed",
        message: msg,
      });
    } finally {
      setIsSavingField(false);
    }
  };

  const handleDeleteField = async (fieldName: string): Promise<void> => {
    if (!configReady) return;
    if (
      !window.confirm(
        `Are you sure you want to delete the category "${fieldName}"? This will hide it from the tag and detail editors, but values already stored in files will remain intact.`
      )
    ) {
      return;
    }

    setIsSavingField(true);
    setFieldError(null);

    const updatedFields = libraryConfig.fields.filter((f) => f.name !== fieldName);
    const updatedConfig: LibraryConfig = {
      ...libraryConfig,
      fields: updatedFields,
    };

    try {
      const res = await putLibraryConfig({ rootPath: videoLibraryPath, config: updatedConfig });
      onUpdateLibraryConfig(res.config);
      showToast({
        type: "info",
        title: "Category Deleted",
        message: `Removed category "${fieldName}".`,
      });
    } catch (cause) {
      const msg = cause instanceof ApiError ? cause.message : "Failed to delete field category.";
      setFieldError(msg);
      showToast({
        type: "error",
        title: "Delete Failed",
        message: msg,
      });
    } finally {
      setIsSavingField(false);
    }
  };

  // ── Group Management Handlers ──────────────────────────────────────────────
  const handleOpenNewGroup = () => {
    setEditingGroup({
      id: `grp_${Date.now()}`,
      name: "",
      description: "",
      targetType: "folder",
      icon: "User",
      enabled: true,
    });
    setGroupError(null);
    setIsGroupModalOpen(true);
  };

  const handleOpenEditGroup = (group: AttributeGroup) => {
    setEditingGroup({ ...group });
    setGroupError(null);
    setIsGroupModalOpen(true);
  };

  const handleToggleGroupEnabled = async (group: AttributeGroup) => {
    if (!videoLibraryPath || !configReady) return;
    const currentEnabled = group.enabled !== false;
    const nextEnabled = !currentEnabled;

    const updatedGroups = (libraryConfig.groups || []).map((g) =>
      g.id === group.id ? { ...g, enabled: nextEnabled } : g
    );

    const updatedConfig: LibraryConfig = {
      ...libraryConfig,
      groups: updatedGroups,
    };

    try {
      const res = await putLibraryConfig({ rootPath: videoLibraryPath, config: updatedConfig });
      onUpdateLibraryConfig(res.config);
      showToast({
        type: nextEnabled ? "success" : "info",
        title: nextEnabled ? "Group Activated" : "Group Disabled",
        message: `Attribute group "${group.name}" is now ${nextEnabled ? "active" : "disabled"}.`,
      });
    } catch (cause) {
      showToast({
        type: "error",
        title: "Failed to Update Group",
        message: cause instanceof ApiError ? cause.message : "Could not toggle group status.",
      });
    }
  };

  const handleDeleteGroup = async (group: AttributeGroup) => {
    if (!configReady) return;
    if (
      !window.confirm(
        `Are you sure you want to delete the Attribute Group "${group.name}"? Categories in this group will become ungrouped.`
      )
    ) {
      return;
    }

    const updatedGroups = (libraryConfig.groups || []).filter((g) => g.id !== group.id);
    const updatedFields = libraryConfig.fields.map((f) =>
      f.group === group.id || f.group === group.name ? { ...f, group: undefined } : f
    );

    const updatedConfig: LibraryConfig = {
      ...libraryConfig,
      groups: updatedGroups,
      fields: updatedFields,
    };

    try {
      const res = await putLibraryConfig({ rootPath: videoLibraryPath, config: updatedConfig });
      onUpdateLibraryConfig(res.config);
      showToast({
        type: "info",
        title: "Group Deleted",
        message: `Deleted group "${group.name}". Associated categories are now ungrouped.`,
      });
    } catch (cause) {
      showToast({
        type: "error",
        title: "Failed to Delete Group",
        message: cause instanceof ApiError ? cause.message : "Could not delete group.",
      });
    }
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup || !videoLibraryPath || !configReady) return;

    const name = editingGroup.name.trim();
    if (!name) {
      setGroupError("Group name is required.");
      return;
    }

    setIsSavingGroup(true);
    setGroupError(null);

    const id = editingGroup.id || name.toLowerCase().replace(/[^a-z0-9]/g, "_");
    const newGroup: AttributeGroup = {
      ...editingGroup,
      id,
      name,
    };

    const currentGroups = libraryConfig.groups || [];
    const exists = currentGroups.some((g) => g.id === newGroup.id);
    const updatedGroups = exists
      ? currentGroups.map((g) => (g.id === newGroup.id ? newGroup : g))
      : [...currentGroups, newGroup];

    const updatedConfig: LibraryConfig = {
      ...libraryConfig,
      groups: updatedGroups,
    };

    try {
      const res = await putLibraryConfig({ rootPath: videoLibraryPath, config: updatedConfig });
      onUpdateLibraryConfig(res.config);
      setIsGroupModalOpen(false);
      setEditingGroup(null);
      showToast({
        type: "success",
        title: exists ? "Group Updated" : "Group Created",
        message: `Attribute group "${name}" saved successfully.`,
      });
    } catch (cause) {
      const msg = cause instanceof ApiError ? cause.message : "Failed to save group.";
      setGroupError(msg);
    } finally {
      setIsSavingGroup(false);
    }
  };

  // ── Preset Pack Quick Seeder ───────────────────────────────────────────────
  const handleAddPresetPack = async (pack: PresetGroupPack): Promise<void> => {
    if (!videoLibraryPath || !configReady) return;
    setIsSeedingPresets(true);

    try {
      const currentGroups = libraryConfig.groups || [];
      const currentFields = libraryConfig.fields || [];

      // 1. Ensure group exists
      let updatedGroups = [...currentGroups];
      if (!currentGroups.some((g) => g.id === pack.group.id || g.name.toLowerCase() === pack.group.name.toLowerCase())) {
        updatedGroups.push(pack.group);
      }

      // 2. Add non-duplicate fields from pack
      let addedFieldsCount = 0;
      let updatedFields = [...currentFields];

      for (const field of pack.fields) {
        if (!currentFields.some((f) => f.name.toLowerCase() === field.name.toLowerCase())) {
          updatedFields.push({
            name: field.name,
            type: field.type,
            isMulti: field.isMulti,
            values: field.values,
            leafOnly: field.leafOnly,
            group: pack.group.id,
            enabled: true,
          });
          addedFieldsCount++;
        }
      }

      const updatedConfig: LibraryConfig = {
        ...libraryConfig,
        groups: updatedGroups,
        fields: updatedFields,
      };

      const res = await putLibraryConfig({ rootPath: videoLibraryPath, config: updatedConfig });
      onUpdateLibraryConfig(res.config);

      showToast({
        type: "success",
        title: `Installed ${pack.name} Pack`,
        message: `Added attribute group "${pack.name}" and ${addedFieldsCount} attribute categories.`,
      });
    } catch (cause) {
      showToast({
        type: "error",
        title: "Failed to Install Preset Pack",
        message: cause instanceof ApiError ? cause.message : "Could not install preset pack.",
      });
    } finally {
      setIsSeedingPresets(false);
    }
  };

  const handleRebuildSidecars = async (): Promise<void> => {
    if (!videoLibraryPath) return;
    setIsRebuildingSidecars(true);
    setRebuildResultSummary(null);
    try {
      const res = await rebuildSidecars({ rootPath: videoLibraryPath });
      const sec = (res.elapsedMs / 1000).toFixed(2);
      const msg = `Refreshed tags for ${res.repopulatedCount} items in ${sec}s.`;
      setRebuildResultSummary(msg);
      setIsRebuildConfirmOpen(false);
      showToast({
        type: "success",
        title: "Tags & Categories Refreshed",
        message: msg,
      });
      await scanMedia(videoLibraryPath, { force: true });
      window.dispatchEvent(new CustomEvent("rv-media-sorted"));
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Refresh Tags Failed",
        message: err?.message || "Failed to refresh tags.",
      });
    } finally {
      setIsRebuildingSidecars(false);
    }
  };

  // Group fields by group ID
  const groupedFields = useMemo(() => {
    const map: Record<string, LibraryConfigField[]> = {};
    const ungrouped: LibraryConfigField[] = [];

    libraryConfig.fields.forEach((field) => {
      if (field.group) {
        // Match by ID or Name
        const matchingGroup = groups.find(
          (g) => g.id === field.group || g.name.toLowerCase() === field.group?.toLowerCase()
        );
        const groupKey = matchingGroup ? matchingGroup.id : field.group;
        if (!map[groupKey]) {
          map[groupKey] = [];
        }
        map[groupKey].push(field);
      } else {
        ungrouped.push(field);
      }
    });

    return { map, ungrouped };
  }, [libraryConfig.fields, groups]);

  return (
    <div className="space-y-4">
      {videoLibraryPath && configQuery.isError && (
        <div className="flex items-center justify-between gap-2 rounded-none bg-red-500/10 p-2.5 text-xs font-mono text-red-300 border border-red-500/30">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
            Could not load this library&apos;s categories. Editing is disabled so nothing gets overwritten.
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void configQuery.refetch()}
            className="rounded-none h-7 px-2.5 text-xs font-mono cursor-pointer"
          >
            Retry
          </Button>
        </div>
      )}

      {videoLibraryPath && !editingField && (
        <div className="flex items-center justify-between gap-2 border border-[var(--border-default)] bg-[var(--surface-1)] p-3">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Custom Tag Groups & Fields
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleOpenNewGroup}
              disabled={!configReady}
              className="rounded-none h-7 px-2.5 text-xs font-mono cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 mr-1 text-emerald-400" />
              Add Group
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={() => handleStartAdd()}
              disabled={!configReady}
              className="rounded-none h-7 px-2.5 text-xs font-mono cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Add Category
            </Button>
          </div>
        </div>
      )}

      {!videoLibraryPath ? (
        <div className="py-8 text-center space-y-2 border border-dashed border-[var(--border-default)] rounded-none bg-[var(--surface-2)]">
          <AlertCircle className="h-6 w-6 text-[var(--accent)] opacity-60 mx-auto" />
          <p className="text-xs font-mono text-[var(--text-tertiary)]">
            Please select an active project to manage categories and tags.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Preset Group Packs Quick-Start Banner */}
          {!editingField && (
            <div className="rounded-none border border-[var(--border-default)] bg-[var(--surface-2)] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span className="text-xs font-bold text-[var(--text-primary)]">Starter Tag Packs</span>
                </div>
                <span className="text-[9px] font-mono text-[var(--accent)] font-bold uppercase">Quick Setup</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {PRESET_GROUP_PACKS.map((pack) => {
                  const Icon = getGroupIcon(pack.icon);
                  const isInstalled = groups.some(
                    (g) => g.id === pack.id || g.name.toLowerCase() === pack.name.toLowerCase()
                  );
                  return (
                    <div
                      key={pack.id}
                      className="p-3 rounded-none border border-[var(--border-default)] bg-[var(--surface-3)] flex flex-col justify-between gap-2 transition-colors hover:border-[var(--accent)]"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1.5">
                            <Icon className="h-3.5 w-3.5 text-[var(--accent)]" />
                            <span className="text-xs font-bold text-[var(--text-primary)]">{pack.name}</span>
                          </div>
                          {isInstalled && (
                            <span className="text-[9px] font-mono px-1 py-0.2 rounded-none bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                              Installed
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-[var(--text-tertiary)] line-clamp-2">{pack.description}</p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
                        <span className="text-[9px] font-mono text-[var(--text-ghost)]">
                          {pack.fields.length} categories
                        </span>

                        <Button
                          size="sm"
                          variant={isInstalled ? "ghost" : "secondary"}
                          onClick={() => handleAddPresetPack(pack)}
                          disabled={isSeedingPresets || !configReady}
                          className={`text-[10px] font-mono py-0.5 h-6 rounded-none cursor-pointer ${isInstalled ? "text-[var(--text-secondary)] hover:text-[var(--text-primary)]" : "text-[var(--accent)] border-[var(--accent-border)]"}`}
                        >
                          {isInstalled ? "Re-sync" : "+ Install"}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* If completely empty */}
          {libraryConfig.fields.length === 0 && groups.length === 0 && !editingField ? (
            <div className="py-10 text-center text-xs font-mono text-[var(--text-tertiary)] border border-dashed border-[var(--border-default)] bg-[var(--surface-2)] rounded-none space-y-3">
              <Sliders className="h-8 w-8 text-[var(--text-ghost)] mx-auto" />
              <p>No custom tags or category groups defined yet for this project.</p>
              <div className="flex items-center justify-center gap-2">
                <Button variant="secondary" size="sm" onClick={handleOpenNewGroup} className="rounded-none h-7 text-xs font-mono">
                  <Plus className="h-3 w-3 mr-1 text-emerald-400" />
                  Create Tag Group
                </Button>
                <Button variant="primary" size="sm" onClick={() => handleStartAdd()} className="rounded-none h-7 text-xs font-mono">
                  <Plus className="h-3 w-3 mr-1" />
                  Create Tag Category
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Category Groups View */}
              {!editingField && (
                <div className="space-y-3">
                  {/* Defined Groups List */}
                  {groups.map((group) => {
                    const Icon = getGroupIcon(group.icon);
                    const fieldsInGroup = groupedFields.map[group.id] || [];
                    const isEnabled = group.enabled !== false;
                    const isCollapsed = !!collapsedGroups[group.id];

                    return (
                      <div
                        key={group.id}
                        className={`rounded-none border transition-colors overflow-hidden ${
                          isEnabled
                            ? "border-[var(--border-default)] bg-[var(--surface-2)]"
                            : "border-[var(--border-subtle)] bg-[var(--surface-1)] opacity-75"
                        }`}
                      >
                        {/* Group Header Bar */}
                        <div className="p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--surface-3)]/50">
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => toggleGroupCollapse(group.id)}
                              className="p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                              title={isCollapsed ? "Expand group" : "Collapse group"}
                            >
                              {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                            </button>

                            <div className="p-1.5 rounded-none bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                              <Icon size={15} />
                            </div>

                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="font-bold text-xs text-[var(--text-primary)] truncate">{group.name}</h4>
                                <span className="text-[9px] font-mono px-1 py-0.2 rounded-none bg-[var(--surface-3)] text-[var(--text-tertiary)] border border-[var(--border-subtle)]">
                                  {group.targetType || "folder"}
                                </span>
                                <span className="text-[10px] font-mono text-[var(--text-ghost)]">
                                  ({fieldsInGroup.length} categor{fieldsInGroup.length === 1 ? "y" : "ies"})
                                </span>
                              </div>
                              {group.description && (
                                <p className="text-[11px] text-[var(--text-tertiary)] truncate max-w-xl">{group.description}</p>
                              )}
                            </div>
                          </div>

                          {/* Group Actions & Enable/Disable Toggle */}
                          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                            <button
                              type="button"
                              onClick={() => handleToggleGroupEnabled(group)}
                              className={`flex items-center gap-1 px-2 py-0.5 rounded-none text-xs font-mono border transition-colors cursor-pointer ${
                                isEnabled
                                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300 font-bold"
                                  : "bg-[var(--surface-3)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              }`}
                              title={isEnabled ? "Click to disable tag group" : "Click to activate tag group"}
                            >
                              <Power size={11} className={isEnabled ? "text-emerald-400" : "text-[var(--text-ghost)]"} />
                              <span>{isEnabled ? "Active" : "Disabled"}</span>
                            </button>

                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleStartAdd(group.id)}
                              className="text-xs font-mono text-emerald-300 hover:text-emerald-200 hover:bg-emerald-500/10 h-7 rounded-none cursor-pointer"
                              title={`Add new category to ${group.name}`}
                            >
                              <Plus size={12} className="mr-1" />
                              Add Category
                            </Button>

                            <button
                              type="button"
                              onClick={() => handleOpenEditGroup(group)}
                              className="p-1 rounded-none text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
                              title="Edit group details"
                            >
                              <Edit size={13} />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteGroup(group)}
                              className="p-1 rounded-none text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors cursor-pointer"
                              title="Delete tag group"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        {/* Group Children (Categories) */}
                        {!isCollapsed && (
                          <div className="p-3 space-y-2.5">
                            {fieldsInGroup.length === 0 ? (
                              <div className="py-4 text-center text-xs font-mono text-[var(--text-ghost)] border border-dashed border-[var(--border-default)] rounded-none">
                                No categories in this group yet. Click &quot;Add Category&quot; to add tags here.
                              </div>
                            ) : (
                              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                                {fieldsInGroup.map((field) => (
                                  <FieldCategoryRow
                                    key={field.name}
                                    field={field}
                                    onEdit={handleStartEdit}
                                    onDelete={handleDeleteField}
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Ungrouped Categories Section */}
                  {groupedFields.ungrouped.length > 0 && (
                    <div className="rounded-none border border-[var(--border-default)] bg-[var(--surface-2)] p-3 space-y-2.5">
                      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                        <div className="flex items-center gap-1.5">
                          <Tag size={14} className="text-[var(--accent)]" />
                          <h4 className="font-bold text-xs text-[var(--text-primary)]">General & Standalone Tags</h4>
                          <span className="text-xs font-mono text-[var(--text-ghost)]">
                            ({groupedFields.ungrouped.length})
                          </span>
                        </div>

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleStartAdd()}
                          className="text-xs font-mono text-[var(--accent)] hover:text-[var(--accent-hover)] h-6 rounded-none cursor-pointer"
                        >
                          <Plus size={12} className="mr-1" />
                          Add Category
                        </Button>
                      </div>

                      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 pt-0.5">
                        {groupedFields.ungrouped.map((field) => (
                          <FieldCategoryRow
                            key={field.name}
                            field={field}
                            onEdit={handleStartEdit}
                            onDelete={handleDeleteField}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Field Add / Edit Form */}
              {editingField && (
                <form
                  onSubmit={handleSaveField}
                  className="rounded-none border border-[var(--accent-border)] bg-[var(--surface-2)] p-4 sm:p-5 space-y-4"
                >
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
                    <h4 className="font-mono text-xs uppercase tracking-wider text-[var(--accent)] font-bold flex items-center gap-1.5">
                      <Edit className="h-3.5 w-3.5" />
                      {editingOriginalName
                        ? `Editing Tag Category: "${editingOriginalName}"`
                        : "Create New Tag Category"}
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingField(null);
                        setEditingOriginalName(null);
                      }}
                      className="text-[var(--text-ghost)] hover:text-[var(--text-primary)] transition cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-4">
                    {/* Name Input & Group Selection Row */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
                          Category Name
                        </label>
                        <Input
                          value={editingField.name}
                          onChange={(e) => setEditingField({ ...editingField, name: e.target.value })}
                          placeholder="e.g. Pose Type, Lighting, Anatomy, Camera Motion"
                          disabled={isSavingField}
                          className="bg-[var(--surface-1)] border-[var(--border-default)] focus:border-[var(--accent)] rounded-none h-8 text-xs font-mono"
                        />
                      </div>

                      {/* Group Assignment */}
                      <div className="space-y-1">
                        <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
                          Assign to Tag Group (Optional)
                        </label>
                        <select
                          value={editingField.group || ""}
                          onChange={(e) => setEditingField({ ...editingField, group: e.target.value })}
                          disabled={isSavingField}
                          className="rv-input w-full text-xs font-mono bg-[var(--surface-1)] border-[var(--border-default)] focus:border-[var(--accent)] rounded-none h-8"
                        >
                          <option value="">None (Standalone / Ungrouped)</option>
                          {groups.map((g) => (
                            <option key={g.id} value={g.id} className="bg-[var(--surface-3)] text-white">
                              📦 {g.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      {/* Level Selection */}
                      <div className="space-y-1.5">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-semibold block">
                          Apply Category To
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          {[
                            { value: "folder" as const, label: "Folders", icon: FolderTree },
                            { value: "video" as const, label: "Videos", icon: Folder },
                            { value: "clip" as const, label: "Clips", icon: Film },
                          ].map((opt) => {
                            const Icon = opt.icon;
                            const isSelected = editingField.type === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={isSavingField}
                                onClick={() =>
                                  setEditingField({
                                    ...editingField,
                                    type: opt.value,
                                    leafOnly: opt.value === "folder" ? (editingField.leafOnly ?? true) : undefined,
                                  })
                                }
                                className={`flex flex-col items-center justify-center gap-1 rounded-none p-2 text-xs font-mono border transition-colors cursor-pointer ${
                                  isSelected
                                    ? opt.value === "folder"
                                      ? "border-emerald-400 bg-emerald-400/15 text-emerald-300 font-bold"
                                      : opt.value === "video"
                                      ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent)] font-bold"
                                      : "border-cyan-400 bg-cyan-400/15 text-cyan-300 font-bold"
                                    : "border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)]"
                                }`}
                              >
                                <Icon className="h-3.5 w-3.5" />
                                <span className="text-[10px]">{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Selection Mode Selection */}
                      <div className="space-y-1.5">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)] font-semibold block">
                          Selection Mode
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {[
                            { value: false, label: "Single-select", icon: CheckSquare },
                            { value: true, label: "Multi-select", icon: Layers },
                          ].map((opt) => {
                            const Icon = opt.icon;
                            const isSelected = editingField.isMulti === opt.value;
                            return (
                              <button
                                key={String(opt.value)}
                                type="button"
                                disabled={isSavingField}
                                onClick={() => setEditingField({ ...editingField, isMulti: opt.value })}
                                className={`flex items-center justify-center gap-1.5 rounded-none p-2 text-xs font-mono border transition-colors cursor-pointer ${
                                  isSelected
                                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)] font-bold"
                                    : "border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)]"
                                }`}
                              >
                                <Icon className="h-3.5 w-3.5" />
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Folder Target Scope (Only when type === "folder") */}
                    {editingField.type === "folder" && (
                      <div className="space-y-1.5 p-2.5 rounded-none border border-emerald-500/20 bg-emerald-500/[0.03]">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-emerald-300 font-semibold block">
                          Folder Target Rule
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={isSavingField}
                            onClick={() => setEditingField({ ...editingField, leafOnly: true })}
                            className={`flex flex-col text-left p-2.5 rounded-none border transition-colors cursor-pointer ${
                              editingField.leafOnly !== false
                                ? "border-emerald-400 bg-emerald-400/20 text-emerald-200 font-semibold"
                                : "border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)]"
                            }`}
                          >
                            <div className="flex items-center justify-between font-bold text-xs">
                              <span>🌿 Media Folders Only (Recommended)</span>
                              {editingField.leafOnly !== false && <Check className="h-3 w-3 text-emerald-400" />}
                            </div>
                            <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">
                              Only applies to folders that directly contain images or videos.
                            </p>
                          </button>

                          <button
                            type="button"
                            disabled={isSavingField}
                            onClick={() => setEditingField({ ...editingField, leafOnly: false })}
                            className={`flex flex-col text-left p-2.5 rounded-none border transition-colors cursor-pointer ${
                              editingField.leafOnly === false
                                ? "border-cyan-400 bg-cyan-400/20 text-cyan-200 font-semibold"
                                : "border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)]"
                            }`}
                          >
                            <div className="flex items-center justify-between font-bold text-xs">
                              <span>📁 All Folders & Subfolders</span>
                              {editingField.leafOnly === false && <Check className="h-3 w-3 text-cyan-400" />}
                            </div>
                            <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">
                              Applies to any folder in your library, including parents.
                            </p>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Predefined Values Tag Builder */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
                          Tag Options (At least one required)
                        </span>
                        <span className="text-[10px] font-mono text-[var(--text-ghost)]">
                          Press <kbd className="px-1 py-0.2 rounded-none bg-[var(--surface-3)] border border-[var(--border-default)] text-[var(--text-primary)]">Enter ↵</kbd>
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <Input
                          value={newValueInput}
                          onChange={(e) => setNewValueInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddValue();
                            }
                          }}
                          placeholder="Type an option name (e.g. Golden Hour) and press Enter"
                          disabled={isSavingField}
                          className="flex-1 font-mono text-xs bg-[var(--surface-1)] border-[var(--border-default)] rounded-none h-8"
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={handleAddValue}
                          disabled={isSavingField || newValueInput.trim().length === 0}
                          className="cursor-pointer rounded-none h-8 text-xs font-mono"
                        >
                          Add Option
                        </Button>
                      </div>

                      {/* Display value chips */}
                      <div className="flex flex-wrap gap-1.5 min-h-[3rem] p-2.5 rounded-none bg-[var(--surface-1)] border border-[var(--border-default)] items-center">
                        {editingField.values.length === 0 ? (
                          <span className="text-xs font-mono text-[var(--text-ghost)] italic">No tag options added yet.</span>
                        ) : (
                          editingField.values.map((val) => (
                            <span
                              key={val}
                              className="font-mono text-xs py-0.5 px-2 flex items-center gap-1.5 bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent-border)] font-bold rounded-none"
                            >
                              <span>{val}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveValue(val)}
                                disabled={isSavingField}
                                className="hover:text-red-400 transition cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {fieldError && (
                    <div className="flex items-center gap-2 rounded-none bg-red-500/10 p-2.5 text-xs font-mono text-red-300 border border-red-500/30">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
                      <span>{fieldError}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2.5 border-t border-[var(--border-subtle)] pt-3">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={isSavingField}
                      className="cursor-pointer rounded-none h-8 text-xs font-mono"
                    >
                      {isSavingField ? (
                        <>
                          <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                          Saving Category...
                        </>
                      ) : (
                        "Save Category"
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setEditingField(null);
                        setEditingOriginalName(null);
                      }}
                      disabled={isSavingField}
                      className="cursor-pointer rounded-none h-8 text-xs font-mono"
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </>
          )}

          {/* Reset & Refresh Tags Card */}
          <div className="rounded-none border border-[var(--border-default)] bg-[var(--surface-1)] p-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Clean & Refresh Library Tags
                </p>
                <p className="text-xs text-[var(--text-tertiary)]">
                  Cleans up unused tag caches and syncs tags with your current folder hierarchy.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!videoLibraryPath || isRebuildingSidecars}
                onClick={() => setIsRebuildConfirmOpen(true)}
                className="shrink-0 cursor-pointer rounded-none h-7 px-3 text-xs font-mono"
              >
                {isRebuildingSidecars ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin text-[var(--accent)]" />
                    Refreshing...
                  </>
                ) : (
                  "Refresh Tags"
                )}
              </Button>
            </div>

            {/* Rebuild confirmation dialog */}
            {isRebuildConfirmOpen && (
              <Dialog
                open={isRebuildConfirmOpen}
                onClose={() => setIsRebuildConfirmOpen(false)}
                title="Clean and refresh library tags?"
                maxWidth="480px"
                footer={
                  <div className="flex items-center justify-end gap-2 w-full">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setIsRebuildConfirmOpen(false)}
                      disabled={isRebuildingSidecars}
                      className="cursor-pointer rounded-none h-7 text-xs font-mono"
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleRebuildSidecars}
                      disabled={isRebuildingSidecars}
                      className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] font-bold flex items-center gap-1.5 cursor-pointer rounded-none h-7 text-xs font-mono"
                    >
                      {isRebuildingSidecars ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                      <span>Confirm & Refresh</span>
                    </Button>
                  </div>
                }
              >
                <div className="space-y-2 text-xs text-[var(--text-secondary)]">
                  <p>
                    This replaces outdated folder tags with tags from your current folder structure and rebuilds the tag cache.
                  </p>
                  <p className="text-xs text-[var(--accent)] font-medium font-mono">
                    Your media files, custom tags, ratings, notes and import sources are kept. A copy of every changed sidecar is saved in .vault/sidecar-backups.
                  </p>
                </div>
              </Dialog>
            )}

            {/* Result Summary */}
            {rebuildResultSummary && (
              <div className="rounded-none border border-[var(--accent-border)] bg-[var(--accent-subtle)] p-3 text-xs text-[var(--accent)] flex items-start gap-2 animate-[rv-fade-in_0.15s_ease-out]">
                <Check className="w-3.5 h-3.5 shrink-0 text-[var(--accent)] mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[var(--text-primary)]">Tags & Categories Refreshed</p>
                  <p className="text-[var(--accent)] font-mono text-[11px] leading-relaxed">{rebuildResultSummary}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Create / Edit Group Dialog ────────────────────────────────────────── */}
      {isGroupModalOpen && editingGroup && (
        <Dialog
          open={isGroupModalOpen}
          onClose={() => setIsGroupModalOpen(false)}
          title={editingGroup.name ? `Edit Tag Group: ${editingGroup.name}` : "Create Tag Group"}
          maxWidth="520px"
        >
          <form onSubmit={handleSaveGroup} className="space-y-3.5">
            <div className="space-y-1">
              <label className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
                Group Name
              </label>
              <Input
                value={editingGroup.name}
                onChange={(e) => setEditingGroup({ ...editingGroup, name: e.target.value })}
                placeholder="e.g. Character & Model, Environment & World, Props & Gear"
                disabled={isSavingGroup}
                className="bg-[var(--surface-1)] border-[var(--border-default)] focus:border-emerald-400 rounded-none h-8 text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
                Description (Optional)
              </label>
              <Input
                value={editingGroup.description || ""}
                onChange={(e) => setEditingGroup({ ...editingGroup, description: e.target.value })}
                placeholder="e.g. Anatomy, clothing, and poses for model references"
                disabled={isSavingGroup}
                className="bg-[var(--surface-1)] border-[var(--border-default)] rounded-none h-8 text-xs font-mono"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {/* Target Scope */}
              <div className="space-y-1">
                <label className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
                  Applies To
                </label>
                <select
                  value={editingGroup.targetType || "folder"}
                  onChange={(e) => setEditingGroup({ ...editingGroup, targetType: e.target.value as any })}
                  disabled={isSavingGroup}
                  className="rv-input w-full text-xs font-mono bg-[var(--surface-1)] border-[var(--border-default)] rounded-none h-8"
                >
                  <option value="folder">📁 Folders (Reference Sets)</option>
                  <option value="video">🗂️ Videos</option>
                  <option value="clip">🎬 Video Clips</option>
                  <option value="all">🌐 Everything (All Media)</option>
                </select>
              </div>

              {/* Icon Selector */}
              <div className="space-y-1">
                <label className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
                  Group Icon
                </label>
                <select
                  value={editingGroup.icon || "User"}
                  onChange={(e) => setEditingGroup({ ...editingGroup, icon: e.target.value })}
                  disabled={isSavingGroup}
                  className="rv-input w-full text-xs font-mono bg-[var(--surface-1)] border-[var(--border-default)] rounded-none h-8"
                >
                  <option value="User">👤 Character & Figures</option>
                  <option value="Trees">🌲 Environments & Nature</option>
                  <option value="Sword">⚔️ Weapons & Props</option>
                  <option value="Camera">🎥 Camera & Lighting</option>
                  <option value="Sparkles">✨ Magic & Visual FX</option>
                  <option value="Box">📦 Objects & Assets</option>
                  <option value="Shield">🛡️ Armor & Costumes</option>
                  <option value="Flame">🔥 Elements & FX</option>
                  <option value="Tag">🏷️ General Tags</option>
                </select>
              </div>
            </div>

            {groupError && (
              <div className="flex items-center gap-2 rounded-none bg-red-500/10 p-2.5 text-xs font-mono text-red-300 border border-red-500/30">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
                <span>{groupError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2.5 border-t border-[var(--border-subtle)]">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsGroupModalOpen(false)}
                disabled={isSavingGroup}
                className="cursor-pointer rounded-none h-7 text-xs font-mono"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={isSavingGroup}
                className="bg-emerald-500 hover:bg-emerald-400 text-black font-bold cursor-pointer rounded-none h-7 text-xs font-mono"
              >
                {isSavingGroup ? "Saving..." : "Save Group"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
