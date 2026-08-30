import { useRef, useEffect, useState, useMemo } from "react";
import { Star, Filter, X, Folder, ChevronRight, ChevronDown, Check, FolderOpen } from "lucide-react";
import type { FeedMediaType } from "./types";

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
  searchQuery,
  counts,
  allTags,
  hasActiveFilters,
  onClearAll,
  onResetVisibleLimit,
}: FeedFilterBarProps) {
  const tagBarRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [showFolderDropdown, setShowFolderDropdown] = useState(false);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowFolderDropdown(false);
      }
    };
    if (showFolderDropdown) {
      document.addEventListener("mousedown", handler);
    }
    return () => document.removeEventListener("mousedown", handler);
  }, [showFolderDropdown]);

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

  const tabs: { id: "all" | FeedMediaType; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "video", label: "Videos", count: counts.video },
    { id: "clip", label: "Clips", count: counts.clip },
    { id: "image", label: "Images", count: counts.image },
    { id: "gif", label: "GIFs", count: counts.gif },
  ];

  return (
    <div className="flex flex-col gap-3">
      {/* Type tabs row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-1 font-mono text-[0.7rem] backdrop-blur-md"
          role="tablist"
          aria-label="Filter by media type"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={filterType === tab.id}
              onClick={() => {
                setFilterType(tab.id);
                onResetVisibleLimit();
              }}
              className={`rounded-lg px-3 py-1.5 transition-all ${
                filterType === tab.id
                  ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-glow-sm)]"
                  : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          ))}

          {/* Favorites tab */}
          <button
            role="tab"
            aria-selected={onlyFavorites}
            onClick={() => {
              setOnlyFavorites(!onlyFavorites);
              onResetVisibleLimit();
            }}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all ${
              onlyFavorites
                ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-glow-sm)]"
                : "text-[var(--accent)] hover:bg-[var(--accent-muted)] hover:text-[var(--accent)]"
            }`}
          >
            <Star className={`h-3 w-3 ${onlyFavorites ? "fill-[var(--accent-text)]" : "fill-[var(--accent)]"}`} aria-hidden="true" />
            Favorites ({counts.favorites})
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
              <Folder className="h-3 w-3 text-amber-400" aria-hidden="true" />
              Folders:
            </span>

            {/* Root "All" Button */}
            <button
              onClick={() => { setSelectedTag(null); onResetVisibleLimit(); }}
              aria-pressed={selectedTag === null}
              className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] transition ${
                selectedTag === null
                  ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-glow-sm)]"
                  : "bg-[var(--surface-2)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
              }`}
            >
              All
            </button>

            {/* Uncategorized (Root Folder) */}
            {(counts.uncategorized === undefined || counts.uncategorized > 0) && (
              <button
                onClick={() => {
                  setSelectedTag(selectedTag === "Uncategorized" ? null : "Uncategorized");
                  onResetVisibleLimit();
                }}
                aria-pressed={selectedTag === "Uncategorized"}
                className={`shrink-0 flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] transition ${
                  selectedTag === "Uncategorized"
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-glow-sm)]"
                    : "bg-[var(--surface-2)] text-[var(--accent)] hover:bg-[var(--accent-muted)] border border-[var(--accent-border)]"
                }`}
                title="Show files located directly in the root folder"
              >
                <span>Uncategorized</span>
                {counts.uncategorized !== undefined && (
                  <span className="opacity-70 text-[0.6rem]">({counts.uncategorized})</span>
                )}
              </button>
            )}

            {/* Active Breadcrumb Trail */}
            {activeBreadcrumbs.length > 0 && (
              <div className="flex items-center gap-1 px-1 py-0.5 rounded-full bg-[var(--accent-muted)] border border-[var(--accent-border)] shrink-0">
                {activeBreadcrumbs.map((crumb, idx) => (
                  <span key={crumb.path} className="flex items-center gap-1 font-mono text-[0.65rem]">
                    {idx > 0 && <ChevronRight size={10} className="text-[var(--accent)] opacity-60" />}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTag(crumb.path);
                        onResetVisibleLimit();
                      }}
                      className={`px-1.5 py-0.2 rounded hover:underline ${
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
                  className="ml-1 p-0.5 rounded-full hover:bg-[var(--accent)] hover:text-[var(--accent-text)] text-[var(--accent)] transition-colors"
                >
                  <X size={10} />
                </button>
              </div>
            )}

            {/* Subfolder or Top-Level Folder Pills */}
            {visibleFolderPills.map((item) => {
              const label = item.label;
              const isCurrent = selectedTag === item.fullPath;

              return (
                <button
                  key={item.fullPath}
                  onClick={() => {
                    setSelectedTag(item.fullPath);
                    onResetVisibleLimit();
                  }}
                  aria-pressed={isCurrent}
                  className={`shrink-0 flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] transition ${
                    isCurrent
                      ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-glow-sm)]"
                      : "bg-[var(--surface-2)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span>{label}</span>
                  {item.subfolderCount > 0 && (
                    <span className="opacity-60 text-[0.6rem]">({item.subfolderCount})</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* All Folders Tree Dropdown Menu */}
          <div className="relative shrink-0" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setShowFolderDropdown(!showFolderDropdown)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-mono text-[0.65rem] transition-colors"
              title="Browse all folders"
            >
              <FolderOpen size={11} className="text-amber-400" />
              <span>Tree ▾</span>
            </button>

            {showFolderDropdown && (
              <div className="absolute right-0 top-full mt-1.5 w-60 max-h-72 overflow-y-auto rounded-xl border border-[var(--border-default)] bg-[var(--surface-1)] p-1.5 shadow-2xl z-50 backdrop-blur-xl">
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
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs transition-colors ${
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
                      className={`w-full flex items-center justify-between py-1.5 pr-2 rounded-lg text-xs transition-colors truncate ${
                        isSelected
                          ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold"
                          : "hover:bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <Folder size={11} className={isSelected ? "text-inherit" : "text-amber-400 shrink-0"} />
                        <span className="truncate">{name}</span>
                      </span>
                      {isSelected && <Check size={12} className="shrink-0 ml-1" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Active filter chips */}
      {hasActiveFilters && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-muted)] p-2.5 font-mono text-xs text-[var(--text-primary)]"
          role="status"
          aria-live="polite"
        >
          <span className="text-[var(--text-tertiary)] text-[0.7rem] uppercase tracking-wider font-semibold">Active Filters:</span>

          {filterType !== "all" && (
            <span className="flex items-center gap-1 rounded-md bg-[var(--surface-3)] border border-[var(--accent-border)] px-2 py-0.5 text-[0.7rem] text-[var(--accent)]">
              Type: {filterType}
              <button onClick={() => setFilterType("all")} aria-label="Remove type filter" className="hover:text-[var(--text-primary)] ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {onlyFavorites && (
            <span className="flex items-center gap-1 rounded-md bg-[var(--surface-3)] border border-[var(--accent-border)] px-2 py-0.5 text-[0.7rem] text-[var(--accent)]">
              ★ Favorites Only
              <button onClick={() => setOnlyFavorites(false)} aria-label="Remove favorites filter" className="hover:text-[var(--text-primary)] ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {selectedTag && (
            <span className="flex items-center gap-1 rounded-md bg-[var(--surface-3)] border border-[var(--accent-border)] px-2 py-0.5 text-[0.7rem] text-[var(--accent)]">
              <Folder className="h-3 w-3 text-amber-400" />
              Folder: {selectedTag === "Uncategorized" ? "Uncategorized" : selectedTag.split("/").join(" › ")}
              <button onClick={() => setSelectedTag(null)} aria-label={`Remove folder filter ${selectedTag}`} className="hover:text-[var(--text-primary)] ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {searchQuery && (
            <span className="flex items-center gap-1 rounded-md bg-[var(--surface-3)] border border-[var(--accent-border)] px-2 py-0.5 text-[0.7rem] text-[var(--accent)]">
              Search: "{searchQuery}"
            </span>
          )}

          <button
            onClick={onClearAll}
            className="ml-auto text-[0.68rem] text-[var(--accent)] hover:underline underline-offset-2"
          >
            Clear All
          </button>
        </div>
      )}
    </div>
  );
}
