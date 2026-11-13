import { useRef, useEffect, useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Star,
  X,
  Folder,
  ChevronRight,
  ChevronDown,
  Check,
  FolderOpen,
  Tag,
  SlidersHorizontal,
  Grid3x3,
  Grid2x2,
  LayoutGrid as LucideLayoutGrid,
  User,
  Trees,
  Sword,
  Camera,
  Box,
  Shield,
  Flame,
  Sliders,
  Sparkles,
  Layers,
  Package,
} from "lucide-react";
import {
  EllipsisIcon,
  TvIcon,
  LayoutGridIcon,
  ShuffleIcon,
  RefreshCwIcon,
  SlidersHorizontalIcon,
} from "@animateicons/react/lucide";
import type { FeedMediaType, GridDensity, SortOption } from "./types";
import type { LibraryConfig } from "@reference-vault/shared";
import { motionPhysics } from "../../lib/motionTokens";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string; size?: number }>> = {
  User,
  Trees,
  Sword,
  Camera,
  Box,
  Shield,
  Flame,
  Tag,
  Sliders,
  Sparkles,
  Layers,
};

function getGroupIcon(iconName?: string) {
  if (iconName && ICON_MAP[iconName]) {
    return ICON_MAP[iconName];
  }
  return Package;
}

interface Counts {
  all: number;
  video: number;
  clip: number;
  image: number;
  gif: number;
  favorites: number;
  uncategorized?: number;
}

interface FeedFilterBarProps {
  filterType: "all" | FeedMediaType;
  setFilterType: (t: "all" | FeedMediaType) => void;
  onlyFavorites: boolean;
  setOnlyFavorites: (v: boolean) => void;
  selectedTag: string | null;
  setSelectedTag: (t: string | null) => void;
  selectedAttributes: Record<string, string[]>;
  onToggleAttributeFilter: (attrKey: string, val: string) => void;
  onClearAttributeFilter: (attrKey?: string) => void;
  libraryConfig?: LibraryConfig | null;
  searchQuery: string;
  counts: Counts;
  allTags: string[];
  hasActiveFilters: boolean;
  onClearAll: () => void;
  onResetVisibleLimit: () => void;
  // Controls passed into the 3-dots action box
  gridDensity: GridDensity;
  setGridDensity: (d: GridDensity) => void;
  sortOption: SortOption;
  setSortOption: (s: SortOption) => void;
  feedViewMode: "feed" | "grid";
  onChangeFeedViewMode: (m: "feed" | "grid") => void;
  onShuffle: () => void;
  onRefresh: () => void;
  isLoading: boolean;
  /** Search input rendered first in the toolbar row */
  searchSlot?: React.ReactNode;
}

