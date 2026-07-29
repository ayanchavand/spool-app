import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import type { ScannedMediaItem, ScannedVideo, ScannedClip } from "@reference-vault/shared";
import { scanMedia, scanLibrary, deleteMedia, deleteClip, deleteVideo, ApiError } from "../../lib/api";
import { EmptyState } from "../../components/ui/EmptyState";
import { getTagColorClass } from "../../components/ui/TagInput";
import { PaletteViewerModal } from "./PaletteViewerModal";
import {
  Sparkles,
  Shuffle,
  Filter,
  Play,
  Pause,
  Volume2,
  VolumeX,
  X,
  Video,
  Film,
  Image as ImageIcon,
  RefreshCw,
  Search,
  ExternalLink,
  Loader2,
  Maximize2,
  Palette,
  Trash2,
} from "lucide-react";

interface ClipFeedProps {
  rootPath: string;
}

export type FeedMediaType = "video" | "image" | "gif" | "clip";

export interface FeedMediaItem {
  id: string;
  title: string;
  mediaType: FeedMediaType;
  mediaPath: string;
  mediaUrl: string;
  thumbnailUrl: string;
  aspectRatio: number;
  sizeSpan: "small" | "big";
  tags: string[];
  videoRelPath?: string;
}

function buildMediaUrl(rootPath: string, relativePath: string): string {
  return `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(relativePath)}`;
}

function buildThumbnailUrl(rootPath: string, relativePath: string): string {
  return `/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(relativePath)}`;
}

function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export function getInitialAspectRatio(item: { mediaPath: string; mediaType: string; aspectRatio?: number }): number {
  if (item.aspectRatio && typeof item.aspectRatio === "number" && item.aspectRatio > 0) {
    return item.aspectRatio;
  }

  const lowerPath = item.mediaPath.toLowerCase();

  if (
    lowerPath.includes("vertical") ||
    lowerPath.includes("portrait") ||
    lowerPath.includes("mobile") ||
    lowerPath.includes("story") ||
    lowerPath.includes("reel") ||
    lowerPath.includes("tiktok") ||
    lowerPath.includes("9x16") ||
    lowerPath.includes("9_16") ||
    lowerPath.includes("9-16")
  ) {
    return 9 / 16;
  }

  if (
    lowerPath.includes("square") ||
    lowerPath.includes("1x1") ||
    lowerPath.includes("1_1") ||
    lowerPath.includes("1-1")
  ) {
    return 1;
  }

  if (lowerPath.includes("4x3") || lowerPath.includes("4_3") || lowerPath.includes("4-3")) {
    return 4 / 3;
  }

  if (item.mediaType === "video" || item.mediaType === "clip") {
    return 16 / 9;
  }

  // Deterministic variety matching typical pin proportions (3:4, 4:3, 1:1, 16:9, 9:16)
  let hash = 0;
  for (let i = 0; i < lowerPath.length; i++) {
    hash = (hash << 5) - hash + lowerPath.charCodeAt(i);
    hash |= 0;
  }
  const choices = [4 / 3, 3 / 4, 1, 16 / 9, 9 / 16];
  return choices[Math.abs(hash) % choices.length]!;
}

const INITIAL_BATCH_SIZE = 60;
const BATCH_INCREMENT = 36;

interface LazyFeedCardProps {
  item: FeedMediaItem;
  rootPath: string;
  globalMuted: boolean;
  onToggleGlobalMute: () => void;
  onClickCard: () => void;
  onClickPalette: () => void;
}

const feedAspectRatioCache = new Map<string, number>();

