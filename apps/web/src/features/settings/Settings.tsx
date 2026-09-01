import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  Settings as SettingsIcon,
  AlertCircle,
  Sliders,
  Play,
  Eye,
  Folder,
  SlidersHorizontal,
  Shield,
  Sparkles,
  Search,
  X,
  ArrowUpRight,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import {
  showTitleInListKey,
  showTitleInBoardKey,
  focusBlurEnabledKey,
  defaultCensorStyleKey,
  censorStyleOptionsKey,
  onlyCensoredKey,
  featureCensoringKey,
  PRESET_SCHEMAS,
  SORT_PRESET_OPTIONS,
  HOVER_DELAY_OPTIONS,
} from "./constants";
import type { TabType, SettingsProps } from "./types";
import { FeaturesSettingsTab } from "./components/FeaturesSettingsTab";
import { ProjectSettingsTab } from "./components/ProjectSettingsTab";
import { CategoriesSettingsTab } from "./components/CategoriesSettingsTab";
import { DisplaySettingsTab } from "./components/DisplaySettingsTab";
import { MediaWallSettingsTab } from "./components/MediaWallSettingsTab";
import { PrivacySettingsTab } from "./components/PrivacySettingsTab";
import { useFeatures, APP_FEATURES } from "../../lib/featuresContext";
import { Input } from "../../components/ui";

// Re-export storage keys and types for backwards compatibility
export {
  showTitleInListKey,
  showTitleInBoardKey,
  focusBlurEnabledKey,
  defaultCensorStyleKey,
  censorStyleOptionsKey,
  onlyCensoredKey,
  featureCensoringKey,
  PRESET_SCHEMAS,
  SORT_PRESET_OPTIONS,
  HOVER_DELAY_OPTIONS,
};
export type { TabType, SettingsProps };

interface SearchResultItem {
  id: string;
  tab: TabType;
  tabLabel: string;
  title: string;
  description: string;
  tags?: string[];
  icon: typeof SlidersHorizontal;
}

