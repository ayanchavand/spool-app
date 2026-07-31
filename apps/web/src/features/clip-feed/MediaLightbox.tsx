import { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  X,
  Star,
  Copy,
  Palette,
  Trash2,
  ExternalLink,
  Film,
  Image as ImageIcon,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";
import { getTagColorClass } from "../../components/ui/TagInput";
import type { FeedMediaItem } from "./types";

interface MediaLightboxProps {
  item: FeedMediaItem;
  itemIndex: number;
  totalItems: number;
  isFavorite: boolean;
  playbackRate: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleFavorite: (id: string) => void;
  onCopyPath: (path: string) => void;
  onOpenPalette: (item: FeedMediaItem) => void;
  onDeleteRequest: (item: FeedMediaItem) => void;
  onSelectTag: (tag: string) => void;
  onSetPlaybackRate: (rate: number) => void;
}

const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2];

export function MediaLightbox({
  item,
  itemIndex,
  totalItems,
  isFavorite,
  playbackRate,
  onClose,
  onPrev,
  onNext,
  onToggleFavorite,
  onCopyPath,
  onOpenPalette,
  onDeleteRequest,
  onSelectTag,
  onSetPlaybackRate,
}: MediaLightboxProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Image zoom/pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0 });
  const panOriginRef = useRef({ x: 0, y: 0 });

  const isVideoOrClip = item.mediaType === "video" || item.mediaType === "clip";
  const isImage = item.mediaType === "image" || item.mediaType === "gif";

  // Sync playback rate to video element
  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  // Lock body scroll
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      document.documentElement.style.overflow = "";
    };
  }, []);

  // Keyboard navigation
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") { resetZoom(); onPrev(); }
      else if (e.key === "ArrowRight") { resetZoom(); onNext(); }
      else if (e.key === "+" || e.key === "=") handleZoomIn();
      else if (e.key === "-") handleZoomOut();
      else if (e.key === "0") resetZoom();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose, onPrev, onNext]);

  // Preload adjacent items
  useEffect(() => {
    // We can't easily access prev/next items here, but the parent preloads via the cache
  }, [item.id]);

  // Reset zoom when item changes
  useEffect(() => {
    resetZoom();
  }, [item.id]);

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoom((z) => Math.min(z + 0.5, 5));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((z) => {
      const next = Math.max(z - 0.5, 1);
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  // Scroll-to-zoom on image
  const handleWheel = useCallback((e: React.WheelEvent) => {
    if (!isImage) return;
    e.preventDefault();
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setZoom((z) => {
      const next = Math.max(1, Math.min(5, z + delta));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, [isImage]);

  // Pan support (mouse drag at zoom > 1)
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (zoom <= 1 || !isImage) return;
    e.preventDefault();
    isPanningRef.current = true;
    panStartRef.current = { x: e.clientX, y: e.clientY };
    panOriginRef.current = pan;
  }, [zoom, isImage, pan]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isPanningRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPan({ x: panOriginRef.current.x + dx, y: panOriginRef.current.y + dy });
  }, []);

  const handleMouseUp = useCallback(() => {
    isPanningRef.current = false;
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/90 backdrop-blur-xl animate-[rv-fade-up_0.2s_ease-out]"
      onClick={onClose}
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-label={`Lightbox: ${item.title}`}
    >
      {/* Prev button */}
      {totalItems > 1 && (
        <button
          onClick={(e) => { e.stopPropagation(); resetZoom(); onPrev(); }}
          title="Previous (←)"
          aria-label="Previous media item"
          className="absolute left-4 top-1/2 -translate-y-1/2 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-black/60 backdrop-blur-md text-white/80 border border-white/15 hover:bg-amber-400 hover:text-black hover:border-amber-400 transition hover:scale-110 shadow-2xl"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
      )}

      {/* Next button */}
      {totalItems > 1 && (
        <button
          onClick={(e) => { e.stopPropagation(); resetZoom(); onNext(); }}
          title="Next (→)"
          aria-label="Next media item"
          className="absolute right-4 top-1/2 -translate-y-1/2 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-black/60 backdrop-blur-md text-white/80 border border-white/15 hover:bg-amber-400 hover:text-black hover:border-amber-400 transition hover:scale-110 shadow-2xl"
        >
          <ChevronRight className="h-6 w-6" />
        </button>
      )}

      {/* Main panel */}
      <div
        ref={containerRef}
        onClick={(e) => e.stopPropagation()}
        className="relative flex flex-col w-full max-w-5xl max-h-[92vh] overflow-hidden rounded-3xl border border-white/15 bg-[#0D0F12] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/10 border border-amber-400/30 text-amber-400 shrink-0">
              {isVideoOrClip ? <Film className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white line-clamp-1">{item.title}</h3>
                {totalItems > 0 && (
                  <span className="shrink-0 rounded-md bg-white/[0.08] px-2 py-0.5 font-mono text-[0.65rem] text-white/60">
                    {itemIndex + 1} of {totalItems}
                  </span>
                )}
              </div>
              <p className="font-mono text-[0.65rem] text-white/40 truncate">{item.mediaPath}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Zoom controls (images only) */}
            {isImage && (
              <div className="flex items-center rounded-lg bg-white/[0.06] border border-white/10 p-0.5 gap-0.5 font-mono text-[0.65rem]">
                <button
                  onClick={handleZoomOut}
                  disabled={zoom <= 1}
                  title="Zoom out (-)"
                  aria-label="Zoom out"
                  className="flex h-7 w-7 items-center justify-center rounded text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-30 transition"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={resetZoom}
                  title="Reset zoom (0)"
                  aria-label="Reset zoom to 100%"
                  className="px-2 py-0.5 rounded text-white/60 hover:text-white hover:bg-white/10 transition"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  onClick={handleZoomIn}
                  disabled={zoom >= 5}
                  title="Zoom in (+)"
                  aria-label="Zoom in"
                  className="flex h-7 w-7 items-center justify-center rounded text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-30 transition"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Favorite */}
            <button
              onClick={() => onToggleFavorite(item.id)}
              title={isFavorite ? "Remove from favorites" : "Add to favorites"}
              aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
              aria-pressed={isFavorite}
              className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                isFavorite
                  ? "bg-amber-400 text-black border-amber-400"
                  : "bg-white/[0.06] text-white/70 border-white/10 hover:bg-amber-400 hover:text-black"
              }`}
            >
              <Star className={`h-4 w-4 ${isFavorite ? "fill-black" : ""}`} />
            </button>

            {/* Close */}
            <button
              onClick={onClose}
              aria-label="Close lightbox"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.15] hover:text-white transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Media viewport */}
        <div
          className="relative flex-1 bg-black flex items-center justify-center min-h-[300px] overflow-hidden"
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          style={{ cursor: zoom > 1 ? (isPanningRef.current ? "grabbing" : "grab") : "default" }}
        >
          {isVideoOrClip ? (
            <video
              ref={videoRef}
              src={item.mediaUrl}
              controls
              autoPlay
              className="max-h-[62vh] w-full object-contain"
              style={{ maxHeight: "62vh" }}
            />
          ) : (
            <img
              src={item.mediaUrl}
              alt={item.title}
              draggable={false}
              className="max-h-[62vh] max-w-full object-contain transition-transform duration-150 select-none"
              style={{
                transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
                cursor: zoom > 1 ? "grab" : "default",
              }}
            />
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col gap-3 border-t border-white/10 bg-[#12151B] px-6 py-4 shrink-0 sm:flex-row sm:items-center sm:justify-between">
          {/* Tags + speed selector */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 font-mono text-[0.65rem] font-semibold uppercase text-amber-300">
              {item.mediaType}
            </span>

            {/* Playback speed (video only) */}
            {isVideoOrClip && (
              <div
                className="flex items-center rounded-md bg-white/[0.06] border border-white/10 p-0.5 font-mono text-[0.65rem]"
                role="group"
                aria-label="Playback speed"
              >
                {PLAYBACK_RATES.map((speed) => (
                  <button
                    key={speed}
                    onClick={() => onSetPlaybackRate(speed)}
                    aria-pressed={playbackRate === speed}
                    title={`${speed}× speed`}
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

            {/* Clickable tags */}
            {item.tags.map((t) => (
              <button
                key={t}
                onClick={() => { onSelectTag(t); onClose(); }}
                aria-label={`Filter by tag ${t}`}
                className={`rv-tag ${getTagColorClass(t)} hover:opacity-80 transition cursor-pointer`}
              >
                #{t}
              </button>
            ))}
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => onCopyPath(item.mediaPath)}
              className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3.5 py-1.5 font-mono text-xs text-white hover:bg-white/[0.1] transition"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Copy Path
            </button>

            <button
              onClick={() => onOpenPalette(item)}
              className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3.5 py-1.5 font-mono text-xs text-amber-300 hover:bg-amber-400/20 hover:border-amber-400 transition"
            >
              <Palette className="h-3.5 w-3.5" aria-hidden="true" />
              Palette
            </button>

            <button
              onClick={() => onDeleteRequest(item)}
              className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-1.5 font-mono text-xs text-rose-300 hover:bg-rose-500/20 hover:border-rose-500 transition"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </button>

            <a
              href={item.mediaUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3.5 py-1.5 font-mono text-xs text-white hover:bg-white/[0.1] transition"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Direct Link
            </a>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
