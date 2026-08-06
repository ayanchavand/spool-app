import { FormEvent, useState } from "react";
import { Settings as SettingsIcon, AlertCircle, Plus, Trash2, Edit, X, Sliders, Play, EyeOff } from "lucide-react";
import { ApiError, putLibraryConfig } from "../../lib/api";
import { Button, Input, Badge, Card, IconButton } from "../../components/ui";
import type { LibraryConfig, LibraryConfigField } from "@reference-vault/shared";
import { HOVER_DELAY_STORAGE_KEY, DEFAULT_HOVER_DELAY_MS } from "../clip-feed/types";

export const showTitleInListKey = "reference-vault.show-title-in-list";
export const showTitleInBoardKey = "reference-vault.show-title-in-board";
export const focusBlurEnabledKey = "reference-vault.focus-blur-enabled";

interface SettingsProps {
  videoLibraryPath: string;
  libraryConfig: LibraryConfig;
  onUpdateLibraryConfig(newConfig: LibraryConfig): void;
}

export function Settings({
  videoLibraryPath,
  libraryConfig,
  onUpdateLibraryConfig,
}: SettingsProps) {
  const [editingField, setEditingField] = useState<LibraryConfigField | null>(null);
  const [editingOriginalName, setEditingOriginalName] = useState<string | null>(null);
  const [newValueInput, setNewValueInput] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [isSavingField, setIsSavingField] = useState(false);

  function handleStartAdd(): void {
    setEditingOriginalName(null);
    setEditingField({ name: "", type: "video", isMulti: false, values: [] });
    setNewValueInput("");
    setFieldError(null);
  }

  function handleStartEdit(field: LibraryConfigField): void {
    setEditingOriginalName(field.name);
    setEditingField({ ...field, values: [...field.values] });
    setNewValueInput("");
    setFieldError(null);
  }

  function handleAddValue(): void {
    if (!newValueInput.trim()) return;
    const val = newValueInput.trim();
    if (editingField!.values.includes(val)) {
      setFieldError("Value already exists in this field.");
      return;
    }
    setEditingField({
      ...editingField!,
      values: [...editingField!.values, val],
    });
    setNewValueInput("");
    setFieldError(null);
  }

  function handleRemoveValue(val: string): void {
    setEditingField({
      ...editingField!,
      values: editingField!.values.filter((v) => v !== val),
    });
  }

  async function handleSaveField(event: FormEvent<HTMLFormElement>): Promise<void> {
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

    const otherFields = libraryConfig.fields.filter(
      (f) => f.name !== editingOriginalName
    );
    if (otherFields.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
      setFieldError("A field category with this name already exists.");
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
    } catch (cause) {
      setFieldError(
        cause instanceof ApiError
          ? cause.message
          : "Failed to save field configuration."
      );
    } finally {
      setIsSavingField(false);
    }
  }

  async function handleDeleteField(fieldName: string): Promise<void> {
    if (
      !window.confirm(
        `Are you sure you want to delete the field category "${fieldName}"? This will hide it from the metadata editors, but values already stored in files will remain intact.`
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
    } catch (cause) {
      setFieldError(
        cause instanceof ApiError
          ? cause.message
          : "Failed to delete field category."
      );
    } finally {
      setIsSavingField(false);
    }
  }

  const [showTitleInList, setShowTitleInList] = useState(
    () => localStorage.getItem(showTitleInListKey) !== "false"
  );
  const [showTitleInBoard, setShowTitleInBoard] = useState(
    () => localStorage.getItem(showTitleInBoardKey) !== "false"
  );

  function handleToggleTitleInList(): void {
    const next = !showTitleInList;
    setShowTitleInList(next);
    localStorage.setItem(showTitleInListKey, String(next));
  }

  function handleToggleTitleInBoard(): void {
    const next = !showTitleInBoard;
    setShowTitleInBoard(next);
    localStorage.setItem(showTitleInBoardKey, String(next));
  }

  const [focusBlurEnabled, setFocusBlurEnabled] = useState(
    () => localStorage.getItem(focusBlurEnabledKey) === "true"
  );

  function handleToggleFocusBlur(): void {
    const next = !focusBlurEnabled;
    setFocusBlurEnabled(next);
    localStorage.setItem(focusBlurEnabledKey, String(next));
    window.dispatchEvent(new Event("storage"));
    window.dispatchEvent(new CustomEvent("focus-blur-changed", { detail: next }));
  }

  // ── Hover delay preference ──────────────────────────────────────────
  const [hoverDelayMs, setHoverDelayMs] = useState<number>(() => {
    try {
      const stored = localStorage.getItem(HOVER_DELAY_STORAGE_KEY);
      if (stored) {
        const parsed = parseInt(stored, 10);
        if (!isNaN(parsed) && parsed >= 0) return parsed;
      }
    } catch {}
    return DEFAULT_HOVER_DELAY_MS;
  });

  function handleHoverDelayChange(newMs: number): void {
    setHoverDelayMs(newMs);
    try {
      localStorage.setItem(HOVER_DELAY_STORAGE_KEY, String(newMs));
    } catch {}
  }

  const hoverDelayOptions: { label: string; value: number }[] = [
    { label: "Instant (0s)", value: 0 },
    { label: "1 second", value: 1000 },
    { label: "2 seconds", value: 2000 },
    { label: "3 seconds (default)", value: 3000 },
    { label: "4 seconds", value: 4000 },
    { label: "5 seconds", value: 5000 },
  ];

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-6 animate-[rv-fade-up_0.35s_ease-out_both]">
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-white/10 pb-6">
        <span className="rv-mono-tag text-amber-400 font-bold block mb-1">
          Studio Preferences
        </span>
        <h2 className="text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-white via-amber-100 to-amber-400 flex items-center gap-3 tracking-tight">
          <SettingsIcon className="h-7 w-7 text-amber-400" />
          Settings
        </h2>
        <p className="max-w-xl text-xs font-mono text-white/50">
          Configure structured metadata categories and visual preferences for your active project.
        </p>
      </div>

      {/* Structured Metadata Fields Section */}
      <div className="rv-glass p-6 space-y-6 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-4">
          <div className="space-y-1">
            <h3 className="text-md font-bold text-white flex items-center gap-2">
              <Sliders className="h-5 w-5 text-amber-400" />
              Structured Metadata Fields
            </h3>
            <p className="text-xs font-mono text-white/40">
              Define custom dropdown categories for videos and clips (e.g. Lighting, Camera Angle, Motion).
            </p>
          </div>
          {videoLibraryPath && !editingField && (
            <Button variant="primary" size="sm" onClick={handleStartAdd}>
              <Plus className="h-4 w-4 mr-1.5" />
              Add Category
            </Button>
          )}
        </div>

        {!videoLibraryPath ? (
          <div className="py-6 text-center text-xs font-mono text-white/40 border border-dashed border-white/10 rounded-xl">
            Please select an active project to manage metadata fields.
          </div>
        ) : (
          <div className="space-y-6">
            {libraryConfig.fields.length === 0 && !editingField ? (
              <div className="py-8 text-center text-xs font-mono text-white/40 border border-dashed border-white/10 rounded-xl space-y-3">
                <p>No structured metadata fields defined yet.</p>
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
                    <div className="space-y-3">
                      <span className="block font-mono text-xs uppercase tracking-wider text-amber-400 font-bold">
                        Video-level Categories
                      </span>
                      {libraryConfig.fields.filter(f => f.type === "video").length === 0 ? (
                        <p className="text-xs text-white/30 italic py-2 font-mono">None defined</p>
                      ) : (
                        <div className="space-y-3">
                          {libraryConfig.fields.filter(f => f.type === "video").map(field => (
                            <FieldCategoryRow key={field.name} field={field} onEdit={handleStartEdit} onDelete={handleDeleteField} />
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Clip Level Fields */}
                    <div className="space-y-3">
                      <span className="block font-mono text-xs uppercase tracking-wider text-purple-400 font-bold">
                        Clip-level Categories
                      </span>
                      {libraryConfig.fields.filter(f => f.type === "clip").length === 0 ? (
                        <p className="text-xs text-white/30 italic py-2 font-mono">None defined</p>
                      ) : (
                        <div className="space-y-3">
                          {libraryConfig.fields.filter(f => f.type === "clip").map(field => (
                            <FieldCategoryRow key={field.name} field={field} onEdit={handleStartEdit} onDelete={handleDeleteField} />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {editingField && (
                  <form onSubmit={handleSaveField} className="rounded-xl border border-white/10 bg-surface-2 p-5 space-y-4">
                    <h4 className="font-mono text-xs uppercase tracking-wider text-amber-400 font-bold">
                      {editingOriginalName ? `Edit Category: ${editingOriginalName}` : "Add New Field Category"}
                    </h4>

                    <div className="space-y-4">
                      {/* Name Input */}
                      <div className="space-y-1.5">
                        <label className="font-mono text-xs uppercase tracking-wider text-white/50">
                          Category Name
                        </label>
                        <Input
                          value={editingField.name}
                          onChange={(e) => setEditingField({ ...editingField, name: e.target.value })}
                          placeholder="e.g. Lighting, Camera Angle"
                          disabled={isSavingField}
                        />
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        {/* Level Selection */}
                        <div className="space-y-1.5">
                          <span className="font-mono text-xs uppercase tracking-wider text-white/50">
                            Metadata Level
                          </span>
                          <div className="flex gap-2">
                            {[
                              { value: "video" as const, label: "Video-level" },
                              { value: "clip" as const, label: "Clip-level" }
                            ].map(opt => (
                              <Button
                                key={opt.value}
                                type="button"
                                variant={editingField.type === opt.value ? "primary" : "secondary"}
                                size="sm"
                                disabled={isSavingField}
                                onClick={() => setEditingField({ ...editingField, type: opt.value })}
                                className="flex-1 justify-center font-mono text-xs"
                              >
                                {opt.label}
                              </Button>
                            ))}
                          </div>
                        </div>

                        {/* Selection Mode Selection */}
                        <div className="space-y-1.5">
                          <span className="font-mono text-xs uppercase tracking-wider text-white/50">
                            Selection Mode
                          </span>
                          <div className="flex gap-2">
                            {[
                              { value: false, label: "Single-select" },
                              { value: true, label: "Multi-select" }
                            ].map(opt => (
                              <Button
                                key={String(opt.value)}
                                type="button"
                                variant={editingField.isMulti === opt.value ? "primary" : "secondary"}
                                size="sm"
                                disabled={isSavingField}
                                onClick={() => setEditingField({ ...editingField, isMulti: opt.value })}
                                className="flex-1 justify-center font-mono text-xs"
                              >
                                {opt.label}
                              </Button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Predefined Values */}
                      <div className="space-y-2">
                        <span className="font-mono text-xs uppercase tracking-wider text-white/50">
                          Predefined Values (At least one required)
                        </span>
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
                            placeholder="Type a value and press Enter"
                            disabled={isSavingField}
                            className="flex-1 font-mono text-xs"
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={handleAddValue}
                            disabled={isSavingField || newValueInput.trim().length === 0}
                          >
                            Add Value
                          </Button>
                        </div>

                        {/* Display values */}
                        <div className="flex flex-wrap gap-1.5 min-h-[3rem] p-3 rounded-lg bg-surface-1 border border-white/10">
                          {editingField.values.length === 0 ? (
                            <span className="text-xs font-mono text-white/20 italic self-center">No values added yet.</span>
                          ) : (
                            editingField.values.map(val => (
                              <Badge key={val} variant="accent" className="font-mono text-xs flex items-center gap-1.5">
                                <span>{val}</span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveValue(val)}
                                  disabled={isSavingField}
                                  className="hover:text-red-400 transition"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </Badge>
                            ))
                          )}
                        </div>
                      </div>
                    </div>

                    {fieldError && (
                      <div className="flex items-center gap-2 rounded-lg bg-red-500/10 p-3 text-xs font-mono text-red-300 border border-red-500/30">
                        <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                        <span>{fieldError}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-3 border-t border-white/10 pt-4">
                      <Button
                        type="submit"
                        variant="primary"
                        disabled={isSavingField}
                      >
                        {isSavingField ? "Saving..." : "Save Category"}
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
          </div>
        )}
      </div>

      {/* Library Display Section */}
      <div className="rv-glass p-6 space-y-5 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
        <div className="border-b border-white/10 pb-4">
          <h3 className="text-md font-bold text-white flex items-center gap-2">
            <SettingsIcon className="h-5 w-5 text-amber-400" />
            Library Display Preferences
          </h3>
          <p className="mt-1 text-xs font-mono text-white/40">
            Control which elements are visible on video library cards.
          </p>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 py-1">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-bold text-white">Show title in List view</p>
              <p className="text-xs font-mono text-white/40">Display the video folder name beneath the thumbnail in the List layout.</p>
            </div>
            <Button
              type="button"
              variant={showTitleInList ? "primary" : "secondary"}
              size="sm"
              onClick={handleToggleTitleInList}
              className="font-mono text-xs"
            >
              {showTitleInList ? "Enabled" : "Disabled"}
            </Button>
          </div>

          <div className="border-t border-white/10" />

          <div className="flex items-center justify-between gap-4 py-1">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-bold text-white">Show title in Board view</p>
              <p className="text-xs font-mono text-white/40">Display the video folder name in the hover overlay of Board cards.</p>
            </div>
            <Button
              type="button"
              variant={showTitleInBoard ? "primary" : "secondary"}
              size="sm"
              onClick={handleToggleTitleInBoard}
              className="font-mono text-xs"
            >
              {showTitleInBoard ? "Enabled" : "Disabled"}
            </Button>
          </div>

          <div className="border-t border-white/10" />

          <div className="flex items-center justify-between gap-4 py-1">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-bold text-white flex items-center gap-2">
                <EyeOff className="h-4 w-4 text-amber-400" />
                Focus Mode (Blur media thumbnails)
              </p>
              <p className="text-xs font-mono text-white/40">
                Blur video and clip thumbnails across the entire app until hovered to reduce visual stimulation.
              </p>
            </div>
            <Button
              type="button"
              variant={focusBlurEnabled ? "primary" : "secondary"}
              size="sm"
              onClick={handleToggleFocusBlur}
              className="font-mono text-xs"
            >
              {focusBlurEnabled ? "Enabled" : "Disabled"}
            </Button>
          </div>
        </div>
      </div>

      {/* Media Wall Preferences */}
      <div className="rv-glass p-6 space-y-5 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
        <div className="border-b border-white/10 pb-4">
          <h3 className="text-md font-bold text-white flex items-center gap-2">
            <Play className="h-5 w-5 text-amber-400" />
            Media Wall Preferences
          </h3>
          <p className="mt-1 text-xs font-mono text-white/40">
            Configure behaviour of the Pinterest grid and immersive feed viewer.
          </p>
        </div>

        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-1">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-bold text-white">Video hover-preview delay</p>
              <p className="text-xs font-mono text-white/40">
                How long to hover over a grid card before the video preview begins streaming.
                A longer delay reduces bandwidth usage.
              </p>
            </div>
            <div className="shrink-0 flex items-center rounded-xl border border-white/[0.08] bg-white/[0.03] p-1 gap-1 flex-wrap">
              {hoverDelayOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleHoverDelayChange(opt.value)}
                  aria-pressed={hoverDelayMs === opt.value}
                  className={`rounded-lg px-3 py-1.5 font-mono text-[0.7rem] transition-all ${
                    hoverDelayMs === opt.value
                      ? "bg-amber-400 text-black font-semibold"
                      : "text-white/60 hover:text-white hover:bg-white/[0.05]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function FieldCategoryRow({
  field,
  onEdit,
  onDelete,
}: {
  field: LibraryConfigField;
  onEdit: (f: LibraryConfigField) => void;
  onDelete: (name: string) => void;
}) {
  return (
    <Card className="p-4 flex flex-col justify-between gap-3 group border-white/10 bg-surface-2">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <p className="font-bold text-xs text-white truncate">{field.name}</p>
          <Badge variant={field.isMulti ? "info" : "accent"} className="text-[10px] font-mono">
            {field.isMulti ? "Multi-select" : "Single-select"}
          </Badge>
        </div>
        <div className="flex items-center gap-1">
          <IconButton
            icon={<Edit size={14} />}
            label="Edit category"
            onClick={() => onEdit(field)}
          />
          <IconButton
            icon={<Trash2 size={14} />}
            label="Delete category"
            onClick={() => onDelete(field.name)}
            className="text-red-400 hover:text-red-300"
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        {field.values.map(val => (
          <Badge key={val} variant="default" className="text-[10px] font-mono">
            {val}
          </Badge>
        ))}
      </div>
    </Card>
  );
}
