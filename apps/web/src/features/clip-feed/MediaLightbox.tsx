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
  FlipHorizontal,
  FlipVertical,
  Contrast,
  SunMedium,
  Grid,
  LayoutGrid,
  Flame,
  Maximize2,
  Minimize2,
  Folder,
  Pencil,
} from "lucide-react";
import { getTagColorClass } from "../../components/ui/TagInput";
import type { FeedMediaItem } from "./types";
import { splitFolderAndCustomTags } from "./utils";
import { CensorModal } from "../censor/CensorModal";
import { GestureGridOverlay } from "../gesture-drawing/GestureGridOverlay";
import type { GridOverlayType } from "../gesture-drawing/types";
import { fetchBoards, fetchBoard, saveBoard } from "../../lib/api";
import { useVaultNavigate } from "../../lib/router";
import type { CanvasBoard, CanvasNode } from "@reference-vault/shared";
import { HudTooltip } from "../../components/ui/HudTooltip";
import { BlenderIcon } from "../../components/ui/BlenderIcon";
import { useSendToBlender } from "../../lib/useSendToBlender";
import { useFeature } from "../../lib/featuresContext";
import { DrawingCanvas, type DrawingCanvasRef, type DrawingStroke } from "./DrawingCanvas";
import { DrawingToolbar } from "./DrawingToolbar";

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
  const ext = path.split(".").pop() || "";
  const stem = path.slice(0, -(ext.length + 1));
  return stem.toLowerCase().endsWith("_censored");
}

function getOriginalCompanionPath(path: string): string {
  if (!isCensoredPath(path)) return path;
  const ext = path.split(".").pop() || "";
  const stem = path.slice(0, -(ext.length + 1));
  const cleanStem = stem.replace(/(_censored)+$/i, "");
  return `${cleanStem}.${ext}`;
}

