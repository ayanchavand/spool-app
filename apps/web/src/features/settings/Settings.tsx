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
  PRESET_SCHEMAS,
  HOVER_DELAY_OPTIONS,
} from "./constants";
import type { TabType, SettingsProps } from "./types";
import { FeaturesSettingsTab } from "./components/FeaturesSettingsTab";
import { ProjectSettingsTab } from "./components/ProjectSettingsTab";
import { CategoriesSettingsTab } from "./components/CategoriesSettingsTab";
import { DisplaySettingsTab } from "./components/DisplaySettingsTab";
import { MediaWallSettingsTab } from "./components/MediaWallSettingsTab";
import { useFeatures, APP_FEATURES } from "../../lib/featuresContext";
import { Input } from "../../components/ui";

// Re-export storage keys and types for backwards compatibility
export {
  showTitleInListKey,
  showTitleInBoardKey,
  focusBlurEnabledKey,
  PRESET_SCHEMAS,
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

  const { features } = useFeatures();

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

  const currentTab = activeTab;

  const tabList = useMemo(() => {
    const items: Array<{
      id: TabType;
      label: string;
      icon: typeof SlidersHorizontal;
      badge?: number | string;
      shortcutKey: string;
    }> = [
      { id: "all", label: "All Settings", icon: SlidersHorizontal, shortcutKey: "1" },
      { id: "features", label: "Creative Tools", icon: Sparkles, badge: activeFeaturesCount, shortcutKey: "2" },
      { id: "project", label: "Project & Library", icon: Folder, shortcutKey: "3" },
      { id: "metadata", label: "Tags & Categories", icon: Sliders, badge: libraryConfig.fields.length, shortcutKey: "4" },
      { id: "display", label: "Appearance & Display", icon: Eye, badge: activeDisplayTweaksCount, shortcutKey: "5" },
      { id: "media-wall", label: "Media Wall & Playback", icon: Play, shortcutKey: "6" },
    ];
    return items;
  }, [activeFeaturesCount, libraryConfig.fields.length, activeDisplayTweaksCount]);

  // Comprehensive Search Index across all setting items
  const allSearchableItems: SearchResultItem[] = useMemo(() => {
    const items: SearchResultItem[] = [];

    // 1. Features / Creative Tools
    APP_FEATURES.forEach((f) => {
      items.push({
        id: `feat-${f.id}`,
        tab: "features",
        tabLabel: "Creative Tools",
        title: f.name,
        description: f.description,
        tags: [f.category, ...(f.badge ? [f.badge] : [])],
        icon: Sparkles,
      });
    });

    // 2. Project & Library
    items.push({
      id: "project-rename",
      tab: "project",
      tabLabel: "Project & Library",
      title: "Rename Project",
      description: "Change your project's display name and library title.",
      tags: ["rename", "name", "title", "workspace", "project"],
      icon: Folder,
    });
    items.push({
      id: "project-thumbnails",
      tab: "project",
      tabLabel: "Project & Library",
      title: "Refresh Video Cover Images",
      description: "Pick fresh preview frames for all video folders in your library.",
      tags: ["thumbnails", "covers", "previews", "extract", "frames", "images"],
      icon: Folder,
    });
    items.push({
      id: "project-location",
      tab: "project",
      tabLabel: "Project & Library",
      title: "Switch Library Folder Location",
      description: "Change the root folder where your reference art and video files are stored.",
      tags: ["folder", "storage", "directory", "switch", "location", "path", "root"],
      icon: Folder,
    });

    // 3. Tags & Custom Categories
    libraryConfig.fields.forEach((field) => {
      items.push({
        id: `field-${field.name}`,
        tab: "metadata",
        tabLabel: "Tags & Categories",
        title: `${field.name} (${field.type === "video" ? "For Videos" : field.type === "clip" ? "For Clips" : "For Folders"})`,
        description: `Options: ${field.values.join(", ")}`,
        tags: [field.type, field.group || "uncategorized", ...field.values],
        icon: Sliders,
      });
    });
    items.push({
      id: "categories-refresh-tags",
      tab: "metadata",
      tabLabel: "Tags & Categories",
      title: "Clean & Refresh Library Tags",
      description: "Cleans up unused tags and syncs tags with your folder organization.",
      tags: ["refresh", "clean", "reset", "rebuild", "tags", "categories"],
      icon: Sliders,
    });

    // 4. Appearance & Display
    items.push({
      id: "display-theme",
      tab: "display",
      tabLabel: "Appearance & Display",
      title: "Studio Color Themes & Appearance",
      description: "Choose dark/light studio themes and accent color palettes.",
      tags: ["theme", "color", "accent", "appearance", "dark", "palette"],
      icon: Eye,
    });
    items.push({
      id: "display-list-titles",
      tab: "display",
      tabLabel: "Appearance & Display",
      title: "Show Folder Names in List View",
      description: "Show folder names directly below thumbnails in the compact list view.",
      tags: ["list", "titles", "labels", "names"],
      icon: Eye,
    });
    items.push({
      id: "display-board-titles",
      tab: "display",
      tabLabel: "Appearance & Display",
      title: "Show Titles on Board Cards",
      description: "Show reference titles when hovering over cards in Board and Moodboard views.",
      tags: ["board", "kanban", "overlay", "titles", "cards"],
      icon: Eye,
    });
    items.push({
      id: "display-focus-blur",
      tab: "display",
      tabLabel: "Appearance & Display",
      title: "Focus Mode (Distraction-Free Blur)",
      description: "Gently blurs reference thumbnails until you hover over them to help you focus.",
      tags: ["focus", "blur", "privacy", "hide", "distraction"],
      icon: Eye,
    });

    // 5. Media Wall & Playback
    items.push({
      id: "media-hover-delay",
      tab: "media-wall",
      tabLabel: "Media Wall & Playback",
      title: "Hover Video Playback Speed",
      description: "Set how quickly video references start playing when your mouse hovers over them.",
      tags: ["hover", "delay", "preview", "playback", "video", "speed"],
      icon: Play,
    });
    items.push({
      id: "media-rescan",
      tab: "media-wall",
      tabLabel: "Media Wall & Playback",
      title: "Rescan Library for New Files",
      description: "Find newly added reference images, GIFs, and videos from your folders.",
      tags: ["rescan", "sync", "refresh", "scan", "media", "new"],
      icon: Play,
    });

    return items;
  }, [libraryConfig.fields]);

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
      <div className="relative overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-6 md:p-8 shadow-2xl backdrop-blur-2xl">
        <div className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-[var(--mesh-1)] blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-[var(--mesh-2)] blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-muted)] border border-[var(--accent-border)] shadow-sm text-[var(--accent)] shrink-0">
                <SettingsIcon className="h-7 w-7" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Settings & Preferences</h1>
                </div>
                <p className="text-xs text-[var(--text-tertiary)] mt-1 max-w-lg">
                  Customize your creative tools, reference tags, studio themes, playback speed, and distraction-free mode.
                </p>
              </div>
            </div>

            {/* Active Project Path Status Card */}
            {videoLibraryPath ? (
              <div className="flex items-center gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-2)] p-3.5 backdrop-blur-md">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent-border)]">
                  <Folder className="h-4 w-4" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-[var(--accent)] font-bold">
                      Active Project
                    </span>
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                  </div>
                  <p className="font-mono text-xs text-[var(--text-primary)] truncate max-w-[200px]" title={videoLibraryPath}>
                    {videoLibraryPath}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-muted)] p-3.5 text-[var(--text-primary)]">
                <AlertCircle className="h-5 w-5 shrink-0 text-[var(--accent)]" />
                <span className="text-xs font-mono">No reference project selected.</span>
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
                  ? "border-[var(--accent)] bg-[var(--accent-muted)] shadow-sm"
                  : "border-[var(--border-subtle)] bg-[var(--surface-2)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-3)]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="block font-mono text-[10px] uppercase text-[var(--text-tertiary)] group-hover:text-[var(--text-primary)] transition-colors">
                  Creative Tools
                </span>
                <ArrowUpRight size={12} className="text-[var(--text-ghost)] group-hover:text-[var(--accent)] transition-colors" />
              </div>
              <span className="font-mono text-xl font-bold text-[var(--text-primary)] mt-1 block">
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
                  ? "border-[var(--accent)] bg-[var(--accent-muted)] shadow-sm"
                  : "border-[var(--border-subtle)] bg-[var(--surface-2)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-3)]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="block font-mono text-[10px] uppercase text-[var(--text-tertiary)] group-hover:text-[var(--text-primary)] transition-colors">Video Tags</span>
                <ArrowUpRight size={12} className="text-[var(--text-ghost)] group-hover:text-[var(--accent)] transition-colors" />
              </div>
              <span className="font-mono text-xl font-bold text-[var(--text-primary)] mt-1 block">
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
                  ? "border-[var(--accent)] bg-[var(--accent-muted)] shadow-sm"
                  : "border-[var(--border-subtle)] bg-[var(--surface-2)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-3)]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="block font-mono text-[10px] uppercase text-[var(--text-tertiary)] group-hover:text-[var(--text-primary)] transition-colors">Clip Tags</span>
                <ArrowUpRight size={12} className="text-[var(--text-ghost)] group-hover:text-[var(--accent)] transition-colors" />
              </div>
              <span className="font-mono text-xl font-bold text-[var(--text-primary)] mt-1 block">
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
                  ? "border-[var(--accent)] bg-[var(--accent-muted)] shadow-sm"
                  : "border-[var(--border-subtle)] bg-[var(--surface-2)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-3)]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="block font-mono text-[10px] uppercase text-[var(--text-tertiary)] group-hover:text-[var(--text-primary)] transition-colors">Display & Theme</span>
                <ArrowUpRight size={12} className="text-[var(--text-ghost)] group-hover:text-[var(--accent)] transition-colors" />
              </div>
              <span className="font-mono text-xl font-bold text-[var(--text-primary)] mt-1 block">
                {activeDisplayTweaksCount} / 3
              </span>
            </motion.button>
          </div>
        </div>
      </div>

      {/* ── Search & Filter Bar ───────────────────────────────────────────── */}
      <div className="relative">
        <div className="relative flex items-center">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-ghost)] pointer-events-none" />
          <Input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search settings, tools, tags, themes, and playback options… (Press '/' to focus)"
            className="pl-10 pr-20 py-2.5 text-xs bg-[var(--surface-1)] border-[var(--border-default)] focus:border-[var(--accent)] rounded-2xl shadow-sm font-medium backdrop-blur-md text-[var(--text-primary)]"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--text-ghost)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
              title="Clear search (Esc)"
            >
              <X size={14} />
            </button>
          ) : (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 font-mono text-[10px] text-[var(--text-ghost)] pointer-events-none">
              <kbd className="px-1.5 py-0.5 rounded bg-[var(--surface-3)] border border-[var(--border-subtle)] text-[var(--text-tertiary)]">/</kbd>
            </div>
          )}
        </div>

        {/* Live Search Results Dropdown Overlay */}
        {searchQuery.trim() && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute left-0 right-0 top-full mt-2 z-40 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-1)] p-3 shadow-2xl backdrop-blur-2xl max-h-80 overflow-y-auto space-y-1.5"
          >
            <div className="flex items-center justify-between px-2 pb-2 border-b border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-tertiary)]">
              <span>Matching Settings ({searchResults.length})</span>
              <span>Click to jump to setting</span>
            </div>

            {searchResults.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--text-tertiary)] space-y-1">
                <p>No matching settings found for "{searchQuery}".</p>
                <p className="text-[11px]">Try searching for "theme", "tags", "gesture", "preview", or "blur".</p>
              </div>
            ) : (
              searchResults.map((res) => {
                const Icon = res.icon;
                return (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => handleSelectSearchResult(res)}
                    className="w-full text-left p-2.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-3)] border border-transparent hover:border-[var(--border-default)] transition-all flex items-center justify-between gap-3 group cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2 rounded-lg bg-[var(--accent-muted)] text-[var(--accent)] group-hover:scale-105 transition-transform shrink-0">
                        <Icon size={14} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
                            {res.title}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-[var(--surface-3)] text-[var(--text-tertiary)] border border-[var(--border-subtle)]">
                            {res.tabLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-tertiary)] truncate mt-0.5">
                          {res.description}
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight size={14} className="text-[var(--text-ghost)] group-hover:text-[var(--accent)] shrink-0 transition-colors" />
                  </button>
                );
              })
            )}
          </motion.div>
        )}
      </div>

      {/* ── Sticky Blurred Navigation Tab Bar ─────────────────────────────── */}
      <div className="sticky top-3 z-30 flex items-center gap-1 rounded-2xl border border-[var(--border-default)] bg-[var(--tab-bg)] p-1.5 shadow-xl backdrop-blur-xl overflow-x-auto scrollbar-none">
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
                  ? "text-[var(--tab-active-text)] font-semibold shadow-xs"
                  : "text-[var(--tab-inactive-text)] hover:text-[var(--tab-inactive-hover-text)] hover:bg-[var(--surface-3)]"
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId="activeSettingsTabPill"
                  className="absolute inset-0 rounded-xl bg-[var(--tab-active-bg)] border border-[var(--accent-border)]"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                />
              )}
              <Icon className="h-4 w-4 relative z-10" />
              <span className="relative z-10">{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`relative z-10 rounded-full px-2 py-0.5 text-[10px] font-mono border ${
                    isActive
                      ? "bg-[var(--surface-0)]/20 text-[var(--tab-active-text)] border-[var(--tab-active-text)]/30"
                      : "bg-[var(--surface-3)] text-[var(--text-tertiary)] border-[var(--border-subtle)]"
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
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
