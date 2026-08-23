import { useMemo, useState, useEffect, useCallback, useRef, memo } from "react";
import {
  List,
  LayoutGrid,
  Video,
  User,
  Film,
  Tag,
  AlertTriangle,
  RefreshCw,
  Search,
  Rows3,
  Rows4,
  X,
  Pencil,
  Star,
  Play,
  FileText,
} from "lucide-react";
import type {
  ScannedVideo,
  LibraryConfig,
} from "@reference-vault/shared";
import {
  usePrefetchOnHover,
  useDynamicThumbnail,
} from "./Uselazythumbnail";
const showTitleInListKey = "reference-vault.show-title-in-list";
const showTitleInBoardKey = "reference-vault.show-title-in-board";
import { VirtualGrid } from "../../components/ui/VirtualGrid";
import { EmptyState } from "../../components/ui/EmptyState";
import { Dialog } from "../../components/ui/Dialog";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { useToast } from "../../components/ui/ToastProvider";
import { putVideoMetadata } from "../../lib/api";
import { getTagColorClass as getTagColorClassFromHash } from "../../components/ui/TagInput";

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

  switch (density) {
    case "compact":
      return "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6";
    case "comfortable":
      return "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4";
    case "spacious":
      return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3";
  }
}

// ─── Skeleton Card ───────────────────────────────────────────────────────────

