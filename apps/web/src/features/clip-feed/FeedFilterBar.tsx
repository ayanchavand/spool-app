import { useRef, useEffect, useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Star,
  Filter,
  X,
  Folder,
  ChevronRight,
  ChevronDown,
  Check,
  FolderOpen,
  Tag,
  SlidersHorizontal,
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
import type { FeedMediaType } from "./types";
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
}: FeedFilterBarProps) {
  const tagBarRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const attrBarRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [showFolderDropdown, setShowFolderDropdown] = useState(false);
  const [openGroupDropdownId, setOpenGroupDropdownId] = useState<string | null>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowFolderDropdown(false);
      }
      if (attrBarRef.current && !attrBarRef.current.contains(e.target as Node)) {
        setOpenGroupDropdownId(null);
      }
    };
    if (showFolderDropdown || openGroupDropdownId) {
      document.addEventListener("mousedown", handler);
    }
    return () => document.removeEventListener("mousedown", handler);
  }, [showFolderDropdown, openGroupDropdownId]);

  // Detect tag bar scroll state for fade affordance
  const updateScrollState = () => {
    const el = tagBarRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
  };

  useEffect(() => {
    const el = tagBarRef.current;
    if (!el) return;
    updateScrollState();
    el.addEventListener("scroll", updateScrollState, { passive: true });
    const ro = new ResizeObserver(updateScrollState);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", updateScrollState);
      ro.disconnect();
    };
  }, [allTags, selectedTag]);

  // Parse active folder breadcrumb hierarchy
  const activeBreadcrumbs = useMemo(() => {
    if (!selectedTag || selectedTag === "Uncategorized" || selectedTag === "__uncategorized__") {
      return [];
    }
    const parts = selectedTag.split("/").filter(Boolean);
    let cumulative = "";
    return parts.map((part) => {
      cumulative = cumulative ? `${cumulative}/${part}` : part;
      return {
        label: part,
        path: cumulative,
      };
    });
  }, [selectedTag]);

  // Categorize visible folder options based on active selection
  const visibleFolderPills = useMemo<
    { fullPath: string; label: string; subfolderCount: number }[]
  >(() => {
    if (!allTags || allTags.length === 0) return [];

    if (!selectedTag || selectedTag === "Uncategorized") {
      // Top-level folders only
      const topFolders = new Map<string, { fullPath: string; label: string; subfolderCount: number }>();
      allTags.forEach((tag) => {
        const parts = tag.split("/").filter(Boolean);
        const top = parts[0];
        if (!top) return;
        const existing = topFolders.get(top) || { fullPath: top, label: top, subfolderCount: 0 };
        if (parts.length > 1) {
          existing.subfolderCount++;
        }
        topFolders.set(top, existing);
      });
      return Array.from(topFolders.values());
    }

    // When inside a folder: find its direct child subfolders
    const prefix = `${selectedTag}/`;
    const childFolders = new Map<string, { fullPath: string; label: string; subfolderCount: number }>();

    allTags.forEach((tag) => {
      if (tag.startsWith(prefix) && tag !== selectedTag) {
        const remainder = tag.substring(prefix.length);
        const childName = remainder.split("/")[0];
        if (!childName) return;
        const childFullPath = `${selectedTag}/${childName}`;
        const existing = childFolders.get(childName) || {
          fullPath: childFullPath,
          label: childName,
          subfolderCount: 0,
        };
        if (remainder.includes("/")) {
          existing.subfolderCount++;
        }
        childFolders.set(childName, existing);
      }
    });

    return Array.from(childFolders.values());
  }, [allTags, selectedTag]);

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

  return (
    <div className="flex flex-col gap-3">
      {/* Type tabs row with liquid sliding indicator */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-1 font-mono text-[0.7rem] backdrop-blur-md"
          role="tablist"
          aria-label="Filter by media type"
        >
          {tabs.map((tab) => {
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
                className="relative rounded-lg px-3 py-1.5 transition-colors text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {isSelected && (
                  <motion.div
                    layoutId="activeFilterTypePill"
                    className="absolute inset-0 rounded-lg bg-[var(--accent)] shadow-[var(--shadow-glow-sm)]"
                    transition={motionPhysics.snappy}
                  />
                )}
                <span
                  className={`relative z-10 block transition-colors ${
                    isSelected ? "text-[var(--accent-text)] font-semibold" : "text-inherit"
                  }`}
                >
                  {tab.label} ({tab.count})
                </span>
              </button>
            );
          })}

          {/* Favorites tab */}
          <button
            role="tab"
            aria-selected={onlyFavorites}
            onClick={() => {
              setOnlyFavorites(!onlyFavorites);
              onResetVisibleLimit();
            }}
            className={`relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors cursor-pointer ${
              onlyFavorites
                ? "text-[var(--accent-text)] font-semibold"
                : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
            }`}
          >
            {onlyFavorites && (
              <motion.div
                layoutId="activeFilterTypePill"
                className="absolute inset-0 rounded-lg bg-[var(--accent)] shadow-[var(--shadow-glow-sm)]"
                transition={motionPhysics.snappy}
              />
            )}
            <Star
              className={`h-3 w-3 relative z-10 ${
                onlyFavorites ? "fill-[var(--accent-text)] text-[var(--accent-text)]" : "fill-[var(--text-tertiary)] text-[var(--text-tertiary)]"
              }`}
              aria-hidden="true"
            />
            <span
              className={`relative z-10 transition-colors ${
                onlyFavorites ? "text-[var(--accent-text)] font-semibold" : "text-inherit"
              }`}
            >
              Favorites ({counts.favorites})
            </span>
          </button>
        </div>
      </div>

      {/* Hierarchical Folder Navigation Strip */}
      {(allTags.length > 0 || (counts.uncategorized !== undefined && counts.uncategorized > 0)) && (
        <div className="relative flex items-center gap-2">
          {/* Left fade */}
          {canScrollLeft && (
            <div className="absolute left-0 top-0 bottom-0 w-10 bg-gradient-to-r from-[var(--surface-0)] to-transparent z-10 pointer-events-none rounded-l-md" />
          )}
          {/* Right fade */}
          {canScrollRight && (
            <div className="absolute right-0 top-0 bottom-0 w-10 bg-gradient-to-l from-[var(--surface-0)] to-transparent z-10 pointer-events-none rounded-r-md" />
          )}

          <div
            ref={tagBarRef}
            className="flex-1 flex items-center gap-1.5 overflow-x-auto py-1 scrollbar-none"
            role="group"
            aria-label="Filter by folder category"
          >
            <span className="text-[0.65rem] font-mono text-[var(--text-ghost)] uppercase tracking-wider shrink-0 flex items-center gap-1">
              <Folder className="h-3 w-3 text-[var(--text-tertiary)]" aria-hidden="true" />
              Folders:
            </span>

            {/* Root "All" Button */}
            <motion.button
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => { setSelectedTag(null); onResetVisibleLimit(); }}
              aria-pressed={selectedTag === null}
              className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] transition cursor-pointer ${
                selectedTag === null
                  ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-glow-sm)]"
                  : "bg-[var(--surface-2)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
              }`}
            >
              All
            </motion.button>

            {/* Uncategorized (Root Folder) */}
            {(counts.uncategorized === undefined || counts.uncategorized > 0) && (
              <motion.button
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                  setSelectedTag(selectedTag === "Uncategorized" ? null : "Uncategorized");
                  onResetVisibleLimit();
                }}
                aria-pressed={selectedTag === "Uncategorized"}
                className={`shrink-0 flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] transition cursor-pointer ${
                  selectedTag === "Uncategorized"
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-glow-sm)]"
                    : "bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]"
                }`}
                title="Show files located directly in the root folder"
              >
                <span>Uncategorized</span>
                {counts.uncategorized !== undefined && (
                  <span className="opacity-70 text-[0.6rem]">({counts.uncategorized})</span>
                )}
              </motion.button>
            )}

            {/* Active Breadcrumb Trail with spring entrance */}
            <AnimatePresence>
              {activeBreadcrumbs.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9, x: -10 }}
                  animate={{ opacity: 1, scale: 1, x: 0 }}
                  exit={{ opacity: 0, scale: 0.9, x: -10 }}
                  transition={motionPhysics.snappy}
                  className="flex items-center gap-1 px-1 py-0.5 rounded-full bg-[var(--accent-muted)] border border-[var(--accent-border)] shrink-0"
                >
                  {activeBreadcrumbs.map((crumb, idx) => (
                    <span key={crumb.path} className="flex items-center gap-1 font-mono text-[0.65rem]">
                      {idx > 0 && <ChevronRight size={10} className="text-[var(--accent)] opacity-60" />}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTag(crumb.path);
                          onResetVisibleLimit();
                        }}
                        className={`px-1.5 py-0.2 rounded hover:underline cursor-pointer ${
                          idx === activeBreadcrumbs.length - 1
                            ? "font-bold text-[var(--accent)]"
                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {crumb.label}
                      </button>
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTag(null);
                      onResetVisibleLimit();
                    }}
                    title="Clear folder filter"
                    className="ml-1 p-0.5 rounded-full hover:bg-[var(--accent)] hover:text-[var(--accent-text)] text-[var(--accent)] transition-colors cursor-pointer"
                  >
                    <X size={10} />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Subfolder or Top-Level Folder Pills */}
            {visibleFolderPills.map((item) => {
              const label = item.label;
              const isCurrent = selectedTag === item.fullPath;

              return (
                <motion.button
                  key={item.fullPath}
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    setSelectedTag(item.fullPath);
                    onResetVisibleLimit();
                  }}
                  aria-pressed={isCurrent}
                  className={`shrink-0 flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] transition cursor-pointer ${
                    isCurrent
                      ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-glow-sm)]"
                      : "bg-[var(--surface-2)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span>{label}</span>
                  {item.subfolderCount > 0 && (
                    <span className="opacity-60 text-[0.6rem]">({item.subfolderCount})</span>
                  )}
                </motion.button>
              );
            })}
          </div>

          {/* All Folders Tree Dropdown Menu */}
          <div className="relative shrink-0" ref={dropdownRef}>
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={() => setShowFolderDropdown(!showFolderDropdown)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-mono text-[0.65rem] transition-colors cursor-pointer"
              title="Browse all folders"
            >
              <FolderOpen size={11} className="text-[var(--text-secondary)]" />
              <span>Tree ▾</span>
            </motion.button>

            <AnimatePresence>
              {showFolderDropdown && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={motionPhysics.snappy}
                  className="absolute right-0 top-full mt-1.5 w-60 max-h-72 overflow-y-auto rounded-xl border border-[var(--border-default)] bg-[var(--surface-1)] p-1.5 shadow-2xl z-50 backdrop-blur-xl"
                >
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)] px-2 py-1 font-semibold border-b border-[var(--border-subtle)] mb-1">
                    All Folder Categories
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTag(null);
                      setShowFolderDropdown(false);
                      onResetVisibleLimit();
                    }}
                    className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                      selectedTag === null ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold" : "hover:bg-[var(--surface-2)] text-[var(--text-primary)]"
                    }`}
                  >
                    <span>All Media Files</span>
                    {selectedTag === null && <Check size={12} />}
                  </button>

                  {allTags.map((tag) => {
                    const depth = (tag.match(/\//g) || []).length;
                    const name = tag.split("/").pop() || tag;
                    const isSelected = selectedTag === tag;

                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          setSelectedTag(tag);
                          setShowFolderDropdown(false);
                          onResetVisibleLimit();
                        }}
                        style={{ paddingLeft: `${depth * 12 + 8}px` }}
                        className={`w-full flex items-center justify-between py-1.5 pr-2 rounded-lg text-xs transition-colors truncate cursor-pointer ${
                          isSelected
                            ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold"
                            : "hover:bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <Folder size={11} className={isSelected ? "text-inherit" : "text-[var(--text-secondary)] shrink-0"} />
                          <span className="truncate">{name}</span>
                        </span>
                        {isSelected && <Check size={12} className="shrink-0 ml-1" />}
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      {/* Custom Attribute Entity Filter Strip */}
      {availableAttributeGroups.length > 0 && (
        <div ref={attrBarRef} className="relative flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[0.65rem] font-mono text-[var(--text-ghost)] uppercase tracking-wider shrink-0 flex items-center gap-1 mr-0.5">
            <SlidersHorizontal className="h-3 w-3 text-emerald-400" />
            Attributes:
          </span>

          {availableAttributeGroups.map((group) => {
            const GroupIcon = getGroupIcon(group.icon);
            const isOpen = openGroupDropdownId === group.id;
            const activeCountInGroup = group.fields.reduce((acc, field) => {
              const selectedVals = selectedAttributes[field.name] || [];
              return acc + selectedVals.length;
            }, 0);

            return (
              <div key={group.id} className="relative">
                <button
                  type="button"
                  onClick={() => setOpenGroupDropdownId(isOpen ? null : group.id)}
                  className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1 font-mono text-[0.68rem] transition-all cursor-pointer border ${
                    activeCountInGroup > 0
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40 font-semibold shadow-xs"
                      : isOpen
                      ? "bg-[var(--surface-3)] text-[var(--text-primary)] border-[var(--accent)]"
                      : "bg-[var(--surface-2)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
                  }`}
                >
                  <GroupIcon size={12} className={activeCountInGroup > 0 ? "text-emerald-400" : "text-[var(--text-tertiary)]"} />
                  <span>{group.name}</span>
                  {activeCountInGroup > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/30 text-emerald-200 text-[9px] font-bold">
                      {activeCountInGroup}
                    </span>
                  )}
                  <ChevronDown size={11} className={`transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
                </button>

                {/* Dropdown Popover */}
                <AnimatePresence>
                  {isOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 top-full mt-1.5 z-40 w-72 sm:w-80 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] p-3 shadow-2xl backdrop-blur-xl space-y-3 max-h-[360px] flex flex-col"
                    >
                      <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border-subtle)] shrink-0">
                        <div className="flex items-center gap-1.5 font-semibold text-xs text-[var(--text-primary)]">
                          <GroupIcon size={13} className="text-emerald-400" />
                          <span>{group.name} Filter</span>
                        </div>
                        {activeCountInGroup > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              group.fields.forEach((f) => onClearAttributeFilter(f.name));
                            }}
                            className="text-[10px] font-mono text-emerald-400 hover:underline cursor-pointer"
                          >
                            Reset ({activeCountInGroup})
                          </button>
                        )}
                      </div>

                      <div className="space-y-3 overflow-y-auto pr-1 flex-1">
                        {group.fields.map((field) => {
                          const activeVals = selectedAttributes[field.name] || [];
                          return (
                            <div key={field.name} className="space-y-1.5">
                              <div className="flex items-center justify-between text-[10px] font-mono">
                                <span className="uppercase text-[var(--text-tertiary)] font-semibold">
                                  {field.name}
                                </span>
                                {activeVals.length > 0 && (
                                  <span className="text-emerald-400 font-bold">
                                    {activeVals.length} selected
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {field.values.map((val) => {
                                  const isSelected = activeVals.includes(val);
                                  return (
                                    <button
                                      key={val}
                                      type="button"
                                      onClick={() => {
                                        onToggleAttributeFilter(field.name, val);
                                        onResetVisibleLimit();
                                      }}
                                      className={`px-2 py-0.5 rounded-lg text-[10px] font-mono transition-all cursor-pointer border ${
                                        isSelected
                                          ? "bg-emerald-500/25 border-emerald-400 text-emerald-200 font-bold shadow-xs scale-[1.02]"
                                          : "bg-[var(--surface-2)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
                                      }`}
                                    >
                                      {val} {isSelected && "✓"}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}

      {/* Active filter chips with fluid AnimatePresence */}
      <AnimatePresence>
        {hasActiveFilters && (
          <motion.div
            initial={{ opacity: 0, height: 0, y: -8 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={{ opacity: 0, height: 0, y: -8 }}
            transition={motionPhysics.snappy}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-muted)] p-2.5 font-mono text-xs text-[var(--text-primary)] overflow-hidden"
            role="status"
            aria-live="polite"
          >
            <span className="text-[var(--text-tertiary)] text-[0.7rem] uppercase tracking-wider font-semibold">Active Filters:</span>

            {filterType !== "all" && (
              <motion.span
                layout
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.8, opacity: 0 }}
                className="flex items-center gap-1 rounded-md bg-[var(--surface-3)] border border-[var(--accent-border)] px-2 py-0.5 text-[0.7rem] text-[var(--accent)]"
              >
                Type: {filterType}
                <button onClick={() => setFilterType("all")} aria-label="Remove type filter" className="hover:text-[var(--text-primary)] ml-0.5 cursor-pointer">
                  <X className="h-3 w-3" />
                </button>
              </motion.span>
            )}

            {onlyFavorites && (
              <motion.span
                layout
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.8, opacity: 0 }}
                className="flex items-center gap-1 rounded-md bg-[var(--surface-3)] border border-[var(--accent-border)] px-2 py-0.5 text-[0.7rem] text-[var(--accent)]"
              >
                ★ Favorites Only
                <button onClick={() => setOnlyFavorites(false)} aria-label="Remove favorites filter" className="hover:text-[var(--text-primary)] ml-0.5 cursor-pointer">
                  <X className="h-3 w-3" />
                </button>
              </motion.span>
            )}

            {selectedTag && (
              <motion.span
                layout
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.8, opacity: 0 }}
                className="flex items-center gap-1 rounded-md bg-[var(--surface-3)] border border-[var(--accent-border)] px-2 py-0.5 text-[0.7rem] text-[var(--accent)]"
              >
                <Folder className="h-3 w-3 text-[var(--accent)]" />
                Folder: {selectedTag === "Uncategorized" ? "Uncategorized" : selectedTag.split("/").join(" › ")}
                <button onClick={() => setSelectedTag(null)} aria-label={`Remove folder filter ${selectedTag}`} className="hover:text-[var(--text-primary)] ml-0.5 cursor-pointer">
                  <X className="h-3 w-3" />
                </button>
              </motion.span>
            )}

            {Object.entries(selectedAttributes).map(([attrKey, vals]) =>
              vals.map((val) => (
                <motion.span
                  key={`${attrKey}-${val}`}
                  layout
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.8, opacity: 0 }}
                  className="flex items-center gap-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[0.7rem] text-emerald-300 font-mono"
                >
                  <Tag className="h-3 w-3 text-emerald-400" />
                  <span>{attrKey}: <strong>{val}</strong></span>
                  <button
                    onClick={() => {
                      onToggleAttributeFilter(attrKey, val);
                      onResetVisibleLimit();
                    }}
                    aria-label={`Remove filter ${attrKey}: ${val}`}
                    className="hover:text-[var(--text-primary)] ml-0.5 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </motion.span>
              ))
            )}

            {searchQuery && (
              <motion.span
                layout
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.8, opacity: 0 }}
                className="flex items-center gap-1 rounded-md bg-[var(--surface-3)] border border-[var(--accent-border)] px-2 py-0.5 text-[0.7rem] text-[var(--accent)]"
              >
                Search: "{searchQuery}"
              </motion.span>
            )}

            <button
              onClick={onClearAll}
              className="ml-auto text-[0.68rem] text-[var(--accent)] hover:underline underline-offset-2 cursor-pointer"
            >
              Clear All
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
