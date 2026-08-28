import { useRef, useEffect, useState } from "react";
import { Star, Filter, X, Folder } from "lucide-react";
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
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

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
  }, [allTags]);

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

      {/* Folder filter pills */}
      {(allTags.length > 0 || (counts.uncategorized !== undefined && counts.uncategorized > 0)) && (
        <div className="relative">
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
            className="flex items-center gap-1.5 overflow-x-auto py-1 scrollbar-none"
            role="group"
            aria-label="Filter by folder category"
          >
            <span className="text-[0.65rem] font-mono text-[var(--text-ghost)] uppercase tracking-wider shrink-0 flex items-center gap-1">
              <Folder className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
              Folders:
            </span>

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
                title="Show files located directly in the root folder (not organized into any subfolder)"
              >
                <span>📂 Uncategorized</span>
                {counts.uncategorized !== undefined && (
                  <span className="opacity-70 text-[0.6rem]">({counts.uncategorized})</span>
                )}
              </button>
            )}

            {allTags.map((folder) => (
              <button
                key={folder}
                onClick={() => { setSelectedTag(selectedTag === folder ? null : folder); onResetVisibleLimit(); }}
                aria-pressed={selectedTag === folder}
                className={`shrink-0 flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] transition ${
                  selectedTag === folder
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-glow-sm)]"
                    : "bg-[var(--surface-2)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{folder}</span>
              </button>
            ))}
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
              <Folder className="h-3 w-3 text-[var(--accent)]" />
              Folder: {selectedTag === "Uncategorized" ? "Uncategorized (Root Folder)" : selectedTag}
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
