import {
  Sparkles,
  Shuffle,
  RefreshCw,
  LayoutGrid,
  Grid3x3,
  Grid2x2,
  SlidersHorizontal,
  Tv,
  Shield,
} from "lucide-react";
import type { GridDensity, SortOption } from "./types";

interface FeedToolbarProps {
  totalVisible: number;
  totalFiltered: number;
  gridDensity: GridDensity;
  setGridDensity: (d: GridDensity) => void;
  sortOption: SortOption;
  setSortOption: (s: SortOption) => void;
  feedViewMode: "feed" | "grid";
  onChangeFeedViewMode: (m: "feed" | "grid") => void;
  onlyCensored: boolean;
  onToggleOnlyCensored: () => void;
  censoredCount: number;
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
  onlyCensored,
  onToggleOnlyCensored,
  censoredCount,
  onShuffle,
  onRefresh,
  isLoading,
}: FeedToolbarProps) {
  const densityBtn = (d: GridDensity, icon: React.ReactNode, title: string) => (
    <button
      onClick={() => setGridDensity(d)}
      title={title}
      aria-label={title}
      aria-pressed={gridDensity === d}
      className={`rounded-lg p-1.5 transition-all ${
        gridDensity === d
          ? "bg-amber-400 text-black shadow-[0_0_10px_rgba(251,191,36,0.35)]"
          : "text-white/60 hover:text-white hover:bg-white/[0.05]"
      }`}
    >
      {icon}
    </button>
  );

  return (
    <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 lg:flex-row lg:items-center lg:justify-between">
      {/* Title + count */}
      <div>
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-amber-400 animate-pulse" aria-hidden="true" />
          <h2 className="text-xl font-bold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-white via-amber-200 to-amber-400 sm:text-2xl">
            Media Wall
          </h2>
          <span
            className="rv-badge rv-badge-amber font-mono text-[0.65rem] font-semibold uppercase tracking-wider"
            aria-live="polite"
            aria-atomic="true"
          >
            {totalVisible} of {totalFiltered} {totalFiltered === 1 ? "item" : "items"}
          </span>
        </div>
        <p className="mt-1 text-xs text-white/50 font-mono">
          Videos, clips, images, and GIFs with lazy loading & rich controls
        </p>
      </div>

      {/* Controls toolbar */}
      <div className="flex flex-wrap items-center gap-2.5" role="toolbar" aria-label="Feed controls">
        {/* Grid density (only for grid mode) */}
        {feedViewMode === "grid" && (
          <div
            className="flex items-center rounded-xl border border-white/[0.08] bg-white/[0.03] p-1 font-mono backdrop-blur-md"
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
          <SlidersHorizontal className="absolute left-2.5 h-3.5 w-3.5 text-amber-400 pointer-events-none" aria-hidden="true" />
          <label htmlFor="feed-sort-select" className="sr-only">Sort order</label>
          <select
            id="feed-sort-select"
            value={sortOption}
            onChange={(e) => setSortOption(e.target.value as SortOption)}
            className="rounded-xl border border-white/[0.08] bg-white/[0.03] pl-8 pr-3 py-1.5 font-mono text-[0.72rem] text-white focus:border-amber-400/50 focus:outline-none backdrop-blur-md cursor-pointer hover:bg-white/[0.06] transition"
          >
            <option value="shuffle" className="bg-[#121418] text-white">Sort: Shuffle / Random</option>
            <option value="title-asc" className="bg-[#121418] text-white">Sort: Title (A → Z)</option>
            <option value="title-desc" className="bg-[#121418] text-white">Sort: Title (Z → A)</option>
            <option value="type" className="bg-[#121418] text-white">Sort: Media Type</option>
            <option value="aspect-wide" className="bg-[#121418] text-white">Sort: Landscape First</option>
            <option value="aspect-tall" className="bg-[#121418] text-white">Sort: Portrait First</option>
          </select>
        </div>

        {/* View mode toggle */}
        <div
          className="flex items-center rounded-xl border border-white/[0.1] bg-white/[0.04] p-1 font-mono text-[0.72rem] backdrop-blur-md"
          role="group"
          aria-label="View mode"
        >
          <button
            onClick={() => onChangeFeedViewMode("feed")}
            aria-pressed={feedViewMode === "feed"}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all ${
              feedViewMode === "feed"
                ? "bg-amber-400 text-black font-semibold shadow-[0_0_15px_rgba(251,191,36,0.35)]"
                : "text-white/60 hover:text-white hover:bg-white/[0.05]"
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
                ? "bg-amber-400 text-black font-semibold shadow-[0_0_15px_rgba(251,191,36,0.35)]"
                : "text-white/60 hover:text-white hover:bg-white/[0.05]"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            Grid
          </button>
        </div>

        {/* Censored Only Global Mode Toggle */}
        <button
          onClick={onToggleOnlyCensored}
          aria-pressed={onlyCensored}
          title={onlyCensored ? "Shield Mode: Displaying ONLY censored images" : "Toggle Shield: Display ONLY censored images (hide uncensored originals)"}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-[0.72rem] transition-all active:scale-95 cursor-pointer ${
            onlyCensored
              ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.35)] font-semibold"
              : "border-white/[0.08] bg-white/[0.03] text-white/60 hover:text-white hover:bg-white/[0.06]"
          }`}
        >
          <Shield className={`h-3.5 w-3.5 ${onlyCensored ? "text-cyan-400 animate-pulse" : "text-white/40"}`} aria-hidden="true" />
          <span>Censored Only</span>
          {censoredCount > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
                onlyCensored ? "bg-cyan-500/30 text-cyan-200" : "bg-white/10 text-white/50"
              }`}
            >
              {censoredCount}
            </span>
          )}
        </button>

        {/* Shuffle */}
        <button
          onClick={onShuffle}
          title="Randomize feed order"
          aria-label="Shuffle media feed"
          className="rv-btn rv-btn-secondary flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-1.5 font-mono text-[0.72rem] font-medium text-amber-300 transition-all hover:bg-amber-400/20 hover:border-amber-400/50 active:scale-95 shadow-[0_0_15px_rgba(251,191,36,0.15)]"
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
          className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 font-mono text-[0.72rem] text-white/70 hover:bg-white/[0.08] hover:text-white disabled:opacity-40 transition-all"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} aria-hidden="true" />
          Refresh
        </button>
      </div>
    </div>
  );
}
