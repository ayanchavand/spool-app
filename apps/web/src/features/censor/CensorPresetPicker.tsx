import React, { useState, useEffect } from "react";
import {
  Bookmark,
  Plus,
  Trash2,
  Check,
  Sparkles,
  Sliders,
  X,
  ChevronDown,
} from "lucide-react";
import { Button, Badge, useToast } from "../../components/ui";
import type { CensorPreset, CensorPresetConfig } from "@reference-vault/shared";
import {
  loadCensorPresets,
  saveCensorPreset,
  deleteCensorPreset,
  getLastUsedPresetId,
  setLastUsedPresetId,
  isConfigMatchingPreset,
} from "./censorPresets";

interface CensorPresetPickerProps {
  currentConfig: CensorPresetConfig;
  onApplyPreset: (preset: CensorPreset) => void;
  className?: string;
}

const PRESET_ICONS = ["👾", "🌫️", "🧊", "⬛", "🛡️", "💖", "⭐", "⚡", "📰", "🏷️", "👙", "🎯"];

export function CensorPresetPicker({
  currentConfig,
  onApplyPreset,
  className = "",
}: CensorPresetPickerProps) {
  const { showToast } = useToast();
  const [presets, setPresets] = useState<CensorPreset[]>(() => loadCensorPresets());
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(() => getLastUsedPresetId());
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  const [newPresetDesc, setNewPresetDesc] = useState("");
  const [selectedIcon, setSelectedIcon] = useState("👾");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  useEffect(() => {
    const loaded = loadCensorPresets();
    setPresets(loaded);
  }, []);

  const activePreset = presets.find((p) => p.id === selectedPresetId);
  const isModified = activePreset ? !isConfigMatchingPreset(currentConfig, activePreset) : false;

  const handleSelectPreset = (preset: CensorPreset) => {
    setSelectedPresetId(preset.id);
    setLastUsedPresetId(preset.id);
    onApplyPreset(preset);
    setIsDropdownOpen(false);
  };

  const handleOpenSaveModal = () => {
    setNewPresetName("");
    setNewPresetDesc("");
    setSelectedIcon("👾");
    setIsSaveModalOpen(true);
  };

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPresetName.trim()) {
      showToast({ type: "error", title: "Preset name is required" });
      return;
    }

    const saved = saveCensorPreset(newPresetName, currentConfig, selectedIcon, newPresetDesc);
    const updated = loadCensorPresets();
    setPresets(updated);
    setSelectedPresetId(saved.id);
    setIsSaveModalOpen(false);
    showToast({ type: "success", title: `Saved preset "${saved.name}"` });
  };

  const handleDeletePreset = (id: string, name: string, e: React.MouseEvent) => {
    e.stopPropagation();
    deleteCensorPreset(id);
    const updated = loadCensorPresets();
    setPresets(updated);
    if (selectedPresetId === id) {
      setSelectedPresetId("builtin_jav_mosaic");
    }
    showToast({ type: "info", title: `Deleted preset "${name}"` });
  };

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
          <Bookmark className="w-3.5 h-3.5 text-cyan-400" />
          <span>Censor Preset</span>
          {activePreset && (
            <span className="text-[10px] lowercase font-normal text-[var(--text-tertiary)]">
              ({activePreset.name}{isModified ? " • modified" : ""})
            </span>
          )}
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleOpenSaveModal}
          className="h-6 px-2 text-[11px] font-medium text-cyan-400 hover:text-cyan-300 hover:bg-cyan-500/10 flex items-center gap-1"
        >
          <Plus className="w-3 h-3" />
          <span>Save as Preset...</span>
        </Button>
      </div>

      {/* Preset Chip Carousel / Selector */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin scrollbar-thumb-[var(--surface-3)]">
        {presets.map((preset) => {
          const isSelected = selectedPresetId === preset.id;
          return (
            <div
              key={preset.id}
              onClick={() => handleSelectPreset(preset)}
              className={`group flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer shrink-0 transition-all select-none ${
                isSelected
                  ? "bg-cyan-500/15 border-cyan-500/50 text-cyan-300 shadow-sm"
                  : "bg-[var(--surface-1)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-cyan-500/30 hover:text-[var(--text-primary)]"
              }`}
              title={preset.description || preset.name}
            >
              <span className="text-sm">{preset.icon || "⚙️"}</span>
              <span>{preset.name}</span>

              {isSelected && !isModified && (
                <Check className="w-3 h-3 text-cyan-400 shrink-0" />
              )}

              {isSelected && isModified && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" title="Settings modified from preset" />
              )}

              {!preset.isBuiltin && (
                <button
                  type="button"
                  onClick={(e) => handleDeletePreset(preset.id, preset.name, e)}
                  className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-red-400 transition-opacity ml-0.5"
                  title="Delete custom preset"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Save Preset Dialog */}
      {isSaveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setIsSaveModalOpen(false)}
        >
          <form
            onSubmit={handleSavePreset}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Save Current Censor Settings as Preset
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsSaveModalOpen(false)}
                className="p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Current Configuration Snapshot Summary */}
            <div className="p-2.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] space-y-1">
              <div className="font-semibold text-[var(--text-primary)] mb-0.5">Settings Snapshot:</div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono">
                <span>Style: <strong className="text-cyan-300">{currentConfig.style}</strong></span>
                <span>Shape: <strong className="text-slate-200">{currentConfig.shape}</strong></span>
                <span>Scale: <strong className="text-slate-200">{currentConfig.scale.toFixed(2)}x</strong></span>
                <span>Margin: <strong className="text-slate-200">{(currentConfig.margin * 100).toFixed(0)}%</strong></span>
                <span>Adaptive: <strong className="text-slate-200">{currentConfig.adaptive ? "ON" : "OFF"}</strong></span>
              </div>
            </div>

            {/* Preset Name */}
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Preset Name *
              </label>
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="e.g. My JAV Pixelate, Heavy Privacy Blur..."
                className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--surface-2)] border border-[var(--border-default)] text-[var(--text-primary)] focus:outline-none focus:border-cyan-500"
                autoFocus
              />
            </div>

            {/* Icon Picker */}
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Preset Icon
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_ICONS.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    onClick={() => setSelectedIcon(icon)}
                    className={`w-8 h-8 rounded-lg text-sm flex items-center justify-center border transition-all ${
                      selectedIcon === icon
                        ? "bg-cyan-500/20 border-cyan-500 scale-110 shadow-sm"
                        : "bg-[var(--surface-2)] border-[var(--border-subtle)] hover:bg-[var(--surface-3)]"
                    }`}
                  >
                    {icon}
                  </button>
                ))}
              </div>
            </div>

            {/* Description (Optional) */}
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Description (Optional)
              </label>
              <input
                type="text"
                value={newPresetDesc}
                onChange={(e) => setNewPresetDesc(e.target.value)}
                placeholder="Short note about when to use this preset..."
                className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--surface-2)] border border-[var(--border-default)] text-[var(--text-primary)] focus:outline-none focus:border-cyan-500"
              />
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsSaveModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                className="bg-cyan-600 hover:bg-cyan-500 text-white"
              >
                Save Preset
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
