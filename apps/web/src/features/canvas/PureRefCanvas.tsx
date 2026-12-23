import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutGrid,
  Plus,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Save,
  Trash2,
  FileText,
  Upload,
  ChevronDown,
  ChevronUp,
  Check,
  Folder,
  Timer,
  Sparkles,
  FlipHorizontal,
  FlipVertical,
  Contrast,
  SunMedium,
  Eclipse,
  Lock,
  Unlock,
  Bold,
  Italic,
  Eye,
  Crop,
  Maximize2,
  Magnet,
  Pipette,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  Palette,
  Copy,
  X,
  Layers,
  Sliders,
  ArrowUpToLine,
  ArrowDownToLine,
  Hand,
} from "lucide-react";
import type {
  CanvasBoard,
  CanvasBoardInfo,
  CanvasEdge,
  CanvasGroup,
  CanvasNode,
  CanvasViewport,
  ScannedMediaItem,
  ScannedVideo,
} from "@reference-vault/shared";
import {
  fetchBoards,
  fetchBoard,
  saveBoard,
  deleteBoard,
  scanMedia,
  scanLibrary,
  uploadMediaFile,
  importMediaFromUrl,
  fetchProjectFavorites,
  toggleProjectFavorite,
} from "../../lib/api";
import { extractMediaFromDataTransfer } from "../../utils/webMediaDrag";
import { buildMediaUrl, buildThumbnailUrl, calculateStandardizedDimensions } from "../clip-feed/utils";
import { useVaultNavigate } from "../../lib/router";
import { CanvasNodeComponent } from "./CanvasNodeComponent";
import { CanvasContextMenu, type ContextMenuPosition } from "./CanvasContextMenu";
import {
  ClipDrawer,
  clearActiveDrawerDrag,
  getActiveDrawerDrag,
  type DragMediaPayload,
} from "./ClipDrawer";
import { CanvasSelectionBounds } from "./CanvasSelectionBounds";
import { CanvasGroupFrame } from "./CanvasGroupFrame";
import { PinterestImportModal } from "../pinterest-import/PinterestImportModal";
import { useSendToBlender } from "../../lib/useSendToBlender";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { PromptDialog } from "../../components/ui/PromptDialog";
import {
  autoPackNodes,
  alignNodes,
  distributeNodes,
  normalizeNodeDimensions,
  type AlignmentType,
  type DistributionType,
  type NormalizeDimensionType,
} from "./canvasLayout";
import { calculateSnapping, type SnapGuideLine } from "./canvasSnapping";
import { extractAndSpawnPalette, samplePixelFromImageElement } from "./canvasColorSampling";
import { CanvasHeaderBar, CANVAS_THEME_OPTIONS, type CanvasTheme } from "./CanvasHeaderBar";
import { CanvasToolRail, type CanvasTool } from "./CanvasToolRail";
import { createChecklistNode } from "./CanvasChecklistBody";
import {
  CanvasConnectHandles,
  CanvasEdgeLayer,
  CanvasEdgeToolbar,
  computeEdgeGeometry,
  edgeStrokeWidth,
  type ConnectPreview,
} from "./CanvasEdgeLayer";
import { CanvasSelectionToolbar, type SelectionScreenRect } from "./CanvasSelectionToolbar";
import { CanvasMiniMap } from "./CanvasMiniMap";
import { CanvasShortcutModal } from "./CanvasShortcutModal";
import { useCanvasHistory } from "./useCanvasHistory";
import {
  VIEW_ONLY_ALLOWED,
  shortcutLabel,
  withShortcut,
  type CanvasCommandContext,
  type CanvasCommandId,
} from "./canvasCommands";
import { CanvasClickThroughHint } from "./CanvasWindowControls";
import { CanvasCompareView, type CompareMode } from "./CanvasCompareView";
import { Dialog } from "../../components/ui/Dialog";
import { Button } from "../../components/ui/Button";
import {
  copyPngToClipboard,
  downloadBlob,
  exportFileName,
  exportNodesToPng,
  type CanvasExportOptions,
} from "./canvasExport";
import { CanvasFindBar } from "./CanvasFindBar";
import { CanvasHoverInfo } from "./CanvasHoverInfo";
import { CanvasRelinkDialog } from "./CanvasRelinkDialog";
import { useCanvasLibraryIndex, type LibraryEntry } from "./useCanvasLibraryIndex";
import { MediaLightbox } from "../clip-feed/MediaLightbox";
import type { FeedMediaItem } from "../clip-feed/types";
import { getVideoElement, isGifNode, nextVideoSpeed, stepVideoFrames } from "./canvasVideoRegistry";
import {
  getIsAlwaysOnTop,
  isTauri,
  onClickThroughChanged,
  revealInFileManager,
  saveBlobWithDialog,
  setClickThrough,
  setWindowOpacity,
  toggleAlwaysOnTop,
} from "../../lib/desktop";
import { useEscapeLayer } from "./useEscapeLayer";
import { useCanvasShortcuts, type CanvasCommandHandlers } from "./useCanvasShortcuts";
import { useBoardPersistence } from "./useBoardPersistence";
import {
  getCullRect,
  useCanvasViewport,
  useLiveViewport,
  type CanvasNavMode,
  type ViewportStore,
} from "./useCanvasViewport";

/** Single source of truth for camera zoom bounds (wheel, pinch, buttons, fit). */
export const CANVAS_MIN_ZOOM = 0.15;
export const CANVAS_MAX_ZOOM = 4.0;
const clampZoom = (z: number) => Math.min(CANVAS_MAX_ZOOM, Math.max(CANVAS_MIN_ZOOM, z));

/** Mini-map bound to the live camera so its frustum tracks every frame. */
function LiveCanvasMiniMap({
  store,
  ...rest
}: Omit<React.ComponentProps<typeof CanvasMiniMap>, "viewport"> & { store: ViewportStore }) {
  const viewport = useLiveViewport(store);
  return <CanvasMiniMap viewport={viewport} {...rest} />;
}

/** Nodes inside collapsed group frames are hidden: not rendered, hit-tested or snapped to. */
function isNodeHidden(node: CanvasNode, board: { groups?: CanvasGroup[] } | null | undefined): boolean {
  if (!node.groupId || !board?.groups?.length) return false;
  return board.groups.some((g) => g.id === node.groupId && g.collapsed);
}

export interface PureRefCanvasProps {
  libraryRoot: string;
  mediaItems?: ScannedMediaItem[];
  videos?: ScannedVideo[];
  boardIdParam?: string;
  onToast?: (message: string, type?: "success" | "error" | "info") => void;
}

const EMPTY_EDGES: CanvasEdge[] = [];