export function FeedFilterBar({
  filterType,
  setFilterType,
  onlyFavorites,
  setOnlyFavorites,
  selectedTag,
  setSelectedTag,
  selectedAttributes,
  onToggleAttributeFilter,
  onClearAttributeFilter,
  libraryConfig,
  searchQuery,
  counts,
  allTags,
  hasActiveFilters,
  onClearAll,
  onResetVisibleLimit,
  gridDensity,
  setGridDensity,
  sortOption,
  setSortOption,
  feedViewMode,
  onChangeFeedViewMode,
  onShuffle,
  onRefresh,
  isLoading,
  searchSlot,
}: FeedFilterBarProps) {
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const attrBarRef = useRef<HTMLDivElement | null>(null);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);

  const [showFolderDropdown, setShowFolderDropdown] = useState(false);
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const actionsCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleActionsMouseEnter = () => {
    if (actionsCloseTimerRef.current) {
      clearTimeout(actionsCloseTimerRef.current);
      actionsCloseTimerRef.current = null;
    }
    setShowActionsMenu(true);
  };

  const handleActionsMouseLeave = () => {
    if (actionsCloseTimerRef.current) {
      clearTimeout(actionsCloseTimerRef.current);
    }
    actionsCloseTimerRef.current = setTimeout(() => {
      setShowActionsMenu(false);
    }, 180);
  };

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowFolderDropdown(false);
      }
      if (attrBarRef.current && !attrBarRef.current.contains(e.target as Node)) {
        setShowFiltersPanel(false);
      }
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setShowActionsMenu(false);
      }
    };
    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowFolderDropdown(false);
        setShowFiltersPanel(false);
        setShowActionsMenu(false);
      }
    };
    if (showFolderDropdown || showFiltersPanel || showActionsMenu) {
      document.addEventListener("mousedown", handler);
      document.addEventListener("keydown", keyHandler);
    }
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", keyHandler);
    };
  }, [showFolderDropdown, showFiltersPanel, showActionsMenu]);

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (actionsCloseTimerRef.current) clearTimeout(actionsCloseTimerRef.current);
    };
  }, []);

  const availableAttributeGroups = useMemo(() => {
    if (!libraryConfig) return [];
    const groups = (libraryConfig.groups || []).filter((g) => g.enabled !== false);
    const fields = libraryConfig.fields || [];

    const activeGrpIds = new Set(groups.map((g) => g.id.toLowerCase()));
    const activeGrpNames = new Set(groups.map((g) => g.name.toLowerCase()));

    const result: Array<{
      id: string;
      name: string;
      icon?: string;
      fields: Array<{ name: string; isMulti?: boolean; values: string[] }>;
    }> = [];

    for (const grp of groups) {
      const grpFields = fields.filter(
        (f) =>
          f.group &&
          (f.group === grp.id || f.group.toLowerCase() === grp.name.toLowerCase()) &&
          f.values &&
          f.values.length > 0
      );
      if (grpFields.length > 0) {
        result.push({
          id: grp.id,
          name: grp.name,
          icon: grp.icon,
          fields: grpFields,
        });
      }
    }

    const ungrouped = fields.filter(
      (f) =>
        (!f.group ||
          (!activeGrpIds.has(f.group.toLowerCase()) &&
            !activeGrpNames.has(f.group.toLowerCase()))) &&
        f.values &&
        f.values.length > 0
    );
    if (ungrouped.length > 0) {
      result.push({
        id: "__general__",
        name: "Custom Properties",
        icon: "Tag",
        fields: ungrouped,
      });
    }

    return result;
  }, [libraryConfig]);

  const tabs: { id: "all" | FeedMediaType; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "video", label: "Videos", count: counts.video },
    { id: "clip", label: "Clips", count: counts.clip },
    { id: "image", label: "Images", count: counts.image },
    { id: "gif", label: "GIFs", count: counts.gif },
  ];

  const densityBtn = (d: GridDensity, icon: React.ReactNode, title: string) => {
    const isSelected = gridDensity === d;
    return (
      <button
        type="button"
        onClick={() => setGridDensity(d)}
        title={title}
        aria-label={title}
        aria-pressed={isSelected}
        className="relative rounded-lg p-1.5 transition-colors text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        {isSelected && (
          <motion.div
            layoutId="activeFilterGridDensityPill"
            className="absolute inset-0 rounded-lg bg-[var(--accent)]"
            transition={motionPhysics.snappy}
          />
        )}
        <span
          className={`relative z-10 block transition-colors ${
            isSelected ? "text-[var(--accent-text)] font-semibold" : "text-inherit"
          }`}
        >
          {icon}
        </span>
      </button>
    );
  };

  const folderLabel =
    selectedTag === null
      ? "All folders"
      : selectedTag === "Uncategorized" || selectedTag === "__uncategorized__"
      ? "Uncategorized"
      : selectedTag.split("/").filter(Boolean).pop() || selectedTag;

  const hasFolders =
    allTags.length > 0 || (counts.uncategorized !== undefined && counts.uncategorized > 0);

  const activeAttributeCount = Object.values(selectedAttributes).reduce(
    (acc, vals) => acc + vals.length,
    0
  );

  // Hide empty media types (except "All" and whatever is currently selected).
  const visibleTabs = tabs.filter(
    (tab) => tab.id === "all" || tab.count > 0 || (!onlyFavorites && filterType === tab.id)
  );

  const toolbarButtonBase =
    "flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]";
  const toolbarButtonIdle =
    "border-[var(--border-default)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]";
  const toolbarButtonActive =
    "border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)]";

  return (
    <div className="flex flex-col gap-2.5">
      {/* ── Row 1: search · folder · filters · ⋯ ── */}
      <div className="flex flex-wrap items-center gap-2">
        {searchSlot}

        {/* Folder picker: one button showing the current folder, opening the full tree */}
        {hasFolders && (
          <div className="relative flex shrink-0 items-center" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setShowFolderDropdown((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={showFolderDropdown}
              title={selectedTag ? `Folder: ${selectedTag.split("/").join(" › ")}` : "Choose a folder"}
              className={`${toolbarButtonBase} max-w-[14rem] ${
                selectedTag ? `${toolbarButtonActive} rounded-r-none border-r-0` : toolbarButtonIdle
              }`}
            >
              {selectedTag ? (
                <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Folder className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{folderLabel}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 transition-transform ${showFolderDropdown ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
            {selectedTag && (
              <button
                type="button"
                onClick={() => {
                  setSelectedTag(null);
                  onResetVisibleLimit();
                }}
                aria-label="Show all folders"
                title="Show all folders"
                className={`${toolbarButtonBase} ${toolbarButtonActive} rounded-l-none px-2 hover:bg-[var(--accent)] hover:text-[var(--accent-text)]`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            <AnimatePresence>
              {showFolderDropdown && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={motionPhysics.snappy}
                  role="menu"
                  aria-label="Folders"
                  className="absolute left-0 top-full mt-1.5 w-64 max-h-80 overflow-y-auto rounded-xl border border-[var(--border-default)] bg-[var(--surface-1)] p-1.5 shadow-2xl z-50 backdrop-blur-xl"
                >
                  {[
                    { key: "__all__", tag: null as string | null, name: "All folders", depth: 0, count: undefined as number | undefined },
                    ...(counts.uncategorized === undefined || counts.uncategorized > 0
                      ? [{ key: "__uncat__", tag: "Uncategorized" as string | null, name: "Uncategorized", depth: 0, count: counts.uncategorized }]
                      : []),
                    ...allTags.map((tag) => ({
                      key: tag,
                      tag: tag as string | null,
                      name: tag.split("/").pop() || tag,
                      depth: (tag.match(/\//g) || []).length,
                      count: undefined as number | undefined,
                    })),
                  ].map((entry) => {
                    const isSelected = selectedTag === entry.tag;
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isSelected}
                        onClick={() => {
                          setSelectedTag(entry.tag);
                          setShowFolderDropdown(false);
                          onResetVisibleLimit();
                        }}
                        style={{ paddingLeft: `${entry.depth * 14 + 8}px` }}
                        className={`w-full flex items-center justify-between gap-2 py-1.5 pr-2 rounded-lg text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[var(--accent-muted)] text-[var(--accent)] font-semibold"
                            : "text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          {entry.tag === null ? (
                            <LucideLayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Folder className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate">{entry.name}</span>
                          {entry.count !== undefined && (
                            <span className="font-mono text-[11px] text-[var(--text-tertiary)]">{entry.count}</span>
                          )}
                        </span>
                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Filters: every custom-property group in one panel */}
        {availableAttributeGroups.length > 0 && (
          <div className="relative shrink-0" ref={attrBarRef}>
            <button
              type="button"
              onClick={() => setShowFiltersPanel((prev) => !prev)}
              aria-haspopup="dialog"
              aria-expanded={showFiltersPanel}
              className={`${toolbarButtonBase} ${
                activeAttributeCount > 0 || showFiltersPanel ? toolbarButtonActive : toolbarButtonIdle
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Filters</span>
              {activeAttributeCount > 0 && (
                <span className="rounded-full bg-[var(--accent)] px-1.5 font-mono text-[10px] font-bold leading-4 text-[var(--accent-text)]">
                  {activeAttributeCount}
                </span>
              )}
            </button>

            <AnimatePresence>
              {showFiltersPanel && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: 0.15 }}
                  role="dialog"
                  aria-label="Filter by custom properties"
                  className="absolute left-0 top-full mt-1.5 z-50 flex w-80 max-w-[calc(100vw-2rem)] max-h-[420px] flex-col rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] p-3 shadow-2xl backdrop-blur-xl"
                >
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border-subtle)] shrink-0">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">Filters</span>
                    {activeAttributeCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onClearAttributeFilter();
                          onResetVisibleLimit();
                        }}
                        className="text-xs text-[var(--accent)] hover:underline underline-offset-2 cursor-pointer"
                      >
                        Clear ({activeAttributeCount})
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col gap-4 overflow-y-auto pr-1">
                    {availableAttributeGroups.map((group) => {
                      const GroupIcon = getGroupIcon(group.icon);
                      return (
                        <div key={group.id} className="flex flex-col gap-2">
                          {availableAttributeGroups.length > 1 && (
                            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                              <GroupIcon size={13} className="text-[var(--text-tertiary)]" />
                              <span>{group.name}</span>
                            </div>
                          )}
                          {group.fields.map((field) => {
                            const activeVals = selectedAttributes[field.name] || [];
                            return (
                              <div key={field.name} className="flex flex-col gap-1.5">
                                <span className="text-[11px] text-[var(--text-tertiary)]">{field.name}</span>
                                <div className="flex flex-wrap gap-1">
                                  {field.values.map((val) => {
                                    const isSelected = activeVals.includes(val);
                                    return (
                                      <button
                                        key={val}
                                        type="button"
                                        aria-pressed={isSelected}
                                        onClick={() => {
                                          onToggleAttributeFilter(field.name, val);
                                          onResetVisibleLimit();
                                        }}
                                        className={`rounded-lg border px-2 py-1 text-[11px] transition-colors cursor-pointer ${
                                          isSelected
                                            ? "border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)] font-semibold"
                                            : "border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
                                        }`}
                                      >
                                        {val}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* ─── ⋯ View & feed actions (sort, view mode, density, shuffle, refresh) ─── */}
        <div
          ref={actionsMenuRef}
          className="relative ml-auto inline-flex items-center"
          onMouseEnter={handleActionsMouseEnter}
          onMouseLeave={handleActionsMouseLeave}
        >
          <motion.button
            whileTap={{ scale: 0.94 }}
            type="button"
            onClick={() => setShowActionsMenu((prev) => !prev)}
            title="Sort, view mode, density, shuffle, refresh"
            aria-label="Media Wall options"
            aria-expanded={showActionsMenu}
            className={`flex items-center justify-center h-9 w-9 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              showActionsMenu
                ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent)] shadow-xs"
                : "border-[var(--border-default)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)]"
            }`}
          >
            <EllipsisIcon size={16} />
          </motion.button>

          {/* Floating Action Dock Popover */}
          <AnimatePresence>
            {showActionsMenu && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: -6, filter: "blur(4px)" }}
                animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, scale: 0.95, y: -6, filter: "blur(4px)" }}
                transition={motionPhysics.snappy}
                className="absolute right-0 top-full mt-1.5 z-50 flex flex-wrap items-center gap-2 p-1.5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-2xl backdrop-blur-2xl"
                role="toolbar"
                aria-label="Feed display and action controls"
              >
                {/* 1. View Mode Switcher (Icon-only) */}
                <div
                  className="flex items-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-0.5"
                  role="group"
                  aria-label="View mode toggle"
                >
                  <button
                    type="button"
                    onClick={() => onChangeFeedViewMode("feed")}
                    aria-pressed={feedViewMode === "feed"}
                    title="Immersive Feed View"
                    aria-label="Immersive Feed View"
                    className="relative p-1.5 rounded-lg cursor-pointer text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    {feedViewMode === "feed" && (
                      <motion.div
                        layoutId="activeFilterViewModePill"
                        className="absolute inset-0 rounded-lg bg-[var(--accent)]"
                        transition={motionPhysics.snappy}
                      />
                    )}
                    <TvIcon
                      size={15}
                      className={`relative z-10 transition-colors ${
                        feedViewMode === "feed" ? "text-[var(--accent-text)]" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => onChangeFeedViewMode("grid")}
                    aria-pressed={feedViewMode === "grid"}
                    title="Grid Masonry View"
                    aria-label="Grid Masonry View"
                    className="relative p-1.5 rounded-lg cursor-pointer text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    {feedViewMode === "grid" && (
                      <motion.div
                        layoutId="activeFilterViewModePill"
                        className="absolute inset-0 rounded-lg bg-[var(--accent)]"
                        transition={motionPhysics.snappy}
                      />
                    )}
                    <LayoutGridIcon
                      size={15}
                      className={`relative z-10 transition-colors ${
                        feedViewMode === "grid" ? "text-[var(--accent-text)]" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {/* 2. Grid Density (Icon-only, visible when in Grid mode) */}
                {feedViewMode === "grid" && (
                  <div
                    className="flex items-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-0.5"
                    role="group"
                    aria-label="Grid density"
                  >
                    {densityBtn("compact", <Grid3x3 className="h-3.5 w-3.5" />, "Compact (5-7 Columns)")}
                    {densityBtn("balanced", <LucideLayoutGrid className="h-3.5 w-3.5" />, "Balanced (3-5 Columns)")}
                    {densityBtn("showcase", <Grid2x2 className="h-3.5 w-3.5" />, "Showcase (1-3 Columns)")}
                  </div>
                )}

                {/* Divider */}
                <div className="h-5 w-[1px] bg-[var(--border-subtle)]" role="separator" />

                {/* 3. Sort selector */}
                <div className="relative flex items-center">
                  <SlidersHorizontalIcon size={13} className="absolute left-2.5 text-[var(--accent)] pointer-events-none" aria-hidden="true" />
                  <label htmlFor="feed-sort-select" className="sr-only">Sort order</label>
                  <select
                    id="feed-sort-select"
                    value={sortOption}
                    onChange={(e) => setSortOption(e.target.value as SortOption)}
                    className="appearance-none rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] pl-7 pr-6 py-1.5 font-mono text-[0.7rem] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none cursor-pointer hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)] transition"
                  >
                    <option value="shuffle" className="bg-[var(--surface-1)] text-[var(--text-primary)]">Shuffle / Random</option>
                    <option value="title-asc" className="bg-[var(--surface-1)] text-[var(--text-primary)]">Title (A → Z)</option>
                    <option value="title-desc" className="bg-[var(--surface-1)] text-[var(--text-primary)]">Title (Z → A)</option>
                    <option value="type" className="bg-[var(--surface-1)] text-[var(--text-primary)]">Media Type</option>
                    <option value="aspect-wide" className="bg-[var(--surface-1)] text-[var(--text-primary)]">Landscape First</option>
                    <option value="aspect-tall" className="bg-[var(--surface-1)] text-[var(--text-primary)]">Portrait First</option>
                  </select>
                  <ChevronDown className="absolute right-1.5 h-3 w-3 text-[var(--text-tertiary)] pointer-events-none" aria-hidden="true" />
                </div>

                {/* Divider */}
                <div className="h-5 w-[1px] bg-[var(--border-subtle)]" role="separator" />

                {/* 4. Shuffle (Icon-only) */}
                <motion.button
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92, rotate: -20 }}
                  onClick={onShuffle}
                  title="Shuffle / Randomize Order"
                  aria-label="Shuffle media feed"
                  className="flex items-center justify-center h-7.5 w-7.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] transition cursor-pointer"
                >
                  <ShuffleIcon size={14} aria-hidden="true" />
                </motion.button>

                {/* 5. Refresh (Icon-only) */}
                <motion.button
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={onRefresh}
                  disabled={isLoading}
                  title="Refresh / Rescan Media Library"
                  aria-label="Refresh media library"
                  className="flex items-center justify-center h-7.5 w-7.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] disabled:opacity-40 transition cursor-pointer"
                >
                  <RefreshCwIcon size={14} className={isLoading ? "animate-spin" : ""} aria-hidden="true" />
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* ── Row 2: media type tabs (quiet text + underline) · Clear filters ── */}
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-1" role="tablist" aria-label="Filter by media type">
          {visibleTabs.map((tab) => {
            const isSelected = !onlyFavorites && filterType === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  if (onlyFavorites) setOnlyFavorites(false);
                  setFilterType(tab.id);
                  onResetVisibleLimit();
                }}
                className={`relative flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  isSelected
                    ? "text-[var(--text-primary)] font-semibold"
                    : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] text-[var(--text-tertiary)]">{tab.count}</span>
                {isSelected && (
                  <motion.span
                    layoutId="activeFilterTypeUnderline"
                    className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[var(--accent)]"
                    transition={motionPhysics.snappy}
                  />
                )}
              </button>
            );
          })}

          <button
            role="tab"
            aria-selected={onlyFavorites}
            onClick={() => {
              setOnlyFavorites(!onlyFavorites);
              onResetVisibleLimit();
            }}
            className={`relative flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              onlyFavorites
                ? "text-[var(--text-primary)] font-semibold"
                : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Star
              className={`h-3.5 w-3.5 ${
                onlyFavorites ? "fill-[var(--accent)] text-[var(--accent)]" : "text-[var(--text-tertiary)]"
              }`}
              aria-hidden="true"
            />
            <span>Favorites</span>
            {counts.favorites > 0 && (
              <span className="font-mono text-[11px] text-[var(--text-tertiary)]">{counts.favorites}</span>
            )}
            {onlyFavorites && (
              <motion.span
                layoutId="activeFilterTypeUnderline"
                className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[var(--accent)]"
                transition={motionPhysics.snappy}
              />
            )}
          </button>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClearAll}
            className="ml-auto rounded-md px-2 py-1.5 text-xs text-[var(--accent)] hover:underline underline-offset-2 cursor-pointer"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* ── Row 3 (only when property filters are active): removable chips ── */}
      <AnimatePresence>
        {activeAttributeCount > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={motionPhysics.snappy}
            className="flex flex-wrap items-center gap-1.5 overflow-hidden"
            role="status"
            aria-live="polite"
            aria-label="Active property filters"
          >
            {Object.entries(selectedAttributes).map(([attrKey, vals]) =>
              vals.map((val) => (
                <span
                  key={`${attrKey}-${val}`}
                  className="flex items-center gap-1 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-muted)] py-0.5 pl-2 pr-1 text-[11px] text-[var(--text-primary)]"
                >
                  <span className="text-[var(--text-tertiary)]">{attrKey}:</span>
                  <span className="font-medium">{val}</span>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleAttributeFilter(attrKey, val);
                      onResetVisibleLimit();
                    }}
                    aria-label={`Remove filter ${attrKey}: ${val}`}
                    className="rounded p-0.5 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
