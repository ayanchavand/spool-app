import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import type { ScannedMediaItem, ScannedVideo, ScannedClip } from "@reference-vault/shared";
import { scanMedia, scanLibrary, deleteMedia, deleteClip, deleteVideo, updateMediaTags, ApiError } from "../../lib/api";
import { EmptyState } from "../../components/ui/EmptyState";
import { TagInput, getTagColorClass } from "../../components/ui/TagInput";
import { Dialog } from "../../components/ui/Dialog";
import { Button } from "../../components/ui/Button";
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
  Star,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  LayoutGrid,
  Grid3x3,
  SlidersHorizontal,
  Grid2x2,
  Tag,
  Tv,
  Heart,
  Disc3,
  Music,
  MessageSquare,
  Share2,
} from "lucide-react";

interface ClipFeedProps {
  rootPath: string;
}

export type FeedMediaType = "video" | "image" | "gif" | "clip";
export type GridDensity = "compact" | "balanced" | "showcase";
export type SortOption = "shuffle" | "title-asc" | "title-desc" | "type" | "aspect-wide" | "aspect-tall";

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

  let hash = 0;
  for (let i = 0; i < lowerPath.length; i++) {
    hash = (hash << 5) - hash + lowerPath.charCodeAt(i);
    hash |= 0;
  }
  const choices = [4 / 3, 3 / 4, 1, 16 / 9, 9 / 16];
  return choices[Math.abs(hash) % choices.length]!;
}

function formatAspectRatio(ratio: number): string {
  if (Math.abs(ratio - 16 / 9) < 0.05) return "16:9";
  if (Math.abs(ratio - 9 / 16) < 0.05) return "9:16";
  if (Math.abs(ratio - 4 / 3) < 0.05) return "4:3";
  if (Math.abs(ratio - 3 / 4) < 0.05) return "3:4";
  if (Math.abs(ratio - 1) < 0.05) return "1:1";
  return ratio > 1 ? `${ratio.toFixed(1)}:1` : `1:${(1 / ratio).toFixed(1)}`;
}

const INITIAL_BATCH_SIZE = 60;
const BATCH_INCREMENT = 36;

interface LazyFeedCardProps {
  item: FeedMediaItem;
  rootPath: string;
  globalMuted: boolean;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onToggleGlobalMute: () => void;
  onClickCard: () => void;
  onClickPalette: () => void;
  onSelectTag: (tag: string) => void;
  onCopyPath: (path: string) => void;
}

const feedAspectRatioCache = new Map<string, number>();

