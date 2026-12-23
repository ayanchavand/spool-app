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
  FlipHorizontal,
  FlipVertical,
  Contrast,
  SunMedium,
  Grid,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Folder,
  Pencil,
  ScanLine,
  Pause,
  Play,
  Loader2,
} from "lucide-react";
import { getTagColorClass } from "../../components/ui/TagInput";
import type { FeedMediaItem } from "./types";
import { splitFolderAndCustomTags } from "./utils";
import { GestureGridOverlay } from "../gesture-drawing/GestureGridOverlay";
import type { GridOverlayType } from "../gesture-drawing/types";
import { convertGifToMp4, fetchBoards, fetchBoard, saveBoard } from "../../lib/api";
import { PausableGif } from "../../components/media/PausableGif";
import { useToast } from "../../components/ui/ToastProvider";
import type { CanvasBoard, CanvasNode } from "@reference-vault/shared";
import { HudTooltip } from "../../components/ui/HudTooltip";
import { BlenderIcon } from "../../components/ui/BlenderIcon";
import { useSendToBlender } from "../../lib/useSendToBlender";
import { useFeature } from "../../lib/featuresContext";
import { useVaultNavigate } from "../../lib/router";
import { DrawingCanvas, type DrawingCanvasRef, type DrawingStroke } from "./DrawingCanvas";
import { DrawingToolbar } from "../../components/drawing/DrawingToolbar";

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
  const { sendItem: sendToBlenderWorkspace } = useSendToBlender();
  const navigate = useVaultNavigate();
  const { showToast } = useToast();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activeMediaPath = item.mediaPath;
  /** Per-item key for sketches. */
  const drawingKey = item.mediaPath || item.id;
  const activeMediaUrl = item.mediaUrl;
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Artist inspection states (matching gesture practice HUD)
  const [isFlippedH, setIsFlippedH] = useState(false);
  const [isFlippedV, setIsFlippedV] = useState(false);
  const [isGrayscale, setIsGrayscale] = useState(false);
  const [isHighContrast, setIsHighContrast] = useState(false);
  const [isInverted, setIsInverted] = useState(false);
  const [gridOverlay, setGridOverlay] = useState<GridOverlayType>("none");

  // Image zoom/pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0 });
  const panOriginRef = useRef({ x: 0, y: 0 });

  // Floating HUD auto-hide on mouse idle
  const [isHudVisible, setIsHudVisible] = useState(true);
  const hideTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Artist Breakdown Drawing Overlay State
  const [isDrawMode, setIsDrawMode] = useState(false);
  const [drawTool, setDrawTool] = useState<"pen" | "eraser">("pen");
  const [drawColor, setDrawColor] = useState<string>("#ef4444");
  const [drawSize, setDrawSize] = useState<number>(4);
  const [isSketchVisible, setIsSketchVisible] = useState(true);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const drawingCanvasRef = useRef<DrawingCanvasRef | null>(null);
  const drawingsMap = useRef<Map<string, DrawingStroke[]>>(new Map());

  const isVideoOrClip = item.mediaType === "video" || item.mediaType === "clip";
  const isImage = item.mediaType === "image" || item.mediaType === "gif";
  const isGif = item.mediaType === "gif";

  // GIF playback: pause freezes the current frame; Analyze converts to MP4 first.
  const [gifPaused, setGifPaused] = useState(false);
  const [gifAnalyzeOpen, setGifAnalyzeOpen] = useState(false);
  const [gifFps, setGifFps] = useState("");
  const [gifConverting, setGifConverting] = useState(false);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setGifPaused(false);
    setGifAnalyzeOpen(false);
  }, [item.mediaPath, item.mediaUrl]);

  const analyzeGif = async () => {
    if (gifConverting) return;
    const fps = parseFloat(gifFps);
    setGifConverting(true);
    try {
      const res = await convertGifToMp4({
        rootPath,
        mediaPath: item.mediaPath,
        fps: Number.isFinite(fps) && fps > 0 ? fps : undefined,
      });
      onClose();
      navigate({ view: "ANALYZE_VIDEO", mediaPath: res.mediaPath, backView: "CLIP_FEED", framerate: res.fps });
    } catch (err) {
      showToast({ type: "error", title: "Could not convert the GIF", message: (err as Error).message });
    } finally {
      setGifConverting(false);
    }
  };

  const { folderBreadcrumbs, customTags } = splitFolderAndCustomTags(item.mediaPath, item.tags);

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

  // Auto-hide HUD on idle (paused when draw mode is active)
  useEffect(() => {
    const showAndResetHud = () => {
      setIsHudVisible(true);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (!isDrawMode) {
        hideTimerRef.current = setTimeout(() => {
          setIsHudVisible(false);
        }, 4000);
      }
    };

    window.addEventListener("mousemove", showAndResetHud);
    window.addEventListener("pointerdown", showAndResetHud);
    window.addEventListener("pointermove", showAndResetHud);
    return () => {
      window.removeEventListener("mousemove", showAndResetHud);
      window.removeEventListener("pointerdown", showAndResetHud);
      window.removeEventListener("pointermove", showAndResetHud);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [isDrawMode]);

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleZoomIn = useCallback(() => setZoom((z) => Math.min(z * 1.35, 5)), []);
  const handleZoomOut = useCallback(
    () =>
      setZoom((z) => {
        const next = Math.max(z / 1.35, 1);
        if (next === 1) setPan({ x: 0, y: 0 });
        return next;
      }),
    []
  );

  // Quick Drop Reference to Active Moodboard Canvas
  const handleAddToCanvas = useCallback(async () => {
    if (!rootPath) return;
    try {
      const boardsRes = await fetchBoards(rootPath);
      const bList = boardsRes.boards || [];
      if (bList.length === 0) return;

      const firstBoard = bList[0];
      if (!firstBoard) return;
      const boardRes = await fetchBoard(rootPath, firstBoard.id);
      const b = boardRes.board;

      const maxZ = Math.max(0, ...(b.nodes.map((n) => n.zIndex) || [0])) + 1;
      const newNode: CanvasNode = {
        id: `node-${Date.now()}`,
        type: isVideoOrClip ? "video" : "image",
        relativePath: item.mediaPath,
        x: 120 + Math.random() * 200,
        y: 120 + Math.random() * 200,
        width: 640,
        height: 420,
        zIndex: maxZ,
      };

      const updatedBoard: CanvasBoard = {
        ...b,
        nodes: [...b.nodes, newNode],
      };

      await saveBoard(rootPath, updatedBoard);
    } catch {
      // Ignore
    }
  }, [rootPath, item.mediaPath, isVideoOrClip]);

  // Fullscreen toggle
  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // Keyboard navigation & artist inspection hotkeys
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      const isInput =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable;

      if (isInput) return;

      // Undo / Redo in Draw Mode
      if ((e.ctrlKey || e.metaKey) && (e.key === "z" || e.key === "Z")) {
        e.preventDefault();
        if (e.shiftKey) {
          drawingCanvasRef.current?.redo();
        } else {
          drawingCanvasRef.current?.undo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === "y" || e.key === "Y")) {
        e.preventDefault();
        drawingCanvasRef.current?.redo();
        return;
      }

      if (e.key === "Escape") {
        if (isDrawMode) {
          setIsDrawMode(false);
        } else {
          onClose();
        }
      } else if (e.key === "d" || e.key === "D") {
        e.preventDefault();
        setIsDrawMode((prev) => {
          const next = !prev;
          if (next && videoRef.current && !videoRef.current.paused) {
            videoRef.current.pause();
          }
          return next;
        });
      } else if (isDrawMode && (e.key === "e" || e.key === "E")) {
        e.preventDefault();
        setDrawTool("eraser");
      } else if (isDrawMode && (e.key === "p" || e.key === "P")) {
        e.preventDefault();
        setDrawTool("pen");
      } else if (isGif && (e.key === "k" || e.key === "K" || e.key === " ")) {
        e.preventDefault();
        setGifPaused((prev) => !prev);
      } else if (e.key === "ArrowLeft") {
        resetZoom();
        onPrev();
      } else if (e.key === "ArrowRight") {
        resetZoom();
        onNext();
      } else if (e.key === "h" || e.key === "H") {
        e.preventDefault();
        setIsFlippedH((prev) => !prev);
      } else if (e.key === "v" || e.key === "V") {
        e.preventDefault();
        setIsFlippedV((prev) => !prev);
      } else if (e.key === "g" || e.key === "G") {
        e.preventDefault();
        setIsGrayscale((prev) => !prev);
      } else if (e.key === "c" || e.key === "C") {
        e.preventDefault();
        setIsHighContrast((prev) => !prev);
      } else if (e.key === "i" || e.key === "I") {
        e.preventDefault();
        setIsInverted((prev) => !prev);
      } else if (e.key === "o" || e.key === "O") {
        e.preventDefault();
        setGridOverlay((prev) => {
          if (prev === "none") return "thirds";
          if (prev === "thirds") return "golden";
          if (prev === "golden") return "square";
          return "none";
        });
      } else if (e.key === "p" || e.key === "P") {
        e.preventDefault();
        onOpenPalette(item);
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        onToggleFavorite(item.id);
      } else if (e.key === "b" || e.key === "B") {
        e.preventDefault();
        if (e.shiftKey) {
          sendToBlenderWorkspace({
            rootPath,
            mediaPath: activeMediaPath,
            title: item.title,
            mediaType: item.mediaType,
          });
        } else {
          handleAddToCanvas();
        }
      } else if (e.key === "+" || e.key === "=") handleZoomIn();
      else if (e.key === "-") handleZoomOut();
      else if (e.key === "0") resetZoom();
      else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        onDeleteRequest(item);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [
    onClose,
    onPrev,
    onNext,
    item,
    rootPath,
    activeMediaPath,
    sendToBlenderWorkspace,
    onDeleteRequest,
    onOpenPalette,
    onToggleFavorite,
    handleAddToCanvas,
    handleZoomIn,
    handleZoomOut,
    resetZoom,
    isDrawMode,
    isImage,
    isGif,
  ]);

  const handleWheel = (e: React.WheelEvent) => {
    if (!isImage) return;
    e.preventDefault();
    if (e.deltaY < 0) handleZoomIn();
    else handleZoomOut();
  };

  const activePointersRef = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    zoom: number;
    midX: number;
    midY: number;
    pan: { x: number; y: number };
  } | null>(null);

  const handlePointerDown = (e: React.PointerEvent) => {
    activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

    if (activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const p0 = pts[0];
      const p1 = pts[1];
      if (!p0 || !p1) return;
      const dist = Math.hypot(p0.clientX - p1.clientX, p0.clientY - p1.clientY);
      const midX = (p0.clientX + p1.clientX) / 2;
      const midY = (p0.clientY + p1.clientY) / 2;
      pinchStartRef.current = {
        dist: Math.max(10, dist),
        zoom,
        midX,
        midY,
        pan: { ...pan },
      };
      isPanningRef.current = false;
      return;
    }

    if (isDrawMode && e.button === 0) return;
    if (zoom <= 1) return;
    isPanningRef.current = true;
    panStartRef.current = { x: e.clientX, y: e.clientY };
    panOriginRef.current = { ...pan };
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

    if (activePointersRef.current.size >= 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const p0 = pts[0];
      const p1 = pts[1];
      if (!p0 || !p1) return;
      const dist = Math.hypot(p0.clientX - p1.clientX, p0.clientY - p1.clientY);
      const midX = (p0.clientX + p1.clientX) / 2;
      const midY = (p0.clientY + p1.clientY) / 2;

      const scale = dist / pinchStartRef.current.dist;
      const nextZoom = Math.max(0.5, Math.min(5, pinchStartRef.current.zoom * scale));
      const dx = midX - pinchStartRef.current.midX;
      const dy = midY - pinchStartRef.current.midY;

      setZoom(nextZoom);
      setPan({
        x: pinchStartRef.current.pan.x + dx,
        y: pinchStartRef.current.pan.y + dy,
      });
      return;
    }

    if (!isPanningRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPan({
      x: panOriginRef.current.x + dx,
      y: panOriginRef.current.y + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (isPanningRef.current) {
      isPanningRef.current = false;
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  // Build composite CSS transform and filter string matching gesture studio
  const mediaTransform = [
    isFlippedH ? "scaleX(-1)" : "",
    isFlippedV ? "scaleY(-1)" : "",
    `scale(${zoom})`,
    `translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
  ]
    .filter(Boolean)
    .join(" ");

  const mediaFilter = [
    isGrayscale ? "grayscale(100%)" : "",
    isHighContrast ? "contrast(165%) brightness(95%)" : "",
    isInverted ? "invert(100%)" : "",
  ]
    .filter(Boolean)
    .join(" ") || undefined;

  return createPortal(
    <div
      ref={containerRef}
      className="rv-on-dark fixed inset-0 z-[var(--z-lightbox)] flex flex-col bg-[#060608] select-none text-white overflow-hidden"
    >
      {/* ── Top Floating Island ── */}
      <div
        className={`absolute top-0 left-0 right-0 z-40 flex items-center justify-between gap-3 p-4 px-6 transition-all duration-300 pointer-events-none ${
          isHudVisible ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-3"
        }`}
      >
        {/* Left: Close & Title Info */}
        <div className="flex items-center gap-2 pointer-events-auto shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lightbox"
            className="rv-on-dark flex items-center gap-1.5 rounded-none bg-[rgba(18,18,24,0.95)] border border-[rgba(255,255,255,0.14)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10 backdrop-blur-xl transition cursor-pointer shadow-lg"
          >
            <X className="h-3.5 w-3.5" />
            <span>Close</span>
          </button>

          <div className="rv-on-dark flex items-center gap-2 rounded-none bg-[rgba(18,18,24,0.95)] border border-[rgba(255,255,255,0.14)] px-3 py-1.5 backdrop-blur-xl shadow-lg">
            <span className="flex items-center gap-1 font-mono text-[11px] font-bold uppercase text-[var(--accent)]">
              {isVideoOrClip ? <Film className="h-3 w-3" /> : <ImageIcon className="h-3 w-3 text-emerald-400" />}
              {item.mediaType}
            </span>
            <span className="text-[rgba(255,255,255,0.2)]">|</span>
            <h3 className="font-semibold text-xs text-[var(--text-primary)] truncate max-w-[120px] sm:max-w-xs md:max-w-sm" title={item.title}>
              {item.title}
            </h3>
            <span className="font-mono text-[11px] text-[var(--text-ghost)]">
              ({itemIndex + 1}/{totalItems})
            </span>
          </div>
        </div>

        {/* Center: In-Line Tags & Breadcrumbs */}
        <div className="flex items-center justify-center gap-1.5 pointer-events-auto overflow-x-auto no-scrollbar py-0.5 max-w-[48vw]">
          {/* Folder breadcrumb pill */}
          {folderBreadcrumbs.length > 0 && (
            <div className="rv-on-dark inline-flex items-center gap-1.5 rounded-none bg-[rgba(18,18,24,0.95)] border border-[rgba(255,255,255,0.14)] px-3 py-1.5 text-[11px] font-mono text-white/90 backdrop-blur-xl shadow-lg shrink-0">
              <Folder className="h-3 w-3 text-[var(--accent)] shrink-0" />
              <div className="flex items-center gap-1">
                {folderBreadcrumbs.map((crumb, idx) => (
                  <span key={crumb.path} className="flex items-center gap-1">
                    {idx > 0 && <span className="text-white/30">/</span>}
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTag(crumb.path);
                        onClose();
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

          {/* Custom user tags */}
          {customTags.map((t) => (
            <button
              key={t}
              onClick={() => {
                onSelectTag(t);
                onClose();
              }}
              aria-label={`Filter by tag ${t}`}
              className={`rv-tag ${getTagColorClass(t)} pointer-events-auto rounded-none backdrop-blur-xl shadow-lg hover:scale-105 transition cursor-pointer text-[10px] py-1 px-2.5 shrink-0`}
            >
              #{t}
            </button>
          ))}

          {onOpenTagEditor && (
            <button
              onClick={() => onOpenTagEditor(item)}
              title="Edit tags"
              className="rv-on-dark flex items-center gap-1 rounded-none border border-[var(--accent-border)] bg-[rgba(18,18,24,0.95)] px-2.5 py-1.5 font-mono text-[10px] font-bold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] backdrop-blur-xl pointer-events-auto transition cursor-pointer shadow-lg shrink-0"
            >
              <Tag className="h-2.5 w-2.5" />
              <span>Edit</span>
            </button>
          )}
        </div>

        {/* Right: Zoom & Fullscreen Controls */}
        <div className="flex items-center gap-2 pointer-events-auto shrink-0">
          {isImage && (
            <div className="rv-on-dark flex items-center gap-1 rounded-none bg-[rgba(18,18,24,0.95)] p-1 px-2 border border-[rgba(255,255,255,0.14)] backdrop-blur-xl shadow-lg">
              <HudTooltip label="Zoom Out" side="bottom">
                <button
                  onClick={handleZoomOut}
                  disabled={zoom <= 1}
                  aria-label="Zoom Out"
                  className="p-1 rounded-none text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 transition cursor-pointer"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
              </HudTooltip>

              <span className="px-1 font-mono text-[11px] text-[var(--accent)] font-bold min-w-[2.8rem] text-center">
                {Math.round(zoom * 100)}%
              </span>

              <HudTooltip label="Zoom In" side="bottom">
                <button
                  onClick={handleZoomIn}
                  disabled={zoom >= 5}
                  aria-label="Zoom In"
                  className="p-1 rounded-none text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 transition cursor-pointer"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </HudTooltip>

              {zoom > 1 && (
                <HudTooltip label="Reset Zoom" side="bottom">
                  <button
                    onClick={resetZoom}
                    aria-label="Reset Zoom"
                    className="p-1 rounded-none text-[var(--accent)] hover:text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </HudTooltip>
              )}
            </div>
          )}

          {/* Fullscreen button */}
          <HudTooltip label={isFullscreen ? "Exit Fullscreen" : "Fullscreen"} side="bottom">
            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-label="Toggle Fullscreen"
              className="rv-on-dark flex h-8 w-8 items-center justify-center rounded-none bg-[rgba(18,18,24,0.95)] border border-[rgba(255,255,255,0.14)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] backdrop-blur-xl transition cursor-pointer shadow-lg"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </HudTooltip>
        </div>
      </div>

      {/* ── Main Viewport Area ── */}
      <div
        className="relative flex-1 w-full h-full flex items-center justify-center overflow-hidden touch-none"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ cursor: zoom > 1 ? (isPanningRef.current ? "grabbing" : "grab") : "default" }}
      >
        {/* Left Arrow Button */}
        <div
          className={`absolute left-5 z-30 transition-all duration-300 ${
            isHudVisible ? "opacity-100 translate-x-0" : "opacity-0 -translate-x-4 pointer-events-none"
          }`}
        >
          <HudTooltip label="Previous">
            <button
              onClick={() => {
                resetZoom();
                onPrev();
              }}
              aria-label="Previous Media"
              className="rv-on-dark flex h-11 w-11 items-center justify-center rounded-none bg-[rgba(14,14,20,0.9)] border border-[rgba(255,255,255,0.14)] text-[var(--text-secondary)] backdrop-blur-xl transition-all duration-200 hover:bg-[var(--accent)] hover:text-[var(--accent-text)] hover:border-[var(--accent)] shadow-2xl cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          </HudTooltip>
        </div>

        {/* Right Arrow Button */}
        <div
          className={`absolute right-5 z-30 transition-all duration-300 ${
            isHudVisible ? "opacity-100 translate-x-0" : "opacity-0 translate-x-4 pointer-events-none"
          }`}
        >
          <HudTooltip label="Next">
            <button
              onClick={() => {
                resetZoom();
                onNext();
              }}
              aria-label="Next Media"
              className="rv-on-dark flex h-11 w-11 items-center justify-center rounded-none bg-[rgba(14,14,20,0.9)] border border-[rgba(255,255,255,0.14)] text-[var(--text-secondary)] backdrop-blur-xl transition-all duration-200 hover:bg-[var(--accent)] hover:text-[var(--accent-text)] hover:border-[var(--accent)] shadow-2xl cursor-pointer"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </HudTooltip>
        </div>

        {/* Central Media Canvas */}
        <div className="relative w-full h-full flex items-center justify-center pointer-events-none">
          <div
            className="relative inline-flex items-center justify-center max-h-[82vh] max-w-[90vw] pointer-events-auto transition-all duration-150"
            style={{
              transform: mediaTransform,
              filter: mediaFilter,
              transformOrigin: "center center",
            }}
          >
            {isVideoOrClip ? (
              <video
                ref={videoRef}
                key={activeMediaUrl}
                src={activeMediaUrl}
                controls={!isDrawMode}
                autoPlay
                playsInline
                className="max-h-[82vh] max-w-[90vw] object-contain shadow-2xl rounded-none pointer-events-auto transition-all duration-150"
              />
            ) : isGif ? (
              <PausableGif
                key={activeMediaUrl}
                src={activeMediaUrl}
                alt={item.title}
                draggable={false}
                paused={gifPaused}
                className="max-h-[82vh] max-w-[90vw] object-contain shadow-2xl rounded-none select-none block pointer-events-auto"
                frozenClassName="absolute inset-0 h-full w-full object-contain pointer-events-none"
              />
            ) : (
              <img
                key={activeMediaUrl}
                src={activeMediaUrl}
                alt={item.title}
                draggable={false}
                className="max-h-[82vh] max-w-[90vw] object-contain shadow-2xl rounded-none select-none block pointer-events-auto"
              />
            )}
            <DrawingCanvas
              ref={drawingCanvasRef}
              isDrawMode={isDrawMode}
              tool={drawTool}
              color={drawColor}
              size={drawSize}
              isVisible={isSketchVisible}
              initialStrokes={drawingsMap.current.get(drawingKey) || []}
              onHistoryChange={(undo, redo) => {
                setCanUndo(undo);
                setCanRedo(redo);
              }}
              onStrokesUpdate={(strokes) => {
                drawingsMap.current.set(drawingKey, strokes);
              }}
            />
          </div>

          {/* Grid Overlay Component */}
          <GestureGridOverlay type={gridOverlay} />
        </div>
      </div>

      {/* ── Bottom Floating Control Deck (Flat Pro Deck) ── */}
      <div
        className={`rv-on-dark absolute bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 rounded-none bg-[rgba(12,13,18,0.96)] border border-[rgba(255,255,255,0.14)] p-1.5 px-2.5 shadow-[0_16px_48px_rgba(0,0,0,0.85)] backdrop-blur-2xl transition-all duration-200 pointer-events-auto ${
          isHudVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4 pointer-events-none"
        }`}
      >
        {/* Navigation Group */}
        <div className="flex items-center gap-1">
          <HudTooltip label="Previous">
            <button
              type="button"
              onClick={() => {
                resetZoom();
                onPrev();
              }}
              aria-label="Previous Media"
              className="flex h-7 w-7 items-center justify-center rounded-none bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12 transition cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          <HudTooltip label="Next">
            <button
              type="button"
              onClick={() => {
                resetZoom();
                onNext();
              }}
              aria-label="Next Media"
              className="flex h-7 w-7 items-center justify-center rounded-none bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12 transition cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>
        </div>

        <div className="w-[1px] h-4 bg-white/12 mx-0.5" />

        {/* Artist Checking Tools Group (Flip H, Flip V, Grayscale, High Contrast, Grid) */}
        <div className="flex items-center gap-1">
          {/* Flip Horizontal */}
          <HudTooltip label="Flip Horizontal">
            <button
              type="button"
              onClick={() => setIsFlippedH((prev) => !prev)}
              aria-label="Flip Horizontal"
              className={`flex items-center justify-center h-7 w-7 rounded-none text-xs font-mono transition cursor-pointer ${
                isFlippedH
                  ? "bg-[var(--accent-muted)] border border-[var(--accent-border)] text-[var(--accent)] font-bold shadow-sm"
                  : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12"
              }`}
            >
              <FlipHorizontal className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {/* Flip Vertical */}
          <HudTooltip label="Flip Vertical">
            <button
              type="button"
              onClick={() => setIsFlippedV((prev) => !prev)}
              aria-label="Flip Vertical"
              className={`flex items-center justify-center h-7 w-7 rounded-none text-xs font-mono transition cursor-pointer ${
                isFlippedV
                  ? "bg-[var(--accent-muted)] border border-[var(--accent-border)] text-[var(--accent)] font-bold shadow-sm"
                  : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12"
              }`}
            >
              <FlipVertical className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {/* Grayscale Toggle */}
          <HudTooltip label="Grayscale">
            <button
              type="button"
              onClick={() => setIsGrayscale((prev) => !prev)}
              aria-label="Toggle Grayscale"
              className={`flex items-center justify-center h-7 w-7 rounded-none text-xs font-mono transition cursor-pointer ${
                isGrayscale
                  ? "bg-[var(--accent-muted)] border border-[var(--accent-border)] text-[var(--accent)] font-bold shadow-sm"
                  : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12"
              }`}
            >
              <Contrast className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {/* High Contrast / Notan */}
          <HudTooltip label="High Contrast">
            <button
              type="button"
              onClick={() => setIsHighContrast((prev) => !prev)}
              aria-label="Toggle High Contrast"
              className={`flex items-center justify-center h-7 w-7 rounded-none text-xs font-mono transition cursor-pointer ${
                isHighContrast
                  ? "bg-[var(--accent-muted)] border border-[var(--accent-border)] text-[var(--accent)] font-bold shadow-sm"
                  : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12"
              }`}
            >
              <SunMedium className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {/* Proportion Grid Overlay */}
          <HudTooltip label={`Grid: ${gridOverlay.toUpperCase()}`}>
            <button
              type="button"
              onClick={() =>
                setGridOverlay((prev) => {
                  if (prev === "none") return "thirds";
                  if (prev === "thirds") return "golden";
                  if (prev === "golden") return "square";
                  return "none";
                })
              }
              aria-label="Cycle Grid Overlay"
              className={`flex items-center justify-center h-7 w-7 rounded-none text-xs font-mono transition cursor-pointer ${
                gridOverlay !== "none"
                  ? "bg-[rgba(56,189,248,0.2)] border border-[rgba(56,189,248,0.6)] text-[#38bdf8] font-bold shadow-sm"
                  : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12"
              }`}
            >
              <Grid className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>
        </div>

        <div className="w-[1px] h-4 bg-white/12 mx-0.5" />

        {/* Feature Actions Group (Blender, Palette, Moodboard, Practice, Copy, Favorite, Delete, Link) */}
        <div className="flex items-center gap-1">
          {/* Send to Blender */}
          <HudTooltip label="Send to Blender (Shift+B)">
            <button
              type="button"
              onClick={() =>
                sendToBlenderWorkspace({
                  rootPath,
                  mediaPath: activeMediaPath,
                  title: item.title,
                  mediaType: item.mediaType,
                })
              }
              aria-label="Send to Blender"
              className="flex items-center justify-center h-7 w-7 rounded-none bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent)] hover:bg-[var(--accent-muted)] hover:border-[var(--accent)] transition cursor-pointer shadow-sm"
            >
              <BlenderIcon size={14} />
            </button>
          </HudTooltip>

          {/* Color Palette Viewer */}
          <HudTooltip label="Color Palette">
            <button
              type="button"
              onClick={() => onOpenPalette(item)}
              aria-label="Color Palette"
              className="flex items-center justify-center h-7 w-7 rounded-none bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent)] hover:border-[var(--accent)] transition cursor-pointer"
            >
              <Palette className="h-3.5 w-3.5 text-[var(--accent)]" />
            </button>
          </HudTooltip>

          {/* Drop into Moodboard Canvas */}
          <HudTooltip label="Add to Canvas">
            <button
              type="button"
              onClick={handleAddToCanvas}
              aria-label="Drop into Moodboard Canvas"
              className="flex items-center justify-center h-7 w-7 rounded-none bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12 hover:border-[var(--accent)] transition cursor-pointer"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {/* Breakdown Drawing Overlay Tool for Images & Video Clips */}
          <HudTooltip label={isDrawMode ? "Exit Draw Mode (D)" : "Breakdown Sketch / Draw (D)"}>
            <button
              type="button"
              onClick={() => {
                setIsDrawMode((prev) => {
                  const next = !prev;
                  if (next && videoRef.current && !videoRef.current.paused) {
                    videoRef.current.pause();
                  }
                  return next;
                });
              }}
              aria-label="Toggle Breakdown Drawing Mode"
              className={`flex items-center justify-center h-7 w-7 rounded-none border transition cursor-pointer ${
                isDrawMode
                  ? "bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)]"
                  : "bg-white/5 border-white/8 text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--accent-subtle)] hover:border-[var(--accent-border)]"
              }`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {/* GIF play/pause (K / Space) */}
          {isGif && (
            <HudTooltip label={gifPaused ? "Play GIF (K)" : "Pause GIF (K)"}>
              <button
                type="button"
                onClick={() => setGifPaused((prev) => !prev)}
                aria-label={gifPaused ? "Play GIF" : "Pause GIF"}
                aria-pressed={gifPaused}
                className="flex items-center justify-center h-7 w-7 rounded-none bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--accent-subtle)] hover:border-[var(--accent-border)] transition cursor-pointer"
              >
                {gifPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              </button>
            </HudTooltip>
          )}

          {/* Analyze a GIF: converted to an MP4 at its real timing, then opened in the analyzer */}
          {isGif && (
            <div className="relative">
              <HudTooltip label="Analyze GIF frame by frame">
                <button
                  type="button"
                  onClick={() => setGifAnalyzeOpen((prev) => !prev)}
                  aria-label="Analyze GIF"
                  aria-expanded={gifAnalyzeOpen}
                  className="flex items-center justify-center h-7 w-7 rounded-none bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] transition cursor-pointer shadow-sm"
                >
                  <ScanLine className="h-3.5 w-3.5" />
                </button>
              </HudTooltip>
              {gifAnalyzeOpen && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void analyzeGif();
                  }}
                  className="rv-on-dark absolute right-0 top-full mt-2 z-10 flex items-center gap-2 bg-[rgba(18,18,24,0.95)] border border-[rgba(255,255,255,0.14)] p-2 backdrop-blur-xl shadow-lg"
                >
                  <label className="flex items-center gap-1.5 text-[11px] font-mono text-white/70 whitespace-nowrap">
                    FPS
                    <input
                      type="number"
                      min={1}
                      max={120}
                      step="any"
                      value={gifFps}
                      onChange={(e) => setGifFps(e.target.value)}
                      placeholder="Auto"
                      aria-label="Frames per second (empty uses the GIF's own timing)"
                      className="w-16 h-6 px-1.5 bg-white/5 border border-white/10 text-white outline-none focus:border-[var(--accent)]"
                      autoFocus
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={gifConverting}
                    className="flex items-center gap-1.5 h-6 px-2 bg-[var(--accent)] text-[var(--accent-text)] text-[11px] font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {gifConverting ? <Loader2 className="h-3 w-3 animate-spin" /> : <ScanLine className="h-3 w-3" />}
                    Analyze
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Analyze Video Studio for Videos and Clips */}
          {isVideoOrClip && (
            <HudTooltip label="Analyze Video & Frame Breakdown">
              <button
                type="button"
                onClick={() => {
                  const curTime = videoRef.current?.currentTime || 0;
                  const parsedFps = (item as any).framerate ? parseFloat((item as any).framerate) : undefined;
                  onClose();
                  navigate({
                    view: "ANALYZE_VIDEO",
                    mediaPath: item.mediaPath,
                    initialTime: curTime,
                    backView: "CLIP_FEED",
                    framerate: parsedFps && !isNaN(parsedFps) && parsedFps > 0 ? parsedFps : undefined,
                  });
                }}
                aria-label="Analyze Video"
                className="flex items-center justify-center h-7 w-7 rounded-none bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] transition cursor-pointer shadow-sm"
              >
                <ScanLine className="h-3.5 w-3.5" />
              </button>
            </HudTooltip>
          )}

          {/* Copy Path */}
          <HudTooltip label="Copy Path">
            <button
              type="button"
              onClick={() => onCopyPath(item.mediaPath)}
              aria-label="Copy Path"
              className="flex items-center justify-center h-7 w-7 rounded-none bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12 transition cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {/* Favorite Star */}
          <HudTooltip label={isFavorite ? "Unfavorite" : "Favorite"}>
            <button
              type="button"
              onClick={() => onToggleFavorite(item.id)}
              aria-label="Toggle Favorite"
              className={`flex items-center justify-center h-7 w-7 rounded-none border transition cursor-pointer ${
                isFavorite
                  ? "bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)] shadow-sm"
                  : "bg-white/5 text-[var(--text-secondary)] border-white/8 hover:text-[var(--accent)] hover:bg-[var(--accent-subtle)]"
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${isFavorite ? "fill-current" : ""}`} />
            </button>
          </HudTooltip>

          {/* Delete */}
          <HudTooltip label="Delete">
            <button
              type="button"
              onClick={() => onDeleteRequest(item)}
              aria-label="Delete File"
              className="flex items-center justify-center h-7 w-7 rounded-none bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20 hover:border-rose-500 transition cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {/* Direct Link */}
          <HudTooltip label="Direct Link">
            <a
              href={item.mediaUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Direct Link"
              className="flex items-center justify-center h-7 w-7 rounded-none bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12 transition"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </HudTooltip>
        </div>
      </div>

      {/* ── Floating Breakdown Drawing Toolbar HUD (Active when isDrawMode is ON) ── */}
      {isDrawMode && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-50 pointer-events-auto">
          <DrawingToolbar
            tool={drawTool}
            onSelectTool={setDrawTool}
            color={drawColor}
            onSelectColor={setDrawColor}
            size={drawSize}
            onSelectSize={setDrawSize}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={() => drawingCanvasRef.current?.undo()}
            onRedo={() => drawingCanvasRef.current?.redo()}
            onClear={() => drawingCanvasRef.current?.clear()}
            isVisible={isSketchVisible}
            onToggleVisibility={() => setIsSketchVisible((v) => !v)}
            onClose={() => setIsDrawMode(false)}
          />
        </div>
      )}
    </div>,
    document.body
  );
}
