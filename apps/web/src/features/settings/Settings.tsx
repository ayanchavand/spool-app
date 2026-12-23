import React, { useState, useMemo } from "react";
import {
  showTitleInListKey,
  showTitleInBoardKey,
  focusBlurEnabledKey,
  PRESET_SCHEMAS,
  HOVER_DELAY_OPTIONS,
} from "./constants";
import type { TabType, SettingsProps } from "./types";
import { FeaturesSettingsTab } from "./components/FeaturesSettingsTab";
import { ProjectSettingsTab } from "./components/ProjectSettingsTab";
import { CategoriesSettingsTab } from "./components/CategoriesSettingsTab";
import { DisplaySettingsTab } from "./components/DisplaySettingsTab";
import { MediaWallSettingsTab } from "./components/MediaWallSettingsTab";
import { useFeatures } from "../../lib/featuresContext";

// Re-export storage keys and types for backwards compatibility
export {
  showTitleInListKey,
  showTitleInBoardKey,
  focusBlurEnabledKey,
  PRESET_SCHEMAS,
  HOVER_DELAY_OPTIONS,
};
export type { TabType, SettingsProps };

export function Settings({
  videoLibraryPath,
  activeProject,
  libraryConfig,
  onUpdateLibraryConfig,
  onProjectRenamed,
  onSelectProject,
}: SettingsProps) {
  const [activeTab, setActiveTab] = useState<TabType>("features");
  const { features } = useFeatures();

  const activeFeaturesCount = useMemo(() => {
    return Object.values(features).filter(Boolean).length;
  }, [features]);

  const tabList = useMemo(() => {
    return [
      { id: "features" as TabType, label: "Creative Tools", badge: activeFeaturesCount },
      { id: "project" as TabType, label: "Project & Storage" },
      { id: "metadata" as TabType, label: "Tags & Categories", badge: libraryConfig.fields.length },
      { id: "display" as TabType, label: "Appearance" },
      { id: "media-wall" as TabType, label: "Playback" },
    ];
  }, [activeFeaturesCount, libraryConfig.fields.length]);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 px-4 sm:px-6 py-4 animate-[rv-fade-up_0.15s_ease-out_both]">
      {/* ── Minimal Flat Tab Bar ───────────────────────────────────────────── */}
      <div className="flex items-center border-b border-[var(--border-default)] bg-[var(--surface-1)] overflow-x-auto scrollbar-none rounded-none">
        {tabList.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex items-center gap-2 rounded-none px-4 py-2.5 text-xs font-mono transition-colors shrink-0 cursor-pointer border-b-2 -mb-[1px] ${
                isActive
                  ? "border-b-[var(--accent)] text-[var(--text-primary)] font-semibold bg-[var(--surface-2)]"
                  : "border-b-transparent text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.2 text-[9px] font-mono rounded-none ${
                    isActive
                      ? "bg-[var(--accent-muted)] text-[var(--accent)] font-bold"
                      : "bg-[var(--surface-3)] text-[var(--text-ghost)]"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Tab Content Panels ───────────────────────────────────────────── */}
      <div>
        {activeTab === "features" && (
          <FeaturesSettingsTab onNavigateTab={(targetTab) => setActiveTab(targetTab)} />
        )}

        {activeTab === "project" && (
          <ProjectSettingsTab
            videoLibraryPath={videoLibraryPath}
            activeProject={activeProject}
            onProjectRenamed={onProjectRenamed}
            onSelectProject={onSelectProject}
          />
        )}

        {activeTab === "metadata" && (
          <CategoriesSettingsTab
            videoLibraryPath={videoLibraryPath}
            libraryConfig={libraryConfig}
            onUpdateLibraryConfig={onUpdateLibraryConfig}
          />
        )}

        {activeTab === "display" && <DisplaySettingsTab />}

        {activeTab === "media-wall" && (
          <MediaWallSettingsTab videoLibraryPath={videoLibraryPath} />
        )}
      </div>
    </div>
  );
}
