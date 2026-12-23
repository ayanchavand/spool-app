import { useMemo, useState, useEffect, useCallback, useRef, memo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { motionPhysics } from "../../lib/motionTokens";
import {
  User,
  Film,
  Search,
  Rows3,
  Rows4,
  X,
  Pencil,
  Star,
  Play,
  AlertTriangle,
  ChevronDown,
} from "lucide-react";
import {
  EllipsisIcon,
  RefreshCwIcon,
  SlidersHorizontalIcon,
} from "@animateicons/react/lucide";
import type {
  ScannedVideo,
  LibraryConfig,
} from "@reference-vault/shared";
import {
  usePrefetchOnHover,
  useDynamicThumbnail,
} from "../../hooks/useLazyThumbnail";
const showTitleInBoardKey = "reference-vault.show-title-in-board";
import { VirtualGrid } from "../../components/ui/VirtualGrid";
import { EmptyState } from "../../components/ui/EmptyState";
import { Dialog } from "../../components/ui/Dialog";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { useToast } from "../../components/ui/ToastProvider";
import { putVideoMetadata, apiUrl } from "../../lib/api";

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
      <div className="rv-skeleton aspect-video w-full rounded-none" />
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
    return apiUrl(`/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
      video.mainVideoPath,
    )}`);
  }, [rootPath, video.mainVideoPath]);

  const posterUrl = useMemo(() => {
    if (video.thumbnailPath) {
      return apiUrl(`/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
        video.thumbnailPath,
      )}`);
    }
    return apiUrl(`/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
      video.mainVideoPath,
    )}`);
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
        isFocused ? "ring-2 ring-[var(--accent)] rounded-none" : ""
      }`}
      style={{
        opacity: isOpening ? 0.6 : 1,
      }}
      onMouseEnter={() => !isTouchDevice && setIsHovering(true)}
      onMouseLeave={() => !isTouchDevice && setIsHovering(false)}
    >
      <motion.button
        type="button"
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.99 }}
        transition={motionPhysics.snappy}
        className="rv-on-dark relative aspect-video w-full overflow-hidden rounded-none border border-[var(--border-default)] bg-black transition-colors group-hover:border-[var(--border-hover)] focus:outline-none cursor-pointer text-left block"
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

          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center z-10">
            <motion.div
              whileHover={{ scale: 1.05 }}
              transition={motionPhysics.bouncy}
              className="flex h-11 w-11 items-center justify-center rounded-none bg-[var(--accent)] text-[var(--accent-text)] shadow-[3px_3px_0px_var(--accent-shadow-flat)] transition-transform border border-black/20"
            >
              <Play className="h-5 w-5 fill-current ml-0.5" />
            </motion.div>
          </div>

          {rating > 0 && (
            <div className="rv-on-dark absolute top-2 left-2 z-20 flex items-center gap-1 rounded-none bg-black/85 px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--accent)] border border-white/15">
              <Star className="h-3 w-3 fill-[var(--accent)] text-[var(--accent)]" />
              <span>{rating}</span>
            </div>
          )}

          <div className="rv-on-dark absolute top-2 right-2 z-20 flex items-center gap-1.5 rounded-none bg-black/85 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white border border-white/15">
            <Film className="h-3 w-3 text-[var(--accent)]" />
            <span>{video.clips.length} {video.clips.length === 1 ? 'clip' : 'clips'}</span>
            {video.hasMainVideo === false && (
              <span className="text-[10px] text-rose-400 font-semibold ml-1">
                · Clips Only
              </span>
            )}
          </div>

          <div className="rv-on-dark absolute inset-x-0 bottom-0 z-20 py-2.5 px-3.5 bg-black/80 flex flex-col gap-0.5 text-left">
            {showTitle && (
              <h3
                className="font-bold text-sm sm:text-base text-white group-hover:text-[var(--accent)] transition-colors truncate"
                title={displayTitle}
              >
                {displayTitle}
              </h3>
            )}

            {artist && (
              <p className="text-xs text-white/80 font-medium truncate flex items-center gap-1.5">
                <User className="h-3 w-3 text-white/60 shrink-0" />
                <span>by {artist}</span>
              </p>
            )}
          </div>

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

  // 3-Dots Actions Menu logic
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);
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

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setShowActionsMenu(false);
      }
    };
    if (showActionsMenu) {
      document.addEventListener("mousedown", handler);
    }
    return () => document.removeEventListener("mousedown", handler);
  }, [showActionsMenu]);

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (actionsCloseTimerRef.current) clearTimeout(actionsCloseTimerRef.current);
    };
  }, []);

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

  const processedVideos = useMemo(() => {
    const filtered = filterVideos(safeVideos, searchQuery, selectedTag);
    return sortVideos(filtered, sortBy);
  }, [safeVideos, searchQuery, selectedTag, sortBy]);

  const gridCols = getGridCols(density);

  const densityBtn = (d: DensityMode, icon: React.ReactNode, title: string) => {
    const isSelected = density === d;
    return (
      <button
        type="button"
        onClick={() => handleDensityChange(d)}
        title={title}
        aria-label={title}
        aria-pressed={isSelected}
        className="relative rounded-lg p-1.5 transition-colors text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        {isSelected && (
          <motion.div
            layoutId="activeLibraryDensityPill"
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
        <div className="flex items-center justify-between gap-4">
          {/* Left: Section Title (count removed) */}
          <div className="flex items-center shrink-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Videos
            </h1>
          </div>

          {/* Center: Search Bar */}
          <div className="flex-1 max-w-sm sm:max-w-md mx-auto relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-tertiary)] pointer-events-none" />
            <input
              ref={searchInputRef}
              type="search"
              placeholder="Search videos… (/)"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="h-8.5 w-full pl-8 pr-7 text-xs rounded-xl bg-[var(--surface-2)] border border-[var(--border-default)] text-[var(--text-primary)] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[var(--accent)] focus:bg-[var(--surface-3)] transition-all font-mono"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setSearchQuery("");
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                title="Clear search"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {/* Right: 3-Dots Collapsed Actions Box (Hover/Click to open dock) */}
          <div
            ref={actionsMenuRef}
            className="relative inline-flex items-center shrink-0"
            onMouseEnter={handleActionsMouseEnter}
            onMouseLeave={handleActionsMouseLeave}
          >
            <motion.button
              whileTap={{ scale: 0.94 }}
              type="button"
              onClick={() => setShowActionsMenu((prev) => !prev)}
              title="Library Actions (Density, Sort, Rescan)"
              aria-label="Video library options"
              aria-expanded={showActionsMenu}
              className={`flex items-center justify-center h-8.5 w-9 rounded-xl border transition-all cursor-pointer ${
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
                  aria-label="Video library display and scan controls"
                >
                  {/* 1. Grid Density Toggle (Icon-only) */}
                  <div
                    className="flex items-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-0.5"
                    role="group"
                    aria-label="Grid density"
                  >
                    {densityBtn("comfortable", <Rows3 className="h-3.5 w-3.5" />, "Comfortable (3 Columns)")}
                    {densityBtn("compact", <Rows4 className="h-3.5 w-3.5" />, "Compact (4 Columns)")}
                  </div>

                  {/* Divider */}
                  <div className="h-5 w-[1px] bg-[var(--border-subtle)]" role="separator" />

                  {/* 2. Sort selector */}
                  <div className="relative flex items-center">
                    <SlidersHorizontalIcon size={13} className="absolute left-2.5 text-[var(--accent)] pointer-events-none" aria-hidden="true" />
                    <label htmlFor="video-sort-select" className="sr-only">Sort order</label>
                    <select
                      id="video-sort-select"
                      value={sortBy}
                      onChange={(e) => handleSortChange(e.target.value as SortOption)}
                      className="appearance-none rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] pl-7 pr-6 py-1.5 font-mono text-[0.7rem] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none cursor-pointer hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)] transition"
                    >
                      {(Object.entries(SORT_LABELS) as [SortOption, string][]).map(([val, label]) => (
                        <option key={val} value={val} className="bg-[var(--surface-1)] text-[var(--text-primary)]">
                          {label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-1.5 h-3 w-3 text-[var(--text-tertiary)] pointer-events-none" aria-hidden="true" />
                  </div>

                  {/* 3. Rescan / Refresh Button */}
                  {(onRescan || onRefresh) && (
                    <>
                      <div className="h-5 w-[1px] bg-[var(--border-subtle)]" role="separator" />
                      <motion.button
                        whileHover={{ scale: 1.08 }}
                        whileTap={{ scale: 0.92 }}
                        type="button"
                        onClick={onRescan || onRefresh}
                        disabled={isLoading}
                        title="Rescan / Refresh Videos"
                        aria-label="Rescan video library"
                        className="flex items-center justify-center h-7.5 w-7.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] disabled:opacity-40 transition cursor-pointer"
                      >
                        <RefreshCwIcon size={14} className={isLoading ? "animate-spin text-[var(--accent)]" : ""} aria-hidden="true" />
                      </motion.button>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* ── Tag Filter Strip ─────────────────────────────────────────── */}
        {topTags.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className={`px-2.5 py-0.5 rounded-none border font-mono text-xs transition-all cursor-pointer whitespace-nowrap ${
                selectedTag === null
                  ? "bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-text)] font-semibold hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[2px_2px_0px_var(--accent-shadow-flat)] active:translate-x-0 active:translate-y-0 active:shadow-none"
                  : "bg-[var(--surface-2)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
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
                  className={`px-2.5 py-0.5 rounded-none border font-mono text-xs transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? "bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-text)] font-semibold hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[2px_2px_0px_var(--accent-shadow-flat)] active:translate-x-0 active:translate-y-0 active:shadow-none"
                      : "bg-[var(--surface-2)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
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