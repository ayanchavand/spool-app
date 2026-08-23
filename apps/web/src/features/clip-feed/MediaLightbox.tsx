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
  Tag,
  Plus,
  Shield,
} from "lucide-react";
import { getTagColorClass } from "../../components/ui/TagInput";
import type { FeedMediaItem } from "./types";
import { CensorModal } from "../censor/CensorModal";

interface MediaLightboxProps {
  item: FeedMediaItem;
  itemIndex: number;
  totalItems: number;
  isFavorite: boolean;
  playbackRate: number;
  rootPath?: string;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleFavorite: (id: string) => void;
  onCopyPath: (path: string) => void;
  onOpenPalette: (item: FeedMediaItem) => void;
  onDeleteRequest: (item: FeedMediaItem) => void;
  onSelectTag: (tag: string) => void;
  onSetPlaybackRate: (rate: number) => void;
  onOpenTagEditor?: (item: FeedMediaItem) => void;
}

function isCensoredPath(path: string): boolean {
  const ext = path.split('.').pop() || '';
  const stem = path.slice(0, -(ext.length + 1));
  return stem.toLowerCase().endsWith('_censored');
}

function getOriginalCompanionPath(path: string): string {
  if (!isCensoredPath(path)) return path;
  const ext = path.split('.').pop() || '';
  const stem = path.slice(0, -(ext.length + 1));
  const cleanStem = stem.replace(/(_censored)+$/i, '');
  return `${cleanStem}.${ext}`;
}

function getCensoredCompanionPath(path: string): string {
  const ext = path.split('.').pop() || '';
  const stem = path.slice(0, -(ext.length + 1));
  const cleanStem = stem.replace(/(_censored)+$/i, '');
  return `${cleanStem}_censored.${ext}`;
}

const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2];

