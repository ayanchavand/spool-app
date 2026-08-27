import React, { useState, useMemo } from "react";
import {
  Settings as SettingsIcon,
  AlertCircle,
  Sliders,
  Play,
  Eye,
  Folder,
  SlidersHorizontal,
  Shield,
} from "lucide-react";
import {
  showTitleInListKey,
  showTitleInBoardKey,
  focusBlurEnabledKey,
  defaultCensorStyleKey,
  censorStyleOptionsKey,
  onlyCensoredKey,
  PRESET_SCHEMAS,
  SORT_PRESET_OPTIONS,
  HOVER_DELAY_OPTIONS,
} from "./constants";
import type { TabType, SettingsProps } from "./types";
import { ProjectSettingsTab } from "./components/ProjectSettingsTab";
import { CategoriesSettingsTab } from "./components/CategoriesSettingsTab";
import { DisplaySettingsTab } from "./components/DisplaySettingsTab";
import { MediaWallSettingsTab } from "./components/MediaWallSettingsTab";
import { PrivacySettingsTab } from "./components/PrivacySettingsTab";

// Re-export storage keys and types for backwards compatibility
export {
  showTitleInListKey,
  showTitleInBoardKey,
  focusBlurEnabledKey,
  defaultCensorStyleKey,
  censorStyleOptionsKey,
  onlyCensoredKey,
  PRESET_SCHEMAS,
  SORT_PRESET_OPTIONS,
  HOVER_DELAY_OPTIONS,
};
export type { TabType, SettingsProps };

export function Settings({
  videoLibraryPath,
  activeProject,
  libraryConfig,
  onUpdateLibraryConfig,
  onProjectRenamed,
}: SettingsProps) {
  const [activeTab, setActiveTab] = useState<TabType>("all");

  const videoCategoriesCount = useMemo(
    () => libraryConfig.fields.filter((f) => f.type === "video").length,
    [libraryConfig.fields]
  );
  const clipCategoriesCount = useMemo(
    () => libraryConfig.fields.filter((f) => f.type === "clip").length,
    [libraryConfig.fields]
  );

  const activeDisplayTweaksCount = useMemo(() => {
    let c = 0;
    if (localStorage.getItem(showTitleInListKey) !== "false") c++;
    if (localStorage.getItem(showTitleInBoardKey) !== "false") c++;
    if (localStorage.getItem(focusBlurEnabledKey) === "true") c++;
    return c;
  }, []);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8 px-4 py-6 animate-[rv-fade-up_0.35s_ease-out_both]">
      {/* Ambient Lumina Hero Header */}
      <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-surface-1 p-6 md:p-8 shadow-2xl backdrop-blur-2xl">
        <div className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-gradient-to-br from-amber-500/20 via-purple-500/10 to-transparent blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-gradient-to-tr from-cyan-500/10 via-amber-500/10 to-transparent blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 border border-amber-500/30 shadow-[0_0_20px_rgba(245,158,11,0.15)] text-amber-400">
                <SettingsIcon className="h-7 w-7" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight text-white">Settings & Preferences</h1>
                </div>
                <p className="text-xs text-[var(--text-tertiary)] mt-1 max-w-lg">
                  Customize categories and tags to organize your video references, adjust display modes, and tweak playback options.
                </p>
              </div>
            </div>

            {/* Active Project Path Status Card */}
            {videoLibraryPath ? (
              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <Folder className="h-4 w-4" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-emerald-400 font-bold">
                      Active Library
                    </span>
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  </div>
                  <p className="font-mono text-xs text-white truncate max-w-[200px]" title={videoLibraryPath}>
                    {videoLibraryPath}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-amber-300">
                <AlertCircle className="h-5 w-5 shrink-0" />
                <span className="text-xs font-mono">No active video project selected.</span>
              </div>
            )}
          </div>

          {/* Quick Stat Counter Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition hover:border-amber-500/30">
              <span className="block font-mono text-[10px] uppercase text-[var(--text-tertiary)]">Total Categories</span>
              <span className="font-mono text-xl font-bold text-white">{libraryConfig.fields.length}</span>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition hover:border-amber-500/30">
              <span className="block font-mono text-[10px] uppercase text-amber-400">Video Categories</span>
              <span className="font-mono text-xl font-bold text-amber-300">{videoCategoriesCount}</span>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition hover:border-purple-500/30">
              <span className="block font-mono text-[10px] uppercase text-purple-400">Clip Categories</span>
              <span className="font-mono text-xl font-bold text-purple-300">{clipCategoriesCount}</span>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition hover:border-cyan-500/30">
              <span className="block font-mono text-[10px] uppercase text-cyan-400">Active Toggles</span>
              <span className="font-mono text-xl font-bold text-cyan-300">{activeDisplayTweaksCount} / 3</span>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tab Bar */}
      <div className="flex items-center gap-1 rounded-2xl border border-white/[0.08] bg-surface-1 p-1.5 shadow-lg backdrop-blur-xl overflow-x-auto scrollbar-none">
        {[
          { id: "all" as const, label: "All Settings", icon: SlidersHorizontal },
          { id: "project" as const, label: "Project & Maintenance", icon: Folder },
          { id: "metadata" as const, label: "Custom Categories", icon: Sliders, badge: libraryConfig.fields.length },
          { id: "display" as const, label: "Visual & Display", icon: Eye, badge: activeDisplayTweaksCount },
          { id: "media-wall" as const, label: "Media Wall", icon: Play },
          { id: "censor" as const, label: "AI Privacy & Sorter", icon: Shield },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition-all shrink-0 cursor-pointer ${
                isActive
                  ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-sm)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-mono ${
                    isActive ? "bg-black/20 text-current" : "bg-[var(--surface-3)] text-[var(--text-tertiary)]"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content Panels */}
      <div className="space-y-8">
        {(activeTab === "all" || activeTab === "project") && (
          <ProjectSettingsTab
            videoLibraryPath={videoLibraryPath}
            activeProject={activeProject}
            onProjectRenamed={onProjectRenamed}
          />
        )}

        {(activeTab === "all" || activeTab === "metadata") && (
          <CategoriesSettingsTab
            videoLibraryPath={videoLibraryPath}
            libraryConfig={libraryConfig}
            onUpdateLibraryConfig={onUpdateLibraryConfig}
          />
        )}

        {(activeTab === "all" || activeTab === "display") && (
          <DisplaySettingsTab />
        )}

        {(activeTab === "all" || activeTab === "media-wall") && (
          <MediaWallSettingsTab
            videoLibraryPath={videoLibraryPath}
          />
        )}

        {(activeTab === "all" || activeTab === "censor") && (
          <PrivacySettingsTab
            videoLibraryPath={videoLibraryPath}
          />
        )}
      </div>
    </div>
  );
}
