import { useMemo, useState, useEffect, useCallback, useRef, memo } from "react";
import { motion } from "framer-motion";
import { motionPhysics } from "../../lib/motionTokens";
import {
  User,
  Film,
  RefreshCw,
  Search,
  Rows3,
  Rows4,
  X,
  Pencil,
  Star,
  Play,
  AlertTriangle,
} from "lucide-react";
import type {
  ScannedVideo,
  LibraryConfig,
} from "@reference-vault/shared";
import {
  usePrefetchOnHover,
  useDynamicThumbnail,
} from "./Uselazythumbnail";
const showTitleInBoardKey = "reference-vault.show-title-in-board";
import { VirtualGrid } from "../../components/ui/VirtualGrid";
import { EmptyState } from "../../components/ui/EmptyState";
import { Dialog } from "../../components/ui/Dialog";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { useToast } from "../../components/ui/ToastProvider";
import { putVideoMetadata } from "../../lib/api";

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function getVideoDisplayTitle(video: {
  relativePath: string;
  metadata?: Record<string, any> | null;
}): string {
  if (
    typeof video.metadata?.title === "string" &&
    video.metadata.title.trim().length > 0
  ) {
    return video.metadata.title.trim();
  }
  const parts = video.relativePath.split("/");
  return parts[parts.length - 1] || video.relativePath;
}

function extractVideoTags(metadata?: Record<string, any> | null): string[] {
  if (!metadata) return [];
  const t = metadata.tags;
  if (typeof t === "string") return [t];
  if (Array.isArray(t)) {
    return t.filter((item): item is string => typeof item === "string");
  }
  return [];
}

// ─── Sort + Filter ────────────────────────────────────────────────────────────

type SortOption = "name-asc" | "name-desc" | "rating" | "shuffle";

const SORT_LABELS: Record<SortOption, string> = {
  "name-asc": "Name A→Z",
  "name-desc": "Name Z→A",
  rating: "Rating ★",
  shuffle: "Shuffle",
};

function sortVideos(videos: ScannedVideo[], sortBy: SortOption): ScannedVideo[] {
  const sorted = [...videos];

  switch (sortBy) {
    case "name-asc":
      return sorted.sort((a, b) =>
        getVideoDisplayTitle(a).localeCompare(getVideoDisplayTitle(b)),
      );
    case "name-desc":
      return sorted.sort((a, b) =>
        getVideoDisplayTitle(b).localeCompare(getVideoDisplayTitle(a)),
      );
    case "rating": {
      return sorted.sort((a, b) => {
        const rA = Number(a.metadata?.rating) || 0;
        const rB = Number(b.metadata?.rating) || 0;
        if (rB !== rA) return rB - rA;
        return getVideoDisplayTitle(a).localeCompare(getVideoDisplayTitle(b));
      });
    }
    case "shuffle": {
      for (let i = sorted.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [sorted[i], sorted[j]] = [sorted[j]!, sorted[i]!];
      }
      return sorted;
    }
    default:
      return sorted;
  }
}

function filterVideos(
  videos: ScannedVideo[],
  query: string,
  tagFilter: string | null
): ScannedVideo[] {
  let result = videos;

  if (tagFilter) {
    result = result.filter((video) => {
      const tags = extractVideoTags(video.metadata);
      return tags.includes(tagFilter);
    });
  }

  const q = query.toLowerCase().trim();
  if (!q) return result;

  return result.filter((video) => {
    const title = getVideoDisplayTitle(video).toLowerCase();
    if (title.includes(q)) return true;

    const artist = String(video.metadata?.artist ?? "").toLowerCase();
    if (artist.includes(q)) return true;

    const tags = extractVideoTags(video.metadata);
    if (tags.some((t) => t.toLowerCase().includes(q))) return true;

    return false;
  });
}

// ─── Density ──────────────────────────────────────────────────────────────────

type DensityMode = "compact" | "comfortable" | "spacious";

const DENSITY_STORAGE_KEY = "reference-vault.library-density";
const SORT_STORAGE_KEY = "reference-vault.library-sort";

