import { useState, useEffect, useRef, useMemo } from "react";
import {
  Video,
  Film,
  Image as ImageIcon,
  Sparkles,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Star,
  Copy,
  Check,
  Maximize2,
  Palette,
  Tag,
  Plus,
  Shield,
  Folder,
} from "lucide-react";
import type { FeedMediaItem } from "./types";
import { DEFAULT_HOVER_DELAY_MS, HOVER_DELAY_STORAGE_KEY } from "./types";
import { getInitialAspectRatio, formatAspectRatio, feedAspectRatioCache, splitFolderAndCustomTags } from "./utils";
import { getTagColorClass } from "../../components/ui/TagInput";
import { BlenderIcon } from "../../components/ui/BlenderIcon";
import { useFeature } from "../../lib/featuresContext";

interface FeedCardProps {
  item: FeedMediaItem;
  globalMuted: boolean;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onToggleGlobalMute: () => void;
  onClickCard: () => void;
  onClickPalette: () => void;
  onClickCensor?: (item: FeedMediaItem) => void;
  onSelectTag: (tag: string) => void;
  onCopyPath: (path: string) => void;
  onOpenTagEditor?: (item: FeedMediaItem) => void;
  onSendToBlender?: (item: FeedMediaItem) => void;
}

function getHoverDelayMs(): number {
  try {
    const stored = localStorage.getItem(HOVER_DELAY_STORAGE_KEY);
    if (stored) {
      const parsed = parseInt(stored, 10);
      if (!isNaN(parsed) && parsed >= 0) return parsed;
    }
  } catch {}
  return DEFAULT_HOVER_DELAY_MS;
}

