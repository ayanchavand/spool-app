import React, { FormEvent, useState } from "react";
import {
  Sliders,
  Plus,
  Edit,
  X,
  Folder,
  Film,
  CheckSquare,
  Layers,
  Sparkles,
  Check,
  AlertCircle,
  RefreshCw,
  RotateCcw,
  Loader2,
} from "lucide-react";
import { Button, Input, Badge, Dialog, useToast } from "../../../components/ui";
import { ApiError, putLibraryConfig, rebuildSidecars, scanMedia } from "../../../lib/api";
import { PRESET_SCHEMAS } from "../constants";
import { FieldCategoryRow } from "./FieldCategoryRow";
import type { LibraryConfig, LibraryConfigField } from "@reference-vault/shared";
import type { PresetSchema } from "../types";

interface CategoriesSettingsTabProps {
  videoLibraryPath: string;
  libraryConfig: LibraryConfig;
  onUpdateLibraryConfig: (newConfig: LibraryConfig) => void;
}

export function CategoriesSettingsTab({
  videoLibraryPath,
  libraryConfig,
  onUpdateLibraryConfig,
}: CategoriesSettingsTabProps) {
  const { showToast } = useToast();

  const [editingField, setEditingField] = useState<LibraryConfigField | null>(null);
  const [editingOriginalName, setEditingOriginalName] = useState<string | null>(null);
  const [newValueInput, setNewValueInput] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [isSavingField, setIsSavingField] = useState(false);
  const [isSeedingPresets, setIsSeedingPresets] = useState(false);

  // Sidecar / Tag Rebuild state
  const [isRebuildingSidecars, setIsRebuildingSidecars] = useState(false);
  const [isRebuildConfirmOpen, setIsRebuildConfirmOpen] = useState(false);
  const [rebuildResultSummary, setRebuildResultSummary] = useState<string | null>(null);

  const videoCategoriesCount = libraryConfig.fields.filter((f) => f.type === "video").length;
  const clipCategoriesCount = libraryConfig.fields.filter((f) => f.type === "clip").length;

  const handleStartAdd = (): void => {
    setEditingOriginalName(null);
    setEditingField({ name: "", type: "video", isMulti: false, values: [] });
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
    if (!editingField) return;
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
    };

    let updatedFields: LibraryConfigField[] = [];
    if (editingOriginalName === null) {
      updatedFields = [...libraryConfig.fields, newField];
    } else {
      updatedFields = libraryConfig.fields.map((f) =>
        f.name === editingOriginalName ? newField : f
      );
    }

    const updatedConfig: LibraryConfig = { fields: updatedFields };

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
    if (
      !window.confirm(
        `Are you sure you want to delete the category "${fieldName}"? This will hide it from the metadata editors, but values already stored in files will remain intact.`
      )
    ) {
      return;
    }

    setIsSavingField(true);
    setFieldError(null);

    const updatedFields = libraryConfig.fields.filter((f) => f.name !== fieldName);
    const updatedConfig: LibraryConfig = { fields: updatedFields };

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

  const handleAddPreset = async (preset: PresetSchema): Promise<void> => {
    if (!videoLibraryPath) return;

    if (libraryConfig.fields.some((f) => f.name.toLowerCase() === preset.name.toLowerCase())) {
      showToast({
        type: "warning",
        title: "Preset Exists",
        message: `Category "${preset.name}" is already defined.`,
      });
      return;
    }

    setIsSeedingPresets(true);
    const newField: LibraryConfigField = {
      name: preset.name,
      type: preset.type,
      isMulti: preset.isMulti,
      values: preset.values,
    };
    const updatedConfig: LibraryConfig = {
      fields: [...libraryConfig.fields, newField],
    };

    try {
      const res = await putLibraryConfig({ rootPath: videoLibraryPath, config: updatedConfig });
      onUpdateLibraryConfig(res.config);
      showToast({
        type: "success",
        title: "Preset Category Added",
        message: `Added preset category "${preset.name}" with ${preset.values.length} predefined options.`,
      });
    } catch (cause) {
      showToast({
        type: "error",
        title: "Failed to Add Preset",
        message: cause instanceof ApiError ? cause.message : "Could not add preset category.",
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

  return (
    <div className="rv-glass p-6 md:p-8 space-y-6 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
            <Sliders className="h-5 w-5 text-amber-400" />
            Custom Categories & Tags
          </h3>
          <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
            Define custom categories to organize your videos and clips. Saved in project settings for consistent tagging.
          </p>
        </div>
        {videoLibraryPath && !editingField && (
          <Button
            variant="primary"
            size="sm"
            onClick={handleStartAdd}
            className="shadow-lg shadow-amber-500/10"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Add Category
          </Button>
        )}
      </div>

      {!videoLibraryPath ? (
        <div className="py-10 text-center space-y-3 border border-dashed border-white/10 rounded-2xl bg-white/[0.01]">
          <AlertCircle className="h-8 w-8 text-amber-400/60 mx-auto" />
          <p className="text-xs font-mono text-white/50">
            Please select an active project root path to manage metadata categories.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Preset Quick-Start Launcher Banner */}
          {!editingField && (
            <div className="rounded-2xl border border-amber-500/20 bg-gradient-to-r from-amber-500/10 via-purple-500/5 to-transparent p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-400 animate-pulse" />
                  <span className="text-xs font-bold text-white">Recommended Production Presets</span>
                </div>
                <span className="text-[10px] font-mono text-amber-300/70 uppercase">1-Click Seed</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                {PRESET_SCHEMAS.map((preset) => {
                  const exists = libraryConfig.fields.some(
                    (f) => f.name.toLowerCase() === preset.name.toLowerCase()
                  );
                  return (
                    <button
                      key={preset.name}
                      type="button"
                      disabled={exists || isSeedingPresets}
                      onClick={() => handleAddPreset(preset)}
                      className={`flex flex-col justify-between p-3 rounded-xl border text-left transition-all ${
                        exists
                          ? "border-white/5 bg-white/[0.02] opacity-50 cursor-not-allowed"
                          : "border-white/10 bg-white/[0.04] hover:border-amber-400/50 hover:bg-white/[0.08]"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-white truncate">{preset.name}</span>
                          {exists ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                          ) : (
                            <Plus className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                          )}
                        </div>
                        <p className="text-[10px] text-white/50 line-clamp-2">{preset.description}</p>
                      </div>
                      <div className="mt-2.5 flex items-center gap-1.5">
                        <Badge
                          variant={preset.type === "video" ? "accent" : "info"}
                          className="text-[9px] font-mono py-0"
                        >
                          {preset.type}
                        </Badge>
                        <span className="text-[9px] font-mono text-white/40">
                          {preset.values.length} values
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {libraryConfig.fields.length === 0 && !editingField ? (
            <div className="py-12 text-center text-xs font-mono text-white/40 border border-dashed border-white/10 rounded-2xl space-y-4">
              <Sliders className="h-10 w-10 text-white/20 mx-auto" />
              <p>No custom categories defined yet for this project.</p>
              <Button variant="secondary" size="sm" onClick={handleStartAdd}>
                <Plus className="h-3.5 w-3.5 mr-1" />
                Create your first category
              </Button>
            </div>
          ) : (
            <>
              {!editingField && (
                <div className="grid gap-6 md:grid-cols-2">
                  {/* Video Level Fields */}
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between border-b border-amber-500/20 pb-2">
                      <span className="font-mono text-xs uppercase tracking-wider text-amber-400 font-bold flex items-center gap-2">
                        <Folder className="h-4 w-4" />
                        Video-Level Categories
                      </span>
                      <span className="text-xs font-mono text-white/40">{videoCategoriesCount}</span>
                    </div>
                    {videoCategoriesCount === 0 ? (
                      <p className="text-xs text-white/30 italic py-4 text-center border border-dashed border-white/5 rounded-xl font-mono">
                        No video-level categories defined
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {libraryConfig.fields
                          .filter((f) => f.type === "video")
                          .map((field) => (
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

                  {/* Clip Level Fields */}
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between border-b border-purple-500/20 pb-2">
                      <span className="font-mono text-xs uppercase tracking-wider text-purple-400 font-bold flex items-center gap-2">
                        <Film className="h-4 w-4" />
                        Clip-Level Categories
                      </span>
                      <span className="text-xs font-mono text-white/40">{clipCategoriesCount}</span>
                    </div>
                    {clipCategoriesCount === 0 ? (
                      <p className="text-xs text-white/30 italic py-4 text-center border border-dashed border-white/5 rounded-xl font-mono">
                        No clip-level categories defined
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {libraryConfig.fields
                          .filter((f) => f.type === "clip")
                          .map((field) => (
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
                </div>
              )}

              {/* Field Add / Edit Form */}
              {editingField && (
                <form
                  onSubmit={handleSaveField}
                  className="rounded-2xl border border-amber-500/30 bg-gradient-to-b from-surface-2 to-surface-1 p-6 space-y-6 shadow-2xl"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <h4 className="font-mono text-xs uppercase tracking-wider text-amber-400 font-bold flex items-center gap-2">
                      <Edit className="h-4 w-4" />
                      {editingOriginalName
                        ? `Editing Category: "${editingOriginalName}"`
                        : "Create New Field Category"}
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingField(null);
                        setEditingOriginalName(null);
                      }}
                      className="text-white/40 hover:text-white transition"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-5">
                    {/* Name Input */}
                    <div className="space-y-1.5">
                      <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold">
                        Category Name
                      </label>
                      <Input
                        value={editingField.name}
                        onChange={(e) => setEditingField({ ...editingField, name: e.target.value })}
                        placeholder="e.g. Lighting, Camera Motion, Mood"
                        disabled={isSavingField}
                        className="bg-black/30 border-white/15 focus:border-amber-400"
                      />
                    </div>

                    <div className="grid gap-5 sm:grid-cols-2">
                      {/* Level Selection */}
                      <div className="space-y-2">
                        <span className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
                          Apply Category To
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          {[
                            { value: "video" as const, label: "Video-level", icon: Folder },
                            { value: "clip" as const, label: "Clip-level", icon: Film },
                          ].map((opt) => {
                            const Icon = opt.icon;
                            const isSelected = editingField.type === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={isSavingField}
                                onClick={() => setEditingField({ ...editingField, type: opt.value })}
                                className={`flex items-center justify-center gap-2 rounded-xl p-3 text-xs font-mono border transition-all ${
                                  isSelected
                                    ? "border-amber-400 bg-amber-400/10 text-amber-300 font-bold shadow-sm shadow-amber-400/10"
                                    : "border-white/10 bg-white/[0.02] text-white/60 hover:text-white hover:bg-white/[0.05]"
                                }`}
                              >
                                <Icon className="h-4 w-4" />
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Selection Mode Selection */}
                      <div className="space-y-2">
                        <span className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
                          Selection Mode
                        </span>
                        <div className="grid grid-cols-2 gap-2">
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
                                className={`flex items-center justify-center gap-2 rounded-xl p-3 text-xs font-mono border transition-all ${
                                  isSelected
                                    ? "border-purple-400 bg-purple-400/10 text-purple-300 font-bold shadow-sm shadow-purple-400/10"
                                    : "border-white/10 bg-white/[0.02] text-white/60 hover:text-white hover:bg-white/[0.05]"
                                }`}
                              >
                                <Icon className="h-4 w-4" />
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Predefined Values Tag Builder */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold">
                          Predefined Options (At least one required)
                        </span>
                        <span className="text-[10px] font-mono text-white/40">
                          Press <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/20 text-white">Enter ↵</kbd> to add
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
                          placeholder="Type option name (e.g. Daylight) and press Enter"
                          disabled={isSavingField}
                          className="flex-1 font-mono text-xs bg-black/30 border-white/15"
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={handleAddValue}
                          disabled={isSavingField || newValueInput.trim().length === 0}
                        >
                          Add Option
                        </Button>
                      </div>

                      {/* Display value chips */}
                      <div className="flex flex-wrap gap-2 min-h-[3.5rem] p-3.5 rounded-xl bg-black/30 border border-white/10 items-center">
                        {editingField.values.length === 0 ? (
                          <span className="text-xs font-mono text-white/30 italic">No options added yet.</span>
                        ) : (
                          editingField.values.map((val) => (
                            <Badge
                              key={val}
                              variant="accent"
                              className="font-mono text-xs py-1 px-3 flex items-center gap-2 bg-amber-400/10 text-amber-300 border-amber-400/30"
                            >
                              <span>{val}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveValue(val)}
                                disabled={isSavingField}
                                className="hover:text-red-400 transition"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </Badge>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {fieldError && (
                    <div className="flex items-center gap-2.5 rounded-xl bg-red-500/10 p-3.5 text-xs font-mono text-red-300 border border-red-500/30">
                      <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                      <span>{fieldError}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-3 border-t border-white/10 pt-4">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={isSavingField}
                      className="shadow-lg shadow-amber-500/10"
                    >
                      {isSavingField ? (
                        <>
                          <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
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
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </>
          )}

          {/* Reset & Refresh Tags Card */}
          <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.03] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <RotateCcw className="h-4 w-4 text-amber-400" />
                  <h4 className="text-sm font-bold text-white">Refresh All Tags & Categories</h4>
                </div>
                <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
                  Cleans up outdated or unused tags across this library, then rescans your folders to rebuild fresh tags directly from your current folder organization.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                disabled={!videoLibraryPath || isRebuildingSidecars}
                onClick={() => setIsRebuildConfirmOpen(true)}
                className="border-amber-500/30 text-amber-300 hover:bg-amber-500/10 hover:border-amber-500/50 flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {isRebuildingSidecars ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                    <span>Refreshing Tags...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4 text-amber-300" />
                    <span>Refresh All Tags</span>
                  </>
                )}
              </Button>
            </div>

            {/* Rebuild confirmation dialog */}
            {isRebuildConfirmOpen && (
              <Dialog
                open={isRebuildConfirmOpen}
                onClose={() => setIsRebuildConfirmOpen(false)}
                title="Refresh All Tags & Categories?"
                maxWidth="480px"
                footer={
                  <div className="flex items-center justify-end gap-2 w-full">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setIsRebuildConfirmOpen(false)}
                      disabled={isRebuildingSidecars}
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleRebuildSidecars}
                      disabled={isRebuildingSidecars}
                      className="bg-amber-500 hover:bg-amber-400 text-black font-bold flex items-center gap-1.5"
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
                <div className="space-y-3 text-sm text-[var(--text-secondary)]">
                  <p>
                    This will reset all existing tag files in this library and re-extract clean tags based on your current folder structure.
                  </p>
                  <p className="text-xs text-amber-300/90 font-medium">
                    ✓ Ideal for cleaning up stale or leftover tags. Your original media files will remain completely untouched.
                  </p>
                </div>
              </Dialog>
            )}

            {/* Result Summary */}
            {rebuildResultSummary && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 flex items-start gap-2.5 animate-[rv-fade-in_0.2s_ease-out]">
                <Check className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-white">Tags & Categories Refreshed</p>
                  <p className="text-amber-200/90 font-mono text-[11px] leading-relaxed">{rebuildResultSummary}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