function getGridCols(density: DensityMode): string {
  switch (density) {
    case "compact":
      return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3";
    case "comfortable":
      return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4";
    case "spacious":
      return "grid-cols-1 sm:grid-cols-2 gap-5";
  }
}

// ─── Skeleton Card ───────────────────────────────────────────────────────────

function SkeletonCard() {
  return (
    <li className="w-full">
      <div className="rv-skeleton aspect-video w-full rounded-2xl" />
    </li>
  );
}

// ─── Video Board Card (Details Inside Thumbnail) ──────────────────────────────

const VideoThumbnailCard = memo(function VideoThumbnailCard({
  rootPath,
  video,
  isOpening,
  disabled,
  onSelect,
  isFocused = false,
  showTitle = true,
}: {
  rootPath: string;
  video: ScannedVideo;
  isOpening: boolean;
  disabled: boolean;
  onSelect(video: ScannedVideo): void;
  onRename?(video: ScannedVideo): void;
  cardIndex?: number;
  isFocused?: boolean;
  libraryConfig?: LibraryConfig;
  showTitle?: boolean;
}) {
  const artist = video.metadata?.artist ? String(video.metadata.artist) : null;
  const rating = video.metadata?.rating ? Number(video.metadata.rating) : 0;

  const [isHovering, setIsHovering] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    setIsTouchDevice(window.matchMedia("(hover: none)").matches);
  }, []);

  const mediaUrl = useMemo(() => {
    return `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
      video.mainVideoPath,
    )}`;
  }, [rootPath, video.mainVideoPath]);

  const posterUrl = useMemo(() => {
    if (video.thumbnailPath) {
      return `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
        video.thumbnailPath,
      )}`;
    }
    return `/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
      video.mainVideoPath,
    )}`;
  }, [rootPath, video.thumbnailPath, video.mainVideoPath]);

  const { containerRef, poster } = useDynamicThumbnail({
    mediaUrl,
    posterUrl,
    frameCount: 4,
    isHovering: isHovering && !isTouchDevice,
  });
  const prefetchHandlers = usePrefetchOnHover(mediaUrl);

  const displayTitle = getVideoDisplayTitle(video);

  return (
    <li
      className={`group flex flex-col w-full text-left transition-all duration-200 ${
        isFocused ? "ring-2 ring-[var(--accent)] rounded-2xl" : ""
      }`}
      style={{
        opacity: isOpening ? 0.6 : 1,
      }}
      onMouseEnter={() => !isTouchDevice && setIsHovering(true)}
      onMouseLeave={() => !isTouchDevice && setIsHovering(false)}
    >
      <motion.button
        type="button"
        whileHover={{ y: -3 }}
        whileTap={{ scale: 0.98 }}
        transition={motionPhysics.snappy}
        className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-md transition-shadow duration-300 group-hover:shadow-2xl focus:outline-none cursor-pointer text-left block"
        onClick={() => onSelect(video)}
        disabled={disabled}
        aria-busy={isOpening}
        {...prefetchHandlers}
      >
        <div ref={containerRef} className="relative h-full w-full overflow-hidden">
          {poster ? (
            <img
              src={poster}
              alt=""
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[var(--surface-3)]">
              <span className="font-mono text-[9px] uppercase tracking-widest text-[var(--text-ghost)]">
                Loading…
              </span>
            </div>
          )}

          {/* Hover Play Button Overlay */}
          <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-[1px] z-10">
            <motion.div
              whileHover={{ scale: 1.15 }}
              transition={motionPhysics.bouncy}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-text)] shadow-xl transition-transform"
            >
              <Play className="h-5 w-5 fill-current ml-0.5" />
            </motion.div>
          </div>

          {/* Top-Left: Star Rating Badge */}
          {rating > 0 && (
            <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1 rounded-lg bg-black/75 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-400 backdrop-blur-xs shadow-xs border border-white/10">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              <span>{rating}</span>
            </div>
          )}

          {/* Top-Right: Clips Count Badge */}
          <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5 rounded-lg bg-black/75 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white backdrop-blur-xs shadow-xs border border-white/10">
            <Film className="h-3 w-3 text-[var(--accent)]" />
            <span>{video.clips.length} {video.clips.length === 1 ? 'clip' : 'clips'}</span>
            {video.hasMainVideo === false && (
              <span className="text-[10px] text-rose-400 font-semibold ml-1">
                · Clips Only
              </span>
            )}
          </div>

          {/* Bottom Gradient Overlay with Title and Artist inside the thumbnail */}
          <div className="absolute inset-x-0 bottom-0 z-20 pt-10 pb-3 px-3.5 bg-gradient-to-t from-black/95 via-black/65 to-transparent flex flex-col gap-0.5 text-left">
            {showTitle && (
              <h3
                className="font-bold text-sm sm:text-base text-white group-hover:text-[var(--accent)] transition-colors truncate drop-shadow-sm"
                title={displayTitle}
              >
                {displayTitle}
              </h3>
            )}

            {artist && (
              <p className="text-xs text-white/80 font-medium truncate flex items-center gap-1.5 drop-shadow-xs">
                <User className="h-3 w-3 text-white/60 shrink-0" />
                <span>by {artist}</span>
              </p>
            )}
          </div>

          {/* Opening Spinner */}
          {isOpening && (
            <div className="absolute inset-0 bg-black/75 z-30 flex items-center justify-center gap-2 text-white text-xs font-mono">
              <span className="h-4 w-4 border-2 border-white/30 border-t-[var(--accent)] rounded-full animate-spin" />
              <span>Opening…</span>
            </div>
          )}
        </div>
      </motion.button>
    </li>
  );
});