export function FeedCard({
  item,
  globalMuted,
  isFavorite,
  onToggleFavorite,
  onToggleGlobalMute,
  onClickCard,
  onClickPalette,
  onClickCensor,
  onSelectTag,
  onCopyPath,
  onOpenTagEditor,
  onSendToBlender,
}: FeedCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const censoringEnabled = useFeature("censoring");

  const [isInView, setIsInView] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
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

  const displayImageSrc =
    item.mediaType === "image" || item.mediaType === "gif" ? item.mediaUrl : item.thumbnailUrl;

  const { folderBreadcrumbs, customTags } = useMemo(
    () => splitFolderAndCustomTags(item.mediaPath, item.tags),
    [item.mediaPath, item.tags]
  );

  // Reset image error state when item or displayImageSrc changes
  useEffect(() => {
    setImgError(false);
  }, [displayImageSrc, item.id]);

  // Intersection observer — continuous two-way tracking with sane 600px rootMargin
  // Unmounts media elements when scrolled far away to free memory while preserving aspect ratio skeleton
  useEffect(() => {
    const node = cardRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const isIntersecting = entries.some((e) => e.isIntersecting);
        setIsInView(isIntersecting);
        if (!isIntersecting) {
          if (hoverTimerRef.current) {
            clearTimeout(hoverTimerRef.current);
            hoverTimerRef.current = null;
          }
          setShowVideo(false);
          setIsHovered(false);
        }
      },
      { rootMargin: "600px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [item.id]);

  const isVideoOrClip = item.mediaType === "video" || item.mediaType === "clip";

  // Hover delay: start timer on hover-enter, cancel on hover-leave
  const handleMouseEnter = () => {
    setIsHovered(true);
    if (isVideoOrClip) {
      const delay = getHoverDelayMs();
      hoverTimerRef.current = setTimeout(() => {
        setShowVideo(true);
      }, delay);
    }
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setShowVideo(false);
    setVideoProgress(0);
  };

  // Auto-play video once revealed
  useEffect(() => {
    if (showVideo && videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  }, [showVideo]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const handleCopyClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onCopyPath(item.mediaPath);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const typeIcon = {
    video: <Video className="h-2.5 w-2.5 text-[var(--accent)]" />,
    clip: <Film className="h-2.5 w-2.5 text-cyan-400" />,
    image: <ImageIcon className="h-2.5 w-2.5 text-emerald-400" />,
    gif: <Sparkles className="h-2.5 w-2.5 text-purple-400" />,
  }[item.mediaType];

  return (
    <div
      ref={cardRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={onClickCard}
      role="button"
      tabIndex={0}
      aria-label={`Open ${item.title} (${item.mediaType})`}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClickCard();
        }
      }}
      className={`group relative break-inside-avoid overflow-hidden rounded-2xl border bg-[var(--surface-2)] shadow-lg transition-all duration-300 hover:-translate-y-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-0)] ${
        isFavorite
          ? "border-[var(--accent)] shadow-[var(--shadow-glow-sm)]"
          : "border-[var(--border-default)] hover:border-[var(--accent)] hover:shadow-[var(--shadow-glow-sm)]"
      }`}
    >
      <div
        className="relative w-full bg-[var(--surface-3)] overflow-hidden"
        style={{ aspectRatio: `${detectedRatio}` }}
      >
        {!isInView ? (
          /* Skeleton shimmer */
          <div className="absolute inset-0 bg-[var(--surface-3)] overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.04] to-transparent animate-[rv-shimmer_1.8s_ease-in-out_infinite] -translate-x-full" />
            <div className="absolute inset-0 flex items-center justify-center">
              {isVideoOrClip ? (
                <Film className="h-6 w-6 text-white/[0.06]" />
              ) : (
                <ImageIcon className="h-6 w-6 text-white/[0.06]" />
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Type + Aspect badges (top-left) */}
            <div className="absolute left-3 top-3 z-30 flex items-center gap-1.5 pointer-events-none">
              <div className="flex items-center gap-1 rounded-full bg-black/75 backdrop-blur-md px-2.5 py-0.5 font-mono text-[0.58rem] font-bold tracking-wider text-[var(--accent)] border border-white/10 shadow-sm uppercase">
                {typeIcon}
                <span>{item.mediaType}</span>
              </div>
              <div className="hidden sm:flex items-center rounded-full bg-black/60 backdrop-blur-md px-2 py-0.5 font-mono text-[0.55rem] text-white/60 border border-white/10">
                {formatAspectRatio(detectedRatio)}
              </div>
            </div>

            {/* Thumbnail image */}
            {!showVideo && (
              <img
                src={displayImageSrc}
                alt={item.title}
                title={item.title}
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

            {/* Hover delay indicator */}
            {isHovered && isVideoOrClip && !showVideo && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-black/40 z-30">
                <div
                  className="h-full bg-[var(--accent)] origin-left"
                  style={{
                    animation: `rv-progress ${getHoverDelayMs()}ms linear forwards`,
                  }}
                />
              </div>
            )}

            {/* Fallback icon if thumbnail errors */}
            {imgError && isVideoOrClip && !showVideo && (
              <div className="absolute inset-0 bg-[var(--surface-3)] flex items-center justify-center">
                <Video className="h-8 w-8 text-[var(--accent)]/40" />
              </div>
            )}

            {/* Video preview */}
            {isVideoOrClip && showVideo && (
              <video
                ref={videoRef}
                src={item.mediaUrl}
                autoPlay
                loop
                muted={globalMuted}
                playsInline
                preload="metadata"
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  if (v.duration) setVideoProgress((v.currentTime / v.duration) * 100);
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

            {/* Video progress scrubber */}
            {isVideoOrClip && showVideo && (
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/50 z-30 overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-100 ease-linear shadow-[var(--shadow-glow-sm)]"
                  style={{ width: `${videoProgress}%` }}
                />
              </div>
            )}

            {/* Gradient overlay on hover */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100 z-20 pointer-events-none" />

            {/* Quick action buttons (top-right) */}
            <div
              className="absolute right-3 top-3 z-30 flex items-center gap-1.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
              role="group"
              aria-label="Quick actions"
            >
              {/* Edit JSON Sidecar Tags Button */}
              {onOpenTagEditor && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenTagEditor(item);
                  }}
                  title="Edit tags"
                  aria-label="Edit tags"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/75 backdrop-blur-md text-[var(--accent)] border border-[var(--accent-border)] transition hover:scale-110 hover:bg-[var(--accent)] hover:text-[var(--accent-text)] hover:border-[var(--accent)] shadow-md"
                >
                  <Tag className="h-3.5 w-3.5" />
                </button>
              )}

              {/* Favorite */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(item.id);
                }}
                title={isFavorite ? "Remove from favorites" : "Add to favorites"}
                aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
                aria-pressed={isFavorite}
                className={`flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-md border transition hover:scale-110 shadow-md ${
                  isFavorite
                    ? "bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)]"
                    : "bg-black/75 text-white/80 border-white/15 hover:bg-[var(--accent)] hover:text-[var(--accent-text)] hover:border-[var(--accent)]"
                }`}
              >
                <Star className={`h-3.5 w-3.5 ${isFavorite ? "fill-current" : ""}`} />
              </button>

              {/* Send to Blender 3D */}
              {onSendToBlender && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onSendToBlender(item);
                  }}
                  title="Send to Blender (3D Viewport)"
                  aria-label="Send to Blender"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/75 backdrop-blur-md text-amber-400 border border-amber-500/30 transition hover:scale-110 hover:bg-amber-500 hover:text-black hover:border-amber-400 shadow-md"
                >
                  <BlenderIcon size={14} />
                </button>
              )}

              {/* Copy path */}
              <button
                onClick={handleCopyClick}
                title="Copy relative file path"
                aria-label="Copy file path to clipboard"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/75 backdrop-blur-md text-white/80 border border-white/15 transition hover:scale-110 hover:bg-white hover:text-black shadow-md"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>

              {/* Palette */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onClickPalette();
                }}
                title="Extract color palette"
                aria-label="Extract color palette"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/75 backdrop-blur-md text-white/80 border border-white/15 transition hover:scale-110 hover:bg-[var(--accent)] hover:text-[var(--accent-text)] hover:border-[var(--accent)] shadow-md"
              >
                <Palette className="h-3.5 w-3.5" />
              </button>

              {/* Censor Shield */}
              {censoringEnabled && onClickCensor && (item.mediaType === "image" || item.mediaType === "gif") && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onClickCensor(item);
                  }}
                  title="Censor / Privacy Shield"
                  aria-label="Censor image"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/75 backdrop-blur-md text-cyan-300 border border-cyan-400/30 transition hover:scale-110 hover:bg-cyan-500 hover:text-black shadow-md"
                >
                  <Shield className="h-3.5 w-3.5" />
                </button>
              )}

              {/* Mute toggle */}
              {isVideoOrClip && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleGlobalMute();
                  }}
                  title={globalMuted ? "Unmute preview" : "Mute preview"}
                  aria-label={globalMuted ? "Unmute video preview" : "Mute video preview"}
                  aria-pressed={globalMuted}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/75 backdrop-blur-md text-white/90 border border-white/15 transition hover:scale-110 hover:bg-[var(--accent)] hover:text-[var(--accent-text)] hover:border-[var(--accent)]"
                >
                  {globalMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
              )}

              {/* Expand/Play indicator */}
              <div
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-text)] shadow-md transition hover:scale-110"
              >
                {isVideoOrClip ? (
                  showVideo ? (
                    <Pause className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                  )
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 stroke-[2.5]" />
                )}
              </div>
            </div>

            {/* Bottom overlay: title + breadcrumb + JSON-backed custom tags */}
            <div className="absolute inset-x-0 bottom-0 z-30 flex flex-col gap-1 p-3 opacity-0 transition-opacity duration-300 group-hover:opacity-100 pointer-events-auto">
              <h4 className="text-xs font-bold text-white line-clamp-1 drop-shadow-md" title={item.title}>
                {item.title}
              </h4>

              {/* Clean Folder Breadcrumb Pill */}
              {folderBreadcrumbs.length > 0 && (
                <div className="inline-flex items-center gap-1 self-start max-w-full rounded-md bg-black/65 backdrop-blur-md px-1.5 py-0.5 border border-white/15 text-[0.6rem] font-mono text-white/90 truncate shadow-xs">
                  <Folder className="h-2.5 w-2.5 text-amber-400 shrink-0" />
                  <div className="flex items-center gap-1 truncate">
                    {folderBreadcrumbs.map((crumb, idx) => (
                      <span key={crumb.path} className="flex items-center gap-1 shrink-0">
                        {idx > 0 && <span className="text-white/30">/</span>}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTag(crumb.path);
                          }}
                          title={`Filter by folder: ${crumb.path}`}
                          className="hover:text-[var(--accent)] hover:underline truncate"
                        >
                          {crumb.label}
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Custom Tags */}
              <div className="flex flex-wrap items-center gap-1 mt-0.5" role="list" aria-label="Custom Tags">
                {customTags.length > 0 ? (
                  <>
                    {customTags.slice(0, 2).map((tag) => (
                      <button
                        key={tag}
                        role="listitem"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTag(tag);
                        }}
                        aria-label={`Filter by tag ${tag}`}
                        className={`rounded-md px-1.5 py-0.5 font-mono text-[0.6rem] transition cursor-pointer ${getTagColorClass(tag)}`}
                      >
                        #{tag}
                      </button>
                    ))}
                    {customTags.length > 2 && (
                      <span className="rounded-md bg-black/65 backdrop-blur-md px-1.5 py-0.5 font-mono text-[0.6rem] text-white/50 border border-white/10">
                        +{customTags.length - 2}
                      </span>
                    )}
                  </>
                ) : (
                  folderBreadcrumbs.length === 0 &&
                  onOpenTagEditor && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenTagEditor(item);
                      }}
                      className="flex items-center gap-1 rounded-md bg-[var(--accent-muted)] border border-[var(--accent-border)] px-2 py-0.5 font-mono text-[0.6rem] font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] hover:border-[var(--accent)] transition"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add Tags</span>
                    </button>
                  )
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