export function MediaLightbox({
  item,
  itemIndex,
  totalItems,
  isFavorite,
  playbackRate,
  rootPath = "",
  onClose,
  onPrev,
  onNext,
  onToggleFavorite,
  onCopyPath,
  onOpenPalette,
  onDeleteRequest,
  onSelectTag,
  onSetPlaybackRate,
  onOpenTagEditor,
}: MediaLightboxProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isCensorOpen, setIsCensorOpen] = useState(false);
  const [activeMediaPath, setActiveMediaPath] = useState(item.mediaPath);
  const [activeMediaUrl, setActiveMediaUrl] = useState(item.mediaUrl);

  useEffect(() => {
    setActiveMediaPath(item.mediaPath);
    setActiveMediaUrl(item.mediaUrl);
  }, [item.mediaPath, item.mediaUrl]);

  const isCurrentCensored = isCensoredPath(activeMediaPath);
  const originalCompanionPath = getOriginalCompanionPath(activeMediaPath);
  const censoredCompanionPath = getCensoredCompanionPath(activeMediaPath);

  const originalUrl = `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(originalCompanionPath)}`;
  const censoredUrl = `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(censoredCompanionPath)}`;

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
      else if (e.key === "ArrowLeft") {
        resetZoom();
        onPrev();
      } else if (e.key === "ArrowRight") {
        resetZoom();
        onNext();
      } else if (e.key === "+" || e.key === "=") handleZoomIn();
      else if (e.key === "-") handleZoomOut();
      else if (e.key === "0") resetZoom();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose, onPrev, onNext]);

  const resetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleZoomIn = () => setZoom((z) => Math.min(z * 1.35, 5));
  const handleZoomOut = () =>
    setZoom((z) => {
      const next = Math.max(z / 1.35, 1);
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });

  const handleWheel = (e: React.WheelEvent) => {
    if (!isImage) return;
    e.preventDefault();
    if (e.deltaY < 0) handleZoomIn();
    else handleZoomOut();
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!isImage || zoom <= 1) return;
    isPanningRef.current = true;
    panStartRef.current = { x: e.clientX, y: e.clientY };
    panOriginRef.current = { ...pan };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isPanningRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPan({
      x: panOriginRef.current.x + dx,
      y: panOriginRef.current.y + dy,
    });
  };

  const handleMouseUp = () => {
    isPanningRef.current = false;
  };

  return createPortal(
    <div
      ref={containerRef}
      className="fixed inset-0 z-[var(--z-lightbox)] flex flex-col bg-black/95 backdrop-blur-2xl animate-[rv-fade-in_0.2s_ease-out] text-white"
    >
      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[var(--surface-2)] px-6 py-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 font-mono text-[0.7rem] uppercase text-white/70">
            {isVideoOrClip ? <Film className="h-3 w-3 text-amber-400" /> : <ImageIcon className="h-3 w-3 text-emerald-400" />}
            {item.mediaType}
          </span>
          <h3 className="font-semibold text-sm text-white truncate max-w-md" title={item.title}>
            {item.title}
          </h3>
          <span className="font-mono text-xs text-white/40">
            ({itemIndex + 1} of {totalItems})
          </span>
        </div>

        {/* Action icons top right */}
        <div className="flex items-center gap-2">
          {/* Censored vs Original Tabs */}
          <div className="flex items-center rounded-lg bg-white/[0.06] border border-white/10 p-0.5 font-mono text-[0.7rem] mr-1">
            <button
              type="button"
              onClick={() => {
                setActiveMediaPath(originalCompanionPath);
                setActiveMediaUrl(originalUrl);
              }}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer ${
                !isCurrentCensored
                  ? "bg-amber-400 text-black font-bold shadow-sm"
                  : "text-white/60 hover:text-white"
              }`}
            >
              Original
            </button>
            <button
              type="button"
              onClick={() => {
                if (isCurrentCensored) {
                  setActiveMediaPath(censoredCompanionPath);
                  setActiveMediaUrl(censoredUrl);
                } else {
                  setIsCensorOpen(true);
                }
              }}
              className={`px-2.5 py-1 rounded flex items-center gap-1 transition-all cursor-pointer ${
                isCurrentCensored
                  ? "bg-cyan-500 text-white font-bold shadow-sm"
                  : "text-white/60 hover:text-white"
              }`}
            >
              <Shield className="h-3 w-3 text-cyan-200" />
              <span>{isCurrentCensored ? "Censored" : "Censor"}</span>
            </button>
          </div>

          {/* Zoom controls for images */}
          {isImage && (
            <div className="flex items-center gap-1 rounded-lg bg-white/[0.06] p-1 border border-white/10 mr-1">
              <button
                onClick={handleZoomOut}
                disabled={zoom <= 1}
                title="Zoom Out (-)"
                className="p-1 rounded text-white/60 hover:text-white disabled:opacity-30 transition"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="px-1.5 font-mono text-[0.7rem] text-amber-300 font-bold min-w-[3rem] text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                onClick={handleZoomIn}
                disabled={zoom >= 5}
                title="Zoom In (+)"
                className="p-1 rounded text-white/60 hover:text-white disabled:opacity-30 transition"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              {zoom > 1 && (
                <button
                  onClick={resetZoom}
                  title="Reset Zoom (0)"
                  className="p-1 rounded text-amber-400 hover:text-white transition"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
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

      {/* Main Container with Prev/Next Navigation */}
      <div className="relative flex-1 flex items-center justify-center min-h-0">
        {/* Prev Button */}
        <button
          onClick={() => {
            resetZoom();
            onPrev();
          }}
          aria-label="Previous item"
          className="absolute left-4 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-black/60 border border-white/15 text-white/80 backdrop-blur-md transition hover:scale-110 hover:bg-amber-400 hover:text-black hover:border-amber-400 shadow-xl"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>

        {/* Next Button */}
        <button
          onClick={() => {
            resetZoom();
            onNext();
          }}
          aria-label="Next item"
          className="absolute right-4 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-black/60 border border-white/15 text-white/80 backdrop-blur-md transition hover:scale-110 hover:bg-amber-400 hover:text-black hover:border-amber-400 shadow-xl"
        >
          <ChevronRight className="h-6 w-6" />
        </button>

        {/* Media Viewport */}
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
              key={activeMediaUrl}
              src={activeMediaUrl}
              controls
              autoPlay
              className="max-h-[62vh] w-full object-contain"
              style={{ maxHeight: "62vh" }}
            />
          ) : (
            <img
              key={activeMediaUrl}
              src={activeMediaUrl}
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
      </div>

      {/* Footer */}
      <div className="flex flex-col gap-3 border-t border-white/10 bg-[var(--surface-2)] px-6 py-4 shrink-0 sm:flex-row sm:items-center sm:justify-between">
        {/* Tags & Playback Rate */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 font-mono text-[0.65rem] font-semibold uppercase text-amber-300">
            {item.mediaType}
          </span>

          {/* Playback speed selector */}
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

          {/* Clickable JSON Sidecar Tags */}
          {item.tags.map((t) => (
            <button
              key={t}
              onClick={() => {
                onSelectTag(t);
                onClose();
              }}
              aria-label={`Filter by tag ${t}`}
              className={`rv-tag ${getTagColorClass(t)} hover:opacity-80 transition cursor-pointer`}
            >
              #{t}
            </button>
          ))}

          {/* Edit Sidecar JSON Tags Button */}
          {onOpenTagEditor && (
            <button
              onClick={() => onOpenTagEditor(item)}
              title="Edit sidecar JSON tags"
              className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 font-mono text-[0.7rem] font-bold text-amber-300 hover:bg-amber-400 hover:text-black transition"
            >
              {item.tags.length === 0 ? (
                <>
                  <Plus className="h-3 w-3" />
                  <span>Add Sidecar Tags</span>
                </>
              ) : (
                <>
                  <Tag className="h-3 w-3" />
                  <span>Edit Tags</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsCensorOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-1.5 font-mono text-xs text-cyan-300 hover:bg-cyan-500/20 hover:border-cyan-400 transition"
            title="Open NSFW Censor Studio"
          >
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            Censor
          </button>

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

      {/* Censor Studio Modal */}
      {isCensorOpen && (
        <CensorModal
          isOpen={isCensorOpen}
          onClose={() => setIsCensorOpen(false)}
          rootPath={rootPath}
          mediaRelativePath={item.mediaPath}
          mediaUrl={item.mediaUrl}
        />
      )}
    </div>,
    document.body
  );
}