// ─── VideoList Component ──────────────────────────────────────────────────────

export interface VideoListProps {
  rootPath: string;
  videos: ScannedVideo[];
  totalVideos?: number;
  onSelectVideo(video: ScannedVideo): void;
  isLoading: boolean;
  openingVideoPath: string | null;
  error: string | null;
  libraryConfig?: LibraryConfig;
  onRescan?(): void;
  onRefresh?(): void;
}

export function VideoList({
  rootPath,
  videos,
  totalVideos,
  onSelectVideo,
  isLoading,
  openingVideoPath,
  error,
  libraryConfig,
  onRescan,
  onRefresh,
}: VideoListProps) {
  const { showToast } = useToast();

  const [density, setDensity] = useState<DensityMode>(() => {
    const stored = localStorage.getItem(DENSITY_STORAGE_KEY);
    if (stored === "compact" || stored === "comfortable" || stored === "spacious") return stored;
    return "comfortable";
  });

  const handleDensityChange = useCallback((d: DensityMode) => {
    setDensity(d);
    localStorage.setItem(DENSITY_STORAGE_KEY, d);
  }, []);

  const [sortBy, setSortBy] = useState<SortOption>(() => {
    const stored = localStorage.getItem(SORT_STORAGE_KEY);
    if (stored && stored in SORT_LABELS) return stored as SortOption;
    return "name-asc";
  });

  const handleSortChange = useCallback((sort: SortOption) => {
    setSortBy(sort);
    localStorage.setItem(SORT_STORAGE_KEY, sort);
  }, []);

  // Search & Focus
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = setTimeout(() => {
      setSearchQuery(searchInput);
    }, 150);
    return () => clearTimeout(handler);
  }, [searchInput]);

  // Settings
  const [showTitleInBoard, setShowTitleInBoard] = useState(
    () => localStorage.getItem(showTitleInBoardKey) !== "false",
  );

  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === showTitleInBoardKey) {
        setShowTitleInBoard(e.newValue !== "false");
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Tag filter
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const safeVideos = videos || [];

  const topTags = useMemo(() => {
    const tagCounts = new Map<string, number>();
    safeVideos.forEach((v) => {
      extractVideoTags(v.metadata).forEach((t) => {
        tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
      });
    });
    return Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([tag, count]) => ({ tag, count }));
  }, [safeVideos]);

  const isInitialScan = isLoading && safeVideos.length === 0;
  const totalVideoCount = totalVideos ?? safeVideos.length;

  const processedVideos = useMemo(() => {
    const filtered = filterVideos(safeVideos, searchQuery, selectedTag);
    return sortVideos(filtered, sortBy);
  }, [safeVideos, searchQuery, selectedTag, sortBy]);

  const gridCols = getGridCols(density);

  // Keyboard navigation
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const activeElement = document.activeElement;
      const isInputActive =
        activeElement?.tagName === "INPUT" ||
        activeElement?.tagName === "TEXTAREA" ||
        activeElement?.getAttribute("contenteditable") === "true";

      if (e.key === "/" && !isInputActive && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === "Escape") {
        if (isInputActive) {
          (activeElement as HTMLElement).blur();
        } else if (searchInput) {
          setSearchInput("");
          setSearchQuery("");
        } else if (selectedTag) {
          setSelectedTag(null);
        } else {
          setFocusedIndex(-1);
        }
        return;
      }

      if (!isInputActive && processedVideos.length > 0) {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          setFocusedIndex((prev) => (prev < processedVideos.length - 1 ? prev + 1 : 0));
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          setFocusedIndex((prev) => (prev > 0 ? prev - 1 : processedVideos.length - 1));
        } else if ((e.key === "Enter" || e.key === " ") && focusedIndex >= 0 && focusedIndex < processedVideos.length) {
          e.preventDefault();
          const target = processedVideos[focusedIndex];
          if (target) {
            onSelectVideo(target);
          }
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [processedVideos, focusedIndex, searchInput, selectedTag, onSelectVideo]);

  // Rename modal
  const [renamingVideo, setRenamingVideo] = useState<ScannedVideo | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const [isSavingRename, setIsSavingRename] = useState(false);

  const handleOpenRename = useCallback((video: ScannedVideo) => {
    setRenamingVideo(video);
    setRenameInput(getVideoDisplayTitle(video));
  }, []);

  const handleSaveRename = async () => {
    if (!renamingVideo || !renameInput.trim()) return;
    setIsSavingRename(true);
    try {
      const updatedMeta = {
        ...(renamingVideo.metadata || {}),
        title: renameInput.trim(),
      };
      await putVideoMetadata({
        rootPath,
        videoRelativePath: renamingVideo.relativePath,
        metadata: updatedMeta,
      });
      showToast({
        type: "success",
        title: "Title Renamed",
        message: `Updated title to "${renameInput.trim()}".`,
      });
      setRenamingVideo(null);
      if (onRefresh) {
        onRefresh();
      } else if (onRescan) {
        onRescan();
      }
    } catch {
      showToast({
        type: "error",
        title: "Rename Failed",
        message: "Failed to update video title.",
      });
    } finally {
      setIsSavingRename(false);
    }
  };

  const renderCard = useCallback(
    (index: number) => {
      const video = processedVideos[index];
      if (!video) return null;
      return (
        <VideoThumbnailCard
          key={video.relativePath}
          rootPath={rootPath}
          video={video}
          cardIndex={index}
          isFocused={focusedIndex === index}
          isOpening={openingVideoPath === video.relativePath}
          disabled={openingVideoPath !== null}
          onSelect={onSelectVideo}
          onRename={handleOpenRename}
          libraryConfig={libraryConfig}
          showTitle={showTitleInBoard}
        />
      );
    },
    [
      processedVideos,
      rootPath,
      focusedIndex,
      openingVideoPath,
      onSelectVideo,
      handleOpenRename,
      libraryConfig,
      showTitleInBoard,
    ],
  );

  return (
    <div className="rv-view-enter flex flex-col gap-4 max-w-[1720px] mx-auto w-full px-2 sm:px-6">
      {/* ── Page Header & Controls ──────────────────────────────────── */}
      <div className="flex flex-col gap-3 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Title & Count */}
          <div className="flex items-baseline gap-3">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">Videos</h1>
            <span className="font-mono text-xs text-[var(--text-secondary)]">
              {totalVideoCount} video{totalVideoCount !== 1 ? "s" : ""}
            </span>
          </div>

          {/* Search, Sort, Density & Rescan controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Search Input */}
            <div className="relative w-48 sm:w-64">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-tertiary)] pointer-events-none" />
              <input
                ref={searchInputRef}
                type="search"
                placeholder="Search videos… (/)"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="h-8 w-full pl-8 pr-7 text-xs rounded-lg bg-[var(--surface-2)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[var(--accent)] focus:bg-[var(--surface-3)] transition-colors"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    setSearchQuery("");
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                  title="Clear search"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Sort Selector */}
            <div className="relative inline-flex items-center">
              <select
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value as SortOption)}
                className="h-8 pl-2.5 pr-7 text-xs rounded-lg bg-[var(--surface-2)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] focus:outline-none focus:border-[var(--accent)] cursor-pointer transition-colors appearance-none font-medium"
              >
                {(Object.entries(SORT_LABELS) as [SortOption, string][]).map(([val, label]) => (
                  <option key={val} value={val} className="bg-[var(--surface-3)] text-[var(--text-primary)]">
                    {label}
                  </option>
                ))}
              </select>
              <div className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--text-tertiary)]">
                <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </div>
            </div>

            {/* Density toggle (3-across vs 4-across) */}
            <div className="hidden sm:inline-flex items-center h-8 rounded-lg bg-[var(--surface-2)] border border-[var(--border-subtle)] p-0.5">
              <button
                type="button"
                onClick={() => handleDensityChange("comfortable")}
                className={`h-full px-2 rounded-md transition-all flex items-center justify-center cursor-pointer ${
                  density === "comfortable"
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
                title="3-Column Comfortable Grid"
              >
                <Rows3 size={13} />
              </button>
              <button
                type="button"
                onClick={() => handleDensityChange("compact")}
                className={`h-full px-2 rounded-md transition-all flex items-center justify-center cursor-pointer ${
                  density === "compact"
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
                title="4-Column Compact Grid"
              >
                <Rows4 size={13} />
              </button>
            </div>

            {/* Rescan Button */}
            {onRescan && (
              <button
                type="button"
                onClick={onRescan}
                disabled={isLoading}
                className="h-8 px-3 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--surface-3)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  size={12}
                  className={isLoading ? "animate-spin text-[var(--accent)]" : ""}
                />
                <span>{isLoading ? "Scanning…" : "Rescan"}</span>
              </button>
            )}
          </div>
        </div>

        {/* ── Tag Filter Strip ─────────────────────────────────────────── */}
        {topTags.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className={`px-2.5 py-0.5 rounded-full font-mono text-xs transition cursor-pointer whitespace-nowrap ${
                selectedTag === null
                  ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold"
                  : "bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
              }`}
            >
              All
            </button>
            {topTags.slice(0, 16).map(({ tag, count }) => {
              const isSelected = selectedTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(isSelected ? null : tag)}
                  className={`px-2.5 py-0.5 rounded-full font-mono text-xs transition cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold"
                      : "bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  #{tag} <span className="opacity-60 text-[10px]">{count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Error Banner ────────────────────────────────────────────────── */}
      {error && (
        <p role="alert" className="rv-error-banner">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {/* ── Video Grid (VirtualGrid with 3-Across & Generous Gap) ─────────── */}
      {isInitialScan ? (
        <ul className={`grid ${gridCols}`}>
          {Array.from({ length: 9 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </ul>
      ) : processedVideos.length === 0 ? (
        <EmptyState
          icon={<Film />}
          title={searchQuery ? "No matching videos" : "No videos found"}
          description={
            searchQuery
              ? `No videos matching "${searchQuery}" found.`
              : "No videos found in this library directory."
          }
        />
      ) : (
        <VirtualGrid
          totalItems={processedVideos.length}
          batchSize={30}
          className={`grid ${gridCols} transition-all duration-200`}
          renderItem={renderCard}
        />
      )}

      {/* ── Rename Video Modal ──────────────────────────────────────────── */}
      <Dialog
        open={Boolean(renamingVideo)}
        onClose={() => setRenamingVideo(null)}
        title="Rename Video"
      >
        <div className="space-y-4">
          <p className="text-xs text-[var(--color-text-secondary)] font-mono truncate">
            Renaming: {renamingVideo?.relativePath.split("/").pop() || renamingVideo?.relativePath}
          </p>
          <Input
            label="Video Title"
            value={renameInput}
            onChange={(e) => setRenameInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSaveRename();
            }}
            placeholder="Enter custom title..."
            autoFocus
          />
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setRenamingVideo(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleSaveRename}
              disabled={isSavingRename || !renameInput.trim()}
            >
              {isSavingRename ? "Saving..." : "Save Title"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}