export function Settings({
  videoLibraryPath,
  activeProject,
  libraryConfig,
  onUpdateLibraryConfig,
  onProjectRenamed,
}: SettingsProps) {
  const [activeTab, setActiveTab] = useState<TabType>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  const { isFeatureEnabled, features } = useFeatures();
  const censoringEnabled = isFeatureEnabled("censoring");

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

  const activeFeaturesCount = useMemo(() => {
    return Object.values(features).filter(Boolean).length;
  }, [features]);

  // If user disables censoring while on the censor tab, reset to features tab
  const currentTab = !censoringEnabled && activeTab === "censor" ? "features" : activeTab;

  const tabList = useMemo(() => {
    const items: Array<{
      id: TabType;
      label: string;
      icon: typeof SlidersHorizontal;
      badge?: number | string;
      shortcutKey: string;
    }> = [
      { id: "all", label: "All Settings", icon: SlidersHorizontal, shortcutKey: "1" },
      { id: "features", label: "Features", icon: Sparkles, badge: activeFeaturesCount, shortcutKey: "2" },
      { id: "project", label: "Project & Maintenance", icon: Folder, shortcutKey: "3" },
      { id: "metadata", label: "Custom Categories", icon: Sliders, badge: libraryConfig.fields.length, shortcutKey: "4" },
      { id: "display", label: "Visual & Display", icon: Eye, badge: activeDisplayTweaksCount, shortcutKey: "5" },
      { id: "media-wall", label: "Media Wall", icon: Play, shortcutKey: "6" },
    ];
    if (censoringEnabled) {
      items.push({ id: "censor", label: "AI Privacy & Sorter", icon: Shield, shortcutKey: "7" });
    }
    return items;
  }, [activeFeaturesCount, libraryConfig.fields.length, activeDisplayTweaksCount, censoringEnabled]);

  // Comprehensive Search Index across all setting items
  const allSearchableItems: SearchResultItem[] = useMemo(() => {
    const items: SearchResultItem[] = [];

    // 1. Features
    APP_FEATURES.forEach((f) => {
      items.push({
        id: `feat-${f.id}`,
        tab: "features",
        tabLabel: "Features",
        title: f.name,
        description: f.description,
        tags: [f.category, ...(f.badge ? [f.badge] : [])],
        icon: Sparkles,
      });
    });

    // 2. Project
    items.push({
      id: "project-rename",
      tab: "project",
      tabLabel: "Project & Maintenance",
      title: "Rename Project Workspace",
      description: "Change the active project title and refresh workspace headers.",
      tags: ["rename", "name", "title", "workspace"],
      icon: Folder,
    });
    items.push({
      id: "project-thumbnails",
      tab: "project",
      tabLabel: "Project & Maintenance",
      title: "Regenerate Video Cover Thumbnails",
      description: "Re-extract randomized preview frames for all video reference folders.",
      tags: ["thumbnails", "covers", "previews", "extract"],
      icon: Folder,
    });

    // 3. Custom Categories
    libraryConfig.fields.forEach((field) => {
      items.push({
        id: `field-${field.name}`,
        tab: "metadata",
        tabLabel: "Custom Categories",
        title: `${field.name} (${field.type === "video" ? "For Videos" : field.type === "clip" ? "For Clips" : "For Folders"})`,
        description: `Options: ${field.values.join(", ")}`,
        tags: [field.type, field.group || "uncategorized", ...field.values],
        icon: Sliders,
      });
    });
    items.push({
      id: "categories-refresh-tags",
      tab: "metadata",
      tabLabel: "Custom Categories",
      title: "Refresh All Tags & Categories",
      description: "Cleans up outdated or unused tags and updates tags from your folder structure.",
      tags: ["refresh", "clean", "reset", "rebuild"],
      icon: Sliders,
    });

    // 4. Visual & Display
    items.push({
      id: "display-theme",
      tab: "display",
      tabLabel: "Visual & Display",
      title: "Visual Theme & Color Presets",
      description: "Customize studio themes, accent colors, glass layers, and contrast.",
      tags: ["theme", "color", "accent", "appearance", "dark"],
      icon: Eye,
    });
    items.push({
      id: "display-list-titles",
      tab: "display",
      tabLabel: "Visual & Display",
      title: "Show Titles in List View",
      description: "Display folder title directly underneath thumbnail in the list view.",
      tags: ["list", "titles", "labels"],
      icon: Eye,
    });
    items.push({
      id: "display-board-titles",
      tab: "display",
      tabLabel: "Visual & Display",
      title: "Show Titles in Board View",
      description: "Display video folder titles in hover overlay cards on Board grids.",
      tags: ["board", "kanban", "overlay"],
      icon: Eye,
    });
    items.push({
      id: "display-focus-blur",
      tab: "display",
      tabLabel: "Visual & Display",
      title: "Focus Mode (Thumbnail Blur)",
      description: "Applies a soft privacy blur to media thumbnails across library grids.",
      tags: ["focus", "blur", "privacy", "hide"],
      icon: Eye,
    });

    // 5. Media Wall
    items.push({
      id: "media-hover-delay",
      tab: "media-wall",
      tabLabel: "Media Wall",
      title: "Video Hover-Preview Delay",
      description: "Controls hover delay before inline video streams start playing (Instant to 1.5s).",
      tags: ["hover", "delay", "preview", "playback", "video"],
      icon: Play,
    });
    items.push({
      id: "media-rescan",
      tab: "media-wall",
      tabLabel: "Media Wall",
      title: "Rescan Media Library",
      description: "Sync all newly added images, GIFs, and videos from your storage.",
      tags: ["rescan", "sync", "refresh", "scan"],
      icon: Play,
    });

    // 6. Privacy & Sorter
    if (censoringEnabled) {
      items.push({
        id: "censor-engine",
        tab: "censor",
        tabLabel: "AI Privacy & Sorter",
        title: "AI Detection Engine Status",
        description: "Local AI censor service running on your computer for private frame scanning.",
        tags: ["ai", "censor", "status", "python", "service"],
        icon: Shield,
      });
      items.push({
        id: "censor-auto-sorter",
        tab: "censor",
        tabLabel: "AI Privacy & Sorter",
        title: "AI Media Sorter & Filter Rules",
        description: "Filter and auto-organize reference media based on AI detection rules.",
        tags: ["sorter", "rules", "filter", "auto-sort", "organize"],
        icon: Shield,
      });
    }

    return items;
  }, [libraryConfig.fields, censoringEnabled]);

  // Filtered search results
  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase().trim();
    return allSearchableItems.filter((item) => {
      const matchTitle = item.title.toLowerCase().includes(q);
      const matchDesc = item.description.toLowerCase().includes(q);
      const matchTags = item.tags?.some((t) => t.toLowerCase().includes(q));
      const matchTab = item.tabLabel.toLowerCase().includes(q);
      return matchTitle || matchDesc || matchTags || matchTab;
    });
  }, [allSearchableItems, searchQuery]);

  // Keyboard navigation listener for shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput =
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable;

      // "/" shortcut to focus search
      if (e.key === "/" && !isInput && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      // "Escape" to clear search
      if (e.key === "Escape" && searchQuery) {
        setSearchQuery("");
        searchInputRef.current?.blur();
        return;
      }

      // Number keys 1-7 to switch tabs when not typing
      if (!isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const num = parseInt(e.key, 10);
        if (!isNaN(num) && num >= 1 && num <= tabList.length) {
          const targetTab = tabList[num - 1];
          if (targetTab) {
            e.preventDefault();
            setActiveTab(targetTab.id);
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [searchQuery, tabList]);

  const handleSelectSearchResult = (result: SearchResultItem) => {
    setActiveTab(result.tab);
    setSearchQuery("");
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-8 px-4 sm:px-6 md:px-8 py-8 animate-[rv-fade-up_0.35s_ease-out_both]">
      {/* ── Ambient Lumina Hero Header ────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-surface-1 p-6 md:p-8 shadow-2xl backdrop-blur-2xl">
        <div className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-gradient-to-br from-amber-500/20 via-purple-500/10 to-transparent blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-gradient-to-tr from-cyan-500/10 via-amber-500/10 to-transparent blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 border border-amber-500/30 shadow-[0_0_20px_rgba(245,158,11,0.15)] text-amber-400 shrink-0">
                <SettingsIcon className="h-7 w-7" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight text-white">Settings & Preferences</h1>
                </div>
                <p className="text-xs text-[var(--text-tertiary)] mt-1 max-w-lg">
                  Customize modular features, categories and tags, visual themes, media wall options, and privacy tools.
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
                      Active Project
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
                <span className="text-xs font-mono">No active project selected.</span>
              </div>
            )}
          </div>

          {/* Quick Stat Interactive Counter Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            {/* 1. Features Jump Card */}
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setActiveTab("features")}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer group ${
                currentTab === "features"
                  ? "border-amber-400/50 bg-amber-400/10 shadow-sm"
                  : "border-white/[0.06] bg-white/[0.02] hover:border-amber-500/30 hover:bg-white/[0.04]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="block font-mono text-[10px] uppercase text-[var(--text-tertiary)] group-hover:text-amber-300 transition-colors">
                  Active Features
                </span>
                <ArrowUpRight size={12} className="text-white/30 group-hover:text-amber-400 transition-colors" />
              </div>
              <span className="font-mono text-xl font-bold text-white mt-1 block">
                {activeFeaturesCount} Active
              </span>
            </motion.button>

            {/* 2. Video Properties Jump Card */}
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setActiveTab("metadata")}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer group ${
                currentTab === "metadata"
                  ? "border-amber-400/50 bg-amber-400/10 shadow-sm"
                  : "border-white/[0.06] bg-white/[0.02] hover:border-amber-500/30 hover:bg-white/[0.04]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="block font-mono text-[10px] uppercase text-amber-400">Video Properties</span>
                <ArrowUpRight size={12} className="text-white/30 group-hover:text-amber-400 transition-colors" />
              </div>
              <span className="font-mono text-xl font-bold text-amber-300 mt-1 block">
                {videoCategoriesCount}
              </span>
            </motion.button>

            {/* 3. Clip Properties Jump Card */}
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setActiveTab("metadata")}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer group ${
                currentTab === "metadata"
                  ? "border-purple-400/50 bg-purple-400/10 shadow-sm"
                  : "border-white/[0.06] bg-white/[0.02] hover:border-purple-500/30 hover:bg-white/[0.04]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="block font-mono text-[10px] uppercase text-purple-400">Clip Properties</span>
                <ArrowUpRight size={12} className="text-white/30 group-hover:text-purple-400 transition-colors" />
              </div>
              <span className="font-mono text-xl font-bold text-purple-300 mt-1 block">
                {clipCategoriesCount}
              </span>
            </motion.button>

            {/* 4. Display Options Jump Card */}
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setActiveTab("display")}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer group ${
                currentTab === "display"
                  ? "border-cyan-400/50 bg-cyan-400/10 shadow-sm"
                  : "border-white/[0.06] bg-white/[0.02] hover:border-cyan-500/30 hover:bg-white/[0.04]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="block font-mono text-[10px] uppercase text-cyan-400">Display Options</span>
                <ArrowUpRight size={12} className="text-white/30 group-hover:text-cyan-400 transition-colors" />
              </div>
              <span className="font-mono text-xl font-bold text-cyan-300 mt-1 block">
                {activeDisplayTweaksCount} / 3
              </span>
            </motion.button>
          </div>
        </div>
      </div>

      {/* ── Search & Filter Bar ───────────────────────────────────────────── */}
      <div className="relative">
        <div className="relative flex items-center">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none" />
          <Input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search all settings, toggles, categories & rules… (Press '/' to focus)"
            className="pl-10 pr-20 py-2.5 text-xs bg-surface-1/90 border-white/[0.08] focus:border-amber-400 rounded-2xl shadow-sm font-medium backdrop-blur-md"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-white/40 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Clear search (Esc)"
            >
              <X size={14} />
            </button>
          ) : (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 font-mono text-[10px] text-white/30 pointer-events-none">
              <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10">/</kbd>
            </div>
          )}
        </div>

        {/* Live Search Results Dropdown Overlay */}
        {searchQuery.trim() && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute left-0 right-0 top-full mt-2 z-40 rounded-2xl border border-white/15 bg-surface-1/95 p-3 shadow-2xl backdrop-blur-2xl max-h-80 overflow-y-auto space-y-1.5"
          >
            <div className="flex items-center justify-between px-2 pb-2 border-b border-white/10 text-[11px] font-mono text-white/50">
              <span>Matching Settings ({searchResults.length})</span>
              <span>Click to jump directly</span>
            </div>

            {searchResults.length === 0 ? (
              <div className="py-6 text-center text-xs text-white/40 space-y-1">
                <p>No matching settings found for "{searchQuery}".</p>
                <p className="text-[11px]">Try searching for "theme", "tags", "hover", "blur", or "censor".</p>
              </div>
            ) : (
              searchResults.map((res) => {
                const Icon = res.icon;
                return (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => handleSelectSearchResult(res)}
                    className="w-full text-left p-2.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.08] border border-transparent hover:border-white/10 transition-all flex items-center justify-between gap-3 group cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 group-hover:scale-105 transition-transform shrink-0">
                        <Icon size={14} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-white group-hover:text-amber-300 transition-colors truncate">
                            {res.title}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-white/[0.06] text-white/50 border border-white/10">
                            {res.tabLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-tertiary)] truncate mt-0.5">
                          {res.description}
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight size={14} className="text-white/30 group-hover:text-amber-400 shrink-0 transition-colors" />
                  </button>
                );
              })
            )}
          </motion.div>
        )}
      </div>

      {/* ── Sticky Blurred Navigation Tab Bar ─────────────────────────────── */}
      <div className="sticky top-3 z-30 flex items-center gap-1 rounded-2xl border border-white/[0.08] bg-surface-1/90 p-1.5 shadow-xl backdrop-blur-xl overflow-x-auto scrollbar-none">
        {tabList.map((tab) => {
          const Icon = tab.icon;
          const isActive = currentTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-all shrink-0 cursor-pointer ${
                isActive
                  ? "text-[var(--accent-text)] font-semibold shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId="activeSettingsTabPill"
                  className="absolute inset-0 rounded-xl bg-[var(--accent)]"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                />
              )}
              <Icon className="h-4 w-4 relative z-10" />
              <span className="relative z-10">{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`relative z-10 rounded-full px-2 py-0.5 text-[10px] font-mono ${
                    isActive ? "bg-black/20 text-current" : "bg-[var(--surface-3)] text-[var(--text-tertiary)]"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
              <span
                className={`relative z-10 hidden sm:inline-block font-mono text-[9px] opacity-40 ml-0.5`}
              >
                {tab.shortcutKey}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── Animated Tab Content Panels ──────────────────────────────────── */}
      <AnimatePresence mode="wait">
        <motion.div
          key={currentTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="space-y-8"
        >
          {(currentTab === "all" || currentTab === "features") && (
            <FeaturesSettingsTab
              onNavigateTab={(targetTab) => setActiveTab(targetTab)}
            />
          )}

          {(currentTab === "all" || currentTab === "project") && (
            <ProjectSettingsTab
              videoLibraryPath={videoLibraryPath}
              activeProject={activeProject}
              onProjectRenamed={onProjectRenamed}
            />
          )}

          {(currentTab === "all" || currentTab === "metadata") && (
            <CategoriesSettingsTab
              videoLibraryPath={videoLibraryPath}
              libraryConfig={libraryConfig}
              onUpdateLibraryConfig={onUpdateLibraryConfig}
            />
          )}

          {(currentTab === "all" || currentTab === "display") && (
            <DisplaySettingsTab />
          )}

          {(currentTab === "all" || currentTab === "media-wall") && (
            <MediaWallSettingsTab
              videoLibraryPath={videoLibraryPath}
            />
          )}

          {(currentTab === "all" || currentTab === "censor") && censoringEnabled && (
            <PrivacySettingsTab
              videoLibraryPath={videoLibraryPath}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