function LazyFeedCard({
  item,
  rootPath,
  globalMuted,
  onToggleGlobalMute,
  onClickCard,
  onClickPalette,
}: LazyFeedCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isInView, setIsInView] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [detectedRatio, setDetectedRatio] = useState<number>(() => {
    return feedAspectRatioCache.get(item.id) ?? item.aspectRatio ?? getInitialAspectRatio({ mediaPath: item.mediaPath, mediaType: item.mediaType });
  });

  useEffect(() => {
    const node = cardRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "2500px" }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (isHovered && videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  }, [isHovered]);

  const currentRatio = detectedRatio;
  const isVideoOrClip = item.mediaType === "video" || item.mediaType === "clip";
  const displayImageSrc = item.mediaType === "image" || item.mediaType === "gif" ? item.mediaUrl : item.thumbnailUrl;

  return (
    <div
      ref={cardRef}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={onClickCard}
      className="group relative break-inside-avoid overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121418] shadow-lg transition-all duration-300 hover:-translate-y-1.5 hover:border-amber-400/50 hover:shadow-[0_10px_35px_rgba(251,191,36,0.2)] cursor-pointer"
    >
      <div
        className="relative w-full bg-[#16181E] overflow-hidden"
        style={{ aspectRatio: `${currentRatio}` }}
      >
        {!isInView ? (
          <div className="absolute inset-0 bg-gradient-to-r from-white/[0.02] via-white/[0.06] to-white/[0.02] animate-pulse flex items-center justify-center">
            {isVideoOrClip ? <Film className="h-6 w-6 text-white/10" /> : <ImageIcon className="h-6 w-6 text-white/10" />}
          </div>
        ) : (
          <>
            {/* Single Content Type Badge (Top Left) */}
            <div className="absolute left-3 top-3 z-30 flex items-center gap-1 rounded-full bg-black/65 backdrop-blur-md px-2.5 py-0.5 font-mono text-[0.58rem] font-bold tracking-wider text-amber-300 border border-white/10 shadow-sm pointer-events-none uppercase">
              {item.mediaType === "video" && <Video className="h-2.5 w-2.5 text-amber-400" />}
              {item.mediaType === "clip" && <Film className="h-2.5 w-2.5 text-cyan-400" />}
              {item.mediaType === "image" && <ImageIcon className="h-2.5 w-2.5 text-emerald-400" />}
              {item.mediaType === "gif" && <Sparkles className="h-2.5 w-2.5 text-purple-400" />}
              <span>{item.mediaType}</span>
            </div>

            {/* Image display for Images, GIFs or Video Posters */}
            {(!isVideoOrClip || !isHovered) && (
              <img
                src={displayImageSrc}
                alt={item.title}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth && img.naturalHeight) {
                    const ratio = img.naturalWidth / img.naturalHeight;
                    feedAspectRatioCache.set(item.id, ratio);
                    setDetectedRatio(ratio);
                  }
                }}
                onError={() => setImgError(true)}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            )}

            {/* Fallback box if image error */}
            {imgError && isVideoOrClip && !isHovered && (
              <div className="absolute inset-0 bg-[#16181E] flex flex-col items-center justify-center p-4 text-center">
                <Video className="h-8 w-8 text-amber-400/40 mb-1" />
              </div>
            )}

            {/* Video stream on hover */}
            {isVideoOrClip && isHovered && (
              <video
                ref={videoRef}
                src={item.mediaUrl}
                autoPlay
                loop
                muted={globalMuted}
                playsInline
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (v.videoWidth && v.videoHeight) {
                    const ratio = v.videoWidth / v.videoHeight;
                    feedAspectRatioCache.set(item.id, ratio);
                    setDetectedRatio(ratio);
                  }
                }}
                className="absolute inset-0 h-full w-full object-cover z-10 transition-opacity duration-300"
              />
            )}

            {/* Subtle Overlay on Hover */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100 z-20 pointer-events-none" />

            {/* Clean Hover Controls (Palette / Mute / Play / Expand) */}
            <div className="absolute right-3 top-3 z-30 flex items-center gap-1.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onClickPalette();
                }}
                title="Extract Palette & Variations"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/75 backdrop-blur-md text-amber-300 border border-amber-400/30 transition hover:scale-110 hover:bg-amber-400 hover:text-black shadow-md"
              >
                <Palette className="h-3.5 w-3.5" />
              </button>

              {isVideoOrClip && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleGlobalMute();
                  }}
                  title={globalMuted ? "Unmute preview" : "Mute preview"}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/75 backdrop-blur-md text-white/90 border border-white/15 transition hover:scale-110 hover:bg-amber-400 hover:text-black"
                >
                  {globalMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
              )}

              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-400 text-black shadow-md transition hover:scale-110">
                {isVideoOrClip ? (
                  isHovered ? <Pause className="h-3.5 w-3.5 fill-black" /> : <Play className="h-3.5 w-3.5 fill-black ml-0.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 stroke-[2.5]" />
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function ClipFeed({ rootPath }: ClipFeedProps) {
  const [items, setItems] = useState<FeedMediaItem[]>([]);
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_BATCH_SIZE);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<"all" | "video" | "image" | "gif" | "clip">("all");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeModalItem, setActiveModalItem] = useState<FeedMediaItem | null>(null);
  const [paletteModalItem, setPaletteModalItem] = useState<FeedMediaItem | null>(null);
  const [globalMuted, setGlobalMuted] = useState(true);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  // Delete media item handler
  const handleDeleteMediaItem = async (item: FeedMediaItem) => {
    try {
      if (item.mediaType === "clip") {
        if (!item.videoRelPath) throw new Error("Missing parent video path for clip.");
        await deleteClip({
          rootPath,
          videoRelativePath: item.videoRelPath,
          clipMediaPath: item.mediaPath,
        });
      } else if (item.mediaType === "video") {
        await deleteVideo({
          rootPath,
          videoRelativePath: item.mediaPath,
        });
      } else {
        await deleteMedia({
          rootPath,
          mediaRelativePath: item.mediaPath,
        });
      }

      setItems((prev) => prev.filter((i) => i.id !== item.id));
      if (activeModalItem?.id === item.id) setActiveModalItem(null);
      if (paletteModalItem?.id === item.id) setPaletteModalItem(null);
    } catch (cause) {
      alert(cause instanceof ApiError ? cause.message : "Failed to delete media asset.");
    }
  };

  // Complete Lock on all scroll containers & handle Escape key when modal active
  useEffect(() => {
    if (activeModalItem) {
      document.body.style.overflow = "hidden";
      document.documentElement.style.overflow = "hidden";
      const sections = document.querySelectorAll("section");
      sections.forEach((sec) => {
        (sec as HTMLElement).style.overflow = "hidden";
      });

      function handleKeyDown(e: KeyboardEvent) {
        if (e.key === "Escape") {
          setActiveModalItem(null);
        }
      }
      window.addEventListener("keydown", handleKeyDown);

      return () => {
        document.body.style.overflow = "";
        document.documentElement.style.overflow = "";
        sections.forEach((sec) => {
          (sec as HTMLElement).style.overflow = "";
        });
        window.removeEventListener("keydown", handleKeyDown);
      };
    }
  }, [activeModalItem]);

  const loadFeedData = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const [mediaRes, libraryRes] = await Promise.all([
        scanMedia(rootPath).catch(() => null),
        scanLibrary(rootPath).catch(() => null),
      ]);

      const mediaItems: FeedMediaItem[] = [];

      // 1. Process items from scanMedia (refvault_media - images, gifs, videos)
      if (mediaRes && mediaRes.items) {
        mediaRes.items.forEach((item, idx) => {
          const filename = item.relativePath.split("/").pop() || `Item ${idx + 1}`;
          const cleanTitle = filename.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");

          const isBig = idx % 4 === 0;

          let type: FeedMediaType = "image";
          if (item.type === "video") type = "video";
          else if (item.type === "gif") type = "gif";

          const initialAspect = item.aspectRatio || getInitialAspectRatio({ mediaPath: item.relativePath, mediaType: type });

          mediaItems.push({
            id: `media-${item.relativePath}`,
            title: cleanTitle,
            mediaType: type,
            mediaPath: item.relativePath,
            mediaUrl: buildMediaUrl(rootPath, item.relativePath),
            thumbnailUrl: buildThumbnailUrl(rootPath, item.relativePath),
            aspectRatio: initialAspect,
            sizeSpan: isBig ? "big" : "small",
            tags: item.tags || [],
          });
        });
      }

      // 2. Process clips from library (refvault_videos)
      if (libraryRes && libraryRes.videos) {
        libraryRes.videos.forEach((vid, vIdx) => {
          vid.clips.forEach((clip, cIdx) => {
            const clipName = clip.mediaPath.split("/").pop() || `Clip ${cIdx + 1}`;
            const cleanTitle = clipName.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");

            const isBig = (vIdx + cIdx) % 5 === 0;

            const clipTags: string[] = [];
            if (vid.metadata?.tags && Array.isArray(vid.metadata.tags)) {
              clipTags.push(...(vid.metadata.tags as string[]));
            }

            const initialClipAspect = getInitialAspectRatio({ mediaPath: clip.mediaPath, mediaType: "clip" });

            mediaItems.push({
              id: `clip-${clip.mediaPath}`,
              title: `${vid.relativePath.split("/").pop() || "Video"} • ${cleanTitle}`,
              mediaType: "clip",
              mediaPath: clip.mediaPath,
              mediaUrl: buildMediaUrl(rootPath, clip.mediaPath),
              thumbnailUrl: buildThumbnailUrl(rootPath, clip.mediaPath),
              aspectRatio: initialClipAspect,
              sizeSpan: isBig ? "big" : "small",
              tags: clipTags,
              videoRelPath: vid.relativePath,
            });
          });
        });
      }

      // Default random shuffle for dynamic Pinterest wall layout ("div all randomwhere")
      setItems(shuffleArray(mediaItems));
      setVisibleLimit(INITIAL_BATCH_SIZE);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Failed to load media feed.");
    } finally {
      setIsLoading(false);
    }
  }, [rootPath]);

  useEffect(() => {
    loadFeedData();
  }, [loadFeedData]);

  // Extract all unique tags
  const allTags = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      item.tags.forEach((t) => set.add(t));
    });
    return Array.from(set).sort();
  }, [items]);

  // Filter items
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (filterType !== "all" && item.mediaType !== filterType) return false;
      if (selectedTag && !item.tags.includes(selectedTag)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesPath = item.mediaPath.toLowerCase().includes(q);
        const matchesTags = item.tags.some((t) => t.toLowerCase().includes(q));
        if (!matchesTitle && !matchesPath && !matchesTags) return false;
      }
      return true;
    });
  }, [items, filterType, selectedTag, searchQuery]);

  // Paginated slice of visible items
  const visibleItems = useMemo(() => {
    return filteredItems.slice(0, visibleLimit);
  }, [filteredItems, visibleLimit]);

  // Background dimension & image asset preloader for upcoming items
  useEffect(() => {
    // Preload current batch + next upcoming batch items in background
    const upcoming = filteredItems.slice(0, visibleLimit + BATCH_INCREMENT);
    upcoming.forEach((item) => {
      const url = item.mediaType === "image" || item.mediaType === "gif" ? item.mediaUrl : item.thumbnailUrl;
      if (!url) return;

      if (!feedAspectRatioCache.has(item.id)) {
        const img = new Image();
        img.onload = () => {
          if (img.naturalWidth && img.naturalHeight) {
            feedAspectRatioCache.set(item.id, img.naturalWidth / img.naturalHeight);
          }
        };
        img.src = url;
      }
    });
  }, [filteredItems, visibleLimit]);

  // Infinite Scroll Trigger
  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || visibleLimit >= filteredItems.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleLimit((prev) => Math.min(filteredItems.length, prev + BATCH_INCREMENT));
        }
      },
      { rootMargin: "1600px" }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [visibleLimit, filteredItems.length]);

  const handleShuffle = () => {
    setItems((prev) => shuffleArray(prev));
    setVisibleLimit(INITIAL_BATCH_SIZE);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full space-y-6 animate-[rv-fade-up_0.35s_ease-out_both]">
      {/* Header Bar */}
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-amber-400 animate-pulse" />
            <h2 className="text-xl font-bold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-white via-amber-200 to-amber-400 sm:text-2xl">
              Pinterest Media Wall
            </h2>
            <span className="rv-badge rv-badge-amber font-mono text-[0.65rem] font-semibold uppercase tracking-wider">
              Showing {visibleItems.length} of {filteredItems.length} {filteredItems.length === 1 ? "Item" : "Items"}
            </span>
          </div>
          <p className="mt-1 text-xs text-white/50 font-mono">
            Organic Pinterest wall combining videos, clips, images, and GIFs with lazy loading
          </p>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Media Type Filter Tabs */}
          <div className="flex items-center rounded-xl border border-white/[0.08] bg-white/[0.03] p-1 font-mono text-[0.7rem] backdrop-blur-md">
            {[
              { id: "all" as const, label: "All" },
              { id: "video" as const, label: "Videos" },
              { id: "clip" as const, label: "Clips" },
              { id: "image" as const, label: "Images" },
              { id: "gif" as const, label: "GIFs" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setFilterType(tab.id);
                  setVisibleLimit(INITIAL_BATCH_SIZE);
                }}
                className={`rounded-lg px-3 py-1.5 transition-all ${
                  filterType === tab.id
                    ? "bg-gradient-to-r from-amber-400 to-amber-500 text-black font-semibold shadow-[0_0_15px_rgba(251,191,36,0.35)]"
                    : "text-white/60 hover:text-white hover:bg-white/[0.05]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Shuffle Button */}
          <button
            onClick={handleShuffle}
            title="Randomize layout"
            className="rv-btn rv-btn-secondary flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-2 font-mono text-[0.72rem] font-medium text-amber-300 transition-all hover:bg-amber-400/20 hover:border-amber-400/50 active:scale-95 shadow-[0_0_15px_rgba(251,191,36,0.15)]"
          >
            <Shuffle className="h-3.5 w-3.5" />
            Shuffle Feed
          </button>

          {/* Refresh Button */}
          <button
            onClick={loadFeedData}
            disabled={isLoading}
            className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 font-mono text-[0.72rem] text-white/70 hover:bg-white/[0.08] hover:text-white disabled:opacity-40 transition-all"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Search and Tag controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleLimit(INITIAL_BATCH_SIZE);
            }}
            placeholder="Search title, path or tags…"
            className="w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-9 pr-4 py-2 font-mono text-[0.75rem] text-white placeholder-white/30 focus:border-amber-400/50 focus:outline-none focus:ring-1 focus:ring-amber-400/50"
          />
          {searchQuery && (
            <button
              onClick={() => {
                setSearchQuery("");
                setVisibleLimit(INITIAL_BATCH_SIZE);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Tag Filters */}
        {allTags.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto py-1 max-w-full">
            <span className="text-[0.65rem] font-mono text-white/40 uppercase tracking-wider shrink-0 flex items-center gap-1">
              <Filter className="h-3 w-3" /> Tags:
            </span>
            <button
              onClick={() => {
                setSelectedTag(null);
                setVisibleLimit(INITIAL_BATCH_SIZE);
              }}
              className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] transition ${
                selectedTag === null
                  ? "bg-amber-400 text-black font-semibold"
                  : "bg-white/[0.05] text-white/60 hover:bg-white/[0.1] hover:text-white"
              }`}
            >
              All
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                onClick={() => {
                  setSelectedTag(selectedTag === tag ? null : tag);
                  setVisibleLimit(INITIAL_BATCH_SIZE);
                }}
                className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] transition ${
                  selectedTag === tag
                    ? "bg-amber-400 text-black font-semibold"
                    : "bg-white/[0.05] text-white/60 hover:bg-white/[0.1] hover:text-white"
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Loader2 className="h-10 w-10 animate-spin text-amber-400 shadow-[0_0_15px_rgba(251,191,36,0.5)]" />
          <p className="mt-4 font-mono text-xs uppercase tracking-widest text-white/50">
            Scanning videos, clips, and images…
          </p>
        </div>
      )}

      {/* Error state */}
      {!isLoading && error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-center text-rose-300">
          <p className="font-mono text-xs uppercase tracking-wider font-semibold">Error Loading Feed</p>
          <p className="mt-2 text-sm text-white/70">{error}</p>
          <button
            onClick={loadFeedData}
            className="mt-4 rounded-lg bg-rose-500/20 border border-rose-500/40 px-4 py-2 font-mono text-xs text-white hover:bg-rose-500/30"
          >
            Retry
          </button>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !error && filteredItems.length === 0 && (
        <EmptyState
          icon={<Film />}
          title="No media items found"
          description={
            searchQuery || selectedTag || filterType !== "all"
              ? "No items match your current filter or search criteria."
              : "No media items or clips were found in this library."
          }
        />
      )}

      {/* Clean Pinterest Masonry Grid */}
      {!isLoading && !error && visibleItems.length > 0 && (
        <>
          <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5 space-y-4">
            {visibleItems.map((item) => (
              <LazyFeedCard
                key={item.id}
                item={item}
                rootPath={rootPath}
                globalMuted={globalMuted}
                onToggleGlobalMute={() => setGlobalMuted(!globalMuted)}
                onClickCard={() => setActiveModalItem(item)}
                onClickPalette={() => setPaletteModalItem(item)}
              />
            ))}
          </div>

          {/* Infinite Scroll / Load More Trigger */}
          {visibleLimit < filteredItems.length && (
            <div ref={loadMoreRef} className="flex flex-col items-center justify-center py-10">
              <button
                onClick={() => setVisibleLimit((prev) => Math.min(filteredItems.length, prev + BATCH_INCREMENT))}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-6 py-2.5 font-mono text-xs text-white/80 hover:bg-white/[0.08] hover:text-white transition"
              >
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                Load More Media ({filteredItems.length - visibleLimit} remaining)
              </button>
            </div>
          )}
        </>
      )}

      {/* Portal Lightbox Modal directly to document.body */}
      {activeModalItem &&
        createPortal(
          <div
            onClick={() => setActiveModalItem(null)}
            onWheel={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-xl p-4 sm:p-8 animate-[rv-fade-up_0.2s_ease-out]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex flex-col w-full max-w-4xl max-h-[90vh] overflow-hidden rounded-3xl border border-white/15 bg-[#0D0F12] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/10 border border-amber-400/30 text-amber-400">
                    {activeModalItem.mediaType === "video" || activeModalItem.mediaType === "clip" ? (
                      <Film className="h-4 w-4" />
                    ) : (
                      <ImageIcon className="h-4 w-4" />
                    )}
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-white line-clamp-1">
                      {activeModalItem.title}
                    </h3>
                    <p className="font-mono text-[0.65rem] text-white/50">
                      {activeModalItem.mediaPath}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setActiveModalItem(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.15] hover:text-white transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="relative flex-1 bg-black flex items-center justify-center min-h-[300px] overflow-hidden">
                {activeModalItem.mediaType === "video" || activeModalItem.mediaType === "clip" ? (
                  <video
                    src={activeModalItem.mediaUrl}
                    controls
                    autoPlay
                    className="max-h-[65vh] w-full object-contain"
                  />
                ) : (
                  <img
                    src={activeModalItem.mediaUrl}
                    alt={activeModalItem.title}
                    className="max-h-[65vh] w-full object-contain"
                  />
                )}
              </div>

              <div className="flex flex-col gap-3 border-t border-white/10 bg-[#12151B] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 font-mono text-[0.65rem] font-semibold uppercase text-amber-300">
                    Type: {activeModalItem.mediaType}
                  </span>
                  {activeModalItem.tags.map((t) => (
                    <span key={t} className={`rv-tag ${getTagColorClass(t)}`}>
                      #{t}
                    </span>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPaletteModalItem(activeModalItem)}
                    className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3.5 py-1.5 font-mono text-xs text-amber-300 hover:bg-amber-400/20 hover:border-amber-400 transition"
                  >
                    <Palette className="h-3.5 w-3.5" />
                    Extract Palette & Variations
                  </button>

                  <button
                    onClick={() => {
                      if (window.confirm(`Are you sure you want to delete "${activeModalItem.title}" permanently?`)) {
                        handleDeleteMediaItem(activeModalItem);
                      }
                    }}
                    className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-1.5 font-mono text-xs text-rose-300 hover:bg-rose-500/20 hover:border-rose-500 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete File
                  </button>

                  <a
                    href={activeModalItem.mediaUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3.5 py-1.5 font-mono text-xs text-white hover:bg-white/[0.1] transition"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Direct File
                  </a>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Palette Viewer Modal */}
      {paletteModalItem && (
        <PaletteViewerModal
          imageSrc={
            paletteModalItem.mediaType === "image" || paletteModalItem.mediaType === "gif"
              ? paletteModalItem.mediaUrl
              : paletteModalItem.thumbnailUrl
          }
          imageTitle={paletteModalItem.title}
          onClose={() => setPaletteModalItem(null)}
          onDeleteMedia={() => handleDeleteMediaItem(paletteModalItem)}
        />
      )}
    </div>
  );
}