export function PureRefCanvas({
  libraryRoot,
  mediaItems: propMediaItems,
  videos: propVideos,
  boardIdParam,
  onToast,
}: PureRefCanvasProps) {
  const { sendItem: sendToBlenderWorkspace } = useSendToBlender();
  // The parent passes a new onToast on every render; board loading must not
  // depend on its identity or every toast would reload the board from disk.
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;
  const [boards, setBoards] = useState<CanvasBoardInfo[]>([]);
  const [currentBoard, setCurrentBoard] = useState<CanvasBoard | null>(null);
  const currentBoardRef = useRef<CanvasBoard | null>(currentBoard);
  currentBoardRef.current = currentBoard;
  const [internalMediaItems, setInternalMediaItems] = useState<ScannedMediaItem[]>([]);
  const [internalVideos, setInternalVideos] = useState<ScannedVideo[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [croppingNodeId, setCroppingNodeId] = useState<string | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<ContextMenuPosition | null>(null);
  const [targetContextMenuNode, setTargetContextMenuNode] = useState<CanvasNode | null>(null);
  // Debounced, dirty-checked autosave (see useBoardPersistence).
  const { isSaving, saveSuccess, saveError, scheduleDebouncedSave, flushPendingSave, markBoardSaved, hasPendingSave } =
    useBoardPersistence({ libraryRoot, onToast });
  const [isSpacePressed, setIsSpacePressed] = useState<boolean>(false);
  const [pinterestModalOpen, setPinterestModalOpen] = useState<boolean>(false);

  // Phase 2: Snapping & Eyedropper State
  const [isSnappingEnabled, setIsSnappingEnabled] = useState<boolean>(true);
  const isSnappingEnabledRef = useRef<boolean>(isSnappingEnabled);
  isSnappingEnabledRef.current = isSnappingEnabled;
  const [activeSnapGuides, setActiveSnapGuides] = useState<SnapGuideLine[]>([]);

  const [isEyedropperActive, setIsEyedropperActive] = useState<boolean>(false);
  const isEyedropperActiveRef = useRef<boolean>(isEyedropperActive);
  isEyedropperActiveRef.current = isEyedropperActive;
  const [eyedropperHoverColor, setEyedropperHoverColor] = useState<string | null>(null);
  const [eyedropperMousePos, setEyedropperMousePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Canvas Tone & Aesthetics Theme State
  const [canvasTheme, setCanvasTheme] = useState<CanvasTheme>(() => {
    try {
      return (localStorage.getItem("rv_canvas_theme") as CanvasTheme) || "charcoal";
    } catch {
      return "charcoal";
    }
  });

  // Zen / Borderless Canvas Mode
  const [isZenMode, setIsZenMode] = useState<boolean>(false);

  // Wheel behaviour: "mouse" (wheel zooms) or "trackpad" (scroll pans, pinch zooms).
  const [navMode, setNavMode] = useState<CanvasNavMode>(() => {
    try {
      return localStorage.getItem("rv_canvas_nav_mode") === "trackpad" ? "trackpad" : "mouse";
    } catch {
      return "mouse";
    }
  });
  const handleChangeNavMode = (mode: CanvasNavMode) => {
    setNavMode(mode);
    try {
      localStorage.setItem("rv_canvas_nav_mode", mode);
    } catch {
      // Storage unavailable (private mode); the choice still applies for this session.
    }
    onToast?.(
      mode === "trackpad"
        ? "Trackpad navigation: scroll to pan, pinch to zoom"
        : "Mouse navigation: wheel zooms, Shift+wheel pans",
      "info"
    );
  };

  // Sync Zen Mode to body class to hide sidebar and statusbar
  useEffect(() => {
    if (isZenMode) {
      document.body.classList.add("rv-zen-mode-active");
    } else {
      document.body.classList.remove("rv-zen-mode-active");
    }
    return () => {
      document.body.classList.remove("rv-zen-mode-active");
    };
  }, [isZenMode]);

  // ── Working alongside another app (desktop shell) & view-only lock ──────────
  const isDesktop = isTauri();
  const [isPinned, setIsPinned] = useState<boolean>(false);
  const [windowOpacity, setWindowOpacityState] = useState<number>(1);
  const [isClickThrough, setIsClickThrough] = useState<boolean>(false);
  const [clickThroughShortcut, setClickThroughShortcut] = useState<string>("Ctrl+Alt+Shift+C");
  // View-only is a UI preference (not stored in the board file): it survives reloads.
  const [viewOnly, setViewOnly] = useState<boolean>(() => {
    try {
      return localStorage.getItem("rv_canvas_view_only") === "1";
    } catch {
      return false;
    }
  });
  const viewOnlyRef = useRef<boolean>(viewOnly);
  viewOnlyRef.current = viewOnly;
  // Compact chrome: while pinned, header / rail / selection toolbar only show near the top edge.
  const [chromeRevealed, setChromeRevealed] = useState<boolean>(false);
  const compactChrome = isDesktop && isPinned;
  const chromeHidden = compactChrome && !chromeRevealed;

  useEffect(() => {
    if (!isDesktop) return;
    void getIsAlwaysOnTop().then(setIsPinned);
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void onClickThroughChanged((enabled) => {
      setIsClickThrough(enabled);
      if (!enabled) onToastRef.current?.("Click-through: Off", "info");
    }).then((un) => {
      if (cancelled) un();
      else unlisten = un;
    });
    return () => {
      cancelled = true;
      unlisten?.();
      // Leaving the canvas must never leave the whole app translucent or unclickable.
      void setWindowOpacity(1);
      void setClickThrough(false);
    };
  }, [isDesktop]);

  useEffect(() => {
    if (!compactChrome) {
      setChromeRevealed(false);
      return;
    }
    const onMove = (e: PointerEvent) => {
      const top = canvasRef.current?.getBoundingClientRect().top ?? 0;
      const y = e.clientY - top;
      // Menus opened from the header keep it visible.
      const menuOpen = Boolean(document.querySelector('.rv-canvas-floating-header [aria-expanded="true"]'));
      setChromeRevealed((prev) => menuOpen || (prev ? y < 110 : y < 48));
    };
    const onLeave = () => setChromeRevealed(false);
    window.addEventListener("pointermove", onMove);
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, [compactChrome]);

  // Track previous canvas rect to compensate for Zen mode sidebar/layout transitions seamlessly
  const lastCanvasRectRef = useRef<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!canvasRef.current) return;
    const newRect = canvasRef.current.getBoundingClientRect();
    if (lastCanvasRectRef.current) {
      const deltaX = lastCanvasRectRef.current.left - newRect.left;
      const deltaY = lastCanvasRectRef.current.top - newRect.top;

      if (deltaX !== 0 || deltaY !== 0) {
        const prev = camera.viewportRef.current;
        camera.setNow({
          ...prev,
          x: Math.round(prev.x + deltaX),
          y: Math.round(prev.y + deltaY),
        });
      }
    }
    lastCanvasRectRef.current = { left: newRect.left, top: newRect.top };
  }, [isZenMode]);

  // Reference Media Wall Drawer Open State
  const [mediaWallOpen, setMediaWallOpen] = useState<boolean>(false);

  // Ghost rectangle shown under the cursor while something is dragged over the canvas.
  const [dropPreview, setDropPreview] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    label: string;
  } | null>(null);


  // Keyboard Shortcuts Cheatsheet Modal
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState<boolean>(false);

  // Radar Mini-Map
  const [isMiniMapOpen, setIsMiniMapOpen] = useState<boolean>(false);

  // Middle mouse click & panning guard for Linux clipboard paste
  const isMiddleMouseDownRef = useRef<boolean>(false);
  const lastMiddleClickTimeRef = useRef<number>(0);

  // Mouse Cursor Tracking for precise Paste & Spawning
  const mouseCanvasPosRef = useRef<{ clientX: number; clientY: number }>({
    clientX: typeof window !== "undefined" ? window.innerWidth / 2 : 0,
    clientY: typeof window !== "undefined" ? window.innerHeight / 2 : 0,
  });

  // Container Dimensions for Radar calculations
  const [containerDimensions, setContainerDimensions] = useState({
    width: typeof window !== "undefined" ? window.innerWidth : 1920,
    height: typeof window !== "undefined" ? window.innerHeight : 1080,
  });

  // Transactional Undo / Redo History Stack
  const {
    canUndo,
    canRedo,
    undo,
    redo,
    pushSnapshot: pushHistorySnapshot,
    resetHistory,
  } = useCanvasHistory(currentBoard?.nodes || [], currentBoard?.groups || [], currentBoard?.edges || []);
  // Snapshots always carry the board's current arrows (callers set currentBoardRef first).
  const pushSnapshot = useCallback(
    (nodes: CanvasNode[], groups: CanvasGroup[] = [], label?: string) =>
      pushHistorySnapshot(nodes, groups, label, currentBoardRef.current?.edges || []),
    [pushHistorySnapshot]
  );

  // Animated dialog state (replaces window.confirm / window.prompt)
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    danger?: boolean;
    confirmLabel?: string;
    onConfirm: () => void;
  }>({ open: false, title: "", message: "", onConfirm: () => {} });
  const [promptDialog, setPromptDialog] = useState<{
    open: boolean;
    title: string;
    label?: string;
    placeholder?: string;
    defaultValue?: string;
    onConfirm: (value: string) => void;
  }>({ open: false, title: "", onConfirm: () => {} });

  const mediaItems = propMediaItems && propMediaItems.length > 0 ? propMediaItems : internalMediaItems;
  const videos = propVideos && propVideos.length > 0 ? propVideos : internalVideos;

  // Scan library media if props are empty
  useEffect(() => {
    if (libraryRoot && (!propMediaItems || propMediaItems.length === 0)) {
      scanMedia(libraryRoot)
        .then((res) => setInternalMediaItems(res.items || []))
        .catch(() => {});
    }
    if (libraryRoot && (!propVideos || propVideos.length === 0)) {
      scanLibrary(libraryRoot)
        .then((res) => setInternalVideos(res.videos || []))
        .catch(() => {});
    }
  }, [libraryRoot, propMediaItems, propVideos]);

  // Viewport Pan / Zoom — imperative fast path; `viewport` is the committed camera,
  // `viewportRef` the live one (see useCanvasViewport).
  const canvasRef = useRef<HTMLDivElement>(null);
  const worldLayerRef = useRef<HTMLDivElement>(null);
  const camera = useCanvasViewport({
    canvasRef,
    worldLayerRef,
    onSettle: (v) => commitViewport(v),
  });
  const { viewport, viewportRef } = camera;

  const isPanningRef = useRef<boolean>(false);
  const panStartRef = useRef<{ x: number; y: number; initialVx: number; initialVy: number }>({
    x: 0,
    y: 0,
    initialVx: 0,
    initialVy: 0,
  });

  // Canvas Tool Mode: "select" for marquee selection, "pan" for direct pen/touch canvas drag
  const [canvasTool, setCanvasTool] = useState<CanvasTool>("select");
  // Multi-Touch tracking for two-finger pinch-zoom and pan
  const activePointersRef = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    zoom: number;
    midX: number;
    midY: number;
    initialVx: number;
    initialVy: number;
  } | null>(null);
  // Load list of boards & initial board
  const loadBoardData = useCallback(
    async (targetId?: string) => {
      try {
        // Wait for unsaved edits to reach disk before reading the board back,
        // otherwise the reload would replace them with the older file.
        if (hasPendingSave()) {
          const saved = await flushPendingSave();
          if (!saved) {
            onToastRef.current?.("Board not reloaded: unsaved changes could not be saved yet.", "error");
            return;
          }
        }

        const boardsRes = await fetchBoards(libraryRoot);
        setBoards(boardsRes.boards);

        const firstBoard = boardsRes.boards[0];
        const idToLoad = targetId || boardIdParam || (firstBoard ? firstBoard.id : "main_board");
        const boardRes = await fetchBoard(libraryRoot, idToLoad);
        setCurrentBoard(boardRes.board);
        currentBoardRef.current = boardRes.board;
        resetHistory(boardRes.board.nodes || [], boardRes.board.groups || [], boardRes.board.edges || []);
        camera.setNow(boardRes.board.viewport || { x: 0, y: 0, zoom: 1.0 });
        markBoardSaved(boardRes.board);
      } catch (err: any) {
        onToastRef.current?.(err.message || "Failed to load canvas board.", "error");
      }
    },
    [libraryRoot, boardIdParam, flushPendingSave, resetHistory]
  );

  const currentBoardIdRef = useRef<string | null>(null);
  currentBoardIdRef.current = currentBoard?.id || null;

  useEffect(() => {
    if (libraryRoot) {
      loadBoardData();
    }
  }, [libraryRoot, loadBoardData]);

  // Listen for media reorganization events to refresh board nodes if media was moved
  useEffect(() => {
    const handleMediaMoved = () => {
      if (libraryRoot) {
        loadBoardData(currentBoardIdRef.current || undefined);
      }
    };
    window.addEventListener("rv-media-moved", handleMediaMoved);
    return () => window.removeEventListener("rv-media-moved", handleMediaMoved);
  }, [libraryRoot, loadBoardData]);


  // Commit Viewport Changes to Board State (pure camera navigation, does not trigger autosave)
  const commitViewport = useCallback(
    (finalViewport: CanvasViewport) => {
      setCurrentBoard((prev) => {
        if (!prev) return prev;
        const updatedBoard: CanvasBoard = {
          ...prev,
          viewport: finalViewport,
        };
        currentBoardRef.current = updatedBoard;
        return updatedBoard;
      });
    },
    []
  );

  // Update Board Nodes (with optional history tracking label)
  const updateNodes = useCallback(
    (updater: (prevNodes: CanvasNode[]) => CanvasNode[], actionLabel?: string) => {
      setCurrentBoard((prev) => {
        const board = prev || {
          id: currentBoardIdRef.current || "main_board",
          name: "Main Board",
          nodes: [],
          groups: [],
          viewport: viewportRef.current,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        const newNodes = updater(board.nodes || []);
        const updatedBoard: CanvasBoard = {
          ...board,
          nodes: newNodes,
          viewport: viewportRef.current,
        };
        // Arrows die with either of their nodes.
        if (board.edges?.length) {
          const ids = new Set(newNodes.map((n) => n.id));
          const edges = board.edges.filter((ed) => ids.has(ed.from) && ids.has(ed.to));
          if (edges.length !== board.edges.length) updatedBoard.edges = edges;
        }
        currentBoardRef.current = updatedBoard;
        pushSnapshot(newNodes, board.groups || [], actionLabel);
        scheduleDebouncedSave(updatedBoard, 1000);
        return updatedBoard;
      });
    },
    [scheduleDebouncedSave, pushSnapshot]
  );

  // Smooth camera glide / stop — provided by useCanvasViewport (no per-frame re-render).
  const stopViewportAnimation = camera.stopAnimation;
  const animateViewportTo = camera.animateTo;

  // Smooth Layout Glider for batch organization (Auto-Pack, Alignment, Distribute, Normalization)
  const layoutAnimRef = useRef<number | null>(null);

  const stopLayoutAnimation = useCallback(() => {
    if (layoutAnimRef.current !== null) {
      cancelAnimationFrame(layoutAnimRef.current);
      layoutAnimRef.current = null;
    }
  }, []);

  const animateNodesLayout = useCallback(
    (
      computeTargetNodes: (current: CanvasNode[]) => CanvasNode[],
      actionLabel?: string,
      durationMs: number = 240
    ) => {
      stopLayoutAnimation();

      const currentNodes = currentBoardRef.current?.nodes || [];
      if (currentNodes.length === 0) return;

      const targetNodes = computeTargetNodes(currentNodes);

      const startMap = new Map<
        string,
        { x: number; y: number; width: number; height: number; rotation: number }
      >();
      for (const n of currentNodes) {
        startMap.set(n.id, {
          x: n.x,
          y: n.y,
          width: n.width,
          height: n.height,
          rotation: n.rotation || 0,
        });
      }

      const startTime = performance.now();
      const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

      const frame = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const ease = easeOutCubic(progress);

        if (progress < 1) {
          const interpolatedNodes = targetNodes.map((target) => {
            const start = startMap.get(target.id);
            if (!start) return target;

            return {
              ...target,
              x: Math.round(start.x + (target.x - start.x) * ease),
              y: Math.round(start.y + (target.y - start.y) * ease),
              width: Math.round(start.width + (target.width - start.width) * ease),
              height: Math.round(start.height + (target.height - start.height) * ease),
              rotation: Number(
                (start.rotation + ((target.rotation || 0) - start.rotation) * ease).toFixed(1)
              ),
            };
          });

          setCurrentBoard((prev) => {
            if (!prev) return prev;
            const updated = { ...prev, nodes: interpolatedNodes };
            currentBoardRef.current = updated;
            return updated;
          });

          layoutAnimRef.current = requestAnimationFrame(frame);
        } else {
          layoutAnimRef.current = null;
          updateNodes(() => targetNodes, actionLabel);
        }
      };

      layoutAnimRef.current = requestAnimationFrame(frame);
    },
    [stopLayoutAnimation, updateNodes]
  );

  useEffect(() => {
    return () => {
      stopViewportAnimation();
      stopLayoutAnimation();
    };
  }, [stopViewportAnimation, stopLayoutAnimation]);

  // Transactional Undo / Redo Handlers
  const handleUndo = useCallback(() => {
    const prevSnap = undo();
    if (prevSnap && currentBoardRef.current) {
      const updated: CanvasBoard = {
        ...currentBoardRef.current,
        nodes: prevSnap.nodes,
        groups: prevSnap.groups || currentBoardRef.current.groups,
        edges: prevSnap.edges || currentBoardRef.current.edges,
      };
      setCurrentBoard(updated);
      currentBoardRef.current = updated;
      scheduleDebouncedSave(updated, 800);
      onToast?.(prevSnap.label ? `Undo: ${prevSnap.label}` : "Undo", "info");
    }
  }, [undo, scheduleDebouncedSave, onToast]);

  const handleRedo = useCallback(() => {
    const nextSnap = redo();
    if (nextSnap && currentBoardRef.current) {
      const updated: CanvasBoard = {
        ...currentBoardRef.current,
        nodes: nextSnap.nodes,
        groups: nextSnap.groups || currentBoardRef.current.groups,
        edges: nextSnap.edges || currentBoardRef.current.edges,
      };
      setCurrentBoard(updated);
      currentBoardRef.current = updated;
      scheduleDebouncedSave(updated, 800);
      onToast?.(nextSnap.label ? `Redo: ${nextSnap.label}` : "Redo", "info");
    }
  }, [redo, scheduleDebouncedSave, onToast]);

  // Selection & Grouping State
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [isSelecting, setIsSelecting] = useState<boolean>(false);
  const [selectionStart, setSelectionStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [selectionCurrent, setSelectionCurrent] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const dragStartPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());

  // Helper to select node (with Shift/Ctrl multi-selection support & group auto-selection)
  const handleSelectNode = useCallback(
    (nodeId: string, isMultiKey: boolean) => {
      setSelectedNodeIds((prev) => {
        if (isMultiKey) {
          if (prev.includes(nodeId)) {
            return prev.filter((id) => id !== nodeId);
          }
          return [...prev, nodeId];
        }

        const clickedNode = currentBoardRef.current?.nodes.find((n) => n.id === nodeId);
        if (clickedNode?.groupId) {
          const groupNodeIds = (currentBoardRef.current?.nodes || [])
            .filter((n) => n.groupId === clickedNode.groupId)
            .map((n) => n.id);
          return Array.from(new Set([nodeId, ...groupNodeIds]));
        }

        return [nodeId];
      });
    },
    []
  );

  // Grouping Actions
  const handleGroupSelected = useCallback(() => {
    if (selectedNodeIds.length === 0 || !currentBoard) return;

    const newGroupId = `group-${Date.now()}`;
    const nextGroupNum = (currentBoard.groups?.length || 0) + 1;
    const newGroup: CanvasGroup = {
      id: newGroupId,
      title: `Reference Group ${nextGroupNum}`,
      color: "var(--accent)",
    };

    const updatedNodes = currentBoard.nodes.map((n) =>
      selectedNodeIds.includes(n.id) ? { ...n, groupId: newGroupId } : n
    );

    const updatedGroups = [...(currentBoard.groups || []), newGroup];
    const updatedBoard: CanvasBoard = {
      ...currentBoard,
      nodes: updatedNodes,
      groups: updatedGroups,
      viewport: viewportRef.current,
    };

    setCurrentBoard(updatedBoard);
    scheduleDebouncedSave(updatedBoard, 1000);
    onToast?.(`Grouped ${selectedNodeIds.length} items into ${newGroup.title}`, "success");
  }, [selectedNodeIds, currentBoard, scheduleDebouncedSave, onToast]);

  const handleUngroupSelected = useCallback(() => {
    if (selectedNodeIds.length === 0 || !currentBoard) return;

    const updatedNodes = currentBoard.nodes.map((n) =>
      selectedNodeIds.includes(n.id) ? { ...n, groupId: undefined } : n
    );

    // Filter out groups with 0 remaining nodes
    const activeGroupIds = new Set(updatedNodes.map((n) => n.groupId).filter(Boolean));
    const updatedGroups = (currentBoard.groups || []).filter((g) => activeGroupIds.has(g.id));

    const updatedBoard: CanvasBoard = {
      ...currentBoard,
      nodes: updatedNodes,
      groups: updatedGroups,
      viewport: viewportRef.current,
    };

    setCurrentBoard(updatedBoard);
    scheduleDebouncedSave(updatedBoard, 1000);
    onToast?.("Ungrouped selected items", "success");
  }, [selectedNodeIds, currentBoard, scheduleDebouncedSave, onToast]);

  // Patch one group (rename / colour / collapse) as a single undoable step.
  const handleUpdateGroup = useCallback(
    (groupId: string, patch: Partial<CanvasGroup>, label: string) => {
      if (viewOnlyRef.current) return;
      setCurrentBoard((prev) => {
        if (!prev) return prev;
        const groups = (prev.groups || []).map((g) => (g.id === groupId ? { ...g, ...patch } : g));
        const updatedBoard: CanvasBoard = { ...prev, groups, viewport: viewportRef.current };
        currentBoardRef.current = updatedBoard;
        pushSnapshot(prev.nodes, groups, label);
        scheduleDebouncedSave(updatedBoard, 1000);
        return updatedBoard;
      });
    },
    [pushSnapshot, scheduleDebouncedSave]
  );

  const handleToggleGroupCollapsed = useCallback(
    (groupId: string) => {
      const group = currentBoardRef.current?.groups?.find((g) => g.id === groupId);
      if (!group) return;
      const collapsed = !group.collapsed;
      handleUpdateGroup(groupId, { collapsed }, collapsed ? "Collapse Group" : "Expand Group");
      if (collapsed) {
        // Hidden members shouldn't stay selected.
        const memberIds = new Set(
          (currentBoardRef.current?.nodes || []).filter((n) => n.groupId === groupId).map((n) => n.id)
        );
        setSelectedNodeIds((prev) => prev.filter((id) => !memberIds.has(id)));
      }
    },
    [handleUpdateGroup]
  );

  // Multi-Node Drag Handlers (with Alt + Drag Duplicate support)
  const handleStartDragSelectedNodes = useCallback(
    (targetNodeId: string, isAltClone: boolean = false) => {
      stopLayoutAnimation();
      if (viewOnlyRef.current) {
        dragStartPositionsRef.current = new Map();
        return;
      }
      let targetIds = selectedNodeIds.includes(targetNodeId)
        ? selectedNodeIds
        : [targetNodeId];

      const targetNode = currentBoardRef.current?.nodes.find((n) => n.id === targetNodeId);
      if (targetNode?.groupId) {
        const gNodeIds = (currentBoardRef.current?.nodes || [])
          .filter((n) => n.groupId === targetNode.groupId)
          .map((n) => n.id);
        targetIds = Array.from(new Set([...targetIds, ...gNodeIds]));
      }

      if (isAltClone && currentBoardRef.current) {
        const originalNodes = currentBoardRef.current.nodes.filter((n) => targetIds.includes(n.id));
        const maxZ = Math.max(0, ...currentBoardRef.current.nodes.map((n) => n.zIndex || 0));
        const clonedNodes: CanvasNode[] = [];
        const clonedIds: string[] = [];

        originalNodes.forEach((n, idx) => {
          const newId = `${n.type}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
          clonedIds.push(newId);
          clonedNodes.push({
            ...n,
            id: newId,
            zIndex: maxZ + 1 + idx,
          });
        });

        updateNodes((prev) => [...prev, ...clonedNodes], "Clone Elements");
        targetIds = clonedIds;
        setSelectedNodeIds(clonedIds);
      } else {
        setSelectedNodeIds(targetIds);
      }

      const posMap = new Map<string, { x: number; y: number }>();
      for (const id of targetIds) {
        const n = currentBoardRef.current?.nodes.find((item) => item.id === id);
        if (n) posMap.set(id, { x: n.x, y: n.y });
      }
      dragStartPositionsRef.current = posMap;
    },
    [selectedNodeIds, updateNodes]
  );

  const handleDragSelectedNodesDelta = useCallback(
    (deltaX: number, deltaY: number, e?: React.PointerEvent) => {
      setCurrentBoard((prev) => {
        if (!prev) return prev;

        const draggedNodes = prev.nodes.filter((n) => dragStartPositionsRef.current.has(n.id));
        const staticNodes = prev.nodes.filter(
          (n) => !dragStartPositionsRef.current.has(n.id) && !isNodeHidden(n, prev)
        );

        let effectiveDeltaX = deltaX;
        let effectiveDeltaY = deltaY;

        // Apply magnetic snapping if enabled and Alt key is not pressed
        if (isSnappingEnabledRef.current && (!e || !e.altKey)) {
          const snap = calculateSnapping(
            draggedNodes.map((n) => {
              const init = dragStartPositionsRef.current.get(n.id) || { x: n.x, y: n.y };
              return { ...n, x: init.x, y: init.y };
            }),
            staticNodes,
            deltaX,
            deltaY,
            viewportRef.current.zoom
          );
          effectiveDeltaX = snap.deltaX;
          effectiveDeltaY = snap.deltaY;
          setActiveSnapGuides(snap.guideLines);
        } else {
          setActiveSnapGuides([]);
        }

        const updatedNodes = prev.nodes.map((n) => {
          const init = dragStartPositionsRef.current.get(n.id);
          if (init) {
            return {
              ...n,
              x: Math.round(init.x + effectiveDeltaX),
              y: Math.round(init.y + effectiveDeltaY),
            };
          }
          return n;
        });
        currentBoardRef.current = { ...prev, nodes: updatedNodes };
        return { ...prev, nodes: updatedNodes };
      });
    },
    []
  );

  const handleDragSelectedNodesEnd = useCallback(() => {
    setActiveSnapGuides([]);
    if (currentBoardRef.current) {
      pushSnapshot(
        currentBoardRef.current.nodes,
        currentBoardRef.current.groups || [],
        "Move Elements"
      );
      scheduleDebouncedSave(currentBoardRef.current, 1000);
    }
  }, [scheduleDebouncedSave, pushSnapshot]);

  // Multi-selection uniform scaling (bounding-box corner handles)
  const scaleStartRef = useRef<
    Map<
      string,
      { x: number; y: number; width: number; height: number; origWidth?: number; origHeight?: number; fontSize?: number }
    >
  >(new Map());

  const handleScaleSelectionStart = useCallback(() => {
    stopLayoutAnimation();
    const map = new Map<
      string,
      { x: number; y: number; width: number; height: number; origWidth?: number; origHeight?: number; fontSize?: number }
    >();
    for (const n of currentBoardRef.current?.nodes || []) {
      if (selectedNodeIds.includes(n.id)) {
        map.set(n.id, {
          x: n.x,
          y: n.y,
          width: n.width,
          height: n.height,
          origWidth: n.origWidth,
          origHeight: n.origHeight,
          fontSize: n.fontSize,
        });
      }
    }
    scaleStartRef.current = map;
  }, [selectedNodeIds, stopLayoutAnimation]);

  const handleScaleSelection = useCallback((factor: number, anchorX: number, anchorY: number) => {
    setCurrentBoard((prev) => {
      if (!prev) return prev;
      const start = scaleStartRef.current;
      const nodes = prev.nodes.map((n) => {
        const s = start.get(n.id);
        if (!s) return n;
        return {
          ...n,
          x: Math.round(anchorX + (s.x - anchorX) * factor),
          y: Math.round(anchorY + (s.y - anchorY) * factor),
          width: Math.max(8, Math.round(s.width * factor)),
          height: Math.max(8, Math.round(s.height * factor)),
          ...(s.origWidth ? { origWidth: Math.round(s.origWidth * factor) } : {}),
          ...(s.origHeight ? { origHeight: Math.round(s.origHeight * factor) } : {}),
          ...((n.type === "text" || n.type === "checklist") && s.fontSize ? { fontSize: Math.max(8, Math.round(s.fontSize * factor)) } : {}),
        };
      });
      const next = { ...prev, nodes };
      currentBoardRef.current = next;
      return next;
    });
  }, []);

  const handleScaleSelectionEnd = useCallback(() => {
    scaleStartRef.current = new Map();
    if (currentBoardRef.current) {
      pushSnapshot(currentBoardRef.current.nodes, currentBoardRef.current.groups || [], "Scale Selection");
      scheduleDebouncedSave(currentBoardRef.current, 1000);
    }
  }, [pushSnapshot, scheduleDebouncedSave]);

  // Duplicate Selected Nodes (Ctrl+D)
  const handleDuplicateSelected = useCallback(() => {
    if (selectedNodeIds.length === 0 || !currentBoardRef.current) return;
    const currentNodes = currentBoardRef.current.nodes;
    const targets = currentNodes.filter((n) => selectedNodeIds.includes(n.id));
    if (targets.length === 0) return;

    const maxZ = Math.max(0, ...currentNodes.map((n) => n.zIndex || 0));
    const newNodes: CanvasNode[] = [];
    const newIds: string[] = [];

    targets.forEach((n, idx) => {
      const newId = `${n.type}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      newIds.push(newId);
      newNodes.push({
        ...n,
        id: newId,
        x: n.x + 24,
        y: n.y + 24,
        zIndex: maxZ + 1 + idx,
      });
    });

    updateNodes((prev) => [...prev, ...newNodes], "Duplicate Selection");
    setSelectedNodeIds(newIds);
    onToast?.(`Duplicated ${targets.length} element(s)`, "success");
  }, [selectedNodeIds, updateNodes, onToast]);

  // Delete Selected Nodes Helper
  const handleDeleteNode = useCallback(
    (nodeId?: string) => {
      let idsToDelete = nodeId ? [nodeId] : selectedNodeIds;
      if (nodeId && selectedNodeIds.includes(nodeId) && selectedNodeIds.length > 1) {
        idsToDelete = selectedNodeIds;
      }
      if (idsToDelete.length === 0) return;

      updateNodes((prev) => prev.filter((n) => !idsToDelete.includes(n.id)));
      setSelectedNodeIds((prev) => prev.filter((id) => !idsToDelete.includes(id)));
      onToast?.(`Deleted ${idsToDelete.length} element(s)`, "info");
    },
    [selectedNodeIds, updateNodes, onToast]
  );

  // ── Arrows (edges) ──────────────────────────────────────────────────────
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectPreview, setConnectPreview] = useState<ConnectPreview | null>(null);

  // Selecting nodes drops the arrow selection (one selection kind at a time).
  useEffect(() => {
    if (selectedNodeIds.length > 0) setSelectedEdgeId(null);
  }, [selectedNodeIds]);

  const updateEdges = useCallback(
    (updater: (prev: CanvasEdge[]) => CanvasEdge[], actionLabel: string) => {
      if (viewOnlyRef.current) return;
      setCurrentBoard((prev) => {
        if (!prev) return prev;
        const edges = updater(prev.edges || []);
        const updatedBoard: CanvasBoard = { ...prev, edges, viewport: viewportRef.current };
        currentBoardRef.current = updatedBoard;
        pushSnapshot(prev.nodes, prev.groups || [], actionLabel);
        scheduleDebouncedSave(updatedBoard, 1000);
        return updatedBoard;
      });
    },
    [pushSnapshot, scheduleDebouncedSave]
  );

  const handleAddEdge = useCallback(
    (from: string, to: string) => {
      if (from === to) return;
      const existing = currentBoardRef.current?.edges || [];
      if (existing.some((ed) => ed.from === from && ed.to === to)) {
        onToastRef.current?.("Those items are already connected", "info");
        return;
      }
      const id = `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      updateEdges((prev) => [...prev, { id, from, to, style: "curved", heads: "end" }], "Add Arrow");
    },
    [updateEdges]
  );

  const handlePatchEdge = useCallback(
    (edgeId: string, patch: Partial<CanvasEdge>, label: string) => {
      updateEdges((prev) => prev.map((ed) => (ed.id === edgeId ? { ...ed, ...patch } : ed)), label);
    },
    [updateEdges]
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      updateEdges((prev) => prev.filter((ed) => ed.id !== edgeId), "Delete Arrow");
      setSelectedEdgeId((prev) => (prev === edgeId ? null : prev));
    },
    [updateEdges]
  );

  const handleEditEdgeLabel = useCallback(
    (edgeId: string) => {
      if (viewOnlyRef.current) return;
      const edge = currentBoardRef.current?.edges?.find((ed) => ed.id === edgeId);
      if (!edge) return;
      setSelectedNodeIds([]);
      setSelectedEdgeId(edgeId);
      setPromptDialog({
        open: true,
        title: edge.label ? "Edit Arrow Label" : "Add Arrow Label",
        label: "Label",
        placeholder: "e.g. lighting reference for",
        defaultValue: edge.label || "",
        onConfirm: (value) => {
          setPromptDialog((prev) => ({ ...prev, open: false }));
          handlePatchEdge(edgeId, { label: value.trim() || undefined }, "Arrow Label");
        },
      });
    },
    [handlePatchEdge]
  );

  const handleSelectEdge = useCallback((edgeId: string) => {
    setSelectedNodeIds([]);
    setSelectedEdgeId(edgeId);
  }, []);

  /** Chain-connect the selected nodes in the order they were selected. */
  const handleConnectSelected = useCallback(() => {
    const ids = selectedNodeIds.filter((id) => currentBoardRef.current?.nodes.some((n) => n.id === id));
    if (ids.length < 2) return;
    const existing = currentBoardRef.current?.edges || [];
    const stamp = Date.now();
    const added: CanvasEdge[] = [];
    for (let i = 0; i < ids.length - 1; i++) {
      const from = ids[i]!;
      const to = ids[i + 1]!;
      if (existing.some((ed) => ed.from === from && ed.to === to)) continue;
      added.push({ id: `edge-${stamp}-${i}-${Math.random().toString(36).slice(2, 6)}`, from, to, style: "curved", heads: "end" });
    }
    if (added.length === 0) {
      onToastRef.current?.("Those items are already connected", "info");
      return;
    }
    updateEdges((prev) => [...prev, ...added], added.length > 1 ? "Connect Selection" : "Add Arrow");
    onToastRef.current?.(`Added ${added.length} arrow${added.length > 1 ? "s" : ""}`, "success");
  }, [selectedNodeIds, updateEdges]);

  const navigate = useVaultNavigate();

  // Artist Inspection Handlers (Batch or Single Node)
  const handleFlipHorizontal = useCallback(
    (nodeId?: string) => {
      let ids = nodeId ? [nodeId] : selectedNodeIds;
      if (nodeId && selectedNodeIds.includes(nodeId) && selectedNodeIds.length > 1) {
        ids = selectedNodeIds;
      }
      if (ids.length === 0) return;
      updateNodes((prev) =>
        prev.map((n) => (ids.includes(n.id) ? { ...n, flipH: !n.flipH } : n))
      );
    },
    [selectedNodeIds, updateNodes]
  );

  const handleFlipVertical = useCallback(
    (nodeId?: string) => {
      let ids = nodeId ? [nodeId] : selectedNodeIds;
      if (nodeId && selectedNodeIds.includes(nodeId) && selectedNodeIds.length > 1) {
        ids = selectedNodeIds;
      }
      if (ids.length === 0) return;
      updateNodes((prev) =>
        prev.map((n) => (ids.includes(n.id) ? { ...n, flipV: !n.flipV } : n))
      );
    },
    [selectedNodeIds, updateNodes]
  );

  const handleToggleGrayscale = useCallback(
    (nodeId?: string) => {
      let ids = nodeId ? [nodeId] : selectedNodeIds;
      if (nodeId && selectedNodeIds.includes(nodeId) && selectedNodeIds.length > 1) {
        ids = selectedNodeIds;
      }
      if (ids.length === 0) return;
      updateNodes((prev) =>
        prev.map((n) => (ids.includes(n.id) ? { ...n, grayscale: !n.grayscale } : n))
      );
    },
    [selectedNodeIds, updateNodes]
  );

  const handleToggleHighContrast = useCallback(
    (nodeId?: string) => {
      let ids = nodeId ? [nodeId] : selectedNodeIds;
      if (nodeId && selectedNodeIds.includes(nodeId) && selectedNodeIds.length > 1) {
        ids = selectedNodeIds;
      }
      if (ids.length === 0) return;
      updateNodes((prev) =>
        prev.map((n) => {
          if (!ids.includes(n.id)) return n;
          const isHigh = (n.contrast || 100) > 120;
          return { ...n, contrast: isHigh ? 100 : 160 };
        })
      );
    },
    [selectedNodeIds, updateNodes]
  );

  const handleToggleInvert = useCallback(
    (nodeId?: string) => {
      let ids = nodeId ? [nodeId] : selectedNodeIds;
      if (nodeId && selectedNodeIds.includes(nodeId) && selectedNodeIds.length > 1) {
        ids = selectedNodeIds;
      }
      if (ids.length === 0) return;
      updateNodes((prev) =>
        prev.map((n) => (ids.includes(n.id) ? { ...n, invert: !n.invert } : n))
      );
    },
    [selectedNodeIds, updateNodes]
  );

  const handleRotateClockwise = useCallback(
    (nodeId?: string) => {
      let ids = nodeId ? [nodeId] : selectedNodeIds;
      if (nodeId && selectedNodeIds.includes(nodeId) && selectedNodeIds.length > 1) {
        ids = selectedNodeIds;
      }
      if (ids.length === 0) return;
      updateNodes((prev) =>
        prev.map((n) =>
          ids.includes(n.id)
            ? { ...n, rotation: ((n.rotation || 0) + 90) % 360 }
            : n
        )
      );
    },
    [selectedNodeIds, updateNodes]
  );

  const handleRotateCounterClockwise = useCallback(
    (nodeId?: string) => {
      let ids = nodeId ? [nodeId] : selectedNodeIds;
      if (nodeId && selectedNodeIds.includes(nodeId) && selectedNodeIds.length > 1) {
        ids = selectedNodeIds;
      }
      if (ids.length === 0) return;
      updateNodes((prev) =>
        prev.map((n) =>
          ids.includes(n.id)
            ? { ...n, rotation: ((n.rotation || 0) - 90 + 360) % 360 }
            : n
        )
      );
    },
    [selectedNodeIds, updateNodes]
  );

  const handleRotateStep = useCallback(
    (deltaDeg: number) => {
      if (selectedNodeIds.length === 0) return;
      updateNodes((prev) =>
        prev.map((n) =>
          selectedNodeIds.includes(n.id)
            ? { ...n, rotation: ((n.rotation || 0) + deltaDeg + 360) % 360 }
            : n
        )
      );
    },
    [selectedNodeIds, updateNodes]
  );

  const handleResetAdjustments = useCallback(
    (nodeId?: string) => {
      let ids = nodeId ? [nodeId] : selectedNodeIds;
      if (nodeId && selectedNodeIds.includes(nodeId) && selectedNodeIds.length > 1) {
        ids = selectedNodeIds;
      }
      if (ids.length === 0) return;
      animateNodesLayout(
        (prev) =>
          prev.map((n) => {
            if (!ids.includes(n.id)) return n;
            const origW = n.origWidth || (n.crop ? Math.round(n.width / n.crop.width) : n.width);
            const origH = n.origHeight || (n.crop ? Math.round(n.height / n.crop.height) : n.height);
            return {
              ...n,
              width: origW,
              height: origH,
              origWidth: origW,
              origHeight: origH,
              flipH: false,
              flipV: false,
              grayscale: false,
              contrast: 100,
              invert: false,
              opacity: 1,
              rotation: 0,
              crop: undefined,
            };
          }),
        "Reset Adjustments"
      );
    },
    [animateNodesLayout, selectedNodeIds]
  );

  // Auto-Pack Nodes (PureRef standard 'Ctrl+P')
  const handleAutoPack = useCallback(() => {
    if (!currentBoardRef.current || currentBoardRef.current.nodes.length === 0) return;

    const selective = selectedNodeIds.length > 1 ? selectedNodeIds : undefined;
    animateNodesLayout(
      (nodes) => autoPackNodes(nodes, selective, { gap: 24, targetAspectRatio: 1.6 }),
      selective
        ? `Auto-packed ${selective.length} selected elements`
        : `Auto-packed all ${currentBoardRef.current.nodes.length} canvas elements`
    );
    onToast?.(
      selective
        ? `Auto-packed ${selective.length} selected elements`
        : `Auto-packed all ${currentBoardRef.current.nodes.length} canvas elements`,
      "success"
    );
  }, [animateNodesLayout, onToast, selectedNodeIds]);

  // Alignment Tools (Left, CenterX, Right, Top, CenterY, Bottom)
  const handleAlign = useCallback(
    (alignment: AlignmentType) => {
      if (selectedNodeIds.length < 2) return;
      animateNodesLayout(
        (prev) => alignNodes(prev, selectedNodeIds, alignment),
        `Aligned ${selectedNodeIds.length} items (${alignment})`
      );
      onToast?.(`Aligned ${selectedNodeIds.length} items (${alignment})`, "info");
    },
    [animateNodesLayout, onToast, selectedNodeIds]
  );

  // Distribution Tools (Horizontal, Vertical)
  const handleDistribute = useCallback(
    (direction: DistributionType) => {
      if (selectedNodeIds.length < 3) {
        onToast?.("Select at least 3 items to distribute", "info");
        return;
      }
      animateNodesLayout(
        (prev) => distributeNodes(prev, selectedNodeIds, direction),
        `Distributed ${selectedNodeIds.length} items ${direction}`
      );
      onToast?.(`Distributed ${selectedNodeIds.length} items ${direction}`, "info");
    },
    [animateNodesLayout, onToast, selectedNodeIds]
  );

  // Dimension Normalization Tools (Match Width, Match Height, Normalize Scale)
  const handleNormalize = useCallback(
    (mode: NormalizeDimensionType) => {
      if (selectedNodeIds.length < 2) return;
      animateNodesLayout(
        (prev) => normalizeNodeDimensions(prev, selectedNodeIds, mode),
        mode === "matchWidth"
          ? "Matched widths across selection"
          : mode === "matchHeight"
          ? "Matched heights across selection"
          : "Normalized scales"
      );
      onToast?.(
        mode === "matchWidth"
          ? "Matched widths across selection"
          : mode === "matchHeight"
          ? "Matched heights across selection"
          : "Normalized scales",
        "info"
      );
    },
    [animateNodesLayout, onToast, selectedNodeIds]
  );

  // Extract Dominant Harmonic Color Palette from Media Node (Ctrl+Alt+P)
  const handleExtractPalette = useCallback(
    async (targetNode?: CanvasNode | null) => {
      const node =
        targetNode ||
        (selectedNodeIds.length === 1
          ? currentBoard?.nodes.find((n) => n.id === selectedNodeIds[0])
          : null);
      if (!node || (node.type !== "image" && node.type !== "video") || !node.relativePath) {
        onToast?.("Please select an image or video to extract a palette", "info");
        return;
      }

      onToast?.("Extracting dominant harmonic palette...", "info");
      const result = await extractAndSpawnPalette(node, libraryRoot);
      if (!result) {
        onToast?.("Failed to extract color palette from image", "error");
        return;
      }

      setCurrentBoard((prev) => {
        if (!prev) return prev;
        const finalNodes = [...prev.nodes, result.paletteNode];

        const updatedBoard: CanvasBoard = {
          ...prev,
          nodes: finalNodes,
        };
        currentBoardRef.current = updatedBoard;
        scheduleDebouncedSave(updatedBoard, 1000);
        return updatedBoard;
      });

      // Select the newly spawned color palette node
      setSelectedNodeIds([result.paletteNode.id]);
      onToast?.(`Extracted ${result.paletteNode.colors?.length || 0} colors into a palette card!`, "success");
    },
    [currentBoard?.nodes, libraryRoot, onToast, scheduleDebouncedSave, selectedNodeIds]
  );

  // Toggle Live Color Eyedropper (I)
  const handleToggleEyedropper = useCallback(() => {
    setIsEyedropperActive((prev) => {
      const next = !prev;
      if (next) {
        onToast?.("Eyedropper active • Click image to sample color (Esc to cancel)", "info");
      } else {
        setEyedropperHoverColor(null);
      }
      return next;
    });
  }, [onToast]);

  // Fit all nodes into screen viewport with comfortable padding (PureRef standard 'F' key)
  const handleFitToScreen = useCallback(() => {
    const nodes = currentBoard?.nodes || [];
    if (!canvasRef.current || nodes.length === 0) {
      const resetV = { x: 0, y: 0, zoom: 1.0 };
      animateViewportTo(resetV);
      return;
    }

    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const maxX = Math.max(...nodes.map((n) => n.x + n.width));
    const maxY = Math.max(...nodes.map((n) => n.y + n.height));

    const boardWidth = Math.max(100, maxX - minX);
    const boardHeight = Math.max(100, maxY - minY);

    const containerRect = canvasRef.current.getBoundingClientRect();
    const availableWidth = Math.max(200, containerRect.width - 120);
    const availableHeight = Math.max(200, containerRect.height - 120);

    const fitZoom = Math.min(
      1.5,
      Math.max(CANVAS_MIN_ZOOM, Math.min(availableWidth / boardWidth, availableHeight / boardHeight))
    );

    const centerX = minX + boardWidth / 2;
    const centerY = minY + boardHeight / 2;

    const newX = Math.round(containerRect.width / 2 - centerX * fitZoom);
    const newY = Math.round(containerRect.height / 2 - centerY * fitZoom);

    const newViewport = {
      x: newX,
      y: newY,
      zoom: Number(fitZoom.toFixed(3)),
    };

    animateViewportTo(newViewport);
  }, [animateViewportTo, currentBoard?.nodes]);

  // Frame Selected (F) or Fit All if none selected
  const handleFitSelectedOrAll = useCallback(() => {
    const nodes = currentBoardRef.current?.nodes || [];
    if (!canvasRef.current || nodes.length === 0) {
      handleFitToScreen();
      return;
    }

    const targetNodes =
      selectedNodeIds.length > 0
        ? nodes.filter((n) => selectedNodeIds.includes(n.id))
        : nodes;

    if (targetNodes.length === 0) {
      handleFitToScreen();
      return;
    }

    const minX = Math.min(...targetNodes.map((n) => n.x));
    const minY = Math.min(...targetNodes.map((n) => n.y));
    const maxX = Math.max(...targetNodes.map((n) => n.x + n.width));
    const maxY = Math.max(...targetNodes.map((n) => n.y + n.height));

    const boardWidth = Math.max(100, maxX - minX);
    const boardHeight = Math.max(100, maxY - minY);

    const containerRect = canvasRef.current.getBoundingClientRect();
    const availableWidth = Math.max(200, containerRect.width - 140);
    const availableHeight = Math.max(200, containerRect.height - 140);

    const fitZoom = Math.min(
      2.5,
      Math.max(CANVAS_MIN_ZOOM, Math.min(availableWidth / boardWidth, availableHeight / boardHeight))
    );

    const centerX = minX + boardWidth / 2;
    const centerY = minY + boardHeight / 2;

    const newX = Math.round(containerRect.width / 2 - centerX * fitZoom);
    const newY = Math.round(containerRect.height / 2 - centerY * fitZoom);

    const newViewport = {
      x: newX,
      y: newY,
      zoom: Number(fitZoom.toFixed(3)),
    };

    animateViewportTo(newViewport);
  }, [animateViewportTo, handleFitToScreen, selectedNodeIds]);

  // Zoom keeping the world point under the viewport center fixed (buttons, reset).
  const zoomAroundCenter = useCallback(
    (getNextZoom: (current: number) => number, durationMs: number = 180) => {
      const currentV = viewportRef.current;
      const nextZoom = Number(clampZoom(getNextZoom(currentV.zoom)).toFixed(3));
      const rect = canvasRef.current?.getBoundingClientRect();
      const cx = rect ? rect.width / 2 : 0;
      const cy = rect ? rect.height / 2 : 0;
      const worldX = (cx - currentV.x) / currentV.zoom;
      const worldY = (cy - currentV.y) / currentV.zoom;
      animateViewportTo(
        {
          x: Math.round(cx - worldX * nextZoom),
          y: Math.round(cy - worldY * nextZoom),
          zoom: nextZoom,
        },
        durationMs
      );
    },
    [animateViewportTo]
  );

  // Restore a node's full (uncropped) frame without touching its other adjustments.
  const handleResetCrop = useCallback(
    (nodeId: string) => {
      animateNodesLayout(
        (prev) =>
          prev.map((n) => {
            if (n.id !== nodeId || !n.crop) return n;
            const origW = n.origWidth || Math.round(n.width / n.crop.width);
            const origH = n.origHeight || Math.round(n.height / n.crop.height);
            return { ...n, width: origW, height: origH, crop: undefined };
          }),
        "Reset Crop"
      );
    },
    [animateNodesLayout]
  );

  // Lock / unlock the whole selection in one history step (mixed → lock all).
  const handleToggleLockSelected = useCallback(() => {
    const nodes = currentBoardRef.current?.nodes || [];
    const selected = nodes.filter((n) => selectedNodeIds.includes(n.id));
    if (selected.length === 0) return;
    const shouldLock = !selected.every((n) => n.locked);
    updateNodes(
      (prev) =>
        prev.map((n) => (selectedNodeIds.includes(n.id) ? { ...n, locked: shouldLock } : n)),
      shouldLock ? "Lock Elements" : "Unlock Elements"
    );
    onToast?.(
      shouldLock
        ? `Locked ${selected.length} item${selected.length > 1 ? "s" : ""}`
        : `Unlocked ${selected.length} item${selected.length > 1 ? "s" : ""}`,
      "info"
    );
  }, [selectedNodeIds, updateNodes, onToast]);

  // Container Dimensions Resize Observer for Radar Mini-Map
  useEffect(() => {
    if (!canvasRef.current) return;
    const updateDimensions = () => {
      if (canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        setContainerDimensions({ width: rect.width, height: rect.height });
      }
    };
    updateDimensions();

    const observer = new ResizeObserver(updateDimensions);
    observer.observe(canvasRef.current);
    window.addEventListener("resize", updateDimensions);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateDimensions);
    };
  }, []);

  // ── Shared view/tool actions (header, keyboard, command palette) ─────────
  // Plain functions (not useCallback) because some call handlers declared later
  // in the component; they are only invoked from events, after render completes.
  const handleToggleSnapping = () => {
    setIsSnappingEnabled((prev) => {
      const next = !prev;
      onToast?.(next ? "Magnetic Snapping: Enabled" : "Magnetic Snapping: Disabled", "info");
      return next;
    });
  };

  const handleToggleZen = () => {
    setIsZenMode((p) => {
      const next = !p;
      onToast?.(next ? "Zen Mode: On (Tab or Esc to exit)" : "Zen Mode: Off", "info");
      return next;
    });
  };

  const handleTogglePanTool = () => {
    setCanvasTool((prev) => {
      const next = prev === "pan" ? "select" : "pan";
      onToast?.(
        next === "pan" ? "Hand / Pan Tool: Drag anywhere to pan (H)" : "Marquee Select Tool (H)",
        "info"
      );
      return next;
    });
  };

  const handleAddNoteAtCenter = () => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
    const centerWorld = screenToWorld(cx, cy);
    // Center the default 280×150 note on the viewport
    handleAddTextNode(centerWorld.x - 140, centerWorld.y - 75);
  };

  const handleAddChecklist = (worldX: number, worldY: number) => {
    const maxZ = Math.max(0, ...(currentBoardRef.current?.nodes.map((n) => n.zIndex) || [0])) + 1;
    const node = createChecklistNode(worldX, worldY, maxZ);
    updateNodes((prev) => [...prev, node], "Add Checklist");
    setSelectedNodeIds([node.id]);
  };

  const handleAddChecklistAtCenter = () => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
    const c = screenToWorld(cx, cy);
    handleAddChecklist(c.x, c.y);
  };

  const handleTogglePin = async () => {
    const next = await toggleAlwaysOnTop();
    setIsPinned(next);
    onToast?.(next ? "Pinned on top — header hides until the cursor nears the top edge" : "Unpinned", "info");
  };

  const handleChangeWindowOpacity = (value: number) => {
    const next = Math.min(1, Math.max(0.3, value));
    setWindowOpacityState(next);
    void setWindowOpacity(next).then((ok) => {
      if (!ok && next < 1) {
        setWindowOpacityState(1);
        onToastRef.current?.("Window opacity isn't supported on this platform yet.", "error");
      }
    });
  };

  const handleToggleClickThrough = async () => {
    const next = !isClickThrough;
    const label = await setClickThrough(next);
    if (label === null) {
      onToast?.("Click-through isn't available (the shortcut may be taken by another app).", "error");
      return;
    }
    setClickThroughShortcut(label);
    setIsClickThrough(next);
    onToast?.(next ? `Click-through: On — ${label} turns it off` : "Click-through: Off", "info");
  };

  const handleToggleViewOnly = () => {
    setViewOnly((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("rv_canvas_view_only", next ? "1" : "0");
      } catch {
        // Storage unavailable; the lock still applies for this session.
      }
      if (next) {
        setCroppingNodeId(null);
        setContextMenuPos(null);
      }
      onToast?.(next ? "View-only lock: On — edits are blocked" : "View-only lock: Off", "info");
      return next;
    });
  };

  // ── Study tools: focus, compare, board-wide value check, video study ───────
  // View-only state: never saved, never in undo history.
  type StudyView =
    | { kind: "focus"; nodeId: string; prev: CanvasViewport }
    | { kind: "compare"; ids: [string, string]; mode: CompareMode };
  const [studyView, setStudyView] = useState<StudyView | null>(null);
  const [boardGrayscale, setBoardGrayscale] = useState<boolean>(false);
  const focusNodeId = studyView?.kind === "focus" ? studyView.nodeId : null;

  const isMediaNode = (n: CanvasNode | undefined): n is CanvasNode =>
    Boolean(n && (n.type === "image" || n.type === "video"));

  const handleFocusReference = (nodeId?: string) => {
    const id = nodeId ?? selectedNodeIds[0];
    const node = currentBoardRef.current?.nodes.find((n) => n.id === id);
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!node || !rect) return;
    const zoom = Number(
      clampZoom(Math.min((rect.width - 140) / Math.max(40, node.width), (rect.height - 140) / Math.max(30, node.height))).toFixed(3)
    );
    const prev = studyView?.kind === "focus" ? studyView.prev : { ...viewportRef.current };
    setStudyView({ kind: "focus", nodeId: node.id, prev });
    setSelectedNodeIds([node.id]);
    animateViewportTo(
      {
        x: Math.round(rect.width / 2 - (node.x + node.width / 2) * zoom),
        y: Math.round(rect.height / 2 - (node.y + node.height / 2) * zoom),
        zoom,
      },
      300
    );
  };

  const handleExitFocus = () => {
    if (studyView?.kind !== "focus") return;
    animateViewportTo(studyView.prev, 300);
    setStudyView(null);
  };

  const handleCompare = (mode: CompareMode) => {
    const picked = (currentBoardRef.current?.nodes || []).filter(
      (n) => selectedNodeIds.includes(n.id) && isMediaNode(n)
    );
    if (picked.length !== 2) {
      onToast?.("Select exactly two images or videos to compare", "info");
      return;
    }
    setStudyView({ kind: "compare", ids: [picked[0]!.id, picked[1]!.id], mode });
  };

  const selectedVideoNodes = () =>
    (currentBoardRef.current?.nodes || []).filter((n) => n.type === "video" && selectedNodeIds.includes(n.id));

  const patchNodes = (ids: string[], patch: (n: CanvasNode) => Partial<CanvasNode>, label: string) => {
    if (ids.length === 0) return;
    updateNodes((prev) => prev.map((n) => (ids.includes(n.id) ? { ...n, ...patch(n) } : n)), label);
  };

  const isPlayableNode = (n: CanvasNode) => n.type === "video" || isGifNode(n);

  const handlePlayPauseVideo = () => {
    const nodes = (currentBoardRef.current?.nodes || []).filter((n) => isPlayableNode(n) && selectedNodeIds.includes(n.id));
    const shouldPause = nodes.some((n) => !n.paused);
    patchNodes(nodes.map((n) => n.id), () => ({ paused: shouldPause }), shouldPause ? "Pause" : "Play");
  };

  const handleToggleAllVideos = () => {
    const nodes = (currentBoardRef.current?.nodes || []).filter(isPlayableNode);
    if (nodes.length === 0) return;
    const shouldPause = nodes.some((n) => !n.paused);
    patchNodes(nodes.map((n) => n.id), () => ({ paused: shouldPause }), shouldPause ? "Pause All" : "Play All");
    onToast?.(shouldPause ? "Paused all videos and GIFs" : "Playing all videos and GIFs", "info");
  };

  const handleStepFrame = (dir: 1 | -1) => {
    const vids = selectedVideoNodes();
    for (const n of vids) stepVideoFrames(n.id, dir);
    patchNodes(vids.filter((n) => !n.paused).map((n) => n.id), () => ({ paused: true }), "Pause Video");
  };

  const handleCycleVideoSpeed = () => {
    const vids = selectedVideoNodes();
    const rate = nextVideoSpeed(vids[0]?.playbackRate);
    patchNodes(vids.map((n) => n.id), () => ({ playbackRate: rate }), "Video Speed");
    onToast?.(`Playback speed ${rate}×`, "info");
  };

  const handleToggleVideoMute = () => {
    const vids = selectedVideoNodes();
    const mute = vids.some((n) => n.muted === false);
    patchNodes(vids.map((n) => n.id), () => ({ muted: mute }), mute ? "Mute Video" : "Unmute Video");
  };

  const handleSetLoopPoint = (which: "in" | "out") => {
    const node = selectedVideoNodes()[0];
    const el = node ? getVideoElement(node.id) : undefined;
    if (!node || !el) return;
    const t = Number(el.currentTime.toFixed(3));
    patchNodes(
      [node.id],
      (n) =>
        which === "in"
          ? { loopStart: t, loopEnd: n.loopEnd !== undefined && n.loopEnd <= t ? undefined : n.loopEnd }
          : { loopEnd: t, loopStart: n.loopStart !== undefined && n.loopStart >= t ? undefined : n.loopStart },
      which === "in" ? "Loop In-Point" : "Loop Out-Point"
    );
  };

  const handleClearLoop = () =>
    patchNodes(selectedVideoNodes().map((n) => n.id), () => ({ loopStart: undefined, loopEnd: undefined }), "Clear Loop");

  const handleToggleBoardGrayscale = () => {
    setBoardGrayscale((prev) => {
      onToast?.(prev ? "Board grayscale check: Off" : "Board grayscale check: On (view only)", "info");
      return !prev;
    });
  };

  // A focused/compared node that disappears (delete, undo) ends the study view.
  useEffect(() => {
    if (!studyView) return;
    const ids = studyView.kind === "focus" ? [studyView.nodeId] : studyView.ids;
    const nodes = currentBoard?.nodes || [];
    if (!ids.every((id) => nodes.some((n) => n.id === id))) setStudyView(null);
  }, [currentBoard?.nodes, studyView]);

  // ── Library connection: lightbox, reveal, hover info, find, relink ──────────
  const library = useCanvasLibraryIndex(libraryRoot);
  const [hoverInfo, setHoverInfo] = useState<{ node: CanvasNode; x: number; y: number } | null>(null);
  const [findOpen, setFindOpen] = useState<boolean>(false);
  const [findQuery, setFindQuery] = useState<string>("");
  const [findIndex, setFindIndex] = useState<number>(-1);
  const [lightboxNodeId, setLightboxNodeId] = useState<string | null>(null);
  const [lightboxRate, setLightboxRate] = useState<number>(1);
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const [relinkNode, setRelinkNode] = useState<CanvasNode | null>(null);

  const centerOnNode = (node: CanvasNode, maxZoom = 1.5) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const zoom = Number(
      clampZoom(
        Math.min(maxZoom, (rect.width - 160) / Math.max(40, node.width), (rect.height - 160) / Math.max(30, node.height))
      ).toFixed(3)
    );
    animateViewportTo(
      {
        x: Math.round(rect.width / 2 - (node.x + node.width / 2) * zoom),
        y: Math.round(rect.height / 2 - (node.y + node.height / 2) * zoom),
        zoom,
      },
      280
    );
  };

  const handleStepFind = (dir: 1 | -1) => {
    const matches = findMatches;
    if (matches.length === 0) return;
    const next = (findIndex + dir + matches.length) % matches.length;
    setFindIndex(next);
    const node = matches[next];
    if (node) centerOnNode(node);
  };

  const handleOpenFind = (initialQuery?: string) => {
    setFindOpen(true);
    if (initialQuery !== undefined) {
      setFindQuery(initialQuery);
      setFindIndex(-1);
    }
  };

  const handleCloseFind = () => {
    setFindOpen(false);
    setFindIndex(-1);
  };

  const handleRevealInOrganizer = (node: CanvasNode) => {
    if (!node.relativePath) return;
    const entry = library.byPath.get(node.relativePath);
    if (entry?.videoPath) navigate({ view: "VIEW_VIDEO", path: entry.videoPath });
    else navigate({ view: "ORGANIZE_MEDIA", reveal: node.relativePath });
  };

  const handleShowInFileManager = (node: CanvasNode) => {
    if (!node.relativePath) return;
    const root = libraryRoot.replace(/[\\/]+$/, "");
    const windows = /^[A-Za-z]:/.test(root) || root.includes("\\");
    const full = windows
      ? `${root.replace(/\//g, "\\")}\\${node.relativePath.replace(/\//g, "\\")}`
      : `${root}/${node.relativePath}`;
    void revealInFileManager(full);
  };

  const applyRelink = (nodeId: string, entry: LibraryEntry) => {
    updateNodes(
      (prev) =>
        prev.map((n) =>
          n.id === nodeId
            ? { ...n, relativePath: entry.relativePath, type: entry.kind === "video" || entry.kind === "clip" ? "video" : "image" }
            : n
        ),
      "Relink Media"
    );
    setRelinkNode(null);
    onToast?.(`Relinked to ${entry.filename}`, "success");
  };

  // Probe every media reference (cheap 1-byte range request), then offer filename matches.
  const handleFindMissing = async () => {
    const nodes = (currentBoardRef.current?.nodes || []).filter(
      (n) => (n.type === "image" || n.type === "video") && n.relativePath && !n.loading
    );
    if (nodes.length === 0) return;
    if (!library.ready) {
      onToast?.("Library index is still loading — try again in a moment", "info");
      return;
    }
    onToast?.(`Checking ${nodes.length} references…`, "info");
    const missing: CanvasNode[] = [];
    let cursor = 0;
    const worker = async () => {
      while (cursor < nodes.length) {
        const n = nodes[cursor++]!;
        try {
          const res = await fetch(buildMediaUrl(libraryRoot, n.relativePath!), { headers: { Range: "bytes=0-0" } });
          if (!res.ok) missing.push(n);
        } catch {
          // Network failure is not proof the file is gone.
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (missing.length === 0) {
      onToast?.("No missing media found", "success");
      return;
    }
    const byName = new Map<string, LibraryEntry[]>();
    for (const e of library.entries) {
      const key = e.filename.toLowerCase();
      byName.set(key, [...(byName.get(key) || []), e]);
    }
    const matches: { node: CanvasNode; entry: LibraryEntry }[] = [];
    for (const n of missing) {
      const wantVideo = n.type === "video";
      const candidates = (byName.get((n.relativePath || "").split("/").pop()!.toLowerCase()) || []).filter((e) =>
        wantVideo ? e.kind === "video" || e.kind === "clip" : e.kind === "image" || e.kind === "gif"
      );
      if (candidates.length === 1) matches.push({ node: n, entry: candidates[0]! });
    }
    if (matches.length === 0) {
      onToast?.(`${missing.length} missing reference(s), but no unique filename match in the library. Use Relink… on each.`, "info");
      return;
    }
    setConfirmDialog({
      open: true,
      title: "Relink missing media",
      message: `${missing.length} reference(s) are missing. Found a unique filename match for ${matches.length}:\n\n${matches
        .slice(0, 6)
        .map((m) => `${m.node.relativePath} → ${m.entry.relativePath}`)
        .join("\n")}${matches.length > 6 ? "\n…" : ""}\n\nRelink them?`,
      confirmLabel: "Relink",
      onConfirm: () => {
        setConfirmDialog((prev) => ({ ...prev, open: false }));
        const map = new Map(matches.map((m) => [m.node.id, m.entry]));
        updateNodes(
          (prev) =>
            prev.map((n) => {
              const e = map.get(n.id);
              return e ? { ...n, relativePath: e.relativePath } : n;
            }),
          "Relink Missing Media"
        );
        onToast?.(`Relinked ${matches.length} reference(s)`, "success");
      },
    });
  };

  // Favorites for the lightbox (loaded lazily when it opens).
  useEffect(() => {
    if (!lightboxNodeId) return;
    let cancelled = false;
    fetchProjectFavorites(libraryRoot)
      .then((res) => !cancelled && setFavorites(new Set(res.favorites)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lightboxNodeId, libraryRoot]);

  const handleToggleFavorite = (id: string) => {
    const nowFav = !favorites.has(id);
    setFavorites((prev) => {
      const next = new Set(prev);
      if (nowFav) next.add(id);
      else next.delete(id);
      return next;
    });
    toggleProjectFavorite(libraryRoot, id, nowFav).catch(() => {
      setFavorites((prev) => {
        const next = new Set(prev);
        if (nowFav) next.delete(id);
        else next.add(id);
        return next;
      });
      onToast?.("Could not update favorites", "error");
    });
  };

  // ── Output: export PNG / copy as image ──────────────────────────────────────
  const [exportDialogOpen, setExportDialogOpen] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportScale, setExportScale] = useState<1 | 2>(1);
  const [exportBackground, setExportBackground] = useState<boolean>(true);

  const exportTargetNodes = (): CanvasNode[] => {
    const nodes = (currentBoardRef.current?.nodes || []).filter(
      (n) => !isNodeHidden(n, currentBoardRef.current) && !n.loading
    );
    return selectedNodeIds.length > 0 ? nodes.filter((n) => selectedNodeIds.includes(n.id)) : nodes;
  };

  const runExport = async (options: CanvasExportOptions) =>
    exportNodesToPng(exportTargetNodes(), libraryRoot, options);

  const themeBackground = () => CANVAS_THEME_OPTIONS.find((t) => t.id === canvasTheme)?.bg ?? "#14151b";

  const handleExportPng = async () => {
    setIsExporting(true);
    try {
      const result = await runExport({
        scale: exportScale,
        includeBackground: exportBackground,
        backgroundColor: themeBackground(),
      });
      const name = exportFileName(currentBoardRef.current?.name || "board");
      if (isDesktop) {
        const saved = await saveBlobWithDialog(result.blob, name);
        if (saved) onToast?.(`Exported ${result.width}×${result.height} PNG`, "success");
      } else {
        downloadBlob(result.blob, name);
        onToast?.(`Exported ${result.width}×${result.height} PNG`, "success");
      }
      if (result.scale < exportScale) onToast?.(`Scaled down to ${result.scale.toFixed(2)}× (board is very large)`, "info");
      setExportDialogOpen(false);
    } catch (err) {
      onToast?.(`Export failed: ${err instanceof Error ? err.message : String(err)}`, "error");
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyImage = async () => {
    onToast?.("Copying selection as image…", "info");
    try {
      const result = await runExport({ scale: 1, includeBackground: false, backgroundColor: themeBackground() });
      await copyPngToClipboard(result.blob);
      onToast?.("Copied selection to the clipboard as an image", "success");
    } catch (err) {
      onToast?.(`Copy failed: ${err instanceof Error ? err.message : String(err)}`, "error");
    }
  };

  const handleNavigateToPractice = () => {
    if (currentBoard) {
      navigate({ view: "GESTURE_DRAWING", boardId: currentBoard.id });
    }
  };

  // ── Command context & handlers (registry: ./canvasCommands.ts) ───────────
  const commandContext: CanvasCommandContext = (() => {
    const nodes = currentBoard?.nodes || [];
    const selected = nodes.filter((n) => selectedNodeIds.includes(n.id));
    const isMedia = (n: CanvasNode) => n.type === "image" || n.type === "video";
    return {
      selectedCount: selected.length,
      selectionHasMedia: selected.some(isMedia),
      singleMediaSelected: selected.length === 1 && isMedia(selected[0]!),
      isCropping: Boolean(croppingNodeId),
      hasNodes: nodes.length > 0,
      hasBoard: Boolean(currentBoard),
      isDesktop,
      viewOnly,
      singleSelected: selected.length === 1,
      twoMediaSelected: selected.length === 2 && selected.every(isMedia),
      selectionHasVideo: selected.some((n) => n.type === "video"),
      boardHasVideo: nodes.some((n) => n.type === "video"),
      selectionHasPlayable: selected.some((n) => n.type === "video" || isGifNode(n)),
      boardHasPlayable: nodes.some((n) => n.type === "video" || isGifNode(n)),
      edgeSelected: Boolean(selectedEdgeId && currentBoard?.edges?.some((ed) => ed.id === selectedEdgeId)),
    };
  })();

  const rawCommandHandlers: CanvasCommandHandlers = {
    pinOnTop: () => void handleTogglePin(),
    toggleClickThrough: () => void handleToggleClickThrough(),
    toggleViewOnly: handleToggleViewOnly,
    findOnBoard: () => handleOpenFind(),
    exportPng: () => setExportDialogOpen(true),
    copyImage: () => void handleCopyImage(),
    findMissingMedia: () => void handleFindMissing(),
    focusReference: () => handleFocusReference(),
    compareTwo: () => handleCompare("side"),
    compareOverlay: () => handleCompare("overlay"),
    toggleBoardGrayscale: handleToggleBoardGrayscale,
    playPauseVideo: handlePlayPauseVideo,
    toggleAllVideos: handleToggleAllVideos,
    stepFrameBack: () => handleStepFrame(-1),
    stepFrameForward: () => handleStepFrame(1),
    cycleVideoSpeed: handleCycleVideoSpeed,
    toggleVideoMute: handleToggleVideoMute,
    setLoopIn: () => handleSetLoopPoint("in"),
    setLoopOut: () => handleSetLoopPoint("out"),
    clearLoop: handleClearLoop,
    undo: () => handleUndo(),
    redo: () => handleRedo(),
    duplicate: () => handleDuplicateSelected(),
    selectAll: () =>
      setSelectedNodeIds(
        (currentBoardRef.current?.nodes || [])
          .filter((n) => !isNodeHidden(n, currentBoardRef.current))
          .map((n) => n.id)
      ),
    delete: () => {
      if (selectedNodeIds.length === 0 && selectedEdgeId && currentBoardRef.current?.edges?.some((ed) => ed.id === selectedEdgeId)) {
        handleDeleteEdge(selectedEdgeId);
        return;
      }
      handleDeleteNode();
    },
    zoomIn: () => zoomAroundCenter((z) => z * 1.25),
    zoomOut: () => zoomAroundCenter((z) => z / 1.25),
    zoomReset: () => zoomAroundCenter(() => 1.0, 220),
    frameSelected: () => handleFitSelectedOrAll(),
    fitAll: () => handleFitToScreen(),
    toggleZen: handleToggleZen,
    toggleMinimap: () => setIsMiniMapOpen((p) => !p),
    toggleShortcuts: () => setShortcutsModalOpen((p) => !p),
    togglePanTool: handleTogglePanTool,
    selectTool: () => {
      setCanvasTool("select");
      setIsEyedropperActive(false);
      setEyedropperHoverColor(null);
    },
    addNote: handleAddNoteAtCenter,
    addChecklist: handleAddChecklistAtCenter,
    toggleArrowTool: () => {
      setIsEyedropperActive(false);
      setEyedropperHoverColor(null);
      setCanvasTool((prev) => {
        const next = prev === "connect" ? "select" : "connect";
        if (next === "connect") onToastRef.current?.("Arrow tool: drag from one item to another (A or Esc to exit)", "info");
        return next;
      });
    },
    connectSelected: () => handleConnectSelected(),
    toggleEyedropper: () => handleToggleEyedropper(),
    extractPalette: () => void handleExtractPalette(),
    autoPack: () => handleAutoPack(),
    toggleSnapping: handleToggleSnapping,
    group: () => handleGroupSelected(),
    ungroup: () => handleUngroupSelected(),
    distributeH: () => handleDistribute("horizontal"),
    distributeV: () => handleDistribute("vertical"),
    nudge: (e) => {
      if (!e) return;
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      updateNodes(
        (prev) =>
          prev.map((n) => (selectedNodeIds.includes(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)),
        "Nudge Elements"
      );
    },
    toggleLock: () => handleToggleLockSelected(),
    bringToFront: () => handleBringToFront(),
    sendToBack: () => handleSendToBack(),
    toggleCrop: () => {
      const targetId = selectedNodeIds[0];
      if (targetId) setCroppingNodeId((prev) => (prev === targetId ? null : targetId));
    },
    applyCrop: () => setCroppingNodeId(null),
    resetCrop: () => {
      if (croppingNodeId) handleResetCrop(croppingNodeId);
    },
    rotateCW: () => handleRotateClockwise(),
    rotateStepCCW: () => handleRotateStep(-15),
    rotateStepCW: () => handleRotateStep(15),
    rotate90CCW: () => handleRotateStep(-90),
    rotate90CW: () => handleRotateStep(90),
    flipH: () => handleFlipHorizontal(),
    flipV: () => handleFlipVertical(),
    toggleGrayscale: () => handleToggleGrayscale(),
    toggleHighContrast: () => handleToggleHighContrast(),
    toggleInvert: () => handleToggleInvert(),
    newBoard: () => handleCreateNewBoard(),
    importPinterest: () => setPinterestModalOpen(true),
    practiceBoard: handleNavigateToPractice,
    clearCanvas: () => handleClearBoard(),
    deleteBoard: () => handleDeleteCurrentBoard(),
  };

  // View-only lock: every command that edits the board is swallowed here, so keyboard,
  // palette, toolbar and header all obey the same rule.
  const commandHandlers = Object.fromEntries(
    (Object.keys(rawCommandHandlers) as CanvasCommandId[]).map((id) => [
      id,
      (e?: KeyboardEvent) => {
        if (viewOnlyRef.current && !VIEW_ONLY_ALLOWED.has(id)) {
          onToastRef.current?.(
            `View-only lock is on — press ${shortcutLabel("toggleViewOnly") || "the lock button"} to edit`,
            "info"
          );
          return;
        }
        rawCommandHandlers[id](e);
      },
    ])
  ) as CanvasCommandHandlers;

  const runCommand = (id: CanvasCommandId, e?: KeyboardEvent) => commandHandlers[id](e);

  // Keyboard shortcuts + Ctrl+K palette contribution (see useCanvasShortcuts).
  useCanvasShortcuts({
    handlers: commandHandlers,
    context: commandContext,
    // Canvas-owned modal dialogs swallow canvas shortcuts while open.
    blocked: confirmDialog.open || promptDialog.open || pinterestModalOpen,
    onSpaceChange: setIsSpacePressed,
  });

  // Escape dismisses one layer at a time, most recently activated first.
  useEscapeLayer(isZenMode, () => setIsZenMode(false));
  useEscapeLayer(Boolean(focusNodeId), handleExitFocus);
  useEscapeLayer(selectedNodeIds.length > 0, () => setSelectedNodeIds([]));
  useEscapeLayer(canvasTool === "connect", () => setCanvasTool("select"));
  useEscapeLayer(Boolean(selectedEdgeId), () => setSelectedEdgeId(null));
  useEscapeLayer(Boolean(croppingNodeId), () => setCroppingNodeId(null));
  useEscapeLayer(isEyedropperActive, () => {
    setIsEyedropperActive(false);
    setEyedropperHoverColor(null);
  });

  const hasMovedRef = useRef<boolean>(false);

  // Handle Canvas Pointer Down (Pan vs Marquee Selection vs Multi-Selection Drag vs Eyedropper)
  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    stopViewportAnimation();
    stopLayoutAnimation();

    // Register active pointer for multi-touch gesture detection
    activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

    // Multi-touch pinch-to-zoom & pan initialization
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
        zoom: viewportRef.current.zoom,
        midX,
        midY,
        initialVx: viewportRef.current.x,
        initialVy: viewportRef.current.y,
      };
      setIsSelecting(false);
      isPanningRef.current = false;
      return;
    }

    // Eyedropper Mode Sampling
    if (isEyedropperActiveRef.current) {
      e.preventDefault();
      e.stopPropagation();
      const target = document.elementFromPoint(e.clientX, e.clientY);
      let sampledHex = eyedropperHoverColor;
      if (!sampledHex && target instanceof HTMLImageElement) {
        const rect = target.getBoundingClientRect();
        const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        sampledHex = samplePixelFromImageElement(target, normX, normY);
      }

      if (sampledHex) {
        navigator.clipboard.writeText(sampledHex).catch(() => {});
        onToast?.(`Sampled color ${sampledHex} copied to clipboard!`, "success");

        if (selectedNodeIds.length === 1 && !viewOnlyRef.current) {
          const selectedId = selectedNodeIds[0];
          updateNodes((prev) =>
            prev.map((n) =>
              n.id === selectedId && n.type === "text" ? { ...n, color: sampledHex } : n
            )
          );
        }
      }

      setIsEyedropperActive(false);
      setEyedropperHoverColor(null);
      return;
    }

    const isNodeClick = Boolean((e.target as HTMLElement).closest(".rv-canvas-node"));
    const isGroupClick = Boolean((e.target as HTMLElement).closest(".rv-canvas-group-header"));
    hasMovedRef.current = false;

    const worldPos = screenToWorld(e.clientX, e.clientY);

    // Bounding box check for active selection
    const selectedNodes = (currentBoard?.nodes || []).filter((n) => selectedNodeIds.includes(n.id));
    let isInsideSelectionBox = false;
    if (selectedNodes.length > 0) {
      const selMinX = Math.min(...selectedNodes.map((n) => n.x));
      const selMaxX = Math.max(...selectedNodes.map((n) => n.x + n.width));
      const selMinY = Math.min(...selectedNodes.map((n) => n.y));
      const selMaxY = Math.max(...selectedNodes.map((n) => n.y + n.height));
      isInsideSelectionBox =
        worldPos.x >= selMinX &&
        worldPos.x <= selMaxX &&
        worldPos.y >= selMinY &&
        worldPos.y <= selMaxY;
    }

    const isPanMode = e.button === 1 || e.button === 2 || (e.button === 0 && (isSpacePressed || canvasTool === "pan"));
    if (isPanMode && !isNodeClick && !isGroupClick) {
      // Pan Mode (Right-Click, Middle-Click, Spacebar + Left-Click, or Pan Tool)
      e.preventDefault();
      if (e.button === 1) {
        isMiddleMouseDownRef.current = true;
        lastMiddleClickTimeRef.current = Date.now();
      }
      isPanningRef.current = true;
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        initialVx: viewportRef.current.x,
        initialVy: viewportRef.current.y,
      };
      try {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      } catch {}
    } else if (e.button === 0 && (isNodeClick || isGroupClick || (isInsideSelectionBox && selectedNodes.length > 0))) {
      // Dragging elements within active multi-selection
      if (selectedNodes[0] && !isNodeClick) {
        handleStartDragSelectedNodes(selectedNodes[0].id, e.altKey);
      }
    } else if (e.button === 0) {
      // Left-Click on Empty Space -> Marquee Box Selection
      setIsSelecting(true);
      setSelectionStart(worldPos);
      setSelectionCurrent(worldPos);

      if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
        setSelectedNodeIds([]);
        setSelectedEdgeId(null);
      }
      try {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      } catch {}
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    mouseCanvasPosRef.current = { clientX: e.clientX, clientY: e.clientY };
    activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

    // Multi-touch two-finger pinch-zoom and pan
    if (activePointersRef.current.size >= 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const p0 = pts[0];
      const p1 = pts[1];
      if (!p0 || !p1) return;
      const currentDist = Math.hypot(p0.clientX - p1.clientX, p0.clientY - p1.clientY);
      const currentMidX = (p0.clientX + p1.clientX) / 2;
      const currentMidY = (p0.clientY + p1.clientY) / 2;

      const scale = currentDist / pinchStartRef.current.dist;
      const newZoom = clampZoom(pinchStartRef.current.zoom * scale);

      const panDx = currentMidX - pinchStartRef.current.midX;
      const panDy = currentMidY - pinchStartRef.current.midY;

      const rect = canvasRef.current?.getBoundingClientRect() || { left: 0, top: 0 };
      const anchorX = pinchStartRef.current.midX - rect.left;
      const anchorY = pinchStartRef.current.midY - rect.top;

      const newVx = anchorX - (anchorX - pinchStartRef.current.initialVx) * (newZoom / pinchStartRef.current.zoom) + panDx;
      const newVy = anchorY - (anchorY - pinchStartRef.current.initialVy) * (newZoom / pinchStartRef.current.zoom) + panDy;

      camera.setLive({
        x: Math.round(newVx),
        y: Math.round(newVy),
        zoom: newZoom,
      });
      return;
    }

    if (isEyedropperActiveRef.current) {
      setEyedropperMousePos({ x: e.clientX, y: e.clientY });
      const target = document.elementFromPoint(e.clientX, e.clientY);
      if (target instanceof HTMLImageElement) {
        const rect = target.getBoundingClientRect();
        const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        const sampled = samplePixelFromImageElement(target, normX, normY);
        setEyedropperHoverColor(sampled);
      } else {
        setEyedropperHoverColor(null);
      }
    }

    if (isPanningRef.current) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      camera.setLive({
        x: Math.round(panStartRef.current.initialVx + dx),
        y: Math.round(panStartRef.current.initialVy + dy),
        zoom: viewportRef.current.zoom,
      });
    } else if (isSelecting) {
      const currentPos = screenToWorld(e.clientX, e.clientY);
      setSelectionCurrent(currentPos);

      // Real-time marquee box intersection computation
      const minX = Math.min(selectionStart.x, currentPos.x);
      const maxX = Math.max(selectionStart.x, currentPos.x);
      const minY = Math.min(selectionStart.y, currentPos.y);
      const maxY = Math.max(selectionStart.y, currentPos.y);

      const hitIds = (currentBoard?.nodes || [])
        .filter((node) => {
          if (isNodeHidden(node, currentBoard)) return false;
          const nodeRight = node.x + node.width;
          const nodeBottom = node.y + node.height;
          return (
            node.x < maxX &&
            nodeRight > minX &&
            node.y < maxY &&
            nodeBottom > minY
          );
        })
        .map((n) => n.id);

      // Only re-render when the marquee's hit set actually changes.
      setSelectedNodeIds((prev) =>
        prev.length === hitIds.length && prev.every((id, i) => id === hitIds[i]) ? prev : hitIds
      );
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2 && pinchStartRef.current) {
      pinchStartRef.current = null;
      camera.settleNow();
    }

    if (e.button === 1) {
      isMiddleMouseDownRef.current = false;
      lastMiddleClickTimeRef.current = Date.now();
    }
    if (isPanningRef.current) {
      isPanningRef.current = false;
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      camera.settleNow();
    } else if (isSelecting) {
      setIsSelecting(false);
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  // Wheel / trackpad navigation. Native non-passive listener: React's `onWheel` is
  // passive, so it can't stop browser page-zoom on Ctrl+wheel or trackpad pinch.
  //  • Mouse mode:    wheel zooms at the cursor, Shift+wheel pans sideways.
  //  • Trackpad mode: two-finger scroll pans, pinch (Ctrl+wheel) zooms at the cursor.
  const navModeRef = useRef(navMode);
  navModeRef.current = navMode;
  const { setLive: setCameraLive, stopAnimation: stopCameraAnimation } = camera;

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // Let scrollable chrome inside the viewport (e.g. menus) scroll normally.
      if ((e.target as HTMLElement | null)?.closest(".rv-cmenu-scroll")) return;
      e.preventDefault();
      stopCameraAnimation();

      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      const v = viewportRef.current;
      const trackpad = navModeRef.current === "trackpad";

      const isPan = trackpad ? !e.ctrlKey && !e.metaKey : e.shiftKey && !e.ctrlKey && !e.metaKey;
      if (isPan) {
        const px = trackpad ? dx : dx || dy;
        const py = trackpad ? dy : 0;
        setCameraLive({ x: Math.round(v.x - px), y: Math.round(v.y - py), zoom: v.zoom });
        return;
      }

      // Pinch gestures arrive as Ctrl+wheel with small deltas: use higher sensitivity.
      const isPinch = e.ctrlKey && Math.abs(dy) < 50;
      const factor = Math.min(2, Math.max(0.5, Math.exp(-dy * (isPinch ? 0.01 : 0.0015))));
      const newZoom = clampZoom(v.zoom * factor);
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const wx = (mx - v.x) / v.zoom;
      const wy = (my - v.y) / v.zoom;
      setCameraLive({
        x: Math.round(mx - wx * newZoom),
        y: Math.round(my - wy * newZoom),
        zoom: Number(newZoom.toFixed(3)),
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setCameraLive, stopCameraAnimation, viewportRef]);

  // Convert Screen Coordinates -> Canvas World Coordinates
  const screenToWorld = useCallback(
    (screenX: number, screenY: number) => {
      if (!canvasRef.current) return { x: 0, y: 0 };
      const rect = canvasRef.current.getBoundingClientRect();
      const relativeX = screenX - rect.left;
      const relativeY = screenY - rect.top;
      const currentV = viewportRef.current;
      return {
        x: Math.round((relativeX - currentV.x) / currentV.zoom),
        y: Math.round((relativeY - currentV.y) / currentV.zoom),
      };
    },
    []
  );

  /** Topmost visible node under a world point (unrotated bounds), excluding `excludeId`. */
  const hitTestNode = useCallback((p: { x: number; y: number }, excludeId?: string): string | null => {
    const board = currentBoardRef.current;
    if (!board) return null;
    let best: CanvasNode | null = null;
    for (const n of board.nodes) {
      if (n.id === excludeId || isNodeHidden(n, board)) continue;
      if (p.x < n.x || p.x > n.x + n.width || p.y < n.y || p.y > n.y + n.height) continue;
      if (!best || (n.zIndex || 0) >= (best.zIndex || 0)) best = n;
    }
    return best?.id ?? null;
  }, []);

  /** Drag an arrow out of `fromId`; dropping it on another node connects the two. */
  const handleStartConnect = useCallback(
    (fromId: string, e: React.PointerEvent) => {
      if (viewOnlyRef.current) return;
      e.stopPropagation();
      e.preventDefault();
      const start = screenToWorld(e.clientX, e.clientY);
      setConnectPreview({ fromId, x: start.x, y: start.y, targetId: null });

      const onMove = (ev: PointerEvent) => {
        const p = screenToWorld(ev.clientX, ev.clientY);
        const targetId = hitTestNode(p, fromId);
        setConnectPreview((prev) => (prev ? { ...prev, x: p.x, y: p.y, targetId } : prev));
      };
      const cleanup = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        setConnectPreview(null);
      };
      const onUp = (ev: PointerEvent) => {
        cleanup();
        const targetId = hitTestNode(screenToWorld(ev.clientX, ev.clientY), fromId);
        if (targetId) handleAddEdge(fromId, targetId);
      };
      const onCancel = () => cleanup();
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    },
    [screenToWorld, hitTestNode, handleAddEdge]
  );

  /** Arrow tool: pressing on any node starts a connection instead of a move. */
  const handleCanvasPointerDownCapture = (e: React.PointerEvent) => {
    if (canvasTool !== "connect" || e.button !== 0 || isSpacePressed || isEyedropperActive || viewOnlyRef.current) return;
    const target = e.target as HTMLElement;
    // Leave toolbars, handles and labels alone.
    if (target.closest(".rv-sel-toolbar, .rv-canvas-connect-handle, .rv-canvas-edge-label")) return;
    const fromId = hitTestNode(screenToWorld(e.clientX, e.clientY));
    if (fromId) handleStartConnect(fromId, e);
  };

  // Refresh media drawer when new items are added
  const refreshMediaLibrary = useCallback(() => {
    if (libraryRoot) {
      scanMedia(libraryRoot)
        .then((res) => setInternalMediaItems(res.items || []))
        .catch(() => {});
      scanLibrary(libraryRoot)
        .then((res) => setInternalVideos(res.videos || []))
        .catch(() => {});
    }
  }, [libraryRoot]);

  // Standardized helper to create canvas media node identically to ClipDrawer drops
  const createStandardMediaNode = useCallback(
    (params: {
      id?: string;
      type: "image" | "video";
      relativePath: string;
      worldPos: { x: number; y: number };
      width?: number;
      height?: number;
      offsetIndex?: number;
      existingNodes?: CanvasNode[];
    }): CanvasNode => {
      const dim = calculateStandardizedDimensions(params.width, params.height, 380);
      const baseNodes = params.existingNodes || currentBoardRef.current?.nodes || [];
      const maxZ =
        Math.max(0, ...(baseNodes.map((n) => n.zIndex) || [0])) +
        1 +
        (params.offsetIndex || 0);

      return {
        id: params.id || `node-${Date.now()}-${params.offsetIndex || 0}`,
        type: params.type,
        relativePath: params.relativePath,
        x: params.worldPos.x + (params.offsetIndex || 0) * 20,
        y: params.worldPos.y + (params.offsetIndex || 0) * 20,
        width: dim.width,
        height: dim.height,
        zIndex: maxZ,
      };
    },
    []
  );

  // Helper to extract dimensions from local file
  const getLocalMediaDimensions = useCallback((file: File): Promise<{ width: number; height: number }> => {
    return new Promise((resolve) => {
      if (file.type.startsWith("image/")) {
        const img = new Image();
        const objectUrl = URL.createObjectURL(file);
        img.onload = () => {
          URL.revokeObjectURL(objectUrl);
          resolve({ width: img.naturalWidth || 380, height: img.naturalHeight || 214 });
        };
        img.onerror = () => {
          URL.revokeObjectURL(objectUrl);
          resolve({ width: 380, height: 214 });
        };
        img.src = objectUrl;
      } else if (file.type.startsWith("video/")) {
        const video = document.createElement("video");
        const objectUrl = URL.createObjectURL(file);
        video.onloadedmetadata = () => {
          URL.revokeObjectURL(objectUrl);
          resolve({ width: video.videoWidth || 380, height: video.videoHeight || 214 });
        };
        video.onerror = () => {
          URL.revokeObjectURL(objectUrl);
          resolve({ width: 380, height: 214 });
        };
        video.src = objectUrl;
      } else {
        resolve({ width: 380, height: 214 });
      }
    });
  }, []);

  // System OS Clipboard Paste Handler (Ctrl+V / Cmd+V)
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      // Ignore paste events triggered during or immediately after middle-click / panning (e.g., Linux primary selection auto-paste)
      if (
        isPanningRef.current ||
        isMiddleMouseDownRef.current ||
        Date.now() - lastMiddleClickTimeRef.current < 400
      ) {
        return;
      }

      const activeEl = document.activeElement;
      const isInput =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        (activeEl as HTMLElement)?.isContentEditable;
      if (isInput) return;

      if (viewOnlyRef.current) return;
      if (!e.clipboardData) return;
      const items = Array.from(e.clipboardData.items);
      const imageItem = items.find((item) => item.type.startsWith("image/"));

      const screenPos = mouseCanvasPosRef.current;
      const worldPos = screenToWorld(
        screenPos.clientX || window.innerWidth / 2,
        screenPos.clientY || window.innerHeight / 2
      );

      if (imageItem) {
        e.preventDefault();
        const file = imageItem.getAsFile();
        if (!file) return;

        const fileName = `clipboard_${Date.now()}.png`;
        onToast?.("Pasting screenshot from clipboard...", "info");

        try {
          const dims = await getLocalMediaDimensions(file);
          const uploaded = await uploadMediaFile(libraryRoot, fileName, file);
          const relativePath = uploaded.relativePath || `refvault_media/${fileName}`;

          updateNodes((prevNodes) => {
            const newNode = createStandardMediaNode({
              type: "image",
              relativePath,
              worldPos,
              width: dims.width,
              height: dims.height,
              existingNodes: prevNodes,
            });
            return [...prevNodes, newNode];
          }, "Paste Clipboard Image");

          refreshMediaLibrary();
          onToast?.("✨ Added clipboard screenshot to canvas!", "success");
        } catch (err: any) {
          onToast?.("Failed to paste image: " + (err.message || String(err)), "error");
        }
        return;
      }

      // Text / URL paste
      const text = e.clipboardData.getData("text");
      if (text && text.trim().length > 0) {
        e.preventDefault();
        const trimmed = text.trim();
        const isImageUrl =
          Boolean(trimmed.match(/^https?:\/\/.*\.(png|jpg|jpeg|webp|gif)(\?.*)?$/i)) ||
          (trimmed.startsWith("http") && (trimmed.includes("pinimg.com") || trimmed.includes("artstation.com")));

        if (isImageUrl) {
          onToast?.("📥 Downloading image URL from clipboard...", "info");
          try {
            const res = await importMediaFromUrl({
              rootPath: libraryRoot,
              url: trimmed,
              tags: ["clipboard-import"],
            });
            updateNodes((prevNodes) => {
              const newNode = createStandardMediaNode({
                type: res.mediaType === "video" ? "video" : "image",
                relativePath: res.relativePath,
                worldPos,
                width: res.width,
                height: res.height,
                existingNodes: prevNodes,
              });
              return [...prevNodes, newNode];
            }, "Paste Web Image");
            refreshMediaLibrary();
            onToast?.("✨ Added web image to canvas!", "success");
          } catch (err: any) {
            onToast?.("Failed to download image from URL", "error");
          }
        } else {
          const maxZ = Math.max(0, ...(currentBoardRef.current?.nodes.map((n) => n.zIndex) || [0])) + 1;
          const newNote: CanvasNode = {
            id: `text-${Date.now()}`,
            type: "text",
            text: trimmed,
            x: worldPos.x,
            y: worldPos.y,
            width: 280,
            height: Math.min(400, Math.max(120, Math.round(trimmed.length * 0.8) + 60)),
            fontSize: 16,
            zIndex: maxZ,
            color: "var(--accent)",
          };
          updateNodes((prev) => [...prev, newNote], "Paste Text Note");
          setSelectedNodeIds([newNote.id]);
          onToast?.("Pasted text note onto canvas!", "success");
        }
      }
    };

    const handleAuxClick = (e: MouseEvent) => {
      if (e.button === 1) {
        e.preventDefault();
      }
    };

    window.addEventListener("auxclick", handleAuxClick);
    window.addEventListener("paste", handlePaste);
    return () => {
      window.removeEventListener("auxclick", handleAuxClick);
      window.removeEventListener("paste", handlePaste);
    };
  }, [
    libraryRoot,
    getLocalMediaDimensions,
    createStandardMediaNode,
    refreshMediaLibrary,
    onToast,
    screenToWorld,
    updateNodes,
  ]);

  // Handle Canvas Drag and Drop
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (viewOnlyRef.current) {
      e.dataTransfer.dropEffect = "none";
      return;
    }
    e.dataTransfer.dropEffect = "copy";

    // Drop preview: nodes are created with their top-left at the drop point.
    const types = Array.from(e.dataTransfer.types || []);
    let size: { width: number; height: number; label: string } | null = null;
    if (types.includes("application/x-refvault-item")) {
      const payload = getActiveDrawerDrag();
      const dim = calculateStandardizedDimensions(payload?.width, payload?.height, 380);
      size = { width: dim.width, height: dim.height, label: "Drop to add" };
    } else if (types.includes("Files")) {
      size = { width: 280, height: 200, label: "Drop to import into library" };
    } else if (types.includes("text/uri-list") || types.includes("text/html")) {
      size = { width: 480, height: 360, label: "Drop to import from web" };
    }
    if (!size) {
      if (dropPreview) setDropPreview(null);
      return;
    }
    const world = screenToWorld(e.clientX, e.clientY);
    if (!dropPreview || dropPreview.x !== world.x || dropPreview.y !== world.y || dropPreview.label !== size.label) {
      setDropPreview({ x: world.x, y: world.y, ...size });
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    const next = e.relatedTarget as Node | null;
    if (!next || !canvasRef.current?.contains(next)) setDropPreview(null);
  };

  // Place a drawer item (click / Enter) centred in the current view.
  const handlePlaceDrawerItem = (payload: DragMediaPayload) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
    const center = screenToWorld(cx, cy);
    const dim = calculateStandardizedDimensions(payload.width, payload.height, 380);
    let createdId = "";
    updateNodes((prevNodes) => {
      // Cascade repeated placements so they don't stack exactly on top of each other.
      const base = { x: Math.round(center.x - dim.width / 2), y: Math.round(center.y - dim.height / 2) };
      let offset = 0;
      while (offset < 20 && prevNodes.some((n) => n.x === base.x + offset * 24 && n.y === base.y + offset * 24)) {
        offset++;
      }
      const node = createStandardMediaNode({
        type: payload.type,
        relativePath: payload.relativePath,
        worldPos: { x: base.x + offset * 24, y: base.y + offset * 24 },
        width: dim.width,
        height: dim.height,
        existingNodes: prevNodes,
      });
      createdId = node.id;
      return [...prevNodes, node];
    }, "Add Reference");
    if (createdId) setSelectedNodeIds([createdId]);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDropPreview(null);
    clearActiveDrawerDrag();
    if (viewOnlyRef.current) {
      onToast?.("View-only lock is on — drops are blocked", "info");
      return;
    }
    const worldPos = screenToWorld(e.clientX, e.clientY);

    const extracted = extractMediaFromDataTransfer(e.dataTransfer);

    // Case 1: Dropped files from OS Desktop / File Explorer
    if (extracted.type === "files" && extracted.files.length > 0) {
      const droppedFiles = extracted.files;
      for (let i = 0; i < droppedFiles.length; i++) {
        const file = droppedFiles[i];
        if (!file) continue;
        const fileName = file.name;
        try {
          // 1. Import file normally to library
          const uploaded = await uploadMediaFile(libraryRoot, fileName, file);
          const isVideo =
            file.type.startsWith("video/") ||
            fileName.endsWith(".mp4") ||
            fileName.endsWith(".webm") ||
            fileName.endsWith(".mov");
          // Use the path the server reports: it may rename the file to avoid
          // overwriting an existing one.
          const relativePath = uploaded.relativePath || `refvault_media/${fileName}`;

          // Extract natural dimensions
          const dims = await getLocalMediaDimensions(file);

          // 2. Trigger standardized instantiation like items dragged from the media bar
          updateNodes((prevNodes) => {
            const newNode = createStandardMediaNode({
              type: isVideo ? "video" : "image",
              relativePath,
              worldPos,
              width: dims.width,
              height: dims.height,
              offsetIndex: i,
              existingNodes: prevNodes,
            });
            return [...prevNodes, newNode];
          });

          onToast?.(`Uploaded and added ${fileName} to canvas!`, "success");
        } catch (err: any) {
          onToast?.(`Failed to upload file ${fileName}`, "error");
        }
      }
      refreshMediaLibrary();
      return;
    }

    // Case 2: Dropped clip item from ClipDrawer carousel or internal drag
    if (
      extracted.type === "internal" &&
      (extracted.internalPayload?.relativePath ||
        (Array.isArray(extracted.internalPayload?.mediaPaths) && extracted.internalPayload.mediaPaths.length > 0))
    ) {
      const payload = extracted.internalPayload;
      const paths: string[] =
        Array.isArray(payload.mediaPaths) && payload.mediaPaths.length > 0
          ? payload.mediaPaths
          : payload.relativePath
          ? [payload.relativePath]
          : [];

      if (paths.length > 0) {
        let createdId = "";
        updateNodes((prevNodes) => {
          let currentNodes = [...prevNodes];
          paths.forEach((relPath, idx) => {
            const isVideo =
              payload.type === "video" ||
              relPath.endsWith(".mp4") ||
              relPath.endsWith(".webm") ||
              relPath.endsWith(".mov");
            const newNode = createStandardMediaNode({
              type: isVideo ? "video" : "image",
              relativePath: relPath,
              worldPos,
              width: payload.width,
              height: payload.height,
              offsetIndex: idx,
              existingNodes: currentNodes,
            });
            currentNodes.push(newNode);
            if (idx === paths.length - 1) {
              createdId = newNode.id;
            }
          });
          return currentNodes;
        });

        if (createdId) {
          setSelectedNodeId(createdId);
          setSelectedNodeIds([createdId]);
        }
        onToast?.(
          paths.length === 1 ? "Added reference clip to canvas!" : `Added ${paths.length} items to canvas!`,
          "success"
        );
        return;
      }
    }

    // Case 3: Dropped image / link from external website
    if (extracted.type === "web-urls" && extracted.urls.length > 0) {
      const urlsToImport = extracted.urls.slice(0, 10);
      for (let i = 0; i < urlsToImport.length; i++) {
        const targetUrl = urlsToImport[i];
        if (!targetUrl) continue;

        const tempNodeId = `node-web-${Date.now()}-${i}`;

        // 1. Place optimistic loading node on canvas
        updateNodes((prevNodes) => {
          const maxZ = Math.max(0, ...prevNodes.map((n) => n.zIndex)) + 1 + i;
          const loadingNode: CanvasNode = {
            id: tempNodeId,
            type: "image",
            relativePath: "",
            x: worldPos.x + i * 20,
            y: worldPos.y + i * 20,
            width: 480,
            height: 360,
            zIndex: maxZ,
            loading: true,
          };
          return [...prevNodes, loadingNode];
        });
        setSelectedNodeIds([tempNodeId]);
        onToast?.("📥 Downloading image from web...", "info");

        try {
          // 2. First import the image normally into the vault library
          const res = await importMediaFromUrl({
            rootPath: libraryRoot,
            url: targetUrl,
            fileName: extracted.suggestedName,
            tags: ["web-import"],
          });

          // 3. Trigger standardized instantiation like items dragged from the media bar
          updateNodes((prevNodes) => {
            const standardizedNode = createStandardMediaNode({
              id: tempNodeId,
              type: res.mediaType === "video" ? "video" : "image",
              relativePath: res.relativePath,
              worldPos,
              width: res.width,
              height: res.height,
              offsetIndex: i,
              existingNodes: prevNodes,
            });

            const exists = prevNodes.some((n) => n.id === tempNodeId);
            if (exists) {
              return prevNodes.map((n) => (n.id === tempNodeId ? standardizedNode : n));
            } else {
              return [...prevNodes, standardizedNode];
            }
          });

          setSelectedNodeIds([tempNodeId]);
          onToast?.(`✨ Added web image "${res.fileName}" to canvas!`, "success");
        } catch (err: any) {
          updateNodes((prevNodes) => prevNodes.filter((n) => n.id !== tempNodeId));
          onToast?.(
            `Failed to download image from web: ${err instanceof Error ? err.message : String(err)}`,
            "error"
          );
        }
      }
      refreshMediaLibrary();
      return;
    }
  };

  // Handle Canvas Context Menu (Right-Click)
  const handleContextMenu = (e: React.MouseEvent, targetNode: CanvasNode | null = null) => {
    e.preventDefault();
    e.stopPropagation();

    // If mouse moved while right-clicking, user was panning -> do NOT show context menu
    if (hasMovedRef.current) {
      return;
    }

    const worldPos = screenToWorld(e.clientX, e.clientY);
    setContextMenuPos({
      x: e.clientX,
      y: e.clientY,
      canvasX: worldPos.x,
      canvasY: worldPos.y,
    });
    setTargetContextMenuNode(targetNode);
  };

  // Create New Text Sticky Note
  const handleAddTextNode = (canvasX: number, canvasY: number) => {
    const maxZ = Math.max(0, ...(currentBoard?.nodes.map((n) => n.zIndex) || [0])) + 1;
    const newNode: CanvasNode = {
      id: `text-${Date.now()}`,
      type: "text",
      text: "Double click to edit note...",
      x: canvasX,
      y: canvasY,
      width: 280,
      height: 150,
      fontSize: 16,
      zIndex: maxZ,
      color: "var(--accent)",
    };
    updateNodes((prev) => [...prev, newNode], "Add Note");
    setSelectedNodeId(newNode.id);
    setSelectedNodeIds([newNode.id]);
  };

  const handleToggleLockNode = (nodeId: string) => {
    updateNodes((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, locked: !n.locked } : n))
    );
  };

  const handleBringToFront = (nodeId?: string) => {
    const ids =
      nodeId && (!selectedNodeIds.includes(nodeId) || selectedNodeIds.length === 1)
        ? [nodeId]
        : selectedNodeIds;
    if (ids.length === 0) return;
    let nextZ = Math.max(0, ...(currentBoard?.nodes.map((n) => n.zIndex) || [0])) + 1;
    updateNodes(
      (prev) =>
        prev.map((n) => (ids.includes(n.id) ? { ...n, zIndex: nextZ++ } : n)),
      "Bring to Front"
    );
  };

  const handleSendToBack = (nodeId?: string) => {
    const ids =
      nodeId && (!selectedNodeIds.includes(nodeId) || selectedNodeIds.length === 1)
        ? [nodeId]
        : selectedNodeIds;
    if (ids.length === 0) return;
    let nextZ = Math.min(0, ...(currentBoard?.nodes.map((n) => n.zIndex) || [0])) - ids.length;
    updateNodes(
      (prev) =>
        prev.map((n) => (ids.includes(n.id) ? { ...n, zIndex: nextZ++ } : n)),
      "Send to Back"
    );
  };

  const handleChangeColor = (nodeId: string, color: string) => {
    updateNodes((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, color } : n))
    );
  };

  // Create New Board — opens PromptDialog
  const handleCreateNewBoard = () => {
    setPromptDialog({
      open: true,
      title: "New Moodboard",
      label: "Board name",
      placeholder: "e.g. Character Studies",
      defaultValue: "New Moodboard",
      onConfirm: async (name) => {
        setPromptDialog((prev) => ({ ...prev, open: false }));
        const newBoard: CanvasBoard = {
          id: `board_${Date.now()}`,
          name: name.trim(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          viewport: { x: 0, y: 0, zoom: 1.0 },
          nodes: [],
        };
        try {
          await saveBoard(libraryRoot, newBoard);
          onToast?.(`Created new board "${newBoard.name}"`, "success");
          loadBoardData(newBoard.id);
        } catch (err: any) {
          onToast?.("Failed to create new board.", "error");
        }
      },
    });
  };

  // Delete Current Board — opens ConfirmDialog
  const handleDeleteCurrentBoard = () => {
    if (!currentBoard) return;
    const boardName = currentBoard.name || "Untitled Board";
    const isLastBoard = boards.length <= 1;
    const message = isLastBoard
      ? `Delete "${boardName}"?\n\nThis is the only moodboard. A new blank board will be created in its place.`
      : `Delete "${boardName}"?\n\nAll references and notes will be permanently removed. This cannot be undone.`;

    setConfirmDialog({
      open: true,
      title: "Delete moodboard",
      message,
      danger: true,
      confirmLabel: "Delete",
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, open: false }));
        try {
          await deleteBoard(libraryRoot, currentBoard.id);
          onToast?.(`Deleted board "${boardName}"`, "success");
          if (isLastBoard) {
            const defaultBoard: CanvasBoard = {
              id: `board_${Date.now()}`,
              name: "Main Board",
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              viewport: { x: 0, y: 0, zoom: 1.0 },
              nodes: [],
            };
            await saveBoard(libraryRoot, defaultBoard);
            await loadBoardData(defaultBoard.id);
          } else {
            const remaining = boards.filter((b) => b.id !== currentBoard.id);
            await loadBoardData(remaining[0]?.id);
          }
        } catch (err: any) {
          onToast?.(err.message || "Failed to delete board.", "error");
        }
      },
    });
  };

  // Clear Board — opens ConfirmDialog
  const handleClearBoard = () => {
    setConfirmDialog({
      open: true,
      title: "Clear canvas",
      message: "Remove all elements from this board? This cannot be undone.",
      danger: true,
      confirmLabel: "Clear",
      onConfirm: () => {
        setConfirmDialog((prev) => ({ ...prev, open: false }));
        updateNodes(() => []);
        setSelectedNodeId(null);
      },
    });
  };

  // ── Render-cost helpers ────────────────────────────────────────────────
  const boardNodes = currentBoard?.nodes;
  const boardGroups = currentBoard?.groups;

  /** Nodes not hidden inside collapsed groups (stable while nodes/groups are unchanged). */
  const visibleBoardNodes = useMemo(
    () => (boardNodes || []).filter((n) => !isNodeHidden(n, { groups: boardGroups })),
    [boardNodes, boardGroups]
  );

  const boardEdges = currentBoard?.edges;
  const visibleNodesById = useMemo(() => new Map(visibleBoardNodes.map((n) => [n.id, n])), [visibleBoardNodes]);
  const selectedEdge = selectedEdgeId ? boardEdges?.find((ed) => ed.id === selectedEdgeId) ?? null : null;
  /** Selected arrow's midpoint in viewport-container pixels (anchors its toolbar). */
  const selectedEdgeMid = (() => {
    if (!selectedEdge) return null;
    const from = visibleNodesById.get(selectedEdge.from);
    const to = visibleNodesById.get(selectedEdge.to);
    if (!from || !to) return null;
    const stroke = edgeStrokeWidth(viewport.zoom);
    const { mid } = computeEdgeGeometry(selectedEdge, from, to, stroke * 4 + 6);
    return { x: mid.x * viewport.zoom + viewport.x, y: mid.y * viewport.zoom + viewport.y };
  })();

  /** Find on board: nodes whose filename, tags, note text or palette match the query. */
  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!findOpen || !q) return [] as CanvasNode[];
    return visibleBoardNodes.filter((n) => {
      const entry = n.relativePath ? library.byPath.get(n.relativePath) : undefined;
      const hay = `${n.relativePath || ""} ${entry?.tags.join(" ") || ""} ${n.text || ""} ${(n.colors || []).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [findOpen, findQuery, visibleBoardNodes, library.byPath]);
  const findMatchIds = useMemo(() => new Set(findMatches.map((n) => n.id)), [findMatches]);

  /** Members per group, so frames don't each re-filter every node on every render. */
  const groupMembers = useMemo(() => {
    const map = new Map<string, CanvasNode[]>();
    for (const n of boardNodes || []) {
      if (!n.groupId) continue;
      const list = map.get(n.groupId);
      if (list) list.push(n);
      else map.set(n.groupId, [n]);
    }
    return map;
  }, [boardNodes]);

  /** World region kept rendered around the view; nodes outside it are culled. */
  const cullRect = getCullRect(
    viewport,
    containerDimensions.width || window.innerWidth,
    containerDimensions.height || window.innerHeight
  );
  const isNodeCulled = (n: CanvasNode) => {
    if (croppingNodeId === n.id || selectedNodeIds.includes(n.id)) return false;
    // Rotation-safe: test the node's bounding circle.
    const r = Math.hypot(n.width, n.height) / 2;
    const cx = n.x + n.width / 2;
    const cy = n.y + n.height / 2;
    return cx + r < cullRect.left || cx - r > cullRect.right || cy + r < cullRect.top || cy - r > cullRect.bottom;
  };

  // Stable per-node callbacks: route through a ref so memoised nodes don't re-render
  // just because the parent re-rendered (inline arrows would change identity).
  const nodeHandlersRef = useRef({
    select: (_e: React.MouseEvent, _id: string) => {},
    update: (_n: CanvasNode) => {},
    remove: (_id: string) => {},
    contextMenu: (_e: React.MouseEvent, _n: CanvasNode) => {},
    doubleClick: (_e: React.MouseEvent, _id: string) => {},
    toggleCrop: (_crop: boolean, _id: string) => {},
    hover: (_n: CanvasNode | null, _x: number, _y: number) => {},
    relink: (_n: CanvasNode) => {},
  });
  nodeHandlersRef.current = {
    select: (e, id) => {
      handleSelectNode(id, e.shiftKey || e.ctrlKey || e.metaKey);
      handleStartDragSelectedNodes(id, e.altKey);
    },
    update: (updated) => {
      const before = currentBoardRef.current?.nodes.find((n) => n.id === updated.id);
      const label =
        updated.type === "checklist" && (before?.items !== updated.items || before?.text !== updated.text)
          ? "Edit Checklist"
          : "Transform Element";
      updateNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)), label);
    },
    remove: (id) => handleDeleteNode(id),
    contextMenu: (e, n) => handleContextMenu(e, n),
    doubleClick: (_e, id) => {
      setSelectedNodeIds([id]);
      const n = currentBoardRef.current?.nodes.find((item) => item.id === id);
      if (n && (n.type === "image" || n.type === "video") && !n.loading && !croppingNodeId) handleFocusReference(id);
    },
    toggleCrop: (crop, id) => setCroppingNodeId(crop ? id : null),
    hover: (n, x, y) => setHoverInfo(n ? { node: n, x, y } : null),
    relink: (n) => setRelinkNode(n),
  };
  const onNodeHoverInfo = useCallback(
    (n: CanvasNode | null, x: number, y: number) => nodeHandlersRef.current.hover(n, x, y),
    []
  );
  const onNodeRelink = useCallback((n: CanvasNode) => nodeHandlersRef.current.relink(n), []);
  const onNodeSelect = useCallback((e: React.MouseEvent, id: string) => nodeHandlersRef.current.select(e, id), []);
  const onNodeUpdate = useCallback((n: CanvasNode) => nodeHandlersRef.current.update(n), []);
  const onNodeDelete = useCallback((id: string) => nodeHandlersRef.current.remove(id), []);
  const onNodeContextMenu = useCallback(
    (e: React.MouseEvent, n: CanvasNode) => nodeHandlersRef.current.contextMenu(e, n),
    []
  );
  const onNodeDoubleClick = useCallback(
    (e: React.MouseEvent, id: string) => nodeHandlersRef.current.doubleClick(e, id),
    []
  );
  const onNodeToggleCrop = useCallback(
    (crop: boolean, id: string) => nodeHandlersRef.current.toggleCrop(crop, id),
    []
  );

  const selectedNodes = (currentBoard?.nodes || []).filter((n) =>
    selectedNodeIds.includes(n.id)
  );
  const isSingle = selectedNodes.length === 1;
  const singleNode = isSingle ? selectedNodes[0] : null;
  const isAnyCropping = Boolean(croppingNodeId && selectedNodeIds.includes(croppingNodeId));
  const croppingNode = isAnyCropping
    ? selectedNodes.find((n) => n.id === croppingNodeId) || singleNode
    : null;
  // Selection bounds in world units (multi-select frame) and in viewport-container
  // pixels (anchors the floating toolbar).
  const selectionWorldRect =
    selectedNodes.length > 0
      ? {
          left: Math.min(...selectedNodes.map((n) => n.x)),
          top: Math.min(...selectedNodes.map((n) => n.y)),
          right: Math.max(...selectedNodes.map((n) => n.x + n.width)),
          bottom: Math.max(...selectedNodes.map((n) => n.y + n.height)),
        }
      : null;
  const selectionScreenRect: SelectionScreenRect | null = selectionWorldRect
    ? {
        left: selectionWorldRect.left * viewport.zoom + viewport.x,
        top: selectionWorldRect.top * viewport.zoom + viewport.y,
        right: selectionWorldRect.right * viewport.zoom + viewport.x,
        bottom: selectionWorldRect.bottom * viewport.zoom + viewport.y,
      }
    : null;

  const handlePatchSelected = (patch: Partial<CanvasNode>, label: string) => {
    updateNodes(
      (prev) => prev.map((n) => (selectedNodeIds.includes(n.id) ? { ...n, ...patch } : n)),
      label
    );
  };

  const isSingleMediaSelected = Boolean(
    singleNode && (singleNode.type === "image" || singleNode.type === "video")
  );

  const totalMediaWallCount =
    mediaItems.length +
    videos.reduce(
      (acc, v) => acc + (v.mainVideoPath ? 1 : 0) + (v.clips?.length || 0),
      0
    );

  return (
    <div className={`rv-canvas-view-root ${isZenMode ? "rv-zen-active" : ""}`}>
      {/* Canvas Top Floating Header Capsule */}
      <CanvasHeaderBar
        boards={boards}
        currentBoard={currentBoard}
        onSelectBoard={(id) => loadBoardData(id)}
        onCreateBoard={handleCreateNewBoard}
        onDeleteBoard={handleDeleteCurrentBoard}
        onClearCanvas={handleClearBoard}
        onAddTextNote={() => runCommand("addNote")}
        onAddChecklist={() => runCommand("addChecklist")}
        onOpenPinterestModal={() => runCommand("importPinterest")}
        onNavigateToPractice={() => runCommand("practiceBoard")}
        onAutoPack={() => runCommand("autoPack")}
        isSnappingEnabled={isSnappingEnabled}
        onToggleSnapping={() => runCommand("toggleSnapping")}
        onOpenMediaDrawer={() => setMediaWallOpen(true)}
        isMiniMapOpen={isMiniMapOpen}
        onToggleMiniMap={() => runCommand("toggleMinimap")}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        viewportStore={camera.store}
        navMode={navMode}
        onChangeNavMode={handleChangeNavMode}
        onZoomIn={() => runCommand("zoomIn")}
        onZoomOut={() => runCommand("zoomOut")}
        onResetZoom={() => runCommand("zoomReset")}
        zoomBounds={{ min: CANVAS_MIN_ZOOM, max: CANVAS_MAX_ZOOM }}
        onFitSelectedOrAll={() => runCommand("frameSelected")}
        onFitAll={() => runCommand("fitAll")}
        isSaving={isSaving}
        saveSuccess={saveSuccess}
        saveError={saveError}
        isZenMode={isZenMode}
        chromeHidden={chromeHidden}
        windowControls={{
          isDesktop,
          isPinned,
          onTogglePin: () => runCommand("pinOnTop"),
          windowOpacity,
          onChangeWindowOpacity: handleChangeWindowOpacity,
          isClickThrough,
          onToggleClickThrough: () => runCommand("toggleClickThrough"),
          viewOnly,
          onToggleViewOnly: () => runCommand("toggleViewOnly"),
        }}
        onToggleZenMode={() => runCommand("toggleZen")}
        onOpenShortcuts={() => setShortcutsModalOpen(true)}
        canvasTheme={canvasTheme}
        onChangeCanvasTheme={(t) => {
          setCanvasTheme(t);
          try {
            localStorage.setItem("rv_canvas_theme", t);
          } catch {}
        }}
        hasMediaItems={Boolean(
          currentBoard && currentBoard.nodes.some((n) => n.type === "image" || n.type === "video")
        )}
      />

      {/* Left tool rail */}
      <CanvasToolRail
        tool={canvasTool}
        isEyedropperActive={isEyedropperActive}
        isCropping={Boolean(croppingNodeId)}
        canCrop={isSingleMediaSelected}
        hidden={isZenMode || chromeHidden}
        viewOnly={viewOnly}
        onSelectTool={() => runCommand("selectTool")}
        onPanTool={() => {
          setIsEyedropperActive(false);
          setEyedropperHoverColor(null);
          setCanvasTool("pan");
        }}
        onAddNote={() => runCommand("addNote")}
        onAddChecklist={() => runCommand("addChecklist")}
        onToggleArrowTool={() => runCommand("toggleArrowTool")}
        onToggleEyedropper={() => runCommand("toggleEyedropper")}
        onToggleCrop={() => {
          if (croppingNodeId) runCommand("applyCrop");
          else runCommand("toggleCrop");
        }}
      />

      {/* Main Viewport Container */}
      <div
        ref={canvasRef}
        className={`rv-canvas-viewport rv-canvas-theme-${canvasTheme} ${
          isSpacePressed || canvasTool === "pan" ? "rv-canvas-cursor-grab" : ""
        } ${canvasTool === "connect" && !isSpacePressed ? "rv-canvas-cursor-connect" : ""} ${boardGrayscale ? "rv-canvas-board-gray" : ""} ${isEyedropperActive ? "rv-canvas-eyedropper-cursor" : ""}`}
        style={{
          backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          backgroundSize: `${36 * viewport.zoom}px ${36 * viewport.zoom}px`,
        }}
        onPointerDownCapture={handleCanvasPointerDownCapture}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onAuxClick={(e) => {
          if (e.button === 1) e.preventDefault();
        }}
        onMouseDown={(e) => {
          if (e.button === 1) e.preventDefault();
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onContextMenu={(e) => handleContextMenu(e, null)}
      >
        {/* Infinite Transformed World Layer */}
        <div
          ref={worldLayerRef}
          className="rv-canvas-world-layer"
          style={{
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
            transformOrigin: "0 0",
          }}
        >
          {/* World Center Origin Marker (0, 0) */}
          <div className="rv-canvas-origin-marker">
            <div className="rv-origin-axis-x" />
            <div className="rv-origin-axis-y" />
            <div className="rv-origin-badge rounded-none font-mono">
              <span className="rv-origin-dot rounded-none" />
              <span>Canvas Center (0, 0)</span>
            </div>
          </div>

          {/* Magnetic Snapping Guide Lines (+ spacing readouts) */}
          {activeSnapGuides.map((guide) => {
            const labelScale = 1 / Math.max(viewport.zoom, 0.05);
            const isVertical = guide.type === "vertical";
            return (
              <div key={guide.id}>
                <div
                  className={isVertical ? "rv-canvas-snap-guide-vertical" : "rv-canvas-snap-guide-horizontal"}
                  style={{
                    position: "absolute",
                    left: `${isVertical ? guide.position : guide.start}px`,
                    top: `${isVertical ? guide.start : guide.position}px`,
                    width: isVertical ? `${1.5 * labelScale}px` : `${Math.max(4, guide.end - guide.start)}px`,
                    height: isVertical ? `${Math.max(4, guide.end - guide.start)}px` : `${1.5 * labelScale}px`,
                    zIndex: 9998,
                  }}
                >
                  <div className={`rv-snap-guide-dot ${isVertical ? "top" : "left"} rounded-none`} />
                  <div className={`rv-snap-guide-dot ${isVertical ? "bottom" : "right"} rounded-none`} />
                </div>
                {guide.gap && guide.gap.value > 0 && (
                  <>
                    <div
                      className="rv-snap-gap-segment"
                      style={{
                        position: "absolute",
                        left: `${isVertical ? guide.position : guide.gap.from}px`,
                        top: `${isVertical ? guide.gap.from : guide.position}px`,
                        width: isVertical ? `${3 * labelScale}px` : `${guide.gap.to - guide.gap.from}px`,
                        height: isVertical ? `${guide.gap.to - guide.gap.from}px` : `${3 * labelScale}px`,
                        marginLeft: isVertical ? `${-1.5 * labelScale}px` : undefined,
                        marginTop: isVertical ? undefined : `${-1.5 * labelScale}px`,
                        zIndex: 9998,
                      }}
                    />
                    <div
                      className="rv-snap-gap-label font-mono"
                      style={{
                        position: "absolute",
                        left: `${isVertical ? guide.position : (guide.gap.from + guide.gap.to) / 2}px`,
                        top: `${isVertical ? (guide.gap.from + guide.gap.to) / 2 : guide.position}px`,
                        transform: `translate(-50%, -50%) scale(${labelScale})`,
                        zIndex: 9999,
                      }}
                    >
                      {guide.gap.value}
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {/* Group frames */}
          {(currentBoard?.groups || []).map((group) => {
            const members = groupMembers.get(group.id) || [];
            return (
              <CanvasGroupFrame
                key={group.id}
                group={group}
                members={members}
                zoom={viewport.zoom}
                isSelected={members.length > 0 && members.every((n) => selectedNodeIds.includes(n.id))}
                onHeaderPointerDown={(e) => {
                  setSelectedNodeIds(members.map((n) => n.id));
                  if (viewOnlyRef.current) return;
                  if (members[0]) handleStartDragSelectedNodes(members[0].id, e.altKey);
                  // Drive the drag from the header via the first member's drag pipeline.
                  const startX = e.clientX;
                  const startY = e.clientY;
                  const target = e.currentTarget as HTMLElement;
                  target.setPointerCapture(e.pointerId);
                  let moved = false;
                  const onMove = (ev: PointerEvent) => {
                    if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 3) return;
                    moved = true;
                    const zoom = viewportRef.current.zoom;
                    handleDragSelectedNodesDelta(
                      Math.round((ev.clientX - startX) / zoom),
                      Math.round((ev.clientY - startY) / zoom),
                      { altKey: ev.altKey } as React.PointerEvent
                    );
                  };
                  const onUp = () => {
                    target.removeEventListener("pointermove", onMove);
                    target.removeEventListener("pointerup", onUp);
                    target.removeEventListener("pointercancel", onUp);
                    if (moved) handleDragSelectedNodesEnd();
                  };
                  target.addEventListener("pointermove", onMove);
                  target.addEventListener("pointerup", onUp);
                  target.addEventListener("pointercancel", onUp);
                }}
                onRename={(title) => handleUpdateGroup(group.id, { title }, "Rename Group")}
                onSetColor={(color) => handleUpdateGroup(group.id, { color }, "Group Color")}
                onToggleCollapsed={() => handleToggleGroupCollapsed(group.id)}
              />
            );
          })}

          {/* Arrows between nodes (beneath nodes; labels and handles sit above) */}
          <CanvasEdgeLayer
            edges={boardEdges || EMPTY_EDGES}
            nodesById={visibleNodesById}
            zoom={viewport.zoom}
            selectedEdgeId={selectedEdgeId}
            readOnly={viewOnly}
            preview={connectPreview}
            onSelectEdge={handleSelectEdge}
            onEditLabel={handleEditEdgeLabel}
          />

          {/* Render Nodes — wrapped in AnimatePresence for spring pop-in/out */}
          <AnimatePresence initial={false}>
            {visibleBoardNodes.map((node) => (
              <CanvasNodeComponent
                key={node.id}
                node={node}
                libraryRoot={libraryRoot}
                zoom={viewport.zoom}
                isSelected={selectedNodeIds.includes(node.id)}
                showTransformHandles={selectedNodeIds.length <= 1}
                culled={isNodeCulled(node)}
                readOnly={viewOnly}
                onHoverInfo={onNodeHoverInfo}
                onRelink={onNodeRelink}
                highlight={
                  findOpen && findMatchIds.has(node.id)
                    ? findMatches[findIndex]?.id === node.id
                      ? "current"
                      : "match"
                    : undefined
                }
                dimmed={Boolean(focusNodeId) && node.id !== focusNodeId}
                isCropping={croppingNodeId === node.id}
                onToggleCrop={onNodeToggleCrop}
                onSelect={onNodeSelect}
                onUpdate={onNodeUpdate}
                onDelete={onNodeDelete}
                onContextMenu={onNodeContextMenu}
                onDragDelta={handleDragSelectedNodesDelta}
                onDragEnd={handleDragSelectedNodesEnd}
                onDoubleClickNode={onNodeDoubleClick}
              />
            ))}
          </AnimatePresence>

          {/* Connect handles on a single selected node */}
          {singleNode &&
            !viewOnly &&
            !croppingNodeId &&
            !isSelecting &&
            canvasTool !== "pan" &&
            !connectPreview &&
            !isNodeHidden(singleNode, currentBoard) && (
              <CanvasConnectHandles node={singleNode} zoom={viewport.zoom} onStart={handleStartConnect} />
            )}

          {/* Multi-selection bounding box with uniform-scale corner handles */}
          {selectionWorldRect && selectedNodes.length >= 2 && !croppingNodeId && !isSelecting && !viewOnly && (
            <CanvasSelectionBounds
              bounds={selectionWorldRect}
              zoom={viewport.zoom}
              locked={selectedNodes.some((n) => n.locked)}
              onScaleStart={handleScaleSelectionStart}
              onScale={handleScaleSelection}
              onScaleEnd={handleScaleSelectionEnd}
            />
          )}

          {/* Drop preview ghost */}
          {dropPreview && (
            <div
              className="rv-canvas-drop-preview"
              style={{
                left: dropPreview.x,
                top: dropPreview.y,
                width: dropPreview.width,
                height: dropPreview.height,
                borderWidth: Math.max(1, 1.5 / Math.max(viewport.zoom, 0.05)),
              }}
            >
              <span
                className="rv-canvas-drop-preview-label font-mono"
                style={{ transform: `scale(${1 / Math.max(viewport.zoom, 0.05)})` }}
              >
                {dropPreview.label}
              </span>
            </div>
          )}

          {/* Marquee Selection Box Overlay */}
          {isSelecting && (
            <div
              className="rv-canvas-marquee-box rounded-none"
              style={{
                position: "absolute",
                left: `${Math.min(selectionStart.x, selectionCurrent.x)}px`,
                top: `${Math.min(selectionStart.y, selectionCurrent.y)}px`,
                width: `${Math.abs(selectionCurrent.x - selectionStart.x)}px`,
                height: `${Math.abs(selectionCurrent.y - selectionStart.y)}px`,
                zIndex: 9999,
              }}
            />
          )}
        </div>

        {/* Canvas Empty State — AnimatePresence fades it out when first node drops in */}
        <AnimatePresence>
          {(!currentBoard || currentBoard.nodes.length === 0) && (
            <motion.div
              className="rv-canvas-empty-overlay rounded-none"
              initial={{ opacity: 0, scale: 0.95, x: "-50%", y: "-50%" }}
              animate={{ opacity: 1, scale: 1, x: "-50%", y: "-50%" }}
              exit={{ opacity: 0, scale: 0.92, x: "-50%", y: "-50%" }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <motion.div
                animate={{ opacity: [0.5, 1, 0.5] }}
                transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
              >
                <LayoutGrid size={32} className="rv-empty-icon" />
              </motion.div>
              <h3>Drop references here</h3>
              <p>Drag images from the drawer below, or right-click to add a text note.</p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Eyedropper Live Tooltip HUD */}
        {isEyedropperActive && (
          <div
            className="rv-eyedropper-hud rounded-none"
            style={{
              position: "fixed",
              left: `${eyedropperMousePos.x + 16}px`,
              top: `${eyedropperMousePos.y + 16}px`,
              pointerEvents: "none",
              zIndex: 99999,
            }}
          >
            <div className="rv-eyedropper-hud-inner">
              <div
                className="rv-eyedropper-hud-swatch rounded-none"
                style={{ backgroundColor: eyedropperHoverColor || "#ffffff" }}
              />
              <span className="rv-eyedropper-hud-hex font-mono">
                {eyedropperHoverColor || "Pick pixel (Esc to exit)"}
              </span>
            </div>
          </div>
        )}

        {/* Floating arrow toolbar — anchored at the selected arrow's midpoint */}
        <AnimatePresence>
          {!isZenMode && !chromeHidden && !viewOnly && !camera.isMoving && selectedEdge && selectedEdgeMid && (
            <CanvasEdgeToolbar
              key={`edge-toolbar-${selectedEdge.id}`}
              edge={selectedEdge}
              anchor={selectedEdgeMid}
              containerWidth={containerDimensions.width}
              onPatch={(patch, label) => handlePatchEdge(selectedEdge.id, patch, label)}
              onEditLabel={() => handleEditEdgeLabel(selectedEdge.id)}
              onDelete={() => handleDeleteEdge(selectedEdge.id)}
            />
          )}
        </AnimatePresence>

        {/* Floating selection toolbar — anchored above (or below) the selection */}
        <AnimatePresence>
          {!isZenMode && !chromeHidden && !viewOnly && !isSelecting && !camera.isMoving && selectionScreenRect && selectedNodes.length > 0 && (
            <CanvasSelectionToolbar
              key="selection-toolbar"
              selectedNodes={selectedNodes}
              croppingNode={croppingNode ?? null}
              anchor={selectionScreenRect}
              containerWidth={containerDimensions.width}
              containerHeight={containerDimensions.height}
              run={runCommand}
              onAlign={handleAlign}
              onNormalize={handleNormalize}
              onPatchSelected={handlePatchSelected}
              onResetAdjustments={() => handleResetAdjustments()}
              onSendToBlender={(node) => {
                if (!node.relativePath) return;
                sendToBlenderWorkspace({
                  rootPath: libraryRoot,
                  mediaPath: node.relativePath,
                  title: node.text || node.relativePath.split("/").pop() || "Reference",
                  mediaType: node.type,
                });
              }}
              onDeselect={() => setSelectedNodeIds([])}
            />
          )}
        </AnimatePresence>

        {/* Bottom dock: media library drawer */}
        {!isZenMode && (
          <div className="rv-canvas-bottom-dock-row" onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={`rv-media-wall-dock-btn rounded-none ${
                mediaWallOpen ? "rv-media-wall-dock-btn-active" : ""
              }`}
              onClick={() => setMediaWallOpen((prev) => !prev)}
              title="Media library — drag references onto the canvas"
              aria-expanded={mediaWallOpen}
            >
              <Layers size={14} className="text-[var(--accent)]" />
              <span className="rv-media-wall-dock-label">Media</span>
              <span className="rv-media-wall-dock-count font-mono">{totalMediaWallCount}</span>
            </button>
          </div>
        )}
      </div>

  {/* Radar Mini-Map HUD */}
  <LiveCanvasMiniMap
    store={camera.store}
    nodes={visibleBoardNodes}
    containerWidth={containerDimensions.width}
    containerHeight={containerDimensions.height}
    onNavigate={(newV) => {
      animateViewportTo(newV, 220);
    }}
    isOpen={isMiniMapOpen}
    onToggle={() => setIsMiniMapOpen((p) => !p)}
  />

  {/* Keyboard Shortcuts Cheat Sheet Modal */}
  <CanvasShortcutModal
    open={shortcutsModalOpen}
    onClose={() => setShortcutsModalOpen(false)}
  />

  {/* Floating Bottom Media Wall Overlay */}
  <ClipDrawer
    libraryRoot={libraryRoot}
    mediaItems={mediaItems}
    videos={videos}
    isOpen={mediaWallOpen}
    onClose={() => setMediaWallOpen(false)}
    hideDockPill={true}
    onPlaceItem={handlePlaceDrawerItem}
  />

      {/* Right-Click Context Menu */}
      <CanvasContextMenu
        position={contextMenuPos}
        targetNode={targetContextMenuNode}
        selectedCount={selectedNodeIds.length}
        onClose={() => setContextMenuPos(null)}
        onAddTextNode={handleAddTextNode}
        onAddChecklist={(x, y) => handleAddChecklist(x, y)}
        onResetView={() => zoomAroundCenter(() => 1.0, 220)}
        onClearBoard={handleClearBoard}
        onDeleteBoard={handleDeleteCurrentBoard}
        onDeleteNode={(id) => handleDeleteNode(id)}
        onToggleLockNode={handleToggleLockNode}
        onBringToFront={handleBringToFront}
        onSendToBack={handleSendToBack}
        onChangeColor={handleChangeColor}
        onSendToBlender={(node) => {
          if (node.relativePath) {
            sendToBlenderWorkspace({
              rootPath: libraryRoot,
              mediaPath: node.relativePath,
              title: node.text || node.relativePath.split("/").pop() || "Reference",
              mediaType: node.type,
            });
          }
        }}
        onGroupSelection={handleGroupSelected}
        onUngroupSelection={handleUngroupSelected}
        onFlipHorizontal={handleFlipHorizontal}
        onFlipVertical={handleFlipVertical}
        onToggleGrayscale={handleToggleGrayscale}
        onToggleHighContrast={handleToggleHighContrast}
        onToggleInvert={handleToggleInvert}
        onResetAdjustments={handleResetAdjustments}
        onStartCrop={(id) => setCroppingNodeId(id)}
        onRotateClockwise={handleRotateClockwise}
        onRotateCounterClockwise={handleRotateCounterClockwise}
        onAutoPack={handleAutoPack}
        onAlign={handleAlign}
        onDistribute={handleDistribute}
        onNormalize={handleNormalize}
        onExtractPalette={(node) => handleExtractPalette(node)}
        onToggleEyedropper={handleToggleEyedropper}
        viewOnly={viewOnly}
        onOpenLightbox={(n) => setLightboxNodeId(n.id)}
        onRevealInOrganizer={handleRevealInOrganizer}
        onShowInFileManager={isDesktop ? handleShowInFileManager : undefined}
        onRelink={(n) => setRelinkNode(n)}
      />

      {viewOnly && (
        <div className="rv-canvas-view-only-badge font-mono" role="status">
          <Eye size={11} aria-hidden="true" />
          <span>View only</span>
        </div>
      )}
      {findOpen && (
        <CanvasFindBar
          query={findQuery}
          onQueryChange={(q) => {
            setFindQuery(q);
            setFindIndex(-1);
          }}
          matchCount={findMatches.length}
          currentIndex={findIndex}
          onStep={handleStepFind}
          onClose={handleCloseFind}
        />
      )}
      {hoverInfo && !camera.isMoving && hoverInfo.node.relativePath && (
        <CanvasHoverInfo
          x={hoverInfo.x}
          y={hoverInfo.y}
          path={hoverInfo.node.relativePath}
          entry={library.byPath.get(hoverInfo.node.relativePath)}
        />
      )}
      {relinkNode && (
        <CanvasRelinkDialog
          node={relinkNode}
          entries={library.entries}
          onPick={(entry) => applyRelink(relinkNode.id, entry)}
          onClose={() => setRelinkNode(null)}
        />
      )}
      {lightboxNodeId &&
        (() => {
          const mediaNodes = visibleBoardNodes.filter(
            (n) => (n.type === "image" || n.type === "video") && n.relativePath && !n.loading
          );
          const idx = mediaNodes.findIndex((n) => n.id === lightboxNodeId);
          const node = mediaNodes[idx];
          if (!node || !node.relativePath) return null;
          const rel = node.relativePath;
          const entry = library.byPath.get(rel);
          const item: FeedMediaItem = {
            id: rel,
            title: rel.split("/").pop() || rel,
            mediaType: node.type === "video" ? "video" : /\.gif$/i.test(rel) ? "gif" : "image",
            mediaPath: rel,
            mediaUrl: buildMediaUrl(libraryRoot, rel),
            thumbnailUrl: buildThumbnailUrl(libraryRoot, rel),
            aspectRatio: node.width / Math.max(1, node.height),
            sizeSpan: "small",
            tags: entry?.tags || [],
          };
          const goTo = (delta: number) => {
            const next = mediaNodes[(idx + delta + mediaNodes.length) % mediaNodes.length];
            if (next) setLightboxNodeId(next.id);
          };
          return (
            <MediaLightbox
              item={item}
              itemIndex={idx}
              totalItems={mediaNodes.length}
              isFavorite={favorites.has(rel)}
              playbackRate={lightboxRate}
              rootPath={libraryRoot}
              onClose={() => setLightboxNodeId(null)}
              onPrev={() => goTo(-1)}
              onNext={() => goTo(1)}
              onToggleFavorite={handleToggleFavorite}
              onCopyPath={(path) => {
                navigator.clipboard.writeText(path).catch(() => {});
                onToast?.("Path copied", "info");
              }}
              onOpenPalette={() => {
                setLightboxNodeId(null);
                void handleExtractPalette(node);
              }}
              onDeleteRequest={() =>
                onToast?.("Delete library files from the Media Organizer; remove the node here with Delete.", "info")
              }
              onSelectTag={(tag) => {
                setLightboxNodeId(null);
                handleOpenFind(tag);
              }}
              onSetPlaybackRate={setLightboxRate}
            />
          );
        })()}
      {focusNodeId && (
        <div className="rv-focus-hint font-mono" role="status">
          Focus view · Esc to return
        </div>
      )}
      {studyView?.kind === "compare" &&
        (() => {
          const ns = (currentBoard?.nodes || []).filter((n) => (studyView.ids as string[]).includes(n.id));
          const a = ns.find((n) => n.id === studyView.ids[0]);
          const b = ns.find((n) => n.id === studyView.ids[1]);
          return a && b ? (
            <CanvasCompareView
              nodes={[a, b]}
              libraryRoot={libraryRoot}
              mode={studyView.mode}
              onModeChange={(mode) => setStudyView({ ...studyView, mode })}
              onExit={() => setStudyView(null)}
            />
          ) : null;
        })()}
      {isClickThrough && <CanvasClickThroughHint shortcut={clickThroughShortcut} />}

      <Dialog
        open={exportDialogOpen}
        onClose={() => setExportDialogOpen(false)}
        title="Export as PNG"
        maxWidth="380px"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setExportDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={() => void handleExportPng()} disabled={isExporting}>
              {isExporting ? "Exporting…" : "Export"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-xs text-[var(--text-secondary)]">
          <div>
            {selectedNodeIds.length > 0
              ? `Exporting the ${selectedNodeIds.length} selected item(s).`
              : "Exporting the whole board."}{" "}
            Videos export their current frame.
          </div>
          <div role="radiogroup" aria-label="Scale" className="flex items-center gap-3">
            <span>Scale</span>
            {([1, 2] as const).map((v) => (
              <label key={v} className="flex items-center gap-1">
                <input type="radio" name="export-scale" checked={exportScale === v} onChange={() => setExportScale(v)} />
                {v}×
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={exportBackground}
              onChange={(e) => setExportBackground(e.target.checked)}
            />
            Include canvas background (off = transparent)
          </label>
        </div>
      </Dialog>

      {/* Pinterest Board Import Modal */}
      <PinterestImportModal
        open={pinterestModalOpen}
        onClose={() => setPinterestModalOpen(false)}
        rootPath={libraryRoot}
        onSuccess={() => {
          loadBoardData();
        }}
      />

      {/* Animated Confirm Dialog (replaces window.confirm) */}
      <ConfirmDialog
        open={confirmDialog.open}
        title={confirmDialog.title}
        message={confirmDialog.message}
        danger={confirmDialog.danger}
        confirmLabel={confirmDialog.confirmLabel}
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => setConfirmDialog((prev) => ({ ...prev, open: false }))}
      />

      {/* Animated Prompt Dialog (replaces window.prompt) */}
      <PromptDialog
        open={promptDialog.open}
        title={promptDialog.title}
        label={promptDialog.label}
        placeholder={promptDialog.placeholder}
        defaultValue={promptDialog.defaultValue}
        onConfirm={promptDialog.onConfirm}
        onCancel={() => setPromptDialog((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
