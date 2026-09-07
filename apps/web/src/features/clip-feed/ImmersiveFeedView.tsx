import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  Star,
  Tag,
  Palette,
  Share2,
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
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [showControls, setShowControls] = useState(true);
  const controlsFadeRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelLockRef = useRef(false);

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

  const togglePlayPause = useCallback(() => {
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
  }, [isPlaying]);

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
      className="relative w-full h-[calc(100vh-160px)] min-h-[560px] select-none overflow-hidden rounded-2xl bg-black border border-white/[0.08]"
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
          ) : (
            <img
              src={currentItem.mediaUrl}
              alt={currentItem.title}
              className="w-full h-full object-contain"
            />
          )}
        </div>

        {/* Subtle gradient vignette */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/40 pointer-events-none z-10" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/30 via-transparent to-black/50 pointer-events-none z-10" />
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
            <div className="relative flex items-center justify-center w-24 h-24 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-white shadow-2xl">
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

      {/* ── Top bar (fades on inactivity) ── */}
      <motion.div
        animate={{ opacity: showControls ? 1 : 0 }}
        transition={{ duration: 0.25 }}
        className={`absolute top-0 inset-x-0 z-20 flex items-center justify-between p-5 ${showControls ? "pointer-events-auto" : "pointer-events-none"}`}
      >
        {/* Item counter badge */}
        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/50 backdrop-blur-xl border border-white/15 shadow-lg">
          <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse" aria-hidden="true" />
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
            {currentItem.mediaType}
          </span>
          <span className="font-mono text-[9px] text-white/50 border-l border-white/20 pl-2">
            {activeIndex + 1} / {total}
          </span>
        </div>

        {/* Keyboard hint */}
        <div className="flex items-center gap-1 text-[10px] font-mono text-white/40 bg-black/40 backdrop-blur-xl px-3 py-1.5 rounded-full border border-white/10">
          <span>↑↓ or scroll</span>
          <span className="mx-1 text-white/20">·</span>
          <span>Space pause</span>
          <span className="mx-1 text-white/20">·</span>
          <span className="text-rose-400/80">Del delete</span>
        </div>
      </motion.div>

      {/* ── Left navigation ── */}
      <motion.button
        whileHover={{ scale: 1.12 }}
        whileTap={{ scale: 0.92 }}
        onClick={(e) => { e.stopPropagation(); handlePrev(); }}
        title="Previous (↑ / k)"
        aria-label="Previous item"
        animate={{ opacity: showControls ? 1 : 0 }}
        transition={{ duration: 0.25 }}
        className={`absolute left-4 top-1/2 -translate-y-1/2 z-20 flex h-12 w-12 items-center justify-center rounded-full bg-black/50 border border-white/20 text-white backdrop-blur-xl hover:bg-[var(--accent)] hover:text-[var(--accent-text)] hover:border-[var(--accent)] shadow-2xl cursor-pointer ${showControls ? "pointer-events-auto" : "pointer-events-none"}`}
      >
        <ChevronLeft className="w-5 h-5" />
      </motion.button>

      {/* ── Right navigation ── */}
      <motion.button
        whileHover={{ scale: 1.12 }}
        whileTap={{ scale: 0.92 }}
        onClick={(e) => { e.stopPropagation(); handleNext(); }}
        title="Next (↓ / j)"
        aria-label="Next item"
        animate={{ opacity: showControls ? 1 : 0 }}
        transition={{ duration: 0.25 }}
        className={`absolute right-4 top-1/2 -translate-y-1/2 z-20 flex h-12 w-12 items-center justify-center rounded-full bg-black/50 border border-white/20 text-white backdrop-blur-xl hover:bg-[var(--accent)] hover:text-[var(--accent-text)] hover:border-[var(--accent)] shadow-2xl cursor-pointer ${showControls ? "pointer-events-auto" : "pointer-events-none"}`}
      >
        <ChevronRight className="w-5 h-5" />
      </motion.button>

      {/* ── Bottom overlay: info + actions ── */}
      <div className="absolute bottom-0 inset-x-0 z-20 flex justify-between items-end gap-4 p-6 pt-20">

        {/* Left info panel */}
        <div className="flex-1 flex flex-col items-start gap-2 text-white max-w-[70%]">
          <p className="font-bold text-sm text-white leading-snug line-clamp-2 drop-shadow-lg">
            {currentItem.title}
          </p>
          <p className="font-mono text-[10px] text-white/40 truncate w-full">
            {currentItem.mediaPath}
          </p>

          {/* Folder breadcrumbs & custom tags */}
          {(() => {
            const { folderBreadcrumbs, customTags } = splitFolderAndCustomTags(
              currentItem.mediaPath,
              currentItem.tags
            );
            return (
              <div className="flex items-center gap-1.5 flex-wrap max-h-16 overflow-y-auto">
                {folderBreadcrumbs.length > 0 && (
                  <div className="inline-flex items-center gap-1 rounded-md bg-black/60 border border-white/20 px-2 py-0.5 text-[10px] font-mono text-white/90 shadow-sm">
                    <Folder className="h-2.5 w-2.5 text-[var(--accent)] shrink-0" />
                    <div className="flex items-center gap-1">
                      {folderBreadcrumbs.map((crumb, idx) => (
                        <span key={crumb.path} className="flex items-center gap-1">
                          {idx > 0 && <span className="text-white/30">/</span>}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTag(crumb.path);
                            }}
                            title={`Filter by folder: ${crumb.path}`}
                            className="hover:text-[var(--accent)] hover:underline cursor-pointer"
                          >
                            {crumb.label}
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {customTags.map((tag, i) => (
                  <button
                    key={i}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectTag(tag);
                    }}
                    aria-label={`Filter by tag ${tag}`}
                    className={`rv-tag ${getTagColorClass(tag)} text-[10px] px-2 py-0.5 cursor-pointer hover:scale-105 transition`}
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            );
          })()}

          {/* Video progress bar */}
          {isVideoOrClip && (
            <div
              className="w-full max-w-xs h-1 rounded-full bg-white/20 mt-1 overflow-hidden"
              role="progressbar"
              aria-valuenow={Math.round(videoProgress)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Video progress"
            >
              <div
                className="h-full bg-[var(--accent)] transition-all duration-200 ease-linear rounded-full shadow-[var(--shadow-glow-sm)]"
                style={{ width: `${videoProgress}%` }}
              />
            </div>
          )}
        </div>

        {/* Right action column */}
        <div className="flex flex-col items-center gap-4 shrink-0">
          {/* Favorite */}
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={(e) => { e.stopPropagation(); onToggleFavorite(currentItem.id); }}
            aria-label={isFav ? "Remove from favorites" : "Add to favorites"}
            aria-pressed={isFav}
            className="flex flex-col items-center gap-1.5 cursor-pointer"
          >
            <div className={`flex items-center justify-center w-12 h-12 rounded-full backdrop-blur-xl border transition-all duration-200 shadow-2xl ${
              isFav ? "bg-red-500 text-white border-red-400 shadow-red-500/30" : "bg-black/50 border-white/20 text-white hover:bg-red-500/20 hover:border-red-400"
            }`}>
              <Heart className={`w-5 h-5 ${isFav ? "fill-white" : ""}`} />
            </div>
            <span className="font-mono text-[9px] text-white/60">{isFav ? "Saved" : "Save"}</span>
          </motion.button>

          {/* Tag editor */}
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={(e) => { e.stopPropagation(); onOpenTagEditor(currentItem); }}
            aria-label={`Edit tags (${currentItem.tags.length} tags)`}
            className="flex flex-col items-center gap-1.5 cursor-pointer"
          >
            <div className="flex items-center justify-center w-12 h-12 rounded-full backdrop-blur-xl border border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)] transition-all duration-200 shadow-2xl">
              <Tag className="w-5 h-5" />
            </div>
            <span className="font-mono text-[9px] text-[var(--accent)]/80">{currentItem.tags.length} tags</span>
          </motion.button>

          {/* Mute (video only) */}
          {isVideoOrClip && (
            <motion.button
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              onClick={(e) => { e.stopPropagation(); onToggleGlobalMute(); }}
              aria-label={globalMuted ? "Unmute" : "Mute"}
              aria-pressed={globalMuted}
              className="flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <div className="flex items-center justify-center w-12 h-12 rounded-full backdrop-blur-xl border border-white/20 bg-black/50 text-white transition-all duration-200 shadow-2xl">
                {globalMuted ? <VolumeX className="w-5 h-5 text-rose-400" /> : <Volume2 className="w-5 h-5 text-emerald-400" />}
              </div>
              <span className="font-mono text-[9px] text-white/50">{globalMuted ? "Muted" : "Audio"}</span>
            </motion.button>
          )}

          {/* Palette */}
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={(e) => { e.stopPropagation(); onOpenPalette(currentItem); }}
            aria-label="Extract color palette"
            className="flex flex-col items-center gap-1.5 cursor-pointer"
          >
            <div className="flex items-center justify-center w-12 h-12 rounded-full backdrop-blur-xl border border-white/20 bg-black/50 text-white hover:text-[var(--accent)] transition-all duration-200 shadow-2xl">
              <Palette className="w-5 h-5" />
            </div>
            <span className="font-mono text-[9px] text-white/50">Colors</span>
          </motion.button>

          {/* Expand to lightbox */}
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={(e) => { e.stopPropagation(); onOpenLightbox(currentItem); }}
            aria-label="Expand to full lightbox"
            className="flex flex-col items-center gap-1.5 cursor-pointer"
          >
            <div className="flex items-center justify-center w-12 h-12 rounded-full backdrop-blur-xl border border-white/20 bg-black/50 text-white transition-all duration-200 shadow-2xl">
              <Maximize2 className="w-5 h-5" />
            </div>
            <span className="font-mono text-[9px] text-white/50">Expand</span>
          </motion.button>

          {/* Copy path */}
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={(e) => { e.stopPropagation(); onCopyPath(currentItem.mediaPath); }}
            aria-label="Copy file path"
            className="flex flex-col items-center gap-1.5 cursor-pointer"
          >
            <div className="flex items-center justify-center w-12 h-12 rounded-full backdrop-blur-xl border border-white/20 bg-black/50 text-white transition-all duration-200 shadow-2xl">
              <Share2 className="w-5 h-5" />
            </div>
            <span className="font-mono text-[9px] text-white/50">Copy</span>
          </motion.button>

          {/* Delete media */}
          {onDeleteRequest && (
            <motion.button
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              onClick={(e) => { e.stopPropagation(); onDeleteRequest(currentItem); }}
              aria-label="Delete media (Del key)"
              title="Delete media (Del / Backspace key)"
              className="flex flex-col items-center gap-1.5 cursor-pointer"
            >
              <div className="flex items-center justify-center w-12 h-12 rounded-full backdrop-blur-xl border border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/30 hover:border-rose-400 transition-all duration-200 shadow-2xl">
                <Trash2 className="w-5 h-5" />
              </div>
              <span className="font-mono text-[9px] text-rose-300/60">Delete</span>
            </motion.button>
          )}
        </div>
      </div>

      {/* ── Video progress bar (bottom edge) ── */}
      {isVideoOrClip && (
        <div className="absolute bottom-0 inset-x-0 h-1 bg-white/10 z-30">
          <div
            className="h-full bg-[var(--accent)] transition-all duration-200 ease-linear"
            style={{ width: `${videoProgress}%` }}
          />
        </div>
      )}
    </div>
  );
}

