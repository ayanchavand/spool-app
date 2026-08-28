import {
  Sparkles,
  Shuffle,
  RefreshCw,
  LayoutGrid,
  Grid3x3,
  Grid2x2,
  SlidersHorizontal,
  Tv,
  FolderTree,
  Flame,
} from "lucide-react";
import type { GridDensity, SortOption } from "./types";
import { useVaultNavigate } from "../../lib/router";

interface FeedToolbarProps {
  totalVisible: number;
  totalFiltered: number;
  gridDensity: GridDensity;
  setGridDensity: (d: GridDensity) => void;
  sortOption: SortOption;
  setSortOption: (s: SortOption) => void;
  feedViewMode: "feed" | "grid";
  onChangeFeedViewMode: (m: "feed" | "grid") => void;
  onShuffle: () => void;
  onRefresh: () => void;
  isLoading: boolean;
}

export function FeedToolbar({
  totalVisible,
  totalFiltered,
  gridDensity,
  setGridDensity,
  sortOption,
  setSortOption,
  feedViewMode,
  onChangeFeedViewMode,
  onShuffle,
  onRefresh,
  isLoading,
}: FeedToolbarProps) {
  const navigate = useVaultNavigate();

  const densityBtn = (d: GridDensity, icon: React.ReactNode, title: string) => (
    <button
      onClick={() => setGridDensity(d)}
      title={title}
      aria-label={title}
      aria-pressed={gridDensity === d}
      className={`rounded-lg p-1.5 transition-all ${
        gridDensity === d
          ? "bg-[var(--accent)] text-[var(--accent-text)] shadow-[var(--shadow-glow-sm)] font-semibold"
          : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
      }`}
    >
      {icon}
    </button>
  );

  return (
    <div className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-5 lg:flex-row lg:items-center lg:justify-between">
      {/* Title + count */}
      <div>
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[var(--accent)] animate-pulse" aria-hidden="true" />
          <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            Media Wall
          </h2>
          <span
            className="font-mono text-[0.65rem] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)]"
            aria-live="polite"
            aria-atomic="true"
          >
            {totalVisible} of {totalFiltered} {totalFiltered === 1 ? "item" : "items"}
          </span>
        </div>
        <p className="mt-1 text-xs text-[var(--text-tertiary)] font-mono">
          Browse, filter, and discover all your visual references in one place
        </p>
      </div>

      {/* Controls toolbar */}
      <div className="flex flex-wrap items-center gap-2.5" role="toolbar" aria-label="Feed controls">
        {/* Grid density (only for grid mode) */}
        {feedViewMode === "grid" && (
          <div
            className="flex items-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-1 font-mono backdrop-blur-md"
            role="group"
            aria-label="Grid density"
          >
            {densityBtn("compact", <Grid3x3 className="h-3.5 w-3.5" />, "Compact View (5-7 Columns)")}
            {densityBtn("balanced", <LayoutGrid className="h-3.5 w-3.5" />, "Balanced View (3-5 Columns)")}
            {densityBtn("showcase", <Grid2x2 className="h-3.5 w-3.5" />, "Showcase View (1-3 Columns)")}
          </div>
        )}

        {/* Sort selector */}
        <div className="relative flex items-center">
          <SlidersHorizontal className="absolute left-2.5 h-3.5 w-3.5 text-[var(--accent)] pointer-events-none" aria-hidden="true" />
          <label htmlFor="feed-sort-select" className="sr-only">Sort order</label>
          <select
            id="feed-sort-select"
            value={sortOption}
            onChange={(e) => setSortOption(e.target.value as SortOption)}
            className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] pl-8 pr-3 py-1.5 font-mono text-[0.72rem] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none backdrop-blur-md cursor-pointer hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)] transition"
          >
            <option value="shuffle" className="bg-[var(--surface-2)] text-[var(--text-primary)]">Sort: Shuffle / Random</option>
            <option value="title-asc" className="bg-[var(--surface-2)] text-[var(--text-primary)]">Sort: Title (A → Z)</option>
            <option value="title-desc" className="bg-[var(--surface-2)] text-[var(--text-primary)]">Sort: Title (Z → A)</option>
            <option value="type" className="bg-[var(--surface-2)] text-[var(--text-primary)]">Sort: Media Type</option>
            <option value="aspect-wide" className="bg-[var(--surface-2)] text-[var(--text-primary)]">Sort: Landscape First</option>
            <option value="aspect-tall" className="bg-[var(--surface-2)] text-[var(--text-primary)]">Sort: Portrait First</option>
          </select>
        </div>

        {/* View mode toggle */}
        <div
          className="flex items-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-1 font-mono text-[0.72rem] backdrop-blur-md"
          role="group"
          aria-label="View mode"
        >
          <button
            onClick={() => onChangeFeedViewMode("feed")}
            aria-pressed={feedViewMode === "feed"}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all ${
              feedViewMode === "feed"
                ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-glow-sm)]"
                : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
            }`}
          >
            <Tv className="h-3.5 w-3.5" aria-hidden="true" />
            Immersive
          </button>
          <button
            onClick={() => onChangeFeedViewMode("grid")}
            aria-pressed={feedViewMode === "grid"}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all ${
              feedViewMode === "grid"
                ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-glow-sm)]"
                : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            Grid
          </button>
        </div>

        {/* Gesture Drawing Practice Button */}
        <button
          onClick={() => navigate({ view: "GESTURE_DRAWING" })}
          title="Start Timed Gesture Practice Studio with these references"
          aria-label="Start Gesture Practice"
          className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-gradient-to-r from-amber-500/20 to-orange-500/20 px-3 py-1.5 font-mono text-[0.72rem] font-semibold text-amber-300 hover:from-amber-500/30 hover:to-orange-500/30 hover:border-amber-400 active:scale-95 transition-all shadow-sm"
        >
          <Flame className="h-3.5 w-3.5 text-amber-400 animate-pulse" aria-hidden="true" />
          Practice
        </button>

        {/* Organize Button */}
        <button
          onClick={() => navigate({ view: "ORGANIZE_MEDIA" })}
          title="Open Media Organizer"
          aria-label="Open Media Organizer"
          className="flex items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-muted)] px-3 py-1.5 font-mono text-[0.72rem] font-medium text-[var(--accent)] hover:bg-[var(--surface-3)] hover:border-[var(--accent)] active:scale-95 transition-all"
        >
          <FolderTree className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          Organize
        </button>

        {/* Shuffle */}
        <button
          onClick={onShuffle}
          title="Randomize feed order"
          aria-label="Shuffle media feed"
          className="flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] px-3.5 py-1.5 font-mono text-[0.72rem] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] active:scale-95 transition-all"
        >
          <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
          Shuffle
        </button>

        {/* Refresh */}
        <button
          onClick={onRefresh}
          disabled={isLoading}
          title="Re-scan media library"
          aria-label="Refresh media library"
          className="flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] px-3 py-1.5 font-mono text-[0.72rem] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] disabled:opacity-40 transition-all"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} aria-hidden="true" />
          Refresh
        </button>
      </div>
    </div>
  );
}
