import React, { useState } from "react";
import { FolderPlus, Filter, Sparkles, Check, Loader2 } from "lucide-react";
import { Button, Input, Badge, useToast } from "../../../components/ui";
import { sortMediaByAspects, scanMedia } from "../../../lib/api";
import { SORT_PRESET_OPTIONS } from "../constants";
import type {
  SortMediaAspectPreset,
  SortMediaByAspectsResponse,
} from "@reference-vault/shared";
import type { SortPresetOption } from "../types";

interface MediaSorterSectionProps {
  videoLibraryPath: string;
}

export function MediaSorterSection({ videoLibraryPath }: MediaSorterSectionProps) {
  const { showToast } = useToast();

  const [selectedSortPreset, setSelectedSortPreset] = useState<SortMediaAspectPreset>("breast_only");
  const [customRequiredClasses, setCustomRequiredClasses] = useState<string[]>(["nipple"]);
  const [customExcludedClasses, setCustomExcludedClasses] = useState<string[]>([
    "vagina",
    "penis",
    "anus",
    "make_love",
  ]);
  const [customMatchMode, setCustomMatchMode] = useState<"exact" | "contains_all" | "contains_any">("exact");
  const [sortScopeMode, setSortScopeMode] = useState<"root_only" | "all_subfolders" | "specific_subfolder">("root_only");
  const [sortSourceSubfolder, setSortSourceSubfolder] = useState<string>("");
  const [sortFolderName, setSortFolderName] = useState<string>("breast_only");
  const [isSortingMedia, setIsSortingMedia] = useState<boolean>(false);
  const [sortResultSummary, setSortResultSummary] = useState<string | null>(null);
  const [sortProgress, setSortProgress] = useState<SortMediaByAspectsResponse | null>(null);

  const handleSelectSortPreset = (preset: SortPresetOption) => {
    setSelectedSortPreset(preset.id);
    setSortFolderName(preset.defaultFolder);
    if (preset.id === "breast_only") {
      setCustomRequiredClasses(["nipple"]);
      setCustomExcludedClasses(["vagina", "penis", "anus", "make_love"]);
      setCustomMatchMode("exact");
    } else if (preset.id === "breast_and_vagina") {
      setCustomRequiredClasses(["nipple", "vagina"]);
      setCustomExcludedClasses(["penis", "anus", "make_love"]);
      setCustomMatchMode("exact");
    } else if (preset.id === "breast_and_penis") {
      setCustomRequiredClasses(["nipple", "penis"]);
      setCustomExcludedClasses(["vagina", "anus", "make_love"]);
      setCustomMatchMode("exact");
    } else if (preset.id === "genitals_only") {
      setCustomRequiredClasses(["vagina"]);
      setCustomExcludedClasses(["nipple"]);
      setCustomMatchMode("contains_any");
    } else if (preset.id === "sexual_acts") {
      setCustomRequiredClasses(["make_love"]);
      setCustomExcludedClasses([]);
      setCustomMatchMode("contains_any");
    }
  };

  const handleToggleCustomClass = (clsName: string, isRequired: boolean) => {
    if (isRequired) {
      setCustomRequiredClasses((prev) =>
        prev.includes(clsName) ? prev.filter((c) => c !== clsName) : [...prev, clsName]
      );
      setCustomExcludedClasses((prev) => prev.filter((c) => c !== clsName));
    } else {
      setCustomExcludedClasses((prev) =>
        prev.includes(clsName) ? prev.filter((c) => c !== clsName) : [...prev, clsName]
      );
      setCustomRequiredClasses((prev) => prev.filter((c) => c !== clsName));
    }
  };

  const handleRunSortMedia = async () => {
    if (!videoLibraryPath) return;
    const cleanFolder = sortFolderName.trim();
    if (!cleanFolder) {
      showToast({
        type: "warning",
        title: "Folder Name Required",
        message: "Please enter a target folder name for sorting.",
      });
      return;
    }

    setIsSortingMedia(true);
    setSortResultSummary(null);
    setSortProgress(null);

    try {
      const res = await sortMediaByAspects({
        rootPath: videoLibraryPath,
        folderName: cleanFolder,
        preset: selectedSortPreset,
        requiredClasses: selectedSortPreset === "custom" ? customRequiredClasses : undefined,
        excludedClasses: selectedSortPreset === "custom" ? customExcludedClasses : undefined,
        matchMode: selectedSortPreset === "custom" ? customMatchMode : undefined,
        includeSubfolders: sortScopeMode === "all_subfolders",
        sourceSubfolder: sortScopeMode === "specific_subfolder" ? sortSourceSubfolder : undefined,
      });

      setSortProgress(res);
      const elapsedSec = (res.elapsedMs / 1000).toFixed(2);

      if (res.movedCount > 0) {
        const summary = `Successfully organized ${res.movedCount} of ${res.totalScanned} scanned image(s) into subfolder "${res.targetFolder}" in ${elapsedSec}s.`;
        setSortResultSummary(summary);
        showToast({
          type: "success",
          title: "Images Sorted & Moved",
          message: summary,
        });

        try {
          await scanMedia(videoLibraryPath, { force: true });
          window.dispatchEvent(new CustomEvent("rv-media-sorted"));
        } catch {}
      } else {
        const summary = `Scanned ${res.totalScanned} image(s), but found 0 matches for "${selectedSortPreset.replace("_", " ")}". No files were moved.`;
        setSortResultSummary(summary);
        showToast({
          type: "info",
          title: "No Matches Found",
          message: summary,
        });
      }
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Media Sorting Failed",
        message: err?.message || "Failed to sort media by aspects.",
      });
    } finally {
      setIsSortingMedia(false);
    }
  };

  return (
    <div className="border-t border-white/10 pt-6 space-y-5">
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold flex items-center gap-2">
            <FolderPlus className="h-4 w-4 text-amber-400" />
            <span>AI Media Sorter & Categorizer (Sort Media into Subfolders)</span>
          </label>
          <Badge variant="accent" className="text-[10px] bg-amber-500/10 text-amber-400 border-amber-500/30">
            Smart AI Sorting
          </Badge>
        </div>
        <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
          Automatically scan reference images in your library using AI detection, and organize matching images into dedicated folders.
        </p>
      </div>

      {/* Aspect Preset Selection Grid */}
      <div className="space-y-2.5">
        <span className="font-mono text-[11px] uppercase tracking-wider text-white/60 font-semibold block">
          1. Select Anatomy / Nudity Aspect Rule
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
          {SORT_PRESET_OPTIONS.map((preset) => {
            const isSelected = selectedSortPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectSortPreset(preset)}
                className={`flex flex-col justify-between p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                  isSelected
                    ? "bg-amber-400/15 border-amber-400 text-white shadow-lg shadow-amber-500/10 scale-[1.01]"
                    : "bg-surface-2/80 border-white/[0.08] hover:border-white/20 text-white/70 hover:text-white"
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm flex items-center gap-1.5 font-bold">
                      <span>{preset.icon}</span>
                      <span className="truncate">{preset.title}</span>
                    </span>
                    <Badge
                      variant={isSelected ? "accent" : "default"}
                      className="text-[9px] font-mono py-0 px-1.5"
                    >
                      {preset.badge}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-[var(--text-tertiary)] leading-snug line-clamp-2">
                    {preset.description}
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-white/[0.06] flex items-center justify-between text-[10px] font-mono text-white/50">
                  <span className="truncate text-amber-300/80">{preset.ruleSummary}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Filter Controls if "custom" is active */}
      {selectedSortPreset === "custom" && (
        <div className="p-4 rounded-2xl border border-white/10 bg-black/40 space-y-4 animate-[rv-fade-in_0.2s_ease-out]">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-purple-400" />
            <span className="text-xs font-bold text-white">Custom Anatomy Rule Builder</span>
          </div>

          {/* Required Classes Selection */}
          <div className="space-y-2">
            <span className="font-mono text-[10px] uppercase text-white/60 block">
              Required Classes (Must be detected)
            </span>
            <div className="flex flex-wrap gap-2">
              {["nipple", "vagina", "penis", "anus", "make_love"].map((cls) => {
                const isReq = customRequiredClasses.includes(cls);
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => handleToggleCustomClass(cls, true)}
                    className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition ${
                      isReq
                        ? "bg-purple-500/20 border-purple-400 text-purple-200 font-bold"
                        : "bg-white/5 border-white/10 text-white/50 hover:text-white"
                    }`}
                  >
                    + {cls}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Excluded Classes Selection */}
          <div className="space-y-2">
            <span className="font-mono text-[10px] uppercase text-white/60 block">
              Excluded Classes (Must NOT be detected)
            </span>
            <div className="flex flex-wrap gap-2">
              {["nipple", "vagina", "penis", "anus", "make_love"].map((cls) => {
                const isEx = customExcludedClasses.includes(cls);
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => handleToggleCustomClass(cls, false)}
                    className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition ${
                      isEx
                        ? "bg-red-500/20 border-red-400 text-red-200 font-bold"
                        : "bg-white/5 border-white/10 text-white/50 hover:text-white"
                    }`}
                  >
                    ✕ {cls}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Match Mode Selection */}
          <div className="space-y-1.5">
            <span className="font-mono text-[10px] uppercase text-white/60 block">Match Mode</span>
            <div className="flex gap-2 flex-wrap">
              {[
                { id: "exact" as const, label: "Exact Match (Only required classes present)" },
                { id: "contains_all" as const, label: "Contains All Required" },
                { id: "contains_any" as const, label: "Contains Any Required" },
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setCustomMatchMode(mode.id)}
                  className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition ${
                    customMatchMode === mode.id
                      ? "bg-amber-400/20 border-amber-400 text-amber-200 font-bold"
                      : "bg-white/5 border-white/10 text-white/50 hover:text-white"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Source Scope & Subfolder Filter */}
      <div className="p-4 rounded-2xl border border-white/[0.08] bg-white/[0.02] space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="font-mono text-[11px] uppercase tracking-wider text-white/60 font-semibold block">
              2. Source Scan Scope & Subfolder Filter
            </label>
            <Badge variant="default" className="font-mono text-[9px] text-white/50">
              {sortScopeMode === "root_only"
                ? "Root Folder Only"
                : sortScopeMode === "all_subfolders"
                ? "Recursive"
                : "Specific Subfolder"}
            </Badge>
          </div>
          <p className="text-xs text-[var(--text-tertiary)]">
            Choose whether to scan only unorganized images in the top-level images folder (skipping existing subfolders) or scan all subfolders.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
            {[
              {
                id: "root_only" as const,
                label: "Root Folder Only",
                desc: "Skips all existing subfolders",
                icon: "📁",
              },
              {
                id: "all_subfolders" as const,
                label: "All Subfolders",
                desc: "Scans entire images tree recursively",
                icon: "🗂️",
              },
              {
                id: "specific_subfolder" as const,
                label: "Specific Subfolder",
                desc: "Target one specific directory",
                icon: "📂",
              },
            ].map((mode) => {
              const isSelected = sortScopeMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setSortScopeMode(mode.id)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? "bg-amber-400/15 border-amber-400 text-white font-semibold shadow-sm"
                      : "bg-surface-2/60 border-white/[0.08] hover:border-white/20 text-white/70 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span>{mode.icon}</span>
                    <span className="text-xs">{mode.label}</span>
                  </div>
                  <span className="text-[10px] text-white/40 mt-1 font-mono">{mode.desc}</span>
                </button>
              );
            })}
          </div>

          {sortScopeMode === "specific_subfolder" && (
            <div className="pt-2 space-y-1 animate-[rv-fade-in_0.2s_ease-out]">
              <span className="font-mono text-[10px] uppercase text-white/50 block">
                Source Subfolder Relative Path
              </span>
              <Input
                value={sortSourceSubfolder}
                onChange={(e) => setSortSourceSubfolder(e.target.value)}
                placeholder="e.g. raw_imports or unorganized"
                className="bg-black/40 border-white/15 focus:border-amber-400 font-mono text-xs"
              />
            </div>
          )}
        </div>
      </div>

      {/* Target Folder Name Input & Path Preview */}
      <div className="p-4 rounded-2xl border border-white/[0.08] bg-white/[0.02] space-y-3">
        <div className="space-y-1.5">
          <label className="font-mono text-[11px] uppercase tracking-wider text-white/60 font-semibold block">
            3. Destination Subfolder Name
          </label>
          <div className="flex items-center gap-2">
            <Input
              value={sortFolderName}
              onChange={(e) =>
                setSortFolderName(e.target.value.replace(/[^a-zA-Z0-9_\- ]/g, "_"))
              }
              placeholder="e.g. breast_only"
              disabled={isSortingMedia}
              className="bg-black/40 border-white/15 focus:border-amber-400 font-mono text-xs"
            />
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono text-white/50 pt-1">
            <span className="text-amber-400 font-semibold">Target Subfolder:</span>
            <span className="text-white bg-black/40 px-2 py-0.5 rounded border border-white/10">
              {sortFolderName.trim() || "<folder_name>"}
            </span>
          </div>
        </div>
      </div>

      {/* Action Button & Feedback */}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="primary"
          disabled={!videoLibraryPath || isSortingMedia || !sortFolderName.trim()}
          onClick={handleRunSortMedia}
          className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-bold flex items-center gap-2 cursor-pointer shadow-lg shadow-amber-500/10 px-5"
        >
          {isSortingMedia ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-black" />
              <span>Scanning & Sorting Images...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4 text-black" />
              <span>Scan & Sort Images into "{sortFolderName.trim() || "subfolder"}"</span>
            </>
          )}
        </Button>
      </div>

      {/* Live Sorting Progress Box */}
      {isSortingMedia && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-3 shadow-xl animate-[rv-fade-in_0.2s_ease-out]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Loader2 className="h-4 w-4 text-amber-400 animate-spin shrink-0" />
              <span className="text-xs font-semibold text-amber-200">
                Running AI classification on library images...
              </span>
            </div>
            <Badge variant="accent" className="text-[10px] font-mono bg-amber-400/20 text-amber-300">
              Processing
            </Badge>
          </div>
          <p className="text-[11px] font-mono text-white/50">
            Inspecting media and moving matching files into "{sortFolderName.trim()}"...
          </p>
        </div>
      )}

      {/* Result Summary Card */}
      {!isSortingMedia && sortResultSummary && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200 flex items-start gap-3 animate-[rv-fade-in_0.2s_ease-out]">
          <Check className="w-5 h-5 shrink-0 text-amber-400 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-white text-sm">Media Sorting Complete</p>
            <p className="text-amber-200/90 font-mono text-[11px] leading-relaxed">
              {sortResultSummary}
            </p>
            {sortProgress && sortProgress.movedCount > 0 && (
              <div className="pt-2 flex items-center gap-2 font-mono text-[10px] text-white/60">
                <span>✓ Scanned: <strong>{sortProgress.totalScanned}</strong></span>
                <span>• Matched: <strong className="text-amber-300">{sortProgress.matchedCount}</strong></span>
                <span>• Moved: <strong className="text-emerald-400">{sortProgress.movedCount}</strong></span>
                <span>• Folder: <code className="text-cyan-300">{sortProgress.targetRelativeDir}</code></span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