function LazyFeedCard({
  item,
  rootPath,
  globalMuted,
  isFavorite,
  onToggleFavorite,
  onToggleGlobalMute,
  onClickCard,
  onClickPalette,
  onSelectTag,
  onCopyPath,
}: LazyFeedCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isInView, setIsInView] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [copied, setCopied] = useState(false);
  const [detectedRatio, setDetectedRatio] = useState<number>(() => {
    return (
      feedAspectRatioCache.get(item.id) ??
      item.aspectRatio ??
      getInitialAspectRatio({ mediaPath: item.mediaPath, mediaType: item.mediaType })
    );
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
  const displayImageSrc =
    item.mediaType === "image" || item.mediaType === "gif" ? item.mediaUrl : item.thumbnailUrl;

  const handleCopyClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onCopyPath(item.mediaPath);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      ref={cardRef}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={onClickCard}
      className={`group relative break-inside-avoid overflow-hidden rounded-2xl border bg-[#121418] shadow-lg transition-all duration-300 hover:-translate-y-1.5 cursor-pointer ${
        isFavorite
          ? "border-amber-400/60 shadow-[0_0_20px_rgba(251,191,36,0.15)]"
          : "border-white/[0.08] hover:border-amber-400/50 hover:shadow-[0_10px_35px_rgba(251,191,36,0.2)]"
      }`}
    >
      <div
        className="relative w-full bg-[#16181E] overflow-hidden"
        style={{ aspectRatio: `${currentRatio}` }}
      >
        {!isInView ? (
          <div className="absolute inset-0 bg-gradient-to-r from-white/[0.02] via-white/[0.06] to-white/[0.02] animate-pulse flex items-center justify-center">
            {isVideoOrClip ? (
              <Film className="h-6 w-6 text-white/10" />
            ) : (
              <ImageIcon className="h-6 w-6 text-white/10" />
            )}
          </div>
        ) : (
          <>
            {/* Top Left Badges (Type + Aspect Ratio) */}
            <div className="absolute left-3 top-3 z-30 flex items-center gap-1.5 pointer-events-none">
              <div className="flex items-center gap-1 rounded-full bg-black/75 backdrop-blur-md px-2.5 py-0.5 font-mono text-[0.58rem] font-bold tracking-wider text-amber-300 border border-white/10 shadow-sm uppercase">
                {item.mediaType === "video" && <Video className="h-2.5 w-2.5 text-amber-400" />}
                {item.mediaType === "clip" && <Film className="h-2.5 w-2.5 text-cyan-400" />}
                {item.mediaType === "image" && <ImageIcon className="h-2.5 w-2.5 text-emerald-400" />}
                {item.mediaType === "gif" && <Sparkles className="h-2.5 w-2.5 text-purple-400" />}
                <span>{item.mediaType}</span>
              </div>
              <div className="hidden sm:flex items-center rounded-full bg-black/60 backdrop-blur-md px-2 py-0.5 font-mono text-[0.55rem] text-white/60 border border-white/10">
                {formatAspectRatio(currentRatio)}
              </div>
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
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  if (v.duration) {
                    setVideoProgress((v.currentTime / v.duration) * 100);
                  }
                }}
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

            {/* Hover Video Progress Scrubber */}
            {isVideoOrClip && isHovered && (
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/50 z-30 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-100 ease-linear shadow-[0_0_8px_rgba(251,191,36,0.8)]"
                  style={{ width: `${videoProgress}%` }}
                />
              </div>
            )}

            {/* Subtle Overlay on Hover */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100 z-20 pointer-events-none" />

            {/* Top Right Quick Action Controls */}
            <div className="absolute right-3 top-3 z-30 flex items-center gap-1.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
              {/* Star / Favorite */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(item.id);
                }}
                title={isFavorite ? "Remove from favorites" : "Add to favorites"}
                className={`flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-md border transition hover:scale-110 shadow-md ${
                  isFavorite
                    ? "bg-amber-400 text-black border-amber-400"
                    : "bg-black/75 text-white/80 border-white/15 hover:bg-amber-400 hover:text-black hover:border-amber-400"
                }`}
              >
                <Star className={`h-3.5 w-3.5 ${isFavorite ? "fill-black" : ""}`} />
              </button>

              {/* Copy Path */}
              <button
                onClick={handleCopyClick}
                title="Copy relative file path"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/75 backdrop-blur-md text-white/80 border border-white/15 transition hover:scale-110 hover:bg-white hover:text-black shadow-md"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>

              {/* Palette Extractor */}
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

              {/* Mute/Unmute */}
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

              {/* Expand / Play */}
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-400 text-black shadow-md transition hover:scale-110">
                {isVideoOrClip ? (
                  isHovered ? (
                    <Pause className="h-3.5 w-3.5 fill-black" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-black ml-0.5" />
                  )
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 stroke-[2.5]" />
                )}
              </div>
            </div>

            {/* Bottom Overlay: Title & Clickable Tags */}
            <div className="absolute inset-x-0 bottom-0 z-30 flex flex-col gap-1 p-3.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100 pointer-events-auto">
              <h4 className="text-xs font-bold text-white line-clamp-1 drop-shadow-md">{item.title}</h4>
              {item.tags.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-0.5">
                  {item.tags.slice(0, 3).map((tag) => (
                    <button
                      key={tag}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTag(tag);
                      }}
                      className="rounded-md bg-black/65 backdrop-blur-md px-1.5 py-0.5 font-mono text-[0.6rem] text-amber-300 border border-amber-400/20 hover:bg-amber-400 hover:text-black transition"
                    >
                      #{tag}
                    </button>
                  ))}
                  {item.tags.length > 3 && (
                    <span className="rounded-md bg-black/65 backdrop-blur-md px-1.5 py-0.5 font-mono text-[0.6rem] text-white/50 border border-white/10">
                      +{item.tags.length - 3}
                    </span>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface TikTokFeedViewProps {
  items: FeedMediaItem[];
  favorites: Set<string>;
  globalMuted: boolean;
  onToggleFavorite: (id: string) => void;
  onToggleGlobalMute: () => void;
  onOpenTagEditor: (item: FeedMediaItem) => void;
  onOpenPalette: (item: FeedMediaItem) => void;
  onCopyPath: (path: string) => void;
  onDeleteMediaItem: (item: FeedMediaItem) => void;
  onSelectTag: (tag: string) => void;
}

function TikTokFeedView({
  items,
  favorites,
  globalMuted,
  onToggleFavorite,
  onToggleGlobalMute,
  onOpenTagEditor,
  onOpenPalette,
  onCopyPath,
  onDeleteMediaItem,
  onSelectTag,
}: TikTokFeedViewProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [showPlaySplash, setShowPlaySplash] = useState(false);
  const wheelLockRef = useRef(false);

  const total = items.length;
  const currentItem = items[activeIndex];

  const handleNext = useCallback(() => {
    setActiveIndex((prev) => (prev + 1 < total ? prev + 1 : 0));
  }, [total]);

  const handlePrev = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 >= 0 ? prev - 1 : total - 1));
  }, [total]);

  const togglePlayPause = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
    setShowPlaySplash(true);
    setTimeout(() => setShowPlaySplash(false), 600);
  };

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  }, [activeIndex]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault();
        handleNext();
      } else if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault();
        handlePrev();
      } else if (e.key === " ") {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === "m") {
        e.preventDefault();
        onToggleGlobalMute();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleNext, handlePrev, onToggleGlobalMute]);

  const handleWheel = (e: React.WheelEvent) => {
    if (wheelLockRef.current) return;
    if (Math.abs(e.deltaY) > 30) {
      wheelLockRef.current = true;
      if (e.deltaY > 0) {
        handleNext();
      } else {
        handlePrev();
      }
      setTimeout(() => {
        wheelLockRef.current = false;
      }, 400);
    }
  };

  if (!currentItem) return null;

  const isVideoOrClip = currentItem.mediaType === "video" || currentItem.mediaType === "clip";
  const isFav = favorites.has(currentItem.id);

  return (
    <div
      onWheel={handleWheel}
      className="relative flex items-center justify-center w-full h-[calc(100vh-160px)] min-h-[600px] my-2 select-none"
    >
      {/* Side Navigation Chevron Buttons (TikTok Web Style) */}
      <div className="hidden md:flex flex-col gap-4 absolute right-8 z-30">
        <button
          onClick={handlePrev}
          title="Previous TikTok (Arrow Up)"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 border border-white/20 text-white backdrop-blur-xl hover:bg-amber-400 hover:text-black transition hover:scale-110 shadow-2xl active:scale-95 cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6 rotate-90" />
        </button>

        <span className="font-mono text-xs text-white/50 text-center font-bold">
          {activeIndex + 1} / {total}
        </span>

        <button
          onClick={handleNext}
          title="Next TikTok (Arrow Down)"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 border border-white/20 text-white backdrop-blur-xl hover:bg-amber-400 hover:text-black transition hover:scale-110 shadow-2xl active:scale-95 cursor-pointer"
        >
          <ChevronRight className="w-6 h-6 rotate-90" />
        </button>
      </div>

      {/* The ONE and ONLY Single TikTok Phone Frame */}
      <div
        onClick={togglePlayPause}
        className="relative max-w-[420px] w-full h-full rounded-[38px] border border-white/20 bg-black shadow-[0_0_80px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col justify-between cursor-pointer group shrink-0"
      >
        {/* Background Media Viewport */}
        <div className="absolute inset-0 z-0 flex items-center justify-center bg-black">
          {isVideoOrClip ? (
            <video
              key={currentItem.id}
              ref={videoRef}
              src={currentItem.mediaUrl}
              muted={globalMuted}
              autoPlay
              loop
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <img
              key={currentItem.id}
              src={currentItem.mediaUrl}
              alt={currentItem.title}
              className="w-full h-full object-cover"
            />
          )}

          {/* Play/Pause Splash Indicator */}
          {showPlaySplash && (
            <div className="absolute z-20 flex items-center justify-center w-20 h-20 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white animate-ping">
              {isPlaying ? <Play size={36} className="ml-1" /> : <Pause size={36} />}
            </div>
          )}
        </div>

        {/* Top Bar Header */}
        <div className="relative z-10 p-5 flex items-center justify-between pointer-events-none">
          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/40 backdrop-blur-xl border border-white/10 text-white pointer-events-auto shadow-lg">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
              {currentItem.mediaType}
            </span>
            <span className="font-mono text-[9px] text-white/50 border-l border-white/20 pl-2">
              {activeIndex + 1} / {total}
            </span>
          </div>

          <div className="flex items-center gap-1 text-[10px] font-mono text-white/50 bg-black/40 backdrop-blur-xl px-3 py-1 rounded-full border border-white/10">
            <span>Scroll or 🡱🡳</span>
          </div>
        </div>

        {/* Bottom Info & Right Action Bar */}
        <div className="relative z-10 p-6 pt-16 bg-gradient-to-t from-black/95 via-black/60 to-transparent flex justify-between items-end gap-3 pointer-events-none">
          <div className="flex-1 flex flex-col items-start gap-1.5 text-white pointer-events-auto max-w-[78%]">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm tracking-tight hover:underline cursor-pointer text-amber-300">
                @refvault
              </span>
              <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-white/10 text-white/80 border border-white/15">
                {currentItem.mediaType}
              </span>
            </div>

            <p className="font-semibold text-xs text-white/90 line-clamp-2 drop-shadow-md">
              {currentItem.title}
            </p>

            <p className="font-mono text-[10px] text-white/50 truncate w-full">
              {currentItem.mediaPath}
            </p>

            {/* Tag Pills */}
            {currentItem.tags && currentItem.tags.length > 0 && (
              <div className="flex items-center gap-1.5 mt-1 flex-wrap max-h-16 overflow-y-auto custom-scrollbar">
                {currentItem.tags.map((tag, tIdx) => (
                  <span
                    key={tIdx}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectTag(tag);
                    }}
                    className={`rv-tag ${getTagColorClass(tag)} text-[10px] px-2 py-0.5 cursor-pointer hover:scale-105 transition`}
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}

            {/* Marquee Audio Track */}
            <div className="flex items-center gap-2 mt-2 text-white/70 font-mono text-[10px]">
              <Music className="w-3 h-3 text-amber-400 animate-spin" style={{ animationDuration: "4s" }} />
              <span className="truncate max-w-[200px]">Original Audio • {currentItem.title}</span>
            </div>
          </div>

          {/* Right Floating TikTok Action Column */}
          <div className="flex flex-col items-center gap-4 text-white z-20 pointer-events-auto">
            {/* Heart Favorite */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(currentItem.id);
              }}
              className="flex flex-col items-center gap-1 group/btn cursor-pointer"
              title={isFav ? "Remove favorite" : "Add favorite"}
            >
              <div className={`flex items-center justify-center w-11 h-11 rounded-full backdrop-blur-xl border transition-all duration-300 group-hover/btn:scale-110 shadow-2xl ${
                isFav
                  ? "bg-red-500 text-white border-red-400 shadow-red-500/40"
                  : "bg-black/60 border-white/20 text-white hover:bg-red-500/20 hover:border-red-400"
              }`}>
                <Heart className={`w-5 h-5 ${isFav ? "fill-white text-white" : ""}`} />
              </div>
              <span className="font-mono text-[10px] text-white/80 font-bold">
                {isFav ? "Saved" : "Save"}
              </span>
            </button>

            {/* Sidecar Tag Editor */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onOpenTagEditor(currentItem);
              }}
              className="flex flex-col items-center gap-1 group/btn cursor-pointer"
              title="Edit sidecar tags (T)"
            >
              <div className="flex items-center justify-center w-11 h-11 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 backdrop-blur-xl shadow-2xl transition-all duration-300 group-hover/btn:scale-110">
                <Tag className="w-5 h-5" />
              </div>
              <span className="font-mono text-[10px] text-amber-300/80 font-bold">
                {currentItem.tags.length} Tags
              </span>
            </button>

            {/* Mute Toggle */}
            {isVideoOrClip && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleGlobalMute();
                }}
                className="flex flex-col items-center gap-1 group/btn cursor-pointer"
                title={globalMuted ? "Unmute" : "Mute"}
              >
                <div className="flex items-center justify-center w-11 h-11 rounded-full bg-black/60 border border-white/20 text-white backdrop-blur-xl shadow-2xl transition-all duration-300 group-hover/btn:scale-110">
                  {globalMuted ? <VolumeX className="w-5 h-5 text-red-400" /> : <Volume2 className="w-5 h-5 text-emerald-400" />}
                </div>
                <span className="font-mono text-[10px] text-white/80 font-bold">
                  {globalMuted ? "Muted" : "Sound"}
                </span>
              </button>
            )}

            {/* Color Palette */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onOpenPalette(currentItem);
              }}
              className="flex flex-col items-center gap-1 group/btn cursor-pointer"
              title="Extract color palette"
            >
              <div className="flex items-center justify-center w-11 h-11 rounded-full bg-black/60 border border-white/20 text-white backdrop-blur-xl shadow-2xl transition-all duration-300 group-hover/btn:scale-110">
                <Palette className="w-5 h-5 text-amber-400" />
              </div>
              <span className="font-mono text-[10px] text-white/80 font-bold">Colors</span>
            </button>

            {/* Copy Path / Share */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onCopyPath(currentItem.mediaPath);
              }}
              className="flex flex-col items-center gap-1 group/btn cursor-pointer"
              title="Copy file path"
            >
              <div className="flex items-center justify-center w-11 h-11 rounded-full bg-black/60 border border-white/20 text-white backdrop-blur-xl shadow-2xl transition-all duration-300 group-hover/btn:scale-110">
                <Share2 className="w-5 h-5" />
              </div>
              <span className="font-mono text-[10px] text-white/80 font-bold">Share</span>
            </button>

            {/* Spinning Vinyl Record Disc */}
            <div className="mt-2 flex items-center justify-center w-10 h-10 rounded-full bg-gradient-to-tr from-black via-zinc-900 to-amber-500/40 border border-white/30 shadow-2xl animate-[spin_5s_linear_infinite]">
              <Disc3 className="w-5 h-5 text-amber-400" />
            </div>
          </div>
        </div>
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
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [gridDensity, setGridDensity] = useState<GridDensity>("balanced");
  const [sortOption, setSortOption] = useState<SortOption>("shuffle");
  const [activeModalItem, setActiveModalItem] = useState<FeedMediaItem | null>(null);
  const [feedViewMode, setFeedViewMode] = useState<"feed" | "grid">(() => {
    try {
      return (localStorage.getItem("rv_clip_feed_view_mode") as "feed" | "grid") || "feed";
    } catch {
      return "feed";
    }
  });

  const handleFeedViewModeChange = (mode: "feed" | "grid") => {
    setFeedViewMode(mode);
    try {
      localStorage.setItem("rv_clip_feed_view_mode", mode);
    } catch {}
  };

  const [showTagModal, setShowTagModal] = useState(false);
  const [activeTagItem, setActiveTagItem] = useState<FeedMediaItem | null>(null);
  const [editingTags, setEditingTags] = useState<string[]>([]);
  const [isSavingTags, setIsSavingTags] = useState(false);

  const handleOpenTagEditor = (item: FeedMediaItem) => {
    setActiveTagItem(item);
    setEditingTags(item.tags || []);
    setShowTagModal(true);
  };

  const handleSaveTags = async () => {
    if (!activeTagItem) return;
    setIsSavingTags(true);
    try {
      const res = await updateMediaTags({
        rootPath,
        mediaRelativePath: activeTagItem.mediaPath,
        tags: editingTags,
      });
      setItems((prev) =>
        prev.map((i) => (i.id === activeTagItem.id ? { ...i, tags: res.tags } : i))
      );
      setToastMessage(`Tags updated for "${activeTagItem.title}"`);
      setTimeout(() => setToastMessage(null), 2500);
      setShowTagModal(false);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "Failed to update tags.");
    } finally {
      setIsSavingTags(false);
    }
  };

  const [paletteModalItem, setPaletteModalItem] = useState<FeedMediaItem | null>(null);
  const [globalMuted, setGlobalMuted] = useState(true);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const modalVideoRef = useRef<HTMLVideoElement | null>(null);

  // Favorites state with localStorage persistence
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem("rv_clip_feed_favorites");
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  const handleToggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      try {
        localStorage.setItem("rv_clip_feed_favorites", JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  }, []);

  const handleCopyPath = useCallback((path: string) => {
    navigator.clipboard.writeText(path);
    setToastMessage(`Copied file path to clipboard: ${path.split("/").pop() || path}`);
    setTimeout(() => setToastMessage(null), 2500);
  }, []);

  // Window scroll listener for Back to Top button
  useEffect(() => {
    function handleScroll() {
      setShowScrollTop(window.scrollY > 400);
    }
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Keyboard shortcut '/' to focus search input
  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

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
      setToastMessage(`Successfully deleted "${item.title}"`);
      setTimeout(() => setToastMessage(null), 2500);
    } catch (cause) {
      alert(cause instanceof ApiError ? cause.message : "Failed to delete media asset.");
    }
  };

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

          const initialAspect =
            item.aspectRatio || getInitialAspectRatio({ mediaPath: item.relativePath, mediaType: type });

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

  // Live item counts by type
  const counts = useMemo(() => {
    const c = { all: items.length, video: 0, clip: 0, image: 0, gif: 0, favorites: 0 };
    items.forEach((item) => {
      if (item.mediaType in c) {
        c[item.mediaType as keyof typeof c]++;
      }
      if (favorites.has(item.id)) {
        c.favorites++;
      }
    });
    return c;
  }, [items, favorites]);

  // Filtered & Sorted items
  const filteredItems = useMemo(() => {
    let result = items.filter((item) => {
      if (onlyFavorites && !favorites.has(item.id)) return false;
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

    if (sortOption === "title-asc") {
      result = [...result].sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortOption === "title-desc") {
      result = [...result].sort((a, b) => b.title.localeCompare(a.title));
    } else if (sortOption === "type") {
      result = [...result].sort((a, b) => a.mediaType.localeCompare(b.mediaType));
    } else if (sortOption === "aspect-wide") {
      result = [...result].sort((a, b) => b.aspectRatio - a.aspectRatio);
    } else if (sortOption === "aspect-tall") {
      result = [...result].sort((a, b) => a.aspectRatio - b.aspectRatio);
    }

    return result;
  }, [items, filterType, selectedTag, searchQuery, onlyFavorites, favorites, sortOption]);

  // Active Lightbox index calculation
  const activeModalIndex = useMemo(() => {
    if (!activeModalItem) return -1;
    return filteredItems.findIndex((item) => item.id === activeModalItem.id);
  }, [activeModalItem, filteredItems]);

  const handlePrevItem = useCallback(() => {
    if (activeModalIndex > 0) {
      setActiveModalItem(filteredItems[activeModalIndex - 1]!);
    } else if (filteredItems.length > 0) {
      setActiveModalItem(filteredItems[filteredItems.length - 1]!);
    }
  }, [activeModalIndex, filteredItems]);

  const handleNextItem = useCallback(() => {
    if (activeModalIndex >= 0 && activeModalIndex < filteredItems.length - 1) {
      setActiveModalItem(filteredItems[activeModalIndex + 1]!);
    } else if (filteredItems.length > 0) {
      setActiveModalItem(filteredItems[0]!);
    }
  }, [activeModalIndex, filteredItems]);

  // Lock body scroll & listen for keyboard navigation (Esc, Left, Right)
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
        } else if (e.key === "ArrowLeft") {
          handlePrevItem();
        } else if (e.key === "ArrowRight") {
          handleNextItem();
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
  }, [activeModalItem, handlePrevItem, handleNextItem]);

  // Sync playback rate to modal video element
  useEffect(() => {
    if (modalVideoRef.current) {
      modalVideoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, activeModalItem]);

  // Paginated slice of visible items
  const visibleItems = useMemo(() => {
    return filteredItems.slice(0, visibleLimit);
  }, [filteredItems, visibleLimit]);

  // Background dimension & image asset preloader
  useEffect(() => {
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
    setSortOption("shuffle");
    setItems((prev) => shuffleArray(prev));
    setVisibleLimit(INITIAL_BATCH_SIZE);
  };

  const handleClearAllFilters = () => {
    setFilterType("all");
    setOnlyFavorites(false);
    setSelectedTag(null);
    setSearchQuery("");
    setVisibleLimit(INITIAL_BATCH_SIZE);
  };

  const hasActiveFilters =
    filterType !== "all" || onlyFavorites || selectedTag !== null || searchQuery.trim() !== "";

  const densityClasses = {
    compact: "columns-2 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 2xl:columns-7 gap-3 space-y-3",
    balanced: "columns-1 sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5 gap-4 space-y-4",
    showcase: "columns-1 md:columns-2 xl:columns-3 gap-6 space-y-6",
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
            Organic Pinterest wall combining videos, clips, images, and GIFs with lazy loading & rich controls
          </p>
        </div>

        {/* Top Control Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Grid Density Switcher */}
          <div className="flex items-center rounded-xl border border-white/[0.08] bg-white/[0.03] p-1 font-mono backdrop-blur-md">
            <button
              onClick={() => setGridDensity("compact")}
              title="Compact View (5-7 Columns)"
              className={`rounded-lg p-1.5 transition-all ${
                gridDensity === "compact"
                  ? "bg-amber-400 text-black shadow-[0_0_10px_rgba(251,191,36,0.35)]"
                  : "text-white/60 hover:text-white hover:bg-white/[0.05]"
              }`}
            >
              <Grid3x3 className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setGridDensity("balanced")}
              title="Balanced View (3-5 Columns)"
              className={`rounded-lg p-1.5 transition-all ${
                gridDensity === "balanced"
                  ? "bg-amber-400 text-black shadow-[0_0_10px_rgba(251,191,36,0.35)]"
                  : "text-white/60 hover:text-white hover:bg-white/[0.05]"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setGridDensity("showcase")}
              title="Showcase View (1-3 Columns)"
              className={`rounded-lg p-1.5 transition-all ${
                gridDensity === "showcase"
                  ? "bg-amber-400 text-black shadow-[0_0_10px_rgba(251,191,36,0.35)]"
                  : "text-white/60 hover:text-white hover:bg-white/[0.05]"
              }`}
            >
              <Grid2x2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Sort Selector */}
          <div className="relative flex items-center">
            <SlidersHorizontal className="absolute left-2.5 h-3.5 w-3.5 text-amber-400 pointer-events-none" />
            <select
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value as SortOption)}
              className="rounded-xl border border-white/[0.08] bg-white/[0.03] pl-8 pr-3 py-1.5 font-mono text-[0.72rem] text-white focus:border-amber-400/50 focus:outline-none backdrop-blur-md cursor-pointer hover:bg-white/[0.06] transition"
            >
              <option value="shuffle" className="bg-[#121418] text-white">
                Sort: Shuffle / Random
              </option>
              <option value="title-asc" className="bg-[#121418] text-white">
                Sort: Title (A → Z)
              </option>
              <option value="title-desc" className="bg-[#121418] text-white">
                Sort: Title (Z → A)
              </option>
              <option value="type" className="bg-[#121418] text-white">
                Sort: Media Type
              </option>
              <option value="aspect-wide" className="bg-[#121418] text-white">
                Sort: Landscape First
              </option>
              <option value="aspect-tall" className="bg-[#121418] text-white">
                Sort: Portrait First
              </option>
            </select>
          </div>

          {/* View Mode Switcher Toggle */}
          <div className="flex items-center rounded-xl border border-white/[0.1] bg-white/[0.04] p-1 font-mono text-[0.72rem] backdrop-blur-md">
            <button
              onClick={() => handleFeedViewModeChange("feed")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all ${
                feedViewMode === "feed"
                  ? "bg-amber-400 text-black font-semibold shadow-[0_0_15px_rgba(251,191,36,0.35)]"
                  : "text-white/60 hover:text-white hover:bg-white/[0.05]"
              }`}
            >
              <Tv className="h-3.5 w-3.5" />
              TikTok Feed
            </button>
            <button
              onClick={() => handleFeedViewModeChange("grid")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all ${
                feedViewMode === "grid"
                  ? "bg-amber-400 text-black font-semibold shadow-[0_0_15px_rgba(251,191,36,0.35)]"
                  : "text-white/60 hover:text-white hover:bg-white/[0.05]"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Pinterest Grid
            </button>
          </div>

          {/* Shuffle Button */}
          <button
            onClick={handleShuffle}
            title="Randomize layout"
            className="rv-btn rv-btn-secondary flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-1.5 font-mono text-[0.72rem] font-medium text-amber-300 transition-all hover:bg-amber-400/20 hover:border-amber-400/50 active:scale-95 shadow-[0_0_15px_rgba(251,191,36,0.15)]"
          >
            <Shuffle className="h-3.5 w-3.5" />
            Shuffle Feed
          </button>

          {/* Refresh Button */}
          <button
            onClick={loadFeedData}
            disabled={isLoading}
            className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 font-mono text-[0.72rem] text-white/70 hover:bg-white/[0.08] hover:text-white disabled:opacity-40 transition-all"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Media Type Tabs & Favorites Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] p-1 font-mono text-[0.7rem] backdrop-blur-md">
          {[
            { id: "all" as const, label: `All (${counts.all})` },
            { id: "video" as const, label: `Videos (${counts.video})` },
            { id: "clip" as const, label: `Clips (${counts.clip})` },
            { id: "image" as const, label: `Images (${counts.image})` },
            { id: "gif" as const, label: `GIFs (${counts.gif})` },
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

          {/* Starred Favorites Filter Tab */}
          <button
            onClick={() => {
              setOnlyFavorites(!onlyFavorites);
              setVisibleLimit(INITIAL_BATCH_SIZE);
            }}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all ${
              onlyFavorites
                ? "bg-amber-400 text-black font-semibold shadow-[0_0_15px_rgba(251,191,36,0.35)]"
                : "text-amber-400 hover:bg-amber-400/10 hover:text-amber-300"
            }`}
          >
            <Star className={`h-3 w-3 ${onlyFavorites ? "fill-black" : "fill-amber-400"}`} />
            Favorites ({counts.favorites})
          </button>
        </div>
      </div>

      {/* Search and Tag controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleLimit(INITIAL_BATCH_SIZE);
            }}
            placeholder="Search title, path or tags… (Press '/' to search)"
            className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] pl-9 pr-8 py-2 font-mono text-[0.75rem] text-white placeholder-white/30 focus:border-amber-400/50 focus:outline-none focus:ring-1 focus:ring-amber-400/50 transition-all"
          />
          {searchQuery ? (
            <button
              onClick={() => {
                setSearchQuery("");
                setVisibleLimit(INITIAL_BATCH_SIZE);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd className="absolute right-3 top-1/2 -translate-y-1/2 rounded border border-white/20 px-1.5 py-0.5 font-mono text-[0.58rem] text-white/40 pointer-events-none">
              /
            </kbd>
          )}
        </div>

        {/* Tag Filter Bar */}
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

      {/* Active Filter Chips Bar */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.04] p-2.5 font-mono text-xs text-amber-300">
          <span className="text-white/50 text-[0.7rem] uppercase tracking-wider font-semibold">
            Active Filters:
          </span>

          {filterType !== "all" && (
            <span className="flex items-center gap-1 rounded-md bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[0.7rem]">
              Type: {filterType}
              <button onClick={() => setFilterType("all")} className="hover:text-white ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {onlyFavorites && (
            <span className="flex items-center gap-1 rounded-md bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[0.7rem]">
              ★ Favorites Only
              <button onClick={() => setOnlyFavorites(false)} className="hover:text-white ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {selectedTag && (
            <span className="flex items-center gap-1 rounded-md bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[0.7rem]">
              Tag: #{selectedTag}
              <button onClick={() => setSelectedTag(null)} className="hover:text-white ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          {searchQuery && (
            <span className="flex items-center gap-1 rounded-md bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[0.7rem]">
              Search: "{searchQuery}"
              <button onClick={() => setSearchQuery("")} className="hover:text-white ml-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          <button
            onClick={handleClearAllFilters}
            className="ml-auto text-[0.68rem] text-amber-400/80 hover:text-amber-300 underline underline-offset-2"
          >
            Clear All
          </button>
        </div>
      )}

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
            hasActiveFilters
              ? "No items match your current filter or search criteria."
              : "No media items or clips were found in this library."
          }
        />
      )}

      {/* Feed Mode vs Grid Mode Rendering */}
      {!isLoading && !error && visibleItems.length > 0 && (
        <>
          {feedViewMode === "feed" ? (
            <TikTokFeedView
              items={visibleItems}
              favorites={favorites}
              globalMuted={globalMuted}
              onToggleFavorite={handleToggleFavorite}
              onToggleGlobalMute={() => setGlobalMuted(!globalMuted)}
              onOpenTagEditor={handleOpenTagEditor}
              onOpenPalette={(item) => setPaletteModalItem(item)}
              onCopyPath={handleCopyPath}
              onDeleteMediaItem={handleDeleteMediaItem}
              onSelectTag={(tag) => {
                setSelectedTag(tag);
                setVisibleLimit(INITIAL_BATCH_SIZE);
              }}
            />
          ) : (
            /* Clean Pinterest Masonry Grid */
            <div className={densityClasses[gridDensity]}>
              {visibleItems.map((item) => (
                <LazyFeedCard
                  key={item.id}
                  item={item}
                  rootPath={rootPath}
                  globalMuted={globalMuted}
                  isFavorite={favorites.has(item.id)}
                  onToggleFavorite={handleToggleFavorite}
                  onToggleGlobalMute={() => setGlobalMuted(!globalMuted)}
                  onClickCard={() => setActiveModalItem(item)}
                  onClickPalette={() => setPaletteModalItem(item)}
                  onSelectTag={(tag) => {
                    setSelectedTag(tag);
                    setVisibleLimit(INITIAL_BATCH_SIZE);
                  }}
                  onCopyPath={handleCopyPath}
                />
              ))}
            </div>
          )}

          {/* Infinite Scroll / Load More Trigger */}
          {visibleLimit < filteredItems.length && (
            <div ref={loadMoreRef} className="flex flex-col items-center justify-center py-10">
              <button
                onClick={() => setVisibleLimit((prev) => Math.min(filteredItems.length, prev + BATCH_INCREMENT))}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-6 py-2.5 font-mono text-xs text-white/80 hover:bg-white/[0.08] hover:text-white transition shadow-lg"
              >
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                Load More Media ({filteredItems.length - visibleLimit} remaining)
              </button>
            </div>
          )}
        </>
      )}

      {/* Floating Back-to-Top Button */}
      {showScrollTop && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          title="Back to Top"
          className="fixed bottom-6 right-6 z-50 flex h-11 w-11 items-center justify-center rounded-full bg-amber-400 text-black shadow-[0_0_20px_rgba(251,191,36,0.4)] transition-all hover:scale-110 active:scale-95"
        >
          <ArrowUp className="h-5 w-5 stroke-[2.5]" />
        </button>
      )}

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[10000] flex items-center gap-2 rounded-full border border-amber-400/40 bg-[#121418]/95 px-5 py-2.5 font-mono text-xs text-amber-300 shadow-2xl backdrop-blur-xl animate-[rv-fade-up_0.2s_ease-out]">
          <Check className="h-4 w-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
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
            {/* Left Chevron Button */}
            {filteredItems.length > 1 && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrevItem();
                }}
                title="Previous Media (Left Arrow)"
                className="absolute left-4 top-1/2 -translate-y-1/2 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-black/60 backdrop-blur-md text-white/80 border border-white/15 hover:bg-amber-400 hover:text-black hover:border-amber-400 transition hover:scale-110 shadow-2xl"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            )}

            {/* Right Chevron Button */}
            {filteredItems.length > 1 && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleNextItem();
                }}
                title="Next Media (Right Arrow)"
                className="absolute right-4 top-1/2 -translate-y-1/2 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-black/60 backdrop-blur-md text-white/80 border border-white/15 hover:bg-amber-400 hover:text-black hover:border-amber-400 transition hover:scale-110 shadow-2xl"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            )}

            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex flex-col w-full max-w-4xl max-h-[90vh] overflow-hidden rounded-3xl border border-white/15 bg-[#0D0F12] shadow-2xl"
            >
              {/* Modal Header */}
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
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-white line-clamp-1">
                        {activeModalItem.title}
                      </h3>
                      {activeModalIndex >= 0 && (
                        <span className="rounded-md bg-white/[0.08] px-2 py-0.5 font-mono text-[0.65rem] text-white/60">
                          {activeModalIndex + 1} of {filteredItems.length}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[0.65rem] text-white/50">{activeModalItem.mediaPath}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleToggleFavorite(activeModalItem.id)}
                    title={favorites.has(activeModalItem.id) ? "Remove from favorites" : "Add to favorites"}
                    className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                      favorites.has(activeModalItem.id)
                        ? "bg-amber-400 text-black border-amber-400"
                        : "bg-white/[0.06] text-white/70 border-white/10 hover:bg-amber-400 hover:text-black"
                    }`}
                  >
                    <Star className={`h-4 w-4 ${favorites.has(activeModalItem.id) ? "fill-black" : ""}`} />
                  </button>
                  <button
                    onClick={() => setActiveModalItem(null)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.15] hover:text-white transition"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Modal Content Viewport */}
              <div className="relative flex-1 bg-black flex items-center justify-center min-h-[300px] overflow-hidden">
                {activeModalItem.mediaType === "video" || activeModalItem.mediaType === "clip" ? (
                  <video
                    ref={modalVideoRef}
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

              {/* Modal Footer Controls & Meta */}
              <div className="flex flex-col gap-3 border-t border-white/10 bg-[#12151B] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 font-mono text-[0.65rem] font-semibold uppercase text-amber-300">
                    Type: {activeModalItem.mediaType}
                  </span>

                  {/* Video Playback Speed Selector */}
                  {(activeModalItem.mediaType === "video" || activeModalItem.mediaType === "clip") && (
                    <div className="flex items-center rounded-md bg-white/[0.06] border border-white/10 p-0.5 font-mono text-[0.65rem]">
                      {[0.5, 1, 1.25, 1.5, 2].map((speed) => (
                        <button
                          key={speed}
                          onClick={() => setPlaybackRate(speed)}
                          className={`rounded px-1.5 py-0.5 transition ${
                            playbackRate === speed
                              ? "bg-amber-400 text-black font-bold"
                              : "text-white/60 hover:text-white"
                          }`}
                        >
                          {speed}x
                        </button>
                      ))}
                    </div>
                  )}

                  {activeModalItem.tags.map((t) => (
                    <button
                      key={t}
                      onClick={() => {
                        setSelectedTag(t);
                        setActiveModalItem(null);
                      }}
                      className={`rv-tag ${getTagColorClass(t)} hover:opacity-80 transition cursor-pointer`}
                      title="Filter feed by this tag"
                    >
                      #{t}
                    </button>
                  ))}
                </div>

                {/* Footer Action Buttons */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleCopyPath(activeModalItem.mediaPath)}
                    className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3.5 py-1.5 font-mono text-xs text-white hover:bg-white/[0.1] transition"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Path
                  </button>

                  <button
                    onClick={() => setPaletteModalItem(activeModalItem)}
                    className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3.5 py-1.5 font-mono text-xs text-amber-300 hover:bg-amber-400/20 hover:border-amber-400 transition"
                  >
                    <Palette className="h-3.5 w-3.5" />
                    Palette & Variations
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
                    Direct Link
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
      <Dialog
        open={showTagModal}
        onClose={() => setShowTagModal(false)}
        title="Edit Media Sidecar Tags"
      >
        <div className="space-y-4">
          <p className="text-xs font-mono text-white/50 truncate">
            Asset: <span className="text-amber-300 font-semibold">{activeTagItem?.mediaPath}</span>
          </p>

          <TagInput
            tags={editingTags}
            onChange={setEditingTags}
            suggestions={allTags}
            placeholder="Type tag name and press Enter..."
            label="Sidecar Tags"
          />

          <div className="flex justify-end gap-3 pt-4 border-t border-white/10">
            <Button variant="ghost" onClick={() => setShowTagModal(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={isSavingTags}
              onClick={handleSaveTags}
            >
              {isSavingTags ? "Saving..." : "Save Tags"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
