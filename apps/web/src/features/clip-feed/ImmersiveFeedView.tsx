import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  ChevronUp,
  ChevronDown,
  Tag,
  Palette,
  Copy,
  MoreHorizontal,
  Heart,
  Maximize2,
  Film,
  Image as ImageIcon,
  Trash2,
  Folder,
} from "lucide-react";
import { getTagColorClass } from "../../components/ui/TagInput";
import type { FeedMediaItem } from "./types";
import { splitFolderAndCustomTags } from "./utils";
import { motionPhysics } from "../../lib/motionTokens";
import { PausableGif } from "../../components/media/PausableGif";

const railButton =
  "flex h-9 w-9 items-center justify-center rounded-full text-white/85 hover:bg-white/15 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]";

interface ImmersiveFeedViewProps {
  items: FeedMediaItem[];
  favorites: Set<string>;
  globalMuted: boolean;
  onToggleFavorite: (id: string) => void;
  onToggleGlobalMute: () => void;
  onOpenTagEditor: (item: FeedMediaItem) => void;
  onOpenPalette: (item: FeedMediaItem) => void;
  onOpenLightbox: (item: FeedMediaItem) => void;
  onCopyPath: (path: string) => void;
  onSelectTag: (tag: string) => void;
  onDeleteRequest?: (item: FeedMediaItem) => void;
}

