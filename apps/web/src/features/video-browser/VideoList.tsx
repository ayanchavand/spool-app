import { useMemo, useState, useEffect, useCallback, useRef, memo } from "react";
import {
  List,
  LayoutGrid,
  Video,
  User,
  FileText,
  Film,
  Tag,
  AlertTriangle,
  RefreshCw,
  Search,
  Rows3,
  Rows4,
  Square,
  X,
  Pencil,
} from "lucide-react";
import type {
  ScannedVideo,
  LibraryConfig,
} from "@reference-vault/shared";
import {
  usePrefetchOnHover,
  useDynamicThumbnail,
} from "./Uselazythumbnail";
import { showTitleInListKey, showTitleInBoardKey } from "../settings/Settings";
import { VirtualGrid } from "../../components/ui/VirtualGrid";
import { EmptyState } from "../../components/ui/EmptyState";
import { Dialog } from "../../components/ui/Dialog";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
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

import { getTagColorClass as getTagColorClassFromHash } from "../../components/ui/TagInput";

function getTagColorClass(tag: string): string {
  return getTagColorClassFromHash(tag);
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

function filterVideos(videos: ScannedVideo[], query: string, tagFilter: string | null): ScannedVideo[] {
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

function getGridCols(density: DensityMode, viewMode: "details" | "moodboard"): string {
  if (viewMode === "moodboard") {
    switch (density) {
      case "compact":
        return "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6";
      case "comfortable":
        return "grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";
      case "spacious":
        return "grid-cols-1 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3";
    }
  }

  // details / list mode
  switch (density) {
    case "compact":
      return "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6";
    case "comfortable":
      return "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4";
    case "spacious":
      return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3";
  }
}

// ─── Skeleton Card ────────────────────────────────────────────────────────────

function SkeletonCard() {
  return (
    <li className="rv-video-card" style={{ pointerEvents: "none" }}>
      <div className="rv-video-card-thumb">
        <div className="rv-video-card-shimmer" />
      </div>
      <div className="rv-video-card-body">
        <div className="rv-skeleton" style={{ height: 14, width: "60%" }} />
        <div className="rv-skeleton" style={{ height: 12, width: "40%", marginTop: 4 }} />
      </div>
    </li>
  );
}

// ─── Video Thumbnail Card ─────────────────────────────────────────────────────

const VideoThumbnailCard = memo(function VideoThumbnailCard({
  rootPath,
  video,
  isOpening,
  disabled,
  onSelect,
  onRename,
  viewMode = "details",
  cardIndex = 0,
  isFocused = false,
  libraryConfig,
  showTitleInList = true,
  showTitleInBoard = true,
}: {
  rootPath: string;
  video: ScannedVideo;
  isOpening: boolean;
  disabled: boolean;
  onSelect(video: ScannedVideo): void;
  onRename?(video: ScannedVideo): void;
  viewMode?: "details" | "moodboard";
  cardIndex?: number;
  isFocused?: boolean;
  libraryConfig?: LibraryConfig;
  showTitleInList?: boolean;
  showTitleInBoard?: boolean;
}) {
  const artist = video.metadata?.artist ? String(video.metadata.artist) : null;
  const rating = video.metadata?.rating ? Number(video.metadata.rating) : 0;
  const notes = video.metadata?.notes ? String(video.metadata.notes) : null;
  const tags = useMemo(() => extractVideoTags(video.metadata), [video.metadata]);

  const configuredVideoFields = useMemo(() => {
    return libraryConfig?.fields.filter((f) => f.type === "video") ?? [];
  }, [libraryConfig]);

  const customFields = useMemo(() => {
    if (!video.metadata) return [];
    const configuredNames = configuredVideoFields.map((f) => f.name);
    return Object.entries(video.metadata).filter(
      ([key]) =>
        !["tags", "rating", "artist", "notes", ...configuredNames].includes(
          key,
        ),
    );
  }, [video.metadata, configuredVideoFields]);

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

  const isMoodboard = viewMode === "moodboard";

  const cardClassName = [
    "rv-video-card rv-card-enter",
    isOpening ? "rv-video-card-opening" : "",
    isFocused ? "rv-card-focused" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <li
      className={cardClassName}
      style={{ "--stagger-index": Math.min(cardIndex, 8) } as React.CSSProperties}
      onMouseEnter={() => !isTouchDevice && setIsHovering(true)}
      onMouseLeave={() => !isTouchDevice && setIsHovering(false)}
    >
      <button
        type="button"
        className="rv-video-card-btn"
        onClick={() => onSelect(video)}
        disabled={disabled}
        aria-busy={isOpening}
        {...prefetchHandlers}
      >
        {/* Thumbnail */}
        <div ref={containerRef} className="rv-video-card-thumb">
          {poster ? (
            <img src={poster} alt="" />
          ) : (
            <div className="relative flex h-full w-full items-center justify-center bg-white/[0.04]">
              <div className="rv-video-card-shimmer" />
              <span
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "var(--text-caption)",
                  textTransform: "uppercase",
                  letterSpacing: "var(--tracking-widest)",
                  color: "var(--text-ghost)",
                }}
              >
                indexing
              </span>
            </div>
          )}

          <span className="rv-video-card-gradient" />

          <span className="rv-video-card-clip-badge">
            <Video />
            {video.clips.length} clip{video.clips.length !== 1 ? "s" : ""}
          </span>

          {isOpening && (
            <div className="rv-video-card-spinner">
              <span className="rv-video-card-spinner-ring" />
              <span className="rv-video-card-spinner-text">Opening…</span>
            </div>
          )}

          {/* Moodboard hover overlay */}
          {isMoodboard && (
            <div className="rv-video-card-hover-overlay">
              {showTitleInBoard && (
                <div className="flex items-center justify-between gap-1 group/title">
                  <p className="rv-video-card-title truncate" style={{ fontSize: "var(--text-body-sm)" }}>
                    {getVideoDisplayTitle(video)}
                  </p>
                  {onRename && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        onRename(video);
                      }}
                      className="opacity-0 group-hover/title:opacity-100 p-1 rounded hover:bg-white/10 text-white/40 hover:text-amber-400 transition"
                      title="Rename video"
                    >
                      <Pencil style={{ width: "12px", height: "12px" }} />
                    </button>
                  )}
                </div>
              )}

              {(artist || rating > 0 || tags.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5" style={{ borderTop: "1px solid rgba(255,255,255,0.1)", paddingTop: 6, marginTop: 2 }}>
                  {rating > 0 && (
                    <div className="rv-video-card-stars">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <span key={i} className={i < rating ? "" : "dim"}>★</span>
                      ))}
                    </div>
                  )}
                  {artist && (
                    <span className="rv-video-card-artist">
                      <User style={{ width: "var(--icon-xs)", height: "var(--icon-xs)" }} />
                      {artist}
                    </span>
                  )}
                  {tags.slice(0, 1).map((tag, i) => (
                    <span key={i} className={`rv-video-card-tag ${getTagColorClass(tag)}`}>
                      <Tag style={{ width: 8, height: 8, opacity: 0.55 }} />
                      {tag}
                    </span>
                  ))}
                  {(tags.length + customFields.length + configuredVideoFields.filter((f) => video.metadata?.[f.name]).length > 2) && (
                    <span style={{ fontSize: "var(--text-caption)", color: "var(--text-ghost)" }}>
                      +{tags.length + customFields.length + configuredVideoFields.filter((f) => video.metadata?.[f.name]).length - 2}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Details mode — card body */}
        {!isMoodboard && (
          <div className="rv-video-card-body">
            {showTitleInList && (
              <div className="flex items-center justify-between gap-1 group/title">
                <p className="rv-video-card-title truncate">{getVideoDisplayTitle(video)}</p>
                {onRename && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      onRename(video);
                    }}
                    className="opacity-0 group-hover/title:opacity-100 p-1 rounded hover:bg-white/10 text-white/40 hover:text-amber-400 transition"
                    title="Rename video"
                  >
                    <Pencil style={{ width: "12px", height: "12px" }} />
                  </button>
                )}
              </div>
            )}

            {/* Tags */}
            {tags.length > 0 && (
              <div className="rv-video-card-tags">
                {tags.slice(0, 4).map((tag, i) => (
                  <span key={i} className={`rv-video-card-tag ${getTagColorClass(tag)}`}>
                    <Tag style={{ width: 10, height: 10, opacity: 0.6 }} />
                    {tag}
                  </span>
                ))}
                {tags.length > 4 && (
                  <span className="rv-video-card-tag border-white/[0.08] bg-white/[0.03] text-white/40">
                    +{tags.length - 4}
                  </span>
                )}
              </div>
            )}

            {/* Configured fields */}
            {configuredVideoFields.some((field) => video.metadata?.[field.name]) && (
              <div className="rv-video-card-tags">
                {configuredVideoFields.map((field) => {
                  const val = video.metadata?.[field.name];
                  if (!val) return null;
                  const displayValue = Array.isArray(val) ? val.join(", ") : String(val);
                  return (
                    <span key={field.name} className={`rv-video-card-tag ${getTagColorClass(field.name)}`}>
                      <span style={{ fontWeight: 600, color: "rgba(245,158,11,0.8)" }}>{field.name}</span>
                      <span style={{ color: "var(--text-ghost)" }}>·</span>
                      <span style={{ maxWidth: "8rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{displayValue}</span>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Custom fields */}
            {customFields.length > 0 && (
              <div className="rv-video-card-tags">
                {customFields.map(([key, value]) => {
                  const displayValue = typeof value === "object" && value !== null ? JSON.stringify(value) : String(value);
                  return (
                    <span key={key} className="rv-video-card-tag border-white/[0.08] bg-white/[0.03] text-white/60">
                      <span style={{ fontWeight: 600, color: "var(--text-ghost)" }}>{key}</span>
                      <span style={{ color: "var(--text-ghost)" }}>·</span>
                      <span style={{ maxWidth: "8rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{displayValue}</span>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Notes */}
            {notes && (
              <div className="rv-video-card-notes">
                <FileText style={{ width: 14, height: 14, flexShrink: 0, marginTop: 1, color: "var(--text-ghost)" }} />
                <span>{notes}</span>
              </div>
            )}

            {/* Artist & Rating footer */}
            {(artist || rating > 0) && (
              <div className="rv-video-card-footer">
                {artist ? (
                  <span className="rv-video-card-artist">
                    <User style={{ width: 12, height: 12, color: "var(--text-ghost)" }} />
                    by <span className="highlight">{artist}</span>
                  </span>
                ) : (
                  <span />
                )}
                {rating > 0 && (
                  <div className="rv-video-card-stars">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <span key={i} className={i < rating ? "" : "dim"}>★</span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </button>
    </li>
  );
});

// ─── VideoList (Main Export) ──────────────────────────────────────────────────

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
}: VideoListProps) {
  // ── View mode ───────────────────────────────────────────────────────────
  const [viewMode, setViewMode] = useState<"details" | "moodboard">("details");

  // ── Density ─────────────────────────────────────────────────────────────
  const [density, setDensity] = useState<DensityMode>(() => {
    const stored = localStorage.getItem(DENSITY_STORAGE_KEY);
    if (stored === "compact" || stored === "comfortable" || stored === "spacious") return stored;
    return "comfortable";
  });

  const handleDensityChange = useCallback((d: DensityMode) => {
    setDensity(d);
    localStorage.setItem(DENSITY_STORAGE_KEY, d);
  }, []);

  // ── Sort ────────────────────────────────────────────────────────────────
  const [sortBy, setSortBy] = useState<SortOption>(() => {
    const stored = localStorage.getItem(SORT_STORAGE_KEY);
    if (stored && stored in SORT_LABELS) return stored as SortOption;
    return "name-asc";
  });

  const handleSortChange = useCallback((sort: SortOption) => {
    setSortBy(sort);
    localStorage.setItem(SORT_STORAGE_KEY, sort);
  }, []);

  // ── Search & Focus state ────────────────────────────────────────────────
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Debounce search input by 150ms
  useEffect(() => {
    const handler = setTimeout(() => {
      setSearchQuery(searchInput);
    }, 150);
    return () => clearTimeout(handler);
  }, [searchInput]);

  // ── Title visibility settings ───────────────────────────────────────────
  const [showTitleInList, setShowTitleInList] = useState(
    () => localStorage.getItem(showTitleInListKey) !== "false",
  );
  const [showTitleInBoard, setShowTitleInBoard] = useState(
    () => localStorage.getItem(showTitleInBoardKey) !== "false",
  );

  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === showTitleInListKey) {
        setShowTitleInList(e.newValue !== "false");
      }
      if (e.key === showTitleInBoardKey) {
        setShowTitleInBoard(e.newValue !== "false");
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // ── Tag Filter state ───────────────────────────────────────────────────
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

  // ── Derived data ────────────────────────────────────────────────────────
  const isInitialScan = isLoading && safeVideos.length === 0;
  const totalVideoCount = totalVideos ?? safeVideos.length;

  const processedVideos = useMemo(() => {
    const filtered = filterVideos(safeVideos, searchQuery, selectedTag);
    return sortVideos(filtered, sortBy);
  }, [safeVideos, searchQuery, selectedTag, sortBy]);

  const gridCols = getGridCols(density, viewMode);

  // Reset focus on search change
  useEffect(() => {
    setFocusedIndex(-1);
  }, [searchQuery, sortBy]);

  // ── Global & Grid Keyboard Navigation ────────────────────────────────────
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const activeElement = document.activeElement;
      const isInputActive =
        activeElement?.tagName === "INPUT" ||
        activeElement?.tagName === "TEXTAREA" ||
        activeElement?.getAttribute("contenteditable") === "true";

      // '/' to focus search input
      if (e.key === "/" && !isInputActive && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      // Escape key
      if (e.key === "Escape") {
        if (isInputActive) {
          (activeElement as HTMLElement).blur();
        } else if (searchInput) {
          setSearchInput("");
          setSearchQuery("");
        } else {
          setFocusedIndex(-1);
        }
        return;
      }

      // Grid navigation keys (only when not editing input)
      if (!isInputActive && processedVideos.length > 0) {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          setFocusedIndex((prev) => (prev < processedVideos.length - 1 ? prev + 1 : 0));
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          setFocusedIndex((prev) => (prev > 0 ? prev - 1 : processedVideos.length - 1));
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          // Move roughly 1 row down based on columns
          const step = density === "compact" ? 6 : density === "comfortable" ? 4 : 3;
          setFocusedIndex((prev) => Math.min(processedVideos.length - 1, Math.max(0, prev) + step));
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          const step = density === "compact" ? 6 : density === "comfortable" ? 4 : 3;
          setFocusedIndex((prev) => Math.max(0, prev - step));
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
  }, [processedVideos, focusedIndex, searchInput, density, onSelectVideo]);

  // ── Video Rename state ──────────────────────────────────────────────────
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
      setRenamingVideo(null);
      if (onRescan) {
        onRescan();
      }
    } catch {
      // Keep open on error
    } finally {
      setIsSavingRename(false);
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────

  const renderCard = useCallback(
    (index: number) => {
      const video = processedVideos[index];
      if (!video) return null;
      return (
        <VideoThumbnailCard
          key={video.relativePath}
          rootPath={rootPath}
          video={video}
          viewMode={viewMode}
          cardIndex={index}
          isFocused={focusedIndex === index}
          isOpening={openingVideoPath === video.relativePath}
          disabled={openingVideoPath !== null}
          onSelect={onSelectVideo}
          onRename={handleOpenRename}
          libraryConfig={libraryConfig}
          showTitleInList={showTitleInList}
          showTitleInBoard={showTitleInBoard}
        />
      );
    },
    [
      processedVideos,
      rootPath,
      viewMode,
      focusedIndex,
      openingVideoPath,
      onSelectVideo,
      handleOpenRename,
      libraryConfig,
      showTitleInList,
      showTitleInBoard,
    ],
  );

  return (
    <div className="flex flex-col gap-6 animate-[rv-fade-up_0.35s_ease-out_both]">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2 border-b border-white/[0.06]">
        <div>
          <span className="rv-mono-tag text-amber-400 font-semibold mb-1 block">
            Vault Library
          </span>
          <h1 className="rv-title-display text-3xl sm:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-white via-amber-100 to-amber-400 tracking-tight">
            Library
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <span className="rv-badge rv-badge-amber font-mono text-xs px-3 py-1 shadow-[0_0_12px_rgba(245,158,11,0.2)]">
            {totalVideoCount} {totalVideoCount === 1 ? "video" : "videos"}
          </span>
        </div>
      </div>

      {/* ── Toolbar ─────────────────────────────────────────────────────── */}
      <div className="rv-glass p-3 rounded-2xl border border-white/[0.08] flex flex-wrap items-center gap-3 shadow-xl backdrop-blur-xl">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px] group">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40 transition-colors group-focus-within:text-amber-400" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search videos… (/)"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Search videos in library"
            className="w-full pl-10 pr-9 py-2 rounded-xl bg-white/[0.03] border border-white/[0.08] font-mono text-xs text-white placeholder-white/30 transition-all duration-300 focus:outline-none focus:border-amber-400/60 focus:bg-white/[0.06] focus:shadow-[0_0_20px_rgba(245,158,11,0.2)]"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setSearchQuery("");
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-white/40 hover:text-white transition-colors"
              title="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Sort */}
        <select
          className="rv-sort-select font-mono text-xs bg-white/[0.03] border border-white/[0.08] text-white/80 rounded-xl px-3 py-2 focus:border-amber-400/50 focus:outline-none transition cursor-pointer"
          value={sortBy}
          onChange={(e) => handleSortChange(e.target.value as SortOption)}
          title="Sort order"
        >
          {(Object.entries(SORT_LABELS) as [SortOption, string][]).map(([val, label]) => (
            <option key={val} value={val} className="bg-[#121418] text-white">
              {label}
            </option>
          ))}
        </select>

        <span className="rv-toolbar-sep hidden sm:block" />

        {/* Density toggle */}
        <div className="rv-density-toggle hidden sm:flex bg-white/[0.03] p-1 rounded-xl border border-white/[0.08]" title="Grid density">
          <button
            type="button"
            className={`p-1.5 rounded-lg transition-all ${density === "compact" ? "bg-amber-400 text-black shadow-sm" : "text-white/50 hover:text-white"}`}
            onClick={() => handleDensityChange("compact")}
            aria-label="Compact density"
          >
            <Rows4 style={{ width: "var(--icon-sm)", height: "var(--icon-sm)" }} />
          </button>
          <button
            type="button"
            className={`p-1.5 rounded-lg transition-all ${density === "comfortable" ? "bg-amber-400 text-black shadow-sm" : "text-white/50 hover:text-white"}`}
            onClick={() => handleDensityChange("comfortable")}
            aria-label="Comfortable density"
          >
            <Rows3 style={{ width: "var(--icon-sm)", height: "var(--icon-sm)" }} />
          </button>
          <button
            type="button"
            className={`p-1.5 rounded-lg transition-all ${density === "spacious" ? "bg-amber-400 text-black shadow-sm" : "text-white/50 hover:text-white"}`}
            onClick={() => handleDensityChange("spacious")}
            aria-label="Spacious density"
          >
            <Square style={{ width: "var(--icon-sm)", height: "var(--icon-sm)" }} />
          </button>
        </div>

        {/* View mode toggle */}
        <div className="rv-view-toggle flex bg-white/[0.03] p-1 rounded-xl border border-white/[0.08]">
          <button
            type="button"
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition-all ${viewMode === "details" ? "bg-amber-400 text-black font-semibold shadow-sm" : "text-white/60 hover:text-white"}`}
            onClick={() => setViewMode("details")}
          >
            <List style={{ width: "var(--icon-sm)", height: "var(--icon-sm)" }} />
            <span className="hidden sm:inline">List</span>
          </button>
          <button
            type="button"
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition-all ${viewMode === "moodboard" ? "bg-amber-400 text-black font-semibold shadow-sm" : "text-white/60 hover:text-white"}`}
            onClick={() => setViewMode("moodboard")}
          >
            <LayoutGrid style={{ width: "var(--icon-sm)", height: "var(--icon-sm)" }} />
            <span className="hidden sm:inline">Board</span>
          </button>
        </div>

        <span className="rv-toolbar-sep hidden sm:block" />

        {/* Rescan */}
        {onRescan && (
          <button
            type="button"
            onClick={onRescan}
            disabled={isLoading}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-white/[0.08] bg-white/[0.03] text-xs font-mono text-white/80 hover:bg-white/[0.08] hover:text-white disabled:opacity-40 transition-all active:scale-95"
            title="Rescan video library and refresh clips cache"
          >
            <RefreshCw
              style={{
                width: "var(--icon-xs)",
                height: "var(--icon-xs)",
                ...(isLoading ? { animation: "rv-spin 0.7s linear infinite" } : {}),
              }}
            />
            <span className="hidden sm:inline">
              {isLoading ? "Scanning…" : "Rescan"}
            </span>
          </button>
        )}
      </div>

      {/* ── Quick Tag Filter Bar ────────────────────────────────────────── */}
      {topTags.length > 0 && (
        <div className="rv-glass p-2 rounded-2xl border border-white/[0.06] flex items-center gap-2 overflow-x-auto max-w-full scrollbar-none shadow-lg">
          <span className="text-[11px] font-mono text-white/40 uppercase tracking-widest px-2 font-semibold flex items-center gap-1.5 shrink-0">
            <Tag className="h-3 w-3 text-amber-400" />
            Tags
          </span>
          <div className="h-4 w-[1px] bg-white/10 shrink-0 mx-0.5" />
          <button
            type="button"
            onClick={() => setSelectedTag(null)}
            className={`px-3 py-1 rounded-xl text-xs font-mono transition-all shrink-0 flex items-center gap-1.5 ${
              selectedTag === null
                ? "bg-amber-400 text-black font-semibold shadow-[0_0_12px_rgba(245,158,11,0.3)]"
                : "bg-white/[0.03] text-white/70 hover:text-white hover:bg-white/[0.06] border border-white/[0.06]"
            }`}
          >
            All
            <span className={`px-1.5 py-0.2 rounded-md text-[10px] ${selectedTag === null ? "bg-black/20 text-black font-bold" : "bg-white/10 text-white/40"}`}>
              {videos.length}
            </span>
          </button>
          {topTags.slice(0, 12).map(({ tag, count }) => {
            const isSelected = selectedTag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(isSelected ? null : tag)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-mono transition-all shrink-0 ${
                  isSelected
                    ? "bg-amber-400 text-black font-semibold shadow-[0_0_12px_rgba(245,158,11,0.3)]"
                    : "bg-white/[0.03] text-white/70 hover:text-white hover:bg-white/[0.06] border border-white/[0.06]"
                }`}
              >
                <span className={isSelected ? "text-black/70 font-bold" : "text-amber-400/70"}>#</span>
                <span>{tag}</span>
                <span className={`px-1.5 py-0.2 rounded-md text-[10px] ${isSelected ? "bg-black/20 text-black font-bold" : "bg-white/10 text-white/40"}`}>
                  {count}
                </span>
              </button>
            );
          })}
          {(selectedTag || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setSelectedTag(null);
                setSearchInput("");
                setSearchQuery("");
              }}
              className="flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-mono text-amber-400 hover:text-amber-300 bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/30 transition-all shrink-0 ml-auto"
            >
              <X className="h-3 w-3" />
              Reset Filters
            </button>
          )}
        </div>
      )}

      {/* ── Error ───────────────────────────────────────────────────────── */}
      {error && (
        <p role="alert" className="rv-error-banner mb-4">
          <AlertTriangle style={{ width: "var(--icon-md)", height: "var(--icon-md)", flexShrink: 0 }} />
          {error}
        </p>
      )}

      {/* ── Grid ────────────────────────────────────────────────────────── */}
      {isInitialScan ? (
        <ul className={`grid gap-3 sm:gap-4 ${gridCols}`} aria-busy="true">
          {Array.from({ length: 12 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </ul>
      ) : processedVideos.length === 0 ? (
        <EmptyState
          icon={<Film />}
          title={searchQuery ? "No matching videos" : "No videos found"}
          description={
            searchQuery
              ? `No videos matching "${searchQuery}" were found in this library.`
              : "No videos were found in this library directory. Import videos or rescan to add content."
          }
        />
      ) : (
        <VirtualGrid
          totalItems={processedVideos.length}
          batchSize={40}
          className={`grid gap-3 sm:gap-4 ${gridCols} transition-all duration-300`}
          renderItem={renderCard}
        />
      )}

      {/* ── Search result count ─────────────────────────────────────────── */}
      {searchQuery && processedVideos.length > 0 && (
        <p
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: "var(--text-caption)",
            color: "var(--text-tertiary)",
            textAlign: "center",
            paddingTop: "var(--space-4)",
            letterSpacing: "var(--tracking-wide)",
          }}
        >
          Showing {processedVideos.length} of {totalVideoCount} videos
        </p>
      )}

      {/* ── Rename Video Modal ──────────────────────────────────────────── */}
      <Dialog
        open={Boolean(renamingVideo)}
        onClose={() => setRenamingVideo(null)}
        title="Rename Video"
      >
        <div className="space-y-4">
          <p className="text-xs text-[var(--color-text-secondary)] font-mono truncate">
            Target: {renamingVideo?.relativePath}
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