function SkeletonCard() {
  return (
    <li
      className="rv-skeleton"
      style={{
        borderRadius: "var(--radius-card)",
        border: "1px solid var(--border-subtle)",
        padding: "var(--space-3)",
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-2)",
      }}
    >
      <div
        className="rv-skeleton"
        style={{ aspectRatio: "16/9", width: "100%", borderRadius: "var(--radius-md)" }}
      />
      <div
        className="rv-skeleton"
        style={{ height: "12px", width: "70%", borderRadius: "var(--radius-xs)" }}
      />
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
        !["tags", "rating", "artist", "notes", ...configuredNames].includes(key)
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

  return (
    <li
      className={`group rv-video-card flex flex-col justify-between ${
        isFocused ? "rv-card-focused" : ""
      } ${isOpening ? "" : ""}`}
      style={{
        "--stagger-index": Math.min(cardIndex, 8),
        opacity: isOpening ? 0.6 : 1,
      } as React.CSSProperties}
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
        <div>
          {/* Thumbnail Viewport */}
          <div ref={containerRef} className="rv-video-card-thumb" style={{ borderRadius: isMoodboard ? "var(--radius-card) var(--radius-card) 0 0" : "var(--radius-card) var(--radius-card) 0 0" }}>
            {poster ? (
              <img src={poster} alt="" />
            ) : (
              <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: "9px", color: "var(--text-ghost)", textTransform: "uppercase", letterSpacing: "0.14em" }}>indexing</span>
              </div>
            )}

            {/* Play Hover Overlay */}
            <div className="rv-video-card-hover-overlay" style={{ alignItems: "center", justifyContent: "center" }}>
              <div style={{
                width: "40px",
                height: "40px",
                borderRadius: "var(--radius-full)",
                background: "var(--gradient-amber)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "var(--shadow-glow-md)",
              }}>
                <Play style={{ width: "16px", height: "16px", fill: "var(--accent-text)", stroke: "none", marginLeft: "2px" }} />
              </div>
            </div>

            {/* Clip Count Badge */}
            <div className="rv-video-card-clip-badge">
              <Video style={{ width: "10px", height: "10px", color: "var(--accent)" }} />
              <span>{video.clips.length} {video.clips.length === 1 ? 'clip' : 'clips'}</span>
              {video.hasMainVideo === false && (
                <span className="text-[10px] text-rose-400 font-semibold ml-1">
                  · Clips Only
                </span>
              )}
            </div>

            {/* Opening Spinner */}
            {isOpening && (
              <div className="rv-video-card-spinner">
                <span className="rv-video-card-spinner-ring" aria-hidden="true" />
                <span className="rv-video-card-spinner-text">Opening</span>
              </div>
            )}

            {/* Moodboard: title + tags overlay */}
            {isMoodboard && (
              <div style={{
                position: "absolute",
                bottom: 0,
                left: 0,
                right: 0,
                padding: "var(--space-3)",
                background: "linear-gradient(to top, rgba(9,9,12,0.94) 0%, rgba(9,9,12,0.7) 50%, transparent 100%)",
                display: "flex",
                flexDirection: "column",
                gap: "var(--space-1-5)",
                zIndex: 10,
              }}>
                {showTitleInBoard && (
                  <p style={{ fontSize: "var(--text-caption)", fontWeight: "var(--weight-semibold)", color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {getVideoDisplayTitle(video)}
                  </p>
                )}
                {tags.length > 0 && (
                  <div className="rv-video-card-tags">
                    {tags.slice(0, 3).map((t) => (
                      <span key={t} className={`rv-video-card-tag rv-moodboard-overlay-tag ${getTagColorClass(t)}`}>
                        <span style={{ opacity: 0.7, fontWeight: "700" }}>#</span>
                        <span>{t}</span>
                      </span>
                    ))}
                    {tags.length > 3 && (
                      <span className="px-2 py-0.5 rounded-full bg-black/70 border border-white/10 backdrop-blur-md text-[10px] text-white/80 font-mono">
                        +{tags.length - 3}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Details Body (List Mode) */}
          {!isMoodboard && (
            <div className="rv-video-card-body">
              {/* Title & Rename */}
              {showTitleInList && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-2)" }}>
                  <p className="rv-video-card-title group-hover:" style={{ color: "var(--text-primary)" }}>
                    {getVideoDisplayTitle(video)}
                  </p>
                  {onRename && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); e.preventDefault(); onRename(video); }}
                      className="rv-icon-btn rv-icon-btn-sm"
                      title="Rename"
                      style={{ opacity: 0, transition: "opacity var(--duration-fast)", border: "none", background: "transparent", flexShrink: 0 }}
                      onMouseEnter={(e) => (e.currentTarget.style.opacity = "1")}
                      onMouseLeave={(e) => (e.currentTarget.style.opacity = "0")}
                    >
                      <Pencil size={11} />
                    </button>
                  )}
                </div>
              )}

              {/* Tag Pills */}
              {tags.length > 0 && (
                <div className="rv-video-card-tags">
                  {tags.map((t) => (
                    <span key={t} className={`rv-video-card-tag ${getTagColorClass(t)}`}>
                      <span style={{ opacity: 0.7, fontWeight: "700" }}>#</span>
                      <span>{t}</span>
                    </span>
                  ))}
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
                      <span
                        key={field.name}
                        className="rv-video-card-tag rv-video-card-meta-badge"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />
                        <span className="meta-label">{field.name}:</span>
                        <span className="meta-value">{displayValue}</span>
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
                      <span
                        key={key}
                        className="rv-video-card-tag rv-video-card-custom-badge"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-purple-400 shrink-0" />
                        <span className="custom-label">{key}:</span>
                        <span className="custom-value">{displayValue}</span>
                      </span>
                    );
                  })}
                </div>
              )}

              {/* Notes excerpt */}
              {notes && (
                <p className="rv-video-card-notes">
                  <FileText size={10} style={{ color: "var(--text-ghost)", marginRight: "4px", flexShrink: 0, display: "inline" }} />
                  {notes}
                </p>
              )}
            </div>
          )}

          {/* Footer: Artist & Rating */}
          {!isMoodboard && (artist || rating > 0) && (
            <div className="rv-video-card-footer" style={{ padding: "var(--space-2) var(--space-3-5)" }}>
              {artist
                ? <span className="rv-video-card-artist"><span style={{ opacity: 0.5 }}>by</span> {artist}</span>
                : <span />}
              {rating > 0 && (
                <div className="rv-video-card-stars">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} size={10} className={i < rating ? "" : "dim"} style={{ fill: i < rating ? "var(--accent)" : "transparent" }} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </button>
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

  const [viewMode, setViewMode] = useState<"details" | "moodboard">("details");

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

  const gridCols = getGridCols(density, viewMode);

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
    <div className="rv-view-enter" style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      {/* ── Page Header ──────────────────────────────────────────────── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "var(--space-4)",
          paddingBottom: "var(--space-4)",
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline", gap: "var(--space-3)" }}>
          <h1 className="rv-page-title">Library</h1>
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "var(--text-caption)",
              color: "var(--text-ghost)",
            }}
          >
            {totalVideoCount} video{totalVideoCount !== 1 ? "s" : ""}
          </span>
        </div>

        {onRescan && (
          <button
            type="button"
            onClick={onRescan}
            disabled={isLoading}
            className="rv-btn rv-btn-secondary rv-btn-sm"
          >
            <RefreshCw
              size={13}
              style={isLoading ? { animation: "rv-spin 0.8s linear infinite", color: "var(--accent)" } : {}}
              aria-hidden="true"
            />
            <span>{isLoading ? "Scanning…" : "Rescan"}</span>
          </button>
        )}
      </div>

      {/* ── Search & Controls Bar ────────────────────────────────────── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "var(--space-3)",
        }}
      >
        {/* Search input */}
        <div style={{ position: "relative", flex: 1, maxWidth: "400px" }}>
          <Search
            size={13}
            style={{
              position: "absolute",
              left: "var(--space-3)",
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--text-ghost)",
              pointerEvents: "none",
            }}
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            placeholder="Search videos… (/)"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Search videos"
            className="rv-input rv-input-sm"
            style={{ paddingLeft: "calc(var(--space-3) + 13px + var(--space-2))", paddingRight: searchInput ? "var(--space-8)" : undefined }}
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setSearchQuery("");
              }}
              className="rv-icon-btn rv-icon-btn-sm"
              aria-label="Clear search"
              style={{
                position: "absolute",
                right: "var(--space-1-5)",
                top: "50%",
                transform: "translateY(-50%)",
                border: "none",
                background: "transparent",
              }}
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* Controls */}
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexShrink: 0 }}>
          {/* Sort */}
          <select
            value={sortBy}
            onChange={(e) => handleSortChange(e.target.value as SortOption)}
            aria-label="Sort order"
            className="rv-input rv-input-sm rv-sort-select"
            style={{ width: "auto", cursor: "pointer" }}
          >
            {(Object.entries(SORT_LABELS) as [SortOption, string][]).map(([val, label]) => (
              <option key={val} value={val} style={{ background: "var(--surface-4)", color: "var(--text-primary)" }}>
                {label}
              </option>
            ))}
          </select>

          <div className="rv-toolbar-sep" aria-hidden="true" />

          {/* Density (desktop only) */}
          <div className="rv-density-toggle hidden sm:flex" role="group" aria-label="Grid density">
            {(["compact", "comfortable"] as const).map((d) => {
              const Icon = d === "compact" ? Rows4 : Rows3;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleDensityChange(d)}
                  className={density === d ? "rv-icon-btn-sm rv-icon-btn-active" : "rv-icon-btn rv-icon-btn-sm"}
                  title={`${d.charAt(0).toUpperCase() + d.slice(1)} density`}
                  aria-pressed={density === d}
                  style={{ border: "none" }}
                >
                  <Icon size={13} />
                </button>
              );
            })}
          </div>

          {/* View mode */}
          <div className="rv-view-toggle" role="group" aria-label="View mode">
            {(["details", "moodboard"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                aria-pressed={viewMode === mode}
                style={{
                  height: "24px",
                  padding: "0 var(--space-2-5)",
                  borderRadius: "var(--radius-sm)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "var(--text-caption)",
                  fontWeight: viewMode === mode ? "600" : "400",
                  background: viewMode === mode ? "var(--accent)" : "transparent",
                  color: viewMode === mode ? "var(--accent-text)" : "var(--text-tertiary)",
                  border: "none",
                  cursor: "pointer",
                  transition: "background var(--duration-fast), color var(--duration-fast)",
                }}
              >
                {mode === "details" ? "List" : "Board"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Tag Filter Strip ─────────────────────────────────────────── */}
      {topTags.length > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "var(--space-1-5)",
            overflowX: "auto",
            paddingBottom: "2px",
          }}
          role="group"
          aria-label="Filter by tag"
        >
          <button
            type="button"
            onClick={() => setSelectedTag(null)}
            aria-pressed={selectedTag === null}
            style={{
              padding: "2px var(--space-2-5)",
              borderRadius: "var(--radius-full)",
              fontFamily: "var(--font-mono)",
              fontSize: "var(--text-caption)",
              fontWeight: selectedTag === null ? "600" : "400",
              background: selectedTag === null ? "var(--surface-4)" : "transparent",
              color: selectedTag === null ? "var(--text-primary)" : "var(--text-ghost)",
              border: selectedTag === null ? "1px solid var(--border-hover)" : "1px solid transparent",
              cursor: "pointer",
              whiteSpace: "nowrap",
              transition: "all var(--duration-fast)",
            }}
          >
            All
          </button>
          {topTags.slice(0, 12).map(({ tag, count }) => {
            const isSelected = selectedTag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(isSelected ? null : tag)}
                aria-pressed={isSelected}
                style={{
                  padding: "2px var(--space-2-5)",
                  borderRadius: "var(--radius-full)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "var(--text-caption)",
                  fontWeight: isSelected ? "600" : "400",
                  background: isSelected ? "var(--accent)" : "transparent",
                  color: isSelected ? "var(--accent-text)" : "var(--text-tertiary)",
                  border: isSelected ? "1px solid transparent" : "1px solid transparent",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  transition: "all var(--duration-fast)",
                }}
              >
                #{tag}{" "}
                <span
                  style={{
                    fontSize: "var(--text-micro)",
                    opacity: 0.55,
                  }}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* ── Error Banner ────────────────────────────────────────────────── */}
      {error && (
        <p role="alert" className="rv-error-banner">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {/* ── Video Grid ──────────────────────────────────────────────────── */}
      {isInitialScan ? (
        <ul className={`grid gap-3 sm:gap-4 ${gridCols}`}>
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
              ? `No videos matching "${searchQuery}" found.`
              : "No videos found in this library directory."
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