export function ImmersiveFeedView({
  items,
  favorites,
  globalMuted,
  onToggleFavorite,
  onToggleGlobalMute,
  onOpenTagEditor,
  onOpenPalette,
  onOpenLightbox,
  onCopyPath,
  onSelectTag,
  onDeleteRequest,
}: ImmersiveFeedViewProps) {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [showPlaySplash, setShowPlaySplash] = useState(false);
  const [gifPaused, setGifPaused] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [showControls, setShowControls] = useState(true);
  const controlsFadeRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelLockRef = useRef(false);
  const [showMore, setShowMore] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  // Keep controls on screen while the ⋯ menu is open.
  const controlsVisible = showControls || showMore;

  // Close the ⋯ menu on outside click, Escape, or when moving to another item.
  useEffect(() => {
    if (!showMore) return;
    const handleClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) setShowMore(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowMore(false);
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [showMore]);

  useEffect(() => {
    setShowMore(false);
    setGifPaused(false);
  }, [activeIndex]);

  const total = items.length;
  const currentItem = items[activeIndex];

  const paginate = useCallback(
    (delta: number) => {
      setActiveIndex((prevIndex) => {
        let nextIndex = prevIndex + delta;
        if (nextIndex < 0) nextIndex = total - 1;
        if (nextIndex >= total) nextIndex = 0;
        return nextIndex;
      });
      setVideoProgress(0);
    },
    [total]
  );

  const handleNext = useCallback(() => paginate(1), [paginate]);
  const handlePrev = useCallback(() => paginate(-1), [paginate]);

  const isGif = currentItem?.mediaType === "gif";

  const togglePlayPause = useCallback(() => {
    // GIFs freeze in place; no splash over the frame.
    if (isGif) {
      setGifPaused((prev) => !prev);
      return;
    }
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
    setShowPlaySplash(true);
    setTimeout(() => setShowPlaySplash(false), 700);
  }, [isPlaying, isGif]);

  // Keep activeIndex within bounds if items are removed/deleted
  useEffect(() => {
    if (activeIndex >= items.length && items.length > 0) {
      setActiveIndex(items.length - 1);
    }
  }, [items.length, activeIndex]);

  // Auto-play on item change
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  }, [activeIndex]);

  // Keyboard navigation & shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      if (e.key === "ArrowDown" || e.key === "j") { e.preventDefault(); handleNext(); }
      else if (e.key === "ArrowUp" || e.key === "k") { e.preventDefault(); handlePrev(); }
      else if (e.key === " ") { e.preventDefault(); togglePlayPause(); }
      else if (e.key === "m") { e.preventDefault(); onToggleGlobalMute(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && currentItem && onDeleteRequest) {
        e.preventDefault();
        onDeleteRequest(currentItem);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleNext, handlePrev, togglePlayPause, onToggleGlobalMute, currentItem, onDeleteRequest]);

  // Scroll to navigate
  const handleWheel = (e: React.WheelEvent) => {
    if (wheelLockRef.current) return;
    if (Math.abs(e.deltaY) > 30) {
      wheelLockRef.current = true;
      if (e.deltaY > 0) handleNext(); else handlePrev();
      setTimeout(() => { wheelLockRef.current = false; }, 500);
    }
  };

  // Touch swipe to navigate
  const touchStartY = useRef(0);
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = e.touches[0]!.clientY;
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    const dy = touchStartY.current - e.changedTouches[0]!.clientY;
    if (Math.abs(dy) > 50) {
      if (dy > 0) handleNext(); else handlePrev();
    }
  };

  // Fade controls after inactivity
  const resetControlsFade = useCallback(() => {
    setShowControls(true);
    if (controlsFadeRef.current) clearTimeout(controlsFadeRef.current);
    controlsFadeRef.current = setTimeout(() => setShowControls(false), 3500);
  }, []);

  useEffect(() => {
    resetControlsFade();
    return () => { if (controlsFadeRef.current) clearTimeout(controlsFadeRef.current); };
  }, [activeIndex, resetControlsFade]);

  if (!currentItem) return null;

  const isVideoOrClip = currentItem.mediaType === "video" || currentItem.mediaType === "clip";
  const isFav = favorites.has(currentItem.id) || favorites.has(currentItem.mediaPath);

  return (
    <div
      className="rv-on-dark relative w-full h-[calc(100vh-160px)] min-h-[560px] select-none overflow-hidden rounded-2xl bg-black border border-white/[0.08]"
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onMouseMove={resetControlsFade}
      onClick={resetControlsFade}
      role="region"
      aria-label={`Immersive media viewer — ${currentItem.title}`}
    >
      {/* ── Ambient Backlight Bloom ── */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none opacity-40">
        <img
          key={`ambient-${currentItem.id}`}
          src={currentItem.thumbnailUrl || currentItem.mediaUrl}
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover filter blur-3xl scale-125 transform"
        />
      </div>

      {/* ── Full-bleed media container (instant transition, no scrolling animation) ── */}
      <div className="absolute inset-0 z-0 flex items-center justify-center">
        <div
          key={currentItem.id}
          className="absolute inset-0 flex items-center justify-center"
        >
          {isVideoOrClip ? (
            <video
              ref={videoRef}
              src={currentItem.mediaUrl}
              muted={globalMuted}
              autoPlay
              loop
              playsInline
              preload="metadata"
              className="w-full h-full object-contain"
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (v.duration) setVideoProgress((v.currentTime / v.duration) * 100);
              }}
              onLoadedMetadata={(e) => {
                setVideoDuration(e.currentTarget.duration);
              }}
              onClick={(e) => { e.stopPropagation(); togglePlayPause(); }}
            />
          ) : isGif ? (
            <PausableGif
              src={currentItem.mediaUrl}
              alt={currentItem.title}
              paused={gifPaused}
              className="w-full h-full object-contain"
              frozenClassName="absolute inset-0 w-full h-full object-contain"
              onClick={(e) => { e.stopPropagation(); togglePlayPause(); }}
            />
          ) : (
            <img
              src={currentItem.mediaUrl}
              alt={currentItem.title}
              className="w-full h-full object-contain"
            />
          )}
        </div>
      </div>

      {/* ── Play/Pause splash with ripple shockwave ── */}
      <AnimatePresence>
        {showPlaySplash && (
          <motion.div
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.25 }}
            transition={motionPhysics.snappy}
            className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none"
          >
            <div className="rv-on-dark relative flex items-center justify-center w-24 h-24 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-white shadow-2xl">
              <motion.div
                initial={{ scale: 0.8, opacity: 0.8 }}
                animate={{ scale: 1.8, opacity: 0 }}
                transition={{ duration: 0.6, ease: "easeOut" }}
                className="absolute inset-0 rounded-full border border-white/40"
              />
              {isPlaying
                ? <Play size={40} className="ml-2 fill-white text-white" />
                : <Pause size={40} className="fill-white text-white" />
              }
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Bottom scrim so the caption and rail stay legible on bright media ── */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-48 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

      {/* ── Top-right: position + up/down navigation (matches ↑↓ / scroll) ── */}
      <motion.div
        animate={{ opacity: controlsVisible ? 1 : 0 }}
        transition={{ duration: 0.25 }}
        className={`rv-on-dark absolute top-4 right-4 z-20 flex items-center gap-0.5 rounded-full bg-black/55 p-1 backdrop-blur-xl border border-white/10 ${
          controlsVisible ? "pointer-events-auto" : "pointer-events-none"
        }`}
      >
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); handlePrev(); }}
          title="Previous (↑ / K / scroll up)"
          aria-label="Previous item"
          className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <ChevronUp className="h-4 w-4" />
        </button>
        <span className="px-1.5 font-mono text-[11px] tabular-nums text-white/80" aria-live="polite">
          {activeIndex + 1} / {total}
        </span>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); handleNext(); }}
          title="Next (↓ / J / scroll down)"
          aria-label="Next item"
          className="flex h-8 w-8 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </motion.div>

      {/* ── Bottom overlay: caption on the left, compact action rail on the right ── */}
      <div className="absolute bottom-0 inset-x-0 z-20 flex items-end justify-between gap-4 p-5 pb-6">
        {/* Caption */}
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 text-white">
          <p
            className="max-w-full text-sm font-semibold leading-snug text-white line-clamp-2 drop-shadow-lg"
            title={currentItem.mediaPath}
          >
            {currentItem.title}
          </p>

          {(() => {
            const { folderBreadcrumbs, customTags } = splitFolderAndCustomTags(
              currentItem.mediaPath,
              currentItem.tags
            );
            return (
              <div className="flex max-h-14 flex-wrap items-center gap-x-2 gap-y-1 overflow-y-auto text-xs text-white/70">
                <span className="inline-flex items-center gap-1 capitalize">
                  {isVideoOrClip ? <Film className="h-3 w-3" aria-hidden="true" /> : <ImageIcon className="h-3 w-3" aria-hidden="true" />}
                  {currentItem.mediaType}
                </span>
                {folderBreadcrumbs.length > 0 && (
                  <>
                    <span aria-hidden="true" className="text-white/30">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Folder className="h-3 w-3 text-white/50" aria-hidden="true" />
                      {folderBreadcrumbs.map((crumb, idx) => (
                        <span key={crumb.path} className="flex items-center gap-1">
                          {idx > 0 && <span className="text-white/30">/</span>}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTag(crumb.path);
                            }}
                            title={`Show only ${crumb.path}`}
                            className="hover:text-white hover:underline underline-offset-2 cursor-pointer"
                          >
                            {crumb.label}
                          </button>
                        </span>
                      ))}
                    </span>
                  </>
                )}
                {customTags.map((tag, i) => (
                  <button
                    key={i}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectTag(tag);
                    }}
                    aria-label={`Filter by tag ${tag}`}
                    className={`rv-tag ${getTagColorClass(tag)} text-[10px] px-2 py-0.5 cursor-pointer`}
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            );
          })()}
        </div>

        {/* Action rail: 36px icon buttons, no labels, fades with the other controls */}
        <motion.div
          animate={{ opacity: controlsVisible ? 1 : 0 }}
          transition={{ duration: 0.25 }}
          className={`rv-on-dark flex shrink-0 flex-col items-center gap-1 rounded-full bg-black/55 p-1 backdrop-blur-xl border border-white/10 ${
            controlsVisible ? "pointer-events-auto" : "pointer-events-none"
          }`}
        >
          {/* Favorite */}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onToggleFavorite(currentItem.id); }}
            aria-label={isFav ? "Remove from favorites" : "Add to favorites"}
            aria-pressed={isFav}
            title={isFav ? "Saved to favorites" : "Save to favorites"}
            className={railButton}
          >
            <Heart className={`h-[18px] w-[18px] ${isFav ? "fill-rose-500 text-rose-500" : ""}`} />
          </button>

          {/* Tags (count shown as a small badge) */}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onOpenTagEditor(currentItem); }}
            aria-label={`Edit tags (${currentItem.tags.length})`}
            title="Edit tags"
            className={`${railButton} relative`}
          >
            <Tag className="h-[18px] w-[18px]" />
            {currentItem.tags.length > 0 && (
              <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-[var(--accent)] px-1 font-mono text-[9px] font-bold leading-4 text-[var(--accent-text)]">
                {currentItem.tags.length}
              </span>
            )}
          </button>

          {/* Mute (video only) */}
          {isVideoOrClip && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onToggleGlobalMute(); }}
              aria-label={globalMuted ? "Unmute (M)" : "Mute (M)"}
              aria-pressed={globalMuted}
              title={globalMuted ? "Unmute (M)" : "Mute (M)"}
              className={railButton}
            >
              {globalMuted ? <VolumeX className="h-[18px] w-[18px]" /> : <Volume2 className="h-[18px] w-[18px]" />}
            </button>
          )}

          {/* Expand */}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onOpenLightbox(currentItem); }}
            aria-label="Open in lightbox"
            title="Open in lightbox"
            className={railButton}
          >
            <Maximize2 className="h-[18px] w-[18px]" />
          </button>

          {/* More: colors, copy path, delete */}
          <div className="relative" ref={moreMenuRef}>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setShowMore((prev) => !prev); }}
              aria-label="More actions"
              aria-haspopup="menu"
              aria-expanded={showMore}
              title="More actions"
              className={`${railButton} ${showMore ? "bg-white/20 text-white" : ""}`}
            >
              <MoreHorizontal className="h-[18px] w-[18px]" />
            </button>

            {showMore && (
              <div
                role="menu"
                aria-label="More actions"
                onClick={(e) => e.stopPropagation()}
                className="rv-on-dark absolute bottom-0 right-full mr-2 flex w-52 flex-col gap-0.5 rounded-xl border border-white/10 bg-[rgba(14,15,22,0.96)] p-1.5 shadow-2xl backdrop-blur-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setShowMore(false); onOpenPalette(currentItem); }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-white/90 hover:bg-white/10 cursor-pointer"
                >
                  <Palette className="h-4 w-4 text-white/60" />
                  <span className="flex-1">Color palette</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setShowMore(false); onCopyPath(currentItem.mediaPath); }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-white/90 hover:bg-white/10 cursor-pointer"
                >
                  <Copy className="h-4 w-4 text-white/60" />
                  <span className="flex-1">Copy file path</span>
                </button>
                {onDeleteRequest && (
                  <>
                    <div className="my-1 h-px bg-white/10" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { setShowMore(false); onDeleteRequest(currentItem); }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span className="flex-1">Delete</span>
                      <kbd className="font-mono text-[11px] text-rose-300/60">Del</kbd>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </motion.div>
      </div>

      {/* ── Video progress (single bar on the bottom edge) ── */}
      {isVideoOrClip && (
        <div
          className="absolute bottom-0 inset-x-0 z-30 h-1 bg-white/10"
          role="progressbar"
          aria-valuenow={Math.round(videoProgress)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Video progress"
        >
          <div
            className="h-full bg-[var(--accent)] transition-all duration-200 ease-linear"
            style={{ width: `${videoProgress}%` }}
          />
        </div>
      )}
    </div>
  );
}