function getCensoredCompanionPath(path: string): string {
  const ext = path.split(".").pop() || "";
  const stem = path.slice(0, -(ext.length + 1));
  const cleanStem = stem.replace(/(_censored)+$/i, "");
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
  const navigate = useVaultNavigate();
  const { sendItem: sendToBlenderWorkspace } = useSendToBlender();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isCensorOpen, setIsCensorOpen] = useState(false);
  const censoringEnabled = useFeature("censoring");
  const [activeMediaPath, setActiveMediaPath] = useState(item.mediaPath);
  const [activeMediaUrl, setActiveMediaUrl] = useState(item.mediaUrl);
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

  useEffect(() => {
    if (!censoringEnabled && isCensoredPath(item.mediaPath)) {
      const origPath = getOriginalCompanionPath(item.mediaPath);
      setActiveMediaPath(origPath);
      const origUrl = item.mediaUrl.replace(/_censored(?=\.[^.]+$)/i, "");
      setActiveMediaUrl(origUrl);
    } else {
      setActiveMediaPath(item.mediaPath);
      setActiveMediaUrl(item.mediaUrl);
    }
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [item.mediaPath, item.mediaUrl, censoringEnabled]);

  const isCurrentCensored = isCensoredPath(activeMediaPath);
  const originalCompanionPath = getOriginalCompanionPath(activeMediaPath);
  const censoredCompanionPath = getCensoredCompanionPath(activeMediaPath);

  const originalUrl = `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(originalCompanionPath)}`;
  const censoredUrl = `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(censoredCompanionPath)}`;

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
    const handleMouseMove = () => {
      setIsHudVisible(true);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (!isDrawMode) {
        hideTimerRef.current = setTimeout(() => {
          setIsHudVisible(false);
        }, 4000);
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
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
        if (isImage) {
          e.preventDefault();
          setIsDrawMode((prev) => !prev);
        }
      } else if (isDrawMode && (e.key === "e" || e.key === "E")) {
        e.preventDefault();
        setDrawTool("eraser");
      } else if (isDrawMode && (e.key === "p" || e.key === "P")) {
        e.preventDefault();
        setDrawTool("pen");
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
  ]);

  const handleWheel = (e: React.WheelEvent) => {
    if (!isImage) return;
    e.preventDefault();
    if (e.deltaY < 0) handleZoomIn();
    else handleZoomOut();
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (isDrawMode && e.button === 0) return;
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
      className="fixed inset-0 z-[var(--z-lightbox)] flex flex-col bg-[#060608] select-none text-white overflow-hidden"
    >
      {/* ── Top Floating Island ── */}
      <div
        className={`absolute top-0 left-0 right-0 z-40 flex items-center justify-between gap-3 p-4 px-6 transition-all duration-300 pointer-events-none ${
          isHudVisible ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-3"
        }`}
      >
        {/* Left: Close & Title Info */}
        <div className="flex items-center gap-2.5 pointer-events-auto shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lightbox"
            className="flex items-center gap-1.5 rounded-full bg-[rgba(24,24,32,0.88)] border border-[rgba(255,255,255,0.12)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10 backdrop-blur-xl transition cursor-pointer shadow-lg"
          >
            <X className="h-3.5 w-3.5" />
            <span>Close</span>
          </button>

          <div className="flex items-center gap-2 rounded-full bg-[rgba(24,24,32,0.88)] border border-[rgba(255,255,255,0.12)] px-3.5 py-1.5 backdrop-blur-xl shadow-lg">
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

        {/* Center: In-Line Tags, Breadcrumbs & Censored Companion */}
        <div className="flex items-center justify-center gap-1.5 pointer-events-auto overflow-x-auto no-scrollbar py-0.5 max-w-[48vw]">
          {/* Censored Companion Switcher (when available and censoring is enabled) */}
          {censoringEnabled && (
            <div className="flex items-center rounded-full bg-[rgba(24,24,32,0.88)] border border-[rgba(255,255,255,0.12)] p-1 font-mono text-xs backdrop-blur-xl shadow-lg shrink-0">
              <button
                type="button"
                onClick={() => {
                  setActiveMediaPath(originalCompanionPath);
                  setActiveMediaUrl(originalUrl);
                }}
                className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                  !isCurrentCensored
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-sm"
                    : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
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
                className={`px-3 py-1 rounded-full flex items-center gap-1 transition-all cursor-pointer ${
                  isCurrentCensored
                    ? "bg-cyan-500 text-white font-bold shadow-sm"
                    : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Shield className="h-3 w-3 text-cyan-200" />
                <span>{isCurrentCensored ? "Censored" : "Censor"}</span>
              </button>
            </div>
          )}

          {/* Folder breadcrumb pill */}
          {folderBreadcrumbs.length > 0 && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[rgba(24,24,32,0.88)] border border-[rgba(255,255,255,0.12)] px-3 py-1.5 text-[11px] font-mono text-white/90 backdrop-blur-xl shadow-lg shrink-0">
              <Folder className="h-3 w-3 text-amber-400 shrink-0" />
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
              className={`rv-tag ${getTagColorClass(t)} pointer-events-auto backdrop-blur-xl shadow-lg hover:scale-105 transition cursor-pointer text-[10px] py-1 px-2.5 shrink-0`}
            >
              #{t}
            </button>
          ))}

          {onOpenTagEditor && (
            <button
              onClick={() => onOpenTagEditor(item)}
              title="Edit tags"
              className="flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[rgba(24,24,32,0.88)] px-2.5 py-1.5 font-mono text-[10px] font-bold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] backdrop-blur-xl pointer-events-auto transition cursor-pointer shadow-lg shrink-0"
            >
              <Tag className="h-2.5 w-2.5" />
              <span>Edit</span>
            </button>
          )}
        </div>

        {/* Right: Zoom & Fullscreen Controls */}
        <div className="flex items-center gap-2 pointer-events-auto shrink-0">
          {isImage && (
            <div className="flex items-center gap-1 rounded-full bg-[rgba(24,24,32,0.88)] p-1 px-2 border border-[rgba(255,255,255,0.12)] backdrop-blur-xl shadow-lg">
              <HudTooltip label="Zoom Out" side="bottom">
                <button
                  onClick={handleZoomOut}
                  disabled={zoom <= 1}
                  aria-label="Zoom Out"
                  className="p-1 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 transition cursor-pointer"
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
                  className="p-1 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 transition cursor-pointer"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </HudTooltip>

              {zoom > 1 && (
                <HudTooltip label="Reset Zoom" side="bottom">
                  <button
                    onClick={resetZoom}
                    aria-label="Reset Zoom"
                    className="p-1 rounded-full text-[var(--accent)] hover:text-[var(--text-primary)] transition cursor-pointer"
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
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[rgba(24,24,32,0.88)] border border-[rgba(255,255,255,0.12)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] backdrop-blur-xl transition cursor-pointer shadow-lg"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </HudTooltip>
        </div>
      </div>

      {/* ── Main Viewport Area ── */}
      <div
        className="relative flex-1 w-full h-full flex items-center justify-center overflow-hidden"
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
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
              className="flex h-12 w-12 items-center justify-center rounded-full bg-[rgba(18,18,24,0.8)] border border-[rgba(255,255,255,0.12)] text-[var(--text-secondary)] backdrop-blur-xl transition-all duration-300 hover:scale-110 hover:bg-[var(--accent)] hover:text-[var(--accent-text)] hover:border-[var(--accent)] shadow-2xl cursor-pointer"
            >
              <ChevronLeft className="h-6 w-6" />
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
              className="flex h-12 w-12 items-center justify-center rounded-full bg-[rgba(18,18,24,0.8)] border border-[rgba(255,255,255,0.12)] text-[var(--text-secondary)] backdrop-blur-xl transition-all duration-300 hover:scale-110 hover:bg-[var(--accent)] hover:text-[var(--accent-text)] hover:border-[var(--accent)] shadow-2xl cursor-pointer"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </HudTooltip>
        </div>

        {/* Central Media Canvas */}
        <div className="relative w-full h-full flex items-center justify-center pointer-events-none">
          {isVideoOrClip ? (
            <video
              ref={videoRef}
              key={activeMediaUrl}
              src={activeMediaUrl}
              controls
              autoPlay
              playsInline
              className="max-h-[82vh] max-w-[90vw] object-contain shadow-2xl rounded-lg pointer-events-auto transition-all duration-150"
              style={{
                transform: mediaTransform,
                filter: mediaFilter,
                transformOrigin: "center center",
              }}
            />
          ) : (
            <div
              className="relative inline-flex items-center justify-center max-h-[82vh] max-w-[90vw] pointer-events-auto transition-all duration-150"
              style={{
                transform: mediaTransform,
                filter: mediaFilter,
                transformOrigin: "center center",
              }}
            >
              <img
                key={activeMediaUrl}
                src={activeMediaUrl}
                alt={item.title}
                draggable={false}
                className="max-h-[82vh] max-w-[90vw] object-contain shadow-2xl rounded-lg select-none block pointer-events-auto"
              />
              <DrawingCanvas
                ref={drawingCanvasRef}
                isDrawMode={isDrawMode}
                tool={drawTool}
                color={drawColor}
                size={drawSize}
                isVisible={isSketchVisible}
                initialStrokes={drawingsMap.current.get(activeMediaPath) || []}
                onHistoryChange={(undo, redo) => {
                  setCanUndo(undo);
                  setCanRedo(redo);
                }}
                onStrokesUpdate={(strokes) => {
                  drawingsMap.current.set(activeMediaPath, strokes);
                }}
              />
            </div>
          )}

          {/* Grid Overlay Component */}
          <GestureGridOverlay type={gridOverlay} />
        </div>
      </div>

      {/* ── Bottom Floating Control Deck (Practice-Studio Style Pill Deck) ── */}
      <div
        className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2.5 rounded-full bg-[rgba(18,18,24,0.92)] border border-[rgba(255,255,255,0.12)] p-2 px-3.5 shadow-[0_16px_48px_rgba(0,0,0,0.8)] backdrop-blur-2xl transition-all duration-300 pointer-events-auto ${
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
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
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
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </HudTooltip>
        </div>

        <div className="w-[1px] h-5 bg-white/12" />

        {/* Artist Checking Tools Group (Flip H, Flip V, Grayscale, High Contrast, Grid) */}
        <div className="flex items-center gap-1">
          {/* Flip Horizontal */}
          <HudTooltip label="Flip Horizontal">
            <button
              type="button"
              onClick={() => setIsFlippedH((prev) => !prev)}
              aria-label="Flip Horizontal"
              className={`flex items-center justify-center h-8 w-8 rounded-full text-xs font-mono transition cursor-pointer ${
                isFlippedH
                  ? "bg-[rgba(251,191,36,0.2)] border border-[rgba(251,191,36,0.6)] text-[var(--accent)] font-bold shadow-sm"
                  : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
              }`}
            >
              <FlipHorizontal className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* Flip Vertical */}
          <HudTooltip label="Flip Vertical">
            <button
              type="button"
              onClick={() => setIsFlippedV((prev) => !prev)}
              aria-label="Flip Vertical"
              className={`flex items-center justify-center h-8 w-8 rounded-full text-xs font-mono transition cursor-pointer ${
                isFlippedV
                  ? "bg-[rgba(251,191,36,0.2)] border border-[rgba(251,191,36,0.6)] text-[var(--accent)] font-bold shadow-sm"
                  : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
              }`}
            >
              <FlipVertical className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* Grayscale Toggle */}
          <HudTooltip label="Grayscale">
            <button
              type="button"
              onClick={() => setIsGrayscale((prev) => !prev)}
              aria-label="Toggle Grayscale"
              className={`flex items-center justify-center h-8 w-8 rounded-full text-xs font-mono transition cursor-pointer ${
                isGrayscale
                  ? "bg-[rgba(251,191,36,0.2)] border border-[rgba(251,191,36,0.6)] text-[var(--accent)] font-bold shadow-sm"
                  : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
              }`}
            >
              <Contrast className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* High Contrast / Notan */}
          <HudTooltip label="High Contrast">
            <button
              type="button"
              onClick={() => setIsHighContrast((prev) => !prev)}
              aria-label="Toggle High Contrast"
              className={`flex items-center justify-center h-8 w-8 rounded-full text-xs font-mono transition cursor-pointer ${
                isHighContrast
                  ? "bg-[rgba(251,191,36,0.2)] border border-[rgba(251,191,36,0.6)] text-[var(--accent)] font-bold shadow-sm"
                  : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
              }`}
            >
              <SunMedium className="h-4 w-4" />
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
              className={`flex items-center justify-center h-8 w-8 rounded-full text-xs font-mono transition cursor-pointer ${
                gridOverlay !== "none"
                  ? "bg-[rgba(56,189,248,0.2)] border border-[rgba(56,189,248,0.6)] text-[#38bdf8] font-bold shadow-sm"
                  : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
              }`}
            >
              <Grid className="h-4 w-4" />
            </button>
          </HudTooltip>
        </div>

        <div className="w-[1px] h-5 bg-white/12" />

        {/* Feature Actions Group (Blender, Palette, Moodboard, Practice, Censor, Copy, Favorite, Delete, Link) */}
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
              className="flex items-center justify-center h-8 w-8 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 hover:bg-amber-500/20 hover:border-amber-400 hover:scale-105 active:scale-95 transition cursor-pointer shadow-sm"
            >
              <BlenderIcon size={15} />
            </button>
          </HudTooltip>

          {/* Color Palette Viewer */}
          <HudTooltip label="Color Palette">
            <button
              type="button"
              onClick={() => onOpenPalette(item)}
              aria-label="Color Palette"
              className="flex items-center justify-center h-8 w-8 rounded-full bg-gradient-to-r from-amber-500/20 to-orange-500/20 border border-amber-500/40 text-amber-300 hover:from-amber-500/30 hover:to-orange-500/30 hover:border-amber-400 active:scale-95 transition cursor-pointer shadow-sm"
            >
              <Palette className="h-4 w-4 text-amber-400" />
            </button>
          </HudTooltip>

          {/* Drop into Moodboard Canvas */}
          <HudTooltip label="Add to Canvas">
            <button
              type="button"
              onClick={handleAddToCanvas}
              aria-label="Drop into Moodboard Canvas"
              className="flex items-center justify-center h-8 w-8 rounded-full bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 hover:border-[var(--accent)] transition cursor-pointer"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* Practice Studio with Tag */}
          <HudTooltip label="Practice Studio">
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate({
                  view: "GESTURE_DRAWING",
                  tag: item.tags?.[0],
                });
              }}
              aria-label="Start Gesture Practice"
              className="flex items-center justify-center h-8 w-8 rounded-full bg-white/5 border border-white/8 text-amber-400 hover:bg-amber-500/20 hover:border-amber-400/50 transition cursor-pointer"
            >
              <Flame className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* Breakdown Drawing Overlay Tool */}
          {isImage && (
            <HudTooltip label={isDrawMode ? "Exit Draw Mode (D)" : "Breakdown Sketch / Draw (D)"}>
              <button
                type="button"
                onClick={() => setIsDrawMode((prev) => !prev)}
                aria-label="Toggle Breakdown Drawing Mode"
                className={`flex items-center justify-center h-8 w-8 rounded-full border transition cursor-pointer shadow-sm ${
                  isDrawMode
                    ? "bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)] shadow-[0_0_14px_rgba(251,191,36,0.4)] scale-105"
                    : "bg-white/5 border-white/8 text-[var(--text-secondary)] hover:text-amber-300 hover:bg-amber-500/10 hover:border-amber-400/40"
                }`}
              >
                <Pencil className="h-4 w-4" />
              </button>
            </HudTooltip>
          )}

          {/* Censor Studio */}
          {censoringEnabled && (
            <HudTooltip label="Censor Studio">
              <button
                type="button"
                onClick={() => setIsCensorOpen(true)}
                aria-label="Open Censor Studio"
                className="flex items-center justify-center h-8 w-8 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/20 hover:border-cyan-400 transition cursor-pointer"
              >
                <Shield className="h-4 w-4" />
              </button>
            </HudTooltip>
          )}

          {/* Copy Path */}
          <HudTooltip label="Copy Path">
            <button
              type="button"
              onClick={() => onCopyPath(item.mediaPath)}
              aria-label="Copy Path"
              className="flex items-center justify-center h-8 w-8 rounded-full bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <Copy className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* Favorite Star */}
          <HudTooltip label={isFavorite ? "Unfavorite" : "Favorite"}>
            <button
              type="button"
              onClick={() => onToggleFavorite(item.id)}
              aria-label="Toggle Favorite"
              className={`flex items-center justify-center h-8 w-8 rounded-full border transition cursor-pointer ${
                isFavorite
                  ? "bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent)] shadow-sm"
                  : "bg-white/5 text-[var(--text-secondary)] border-white/8 hover:text-amber-400 hover:bg-amber-500/10"
              }`}
            >
              <Star className={`h-4 w-4 ${isFavorite ? "fill-current" : ""}`} />
            </button>
          </HudTooltip>

          {/* Delete */}
          <HudTooltip label="Delete">
            <button
              type="button"
              onClick={() => onDeleteRequest(item)}
              aria-label="Delete File"
              className="flex items-center justify-center h-8 w-8 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20 hover:border-rose-500 transition cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* Direct Link */}
          <HudTooltip label="Direct Link">
            <a
              href={item.mediaUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Direct Link"
              className="flex items-center justify-center h-8 w-8 rounded-full bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          </HudTooltip>
        </div>
      </div>

      {/* ── Floating Breakdown Drawing Toolbar HUD (Active when isDrawMode is ON) ── */}
      {isDrawMode && isImage && (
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

      {/* Censor Studio Modal */}
      {censoringEnabled && isCensorOpen && (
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
