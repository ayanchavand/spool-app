import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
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
} from "../../lib/api";
import { extractMediaFromDataTransfer } from "../../utils/webMediaDrag";
import { calculateStandardizedDimensions } from "../clip-feed/utils";
import { useVaultNavigate } from "../../lib/router";
import { CanvasNodeComponent } from "./CanvasNodeComponent";
import { CanvasContextMenu, type ContextMenuPosition } from "./CanvasContextMenu";
import { ClipDrawer, type DragMediaPayload } from "./ClipDrawer";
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
import { CanvasHeaderBar, type CanvasTheme } from "./CanvasHeaderBar";
import { CanvasMiniMap } from "./CanvasMiniMap";
import { CanvasShortcutModal } from "./CanvasShortcutModal";
import { useCanvasHistory } from "./useCanvasHistory";


export interface PureRefCanvasProps {
  libraryRoot: string;
  mediaItems?: ScannedMediaItem[];
  videos?: ScannedVideo[];
  boardIdParam?: string;
  onToast?: (message: string, type?: "success" | "error" | "info") => void;
}

export function PureRefCanvas({
  libraryRoot,
  mediaItems: propMediaItems,
  videos: propVideos,
  boardIdParam,
  onToast,
}: PureRefCanvasProps) {
  const { sendItem: sendToBlenderWorkspace } = useSendToBlender();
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
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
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

  // Track previous canvas rect to compensate for Zen mode sidebar/layout transitions seamlessly
  const lastCanvasRectRef = useRef<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!canvasRef.current) return;
    const newRect = canvasRef.current.getBoundingClientRect();
    if (lastCanvasRectRef.current) {
      const deltaX = lastCanvasRectRef.current.left - newRect.left;
      const deltaY = lastCanvasRectRef.current.top - newRect.top;

      if (deltaX !== 0 || deltaY !== 0) {
        setViewport((prev) => {
          const adjusted = {
            ...prev,
            x: Math.round(prev.x + deltaX),
            y: Math.round(prev.y + deltaY),
          };
          viewportRef.current = adjusted;
          return adjusted;
        });
      }
    }
    lastCanvasRectRef.current = { left: newRect.left, top: newRect.top };
  }, [isZenMode]);

  // Reference Media Wall Drawer Open State
  const [mediaWallOpen, setMediaWallOpen] = useState<boolean>(false);

  // Bottom Contextual Bar Upward Flyout State
  const [activeBottomPopover, setActiveBottomPopover] = useState<"align" | "tone" | null>(null);
  const bottomBarRef = useRef<HTMLDivElement>(null);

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
  const { canUndo, canRedo, undo, redo, pushSnapshot, resetHistory } = useCanvasHistory(
    currentBoard?.nodes || [],
    currentBoard?.groups || []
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

  // Viewport Pan / Zoom State
  const [viewport, setViewport] = useState<CanvasViewport>({ x: 0, y: 0, zoom: 1.0 });

  const canvasRef = useRef<HTMLDivElement>(null);
  const isPanningRef = useRef<boolean>(false);
  const panStartRef = useRef<{ x: number; y: number; initialVx: number; initialVy: number }>({
    x: 0,
    y: 0,
    initialVx: 0,
    initialVy: 0,
  });

  // Canvas Tool Mode: "select" for marquee selection, "pan" for direct pen/touch canvas drag
  const [canvasTool, setCanvasTool] = useState<"select" | "pan">("select");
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
  // High-Efficiency Autosave Management & Dirty State Tracking
  const pendingBoardToSaveRef = useRef<CanvasBoard | null>(null);
  const lastSavedHashRef = useRef<string>("");
  const abortControllerRef = useRef<AbortController | null>(null);
  const saveDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Helper to compute lightweight fingerprint of board content state for zero-redundancy dirty checking
  const computeBoardHash = (board: CanvasBoard | null): string => {
    if (!board) return "";
    return JSON.stringify({
      id: board.id,
      name: board.name,
      nodes: (board.nodes || []).map((n) => ({
        id: n.id,
        x: n.x,
        y: n.y,
        width: n.width,
        height: n.height,
        rotation: n.rotation,
        crop: n.crop,
        flipH: n.flipH,
        flipV: n.flipV,
        grayscale: n.grayscale,
        contrast: n.contrast,
        invert: n.invert,
        opacity: n.opacity,
        locked: n.locked,
        zIndex: n.zIndex,
        text: n.text,
        fontSize: n.fontSize,
        bold: n.bold,
        italic: n.italic,
        color: n.color,
        groupId: n.groupId,
      })),
      groups: board.groups || [],
    });
  };

  // Execute Persistence to Backend (with race-condition AbortController protection)
  const executeSave = useCallback(
    async (boardToSave: CanvasBoard): Promise<boolean> => {
      const currentHash = computeBoardHash(boardToSave);
      if (currentHash === lastSavedHashRef.current) {
        setIsSaving(false);
        return true;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();

      setIsSaving(true);
      setSaveSuccess(false);

      try {
        await saveBoard(libraryRoot, boardToSave);
        lastSavedHashRef.current = currentHash;
        pendingBoardToSaveRef.current = null;
        setIsSaving(false);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
        return true;
      } catch (err: any) {
        if (err.name === "AbortError") {
          return false;
        }
        setIsSaving(false);
        onToast?.("Failed to auto-save board layout.", "error");
        return false;
      }
    },
    [libraryRoot, onToast]
  );

  // Schedule Debounced Auto-Save (1000ms idle window)
  const scheduleDebouncedSave = useCallback(
    (board: CanvasBoard, delayMs: number = 1000) => {
      pendingBoardToSaveRef.current = board;
      const currentHash = computeBoardHash(board);
      if (currentHash === lastSavedHashRef.current) {
        if (saveDebounceTimerRef.current) {
          clearTimeout(saveDebounceTimerRef.current);
          saveDebounceTimerRef.current = null;
        }
        return;
      }

      if (saveDebounceTimerRef.current) {
        clearTimeout(saveDebounceTimerRef.current);
      }

      saveDebounceTimerRef.current = setTimeout(() => {
        saveDebounceTimerRef.current = null;
        if (pendingBoardToSaveRef.current) {
          executeSave(pendingBoardToSaveRef.current);
        }
      }, delayMs);
    },
    [executeSave]
  );

  // Synchronous Flush of Pending Changes
  const flushPendingSave = useCallback(() => {
    if (saveDebounceTimerRef.current) {
      clearTimeout(saveDebounceTimerRef.current);
      saveDebounceTimerRef.current = null;
    }
    if (pendingBoardToSaveRef.current) {
      const board = pendingBoardToSaveRef.current;
      executeSave(board);
    }
  }, [executeSave]);

  // Load list of boards & initial board
  const loadBoardData = useCallback(
    async (targetId?: string) => {
      try {
        if (pendingBoardToSaveRef.current) {
          flushPendingSave();
        }

        const boardsRes = await fetchBoards(libraryRoot);
        setBoards(boardsRes.boards);

        const firstBoard = boardsRes.boards[0];
        const idToLoad = targetId || boardIdParam || (firstBoard ? firstBoard.id : "main_board");
        const boardRes = await fetchBoard(libraryRoot, idToLoad);
        setCurrentBoard(boardRes.board);
        currentBoardRef.current = boardRes.board;
        resetHistory(boardRes.board.nodes || [], boardRes.board.groups || []);
        setViewport(boardRes.board.viewport || { x: 0, y: 0, zoom: 1.0 });
        lastSavedHashRef.current = computeBoardHash(boardRes.board);
        pendingBoardToSaveRef.current = null;
      } catch (err: any) {
        onToast?.(err.message || "Failed to load canvas board.", "error");
      }
    },
    [libraryRoot, boardIdParam, onToast, flushPendingSave, resetHistory]
  );

  const currentBoardIdRef = useRef<string | null>(null);
  currentBoardIdRef.current = currentBoard?.id || null;

  useEffect(() => {
    if (libraryRoot) {
      loadBoardData();
    }
  }, [libraryRoot, loadBoardData]);

  // Flush before page unloads or navigates away
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (pendingBoardToSaveRef.current) {
        const board = pendingBoardToSaveRef.current;
        const currentHash = computeBoardHash(board);
        if (currentHash !== lastSavedHashRef.current) {
          try {
            fetch("/api/boards/save", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ rootPath: libraryRoot, board }),
              keepalive: true,
            });
          } catch {}
        }
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      flushPendingSave();
    };
  }, [libraryRoot, flushPendingSave]);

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

  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const wheelDebounceRef = useRef<NodeJS.Timeout | null>(null);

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
        currentBoardRef.current = updatedBoard;
        pushSnapshot(newNodes, board.groups || [], actionLabel);
        scheduleDebouncedSave(updatedBoard, 1000);
        return updatedBoard;
      });
    },
    [scheduleDebouncedSave, pushSnapshot]
  );

  // Smooth Viewport Camera Navigator (PureRef-style gliding pan and zoom)
  const viewportAnimRef = useRef<number | null>(null);

  const stopViewportAnimation = useCallback(() => {
    if (viewportAnimRef.current !== null) {
      cancelAnimationFrame(viewportAnimRef.current);
      viewportAnimRef.current = null;
    }
  }, []);

  const animateViewportTo = useCallback(
    (targetViewport: CanvasViewport, durationMs: number = 260) => {
      stopViewportAnimation();

      const startViewport = { ...viewportRef.current };
      const startX = startViewport.x;
      const startY = startViewport.y;
      const startZoom = startViewport.zoom;

      const targetX = targetViewport.x;
      const targetY = targetViewport.y;
      const targetZoom = targetViewport.zoom;

      if (
        Math.abs(startX - targetX) < 0.5 &&
        Math.abs(startY - targetY) < 0.5 &&
        Math.abs(startZoom - targetZoom) < 0.001
      ) {
        setViewport(targetViewport);
        commitViewport(targetViewport);
        return;
      }

      const startTime = performance.now();
      const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

      const frame = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const ease = easeOutCubic(progress);

        const currentX = Math.round(startX + (targetX - startX) * ease);
        const currentY = Math.round(startY + (targetY - startY) * ease);
        const currentZoom = Number((startZoom + (targetZoom - startZoom) * ease).toFixed(4));

        const newV: CanvasViewport = {
          x: currentX,
          y: currentY,
          zoom: currentZoom,
        };

        setViewport(newV);
        viewportRef.current = newV;

        if (progress < 1) {
          viewportAnimRef.current = requestAnimationFrame(frame);
        } else {
          viewportAnimRef.current = null;
          setViewport(targetViewport);
          commitViewport(targetViewport);
        }
      };

      viewportAnimRef.current = requestAnimationFrame(frame);
    },
    [commitViewport, stopViewportAnimation]
  );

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

  const handleRenameGroup = useCallback(
    (groupId: string, newTitle: string) => {
      if (!currentBoard) return;
      const updatedGroups = (currentBoard.groups || []).map((g) =>
        g.id === groupId ? { ...g, title: newTitle } : g
      );
      const updatedBoard: CanvasBoard = {
        ...currentBoard,
        groups: updatedGroups,
        viewport: viewportRef.current,
      };
      setCurrentBoard(updatedBoard);
      scheduleDebouncedSave(updatedBoard, 1000);
    },
    [currentBoard, scheduleDebouncedSave]
  );

  // Multi-Node Drag Handlers (with Alt + Drag Duplicate support)
  const handleStartDragSelectedNodes = useCallback(
    (targetNodeId: string, isAltClone: boolean = false) => {
      stopLayoutAnimation();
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
        const staticNodes = prev.nodes.filter((n) => !dragStartPositionsRef.current.has(n.id));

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
      Math.max(0.15, Math.min(availableWidth / boardWidth, availableHeight / boardHeight))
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
      Math.max(0.15, Math.min(availableWidth / boardWidth, availableHeight / boardHeight))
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

  // Track Keyboard Shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const isInput =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable;

      if (e.code === "Space" && !isInput) {
        setIsSpacePressed(true);
      }

      if (!isInput) {
        // Undo / Redo
        if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey) && e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else if ((e.key === "y" || e.key === "Y") && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          handleRedo();
        } else if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          handleUndo();
        } else if ((e.key === "d" || e.key === "D") && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          handleDuplicateSelected();
        } else if (e.key === "Tab") {
          e.preventDefault();
          setIsZenMode((p) => {
            const next = !p;
            onToast?.(next ? "Zen Mode: On (Tab to exit)" : "Zen Mode: Off", "info");
            return next;
          });
        } else if ((e.key === "m" || e.key === "M") && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          setIsMiniMapOpen((p) => !p);
        } else if (e.key === "?" || (e.key === "/" && e.shiftKey)) {
          e.preventDefault();
          setShortcutsModalOpen((p) => !p);
        } else if (
          e.key === "ArrowUp" ||
          e.key === "ArrowDown" ||
          e.key === "ArrowLeft" ||
          e.key === "ArrowRight"
        ) {
          if (selectedNodeIds.length > 0) {
            e.preventDefault();
            const step = e.shiftKey ? 10 : 1;
            const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
            const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
            updateNodes(
              (prev) =>
                prev.map((n) =>
                  selectedNodeIds.includes(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n
                ),
              "Nudge Elements"
            );
          }
        } else if ((e.key === "p" || e.key === "P") && (e.ctrlKey || e.metaKey) && e.altKey) {
          e.preventDefault();
          handleExtractPalette();
        } else if ((e.key === "p" || e.key === "P") && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          handleAutoPack();
        } else if ((e.key === "s" || e.key === "S") && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          setIsSnappingEnabled((prev) => {
            const next = !prev;
            onToast?.(next ? "Magnetic Snapping: Enabled" : "Magnetic Snapping: Disabled", "info");
            return next;
          });
        } else if ((e.key === "i" || e.key === "I") && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          handleToggleEyedropper();
        } else if ((e.key === "h" || e.key === "H") && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          setCanvasTool((prev) => {
            const next = prev === "pan" ? "select" : "pan";
            onToast?.(next === "pan" ? "Hand / Pan Tool: Drag canvas to pan (H)" : "Marquee Select Tool (H)", "info");
            return next;
          });
        } else if (e.key === "Escape") {
          if (shortcutsModalOpen) {
            e.preventDefault();
            setShortcutsModalOpen(false);
          } else if (activeBottomPopover) {
            e.preventDefault();
            setActiveBottomPopover(null);
          } else if (isEyedropperActiveRef.current) {
            e.preventDefault();
            setIsEyedropperActive(false);
            setEyedropperHoverColor(null);
          } else if (croppingNodeId) {
            e.preventDefault();
            setCroppingNodeId(null);
          } else if (selectedNodeIds.length > 0) {
            e.preventDefault();
            setSelectedNodeIds([]);
          }
        } else if (e.key === "Delete" || e.key === "Backspace") {
          if (selectedNodeIds.length > 0) {
            e.preventDefault();
            handleDeleteNode();
          }
        } else if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey && !croppingNodeId) {
          e.preventDefault();
          if (e.shiftKey) {
            handleFitToScreen();
          } else {
            handleFitSelectedOrAll();
          }
        } else if ((e.key === "e" || e.key === "E") && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const targetId = selectedNodeIds[0];
          if (selectedNodeIds.length === 1 && targetId) {
            const targetNode = currentBoard?.nodes.find((n) => n.id === targetId);
            if (targetNode && (targetNode.type === "image" || targetNode.type === "video")) {
              e.preventDefault();
              setCroppingNodeId((prev) => (prev === targetId ? null : targetId));
            }
          }
        } else if (e.key === "[") {
          if (selectedNodeIds.length > 0) {
            e.preventDefault();
            handleRotateStep(e.shiftKey ? -90 : -15);
          }
        } else if (e.key === "]") {
          if (selectedNodeIds.length > 0) {
            e.preventDefault();
            handleRotateStep(e.shiftKey ? 90 : 15);
          }
        } else if ((e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey && !e.altKey && !croppingNodeId) {
          if (selectedNodeIds.length > 0) {
            e.preventDefault();
            handleRotateClockwise();
          }
        } else if ((e.key === "h" || e.key === "H") && e.shiftKey) {
          if (selectedNodeIds.length >= 3) {
            e.preventDefault();
            handleDistribute("horizontal");
          }
        } else if ((e.key === "v" || e.key === "V") && e.shiftKey) {
          if (selectedNodeIds.length >= 3) {
            e.preventDefault();
            handleDistribute("vertical");
          }
        } else if ((e.key === "g" || e.key === "G") && e.shiftKey) {
          e.preventDefault();
          handleUngroupSelected();
        } else if ((e.key === "g" || e.key === "G") && e.altKey) {
          e.preventDefault();
          handleToggleGrayscale();
        } else if (e.key === "g" || e.key === "G") {
          e.preventDefault();
          handleGroupSelected();
        } else if ((e.key === "h" || e.key === "H") && !e.ctrlKey && !e.metaKey) {
          if (selectedNodeIds.length > 0) {
            e.preventDefault();
            handleFlipHorizontal();
          }
        } else if ((e.key === "v" || e.key === "V") && !e.ctrlKey && !e.metaKey) {
          if (selectedNodeIds.length > 0) {
            e.preventDefault();
            handleFlipVertical();
          }
        } else if ((e.key === "c" || e.key === "C") && e.altKey) {
          if (selectedNodeIds.length > 0) {
            e.preventDefault();
            handleToggleHighContrast();
          }
        } else if ((e.key === "i" || e.key === "I") && e.altKey) {
          if (selectedNodeIds.length > 0) {
            e.preventDefault();
            handleToggleInvert();
          }
        }
      }
    }
    function handleKeyUp(e: KeyboardEvent) {
      if (e.code === "Space") {
        setIsSpacePressed(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [
    selectedNodeIds,
    currentBoard?.nodes,
    croppingNodeId,
    shortcutsModalOpen,
    activeBottomPopover,
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleFitSelectedOrAll,
    handleFitToScreen,
    handleAutoPack,
    handleExtractPalette,
    handleToggleEyedropper,
    handleDistribute,
    handleDeleteNode,
    handleGroupSelected,
    handleUngroupSelected,
    handleFlipHorizontal,
    handleFlipVertical,
    handleToggleGrayscale,
    handleToggleHighContrast,
    handleToggleInvert,
    handleRotateClockwise,
    handleRotateStep,
    updateNodes,
    onToast,
  ]);

  // Dismiss bottom bar upward popover on selection change or outside pointerdown
  useEffect(() => {
    setActiveBottomPopover(null);
  }, [selectedNodeIds.length, croppingNodeId]);

  useEffect(() => {
    if (!activeBottomPopover) return;
    function handleOutsidePointerDown(e: PointerEvent) {
      if (bottomBarRef.current && !bottomBarRef.current.contains(e.target as Node)) {
        setActiveBottomPopover(null);
      }
    }
    window.addEventListener("pointerdown", handleOutsidePointerDown);
    return () => window.removeEventListener("pointerdown", handleOutsidePointerDown);
  }, [activeBottomPopover]);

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

        if (selectedNodeIds.length === 1) {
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
      const newZoom = Math.min(Math.max(0.15, pinchStartRef.current.zoom * scale), 4.0);

      const panDx = currentMidX - pinchStartRef.current.midX;
      const panDy = currentMidY - pinchStartRef.current.midY;

      const rect = canvasRef.current?.getBoundingClientRect() || { left: 0, top: 0 };
      const anchorX = pinchStartRef.current.midX - rect.left;
      const anchorY = pinchStartRef.current.midY - rect.top;

      const newVx = anchorX - (anchorX - pinchStartRef.current.initialVx) * (newZoom / pinchStartRef.current.zoom) + panDx;
      const newVy = anchorY - (anchorY - pinchStartRef.current.initialVy) * (newZoom / pinchStartRef.current.zoom) + panDy;

      setViewport({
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
      setViewport({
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

      setSelectedNodeIds(hitIds);
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2 && pinchStartRef.current) {
      pinchStartRef.current = null;
      commitViewport(viewportRef.current);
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
      commitViewport(viewportRef.current);
    } else if (isSelecting) {
      setIsSelecting(false);
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  // Handle Zoom Wheel centered on cursor
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    stopViewportAnimation();
    if (!canvasRef.current) return;

    const currentV = viewportRef.current;
    const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
    const newZoom = Math.min(Math.max(0.15, currentV.zoom * zoomFactor), 4.0);

    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    // Adjust pan offsets so zoom centers on cursor
    const worldX = (mouseX - currentV.x) / currentV.zoom;
    const worldY = (mouseY - currentV.y) / currentV.zoom;

    const newX = mouseX - worldX * newZoom;
    const newY = mouseY - worldY * newZoom;

    const newViewport = {
      x: Math.round(newX),
      y: Math.round(newY),
      zoom: Number(newZoom.toFixed(3)),
    };

    setViewport(newViewport);

    // Debounce save when scrolling stops
    if (wheelDebounceRef.current) clearTimeout(wheelDebounceRef.current);
    wheelDebounceRef.current = setTimeout(() => {
      commitViewport(newViewport);
    }, 300);
  };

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
          await uploadMediaFile(libraryRoot, fileName, file);
          const relativePath = `refvault_media/images/${fileName}`;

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
    e.dataTransfer.dropEffect = "copy";
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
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
          await uploadMediaFile(libraryRoot, fileName, file);
          const isVideo =
            file.type.startsWith("video/") ||
            fileName.endsWith(".mp4") ||
            fileName.endsWith(".webm") ||
            fileName.endsWith(".mov");
          const relativePath = isVideo
            ? `refvault_media/videos/${fileName}`
            : `refvault_media/images/${fileName}`;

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

        if (createdId) setSelectedNodeId(createdId);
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
    updateNodes((prev) => [...prev, newNode]);
    setSelectedNodeId(newNode.id);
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

  const selectedNodes = (currentBoard?.nodes || []).filter((n) =>
    selectedNodeIds.includes(n.id)
  );
  const isSingle = selectedNodes.length === 1;
  const singleNode = isSingle ? selectedNodes[0] : null;
  const isAnyCropping = Boolean(croppingNodeId && selectedNodeIds.includes(croppingNodeId));
  const croppingNode = isAnyCropping
    ? selectedNodes.find((n) => n.id === croppingNodeId) || singleNode
    : null;
  const hasTextSelected = selectedNodes.some((n) => n.type === "text");
  const hasGroupSelected = selectedNodes.some((n) => Boolean(n.groupId));
  const allLocked = selectedNodes.length > 0 && selectedNodes.every((n) => n.locked);
  const avgOpacity =
    selectedNodes.length > 0
      ? Math.round(
          (selectedNodes.reduce((acc, n) => acc + (n.opacity ?? 1), 0) /
            selectedNodes.length) *
            100
        )
      : 100;
  const hasToneAdjustments = selectedNodes.some(
    (n) =>
      Boolean(n.grayscale) ||
      Boolean(n.invert) ||
      Boolean(n.contrast && n.contrast !== 100) ||
      Boolean(n.opacity !== undefined && n.opacity < 1)
  );
  const hasActiveAdjustments = selectedNodes.some(
    (n) =>
      Boolean(n.flipH) ||
      Boolean(n.flipV) ||
      Boolean(n.grayscale) ||
      Boolean(n.invert) ||
      Boolean(n.crop) ||
      Boolean(n.rotation && n.rotation !== 0) ||
      Boolean(n.contrast && n.contrast !== 100) ||
      Boolean(n.opacity !== undefined && n.opacity < 1)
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
        onAddTextNote={() => {
          const centerWorld = screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
          handleAddTextNode(centerWorld.x, centerWorld.y);
        }}
        onOpenPinterestModal={() => setPinterestModalOpen(true)}
        onNavigateToPractice={() => {
          if (currentBoard) {
            navigate({
              view: "GESTURE_DRAWING",
              boardId: currentBoard.id,
            });
          }
        }}
        onAutoPack={handleAutoPack}
        isSnappingEnabled={isSnappingEnabled}
        onToggleSnapping={() => {
          setIsSnappingEnabled((prev) => {
            const next = !prev;
            onToast?.(next ? "Magnetic Snapping: Enabled" : "Magnetic Snapping: Disabled", "info");
            return next;
          });
        }}
        isEyedropperActive={isEyedropperActive}
        onToggleEyedropper={handleToggleEyedropper}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        viewport={viewport}
        onZoomIn={() => {
          const currentV = viewportRef.current;
          const newV = { ...currentV, zoom: Math.min(3.0, Number((currentV.zoom + 0.2).toFixed(2))) };
          animateViewportTo(newV, 180);
        }}
        onZoomOut={() => {
          const currentV = viewportRef.current;
          const newV = { ...currentV, zoom: Math.max(0.2, Number((currentV.zoom - 0.2).toFixed(2))) };
          animateViewportTo(newV, 180);
        }}
        onResetZoom={() => {
          const newV = { x: 0, y: 0, zoom: 1.0 };
          animateViewportTo(newV, 220);
        }}
        onFitSelectedOrAll={handleFitSelectedOrAll}
        onFitAll={handleFitToScreen}
        isSaving={isSaving}
        saveSuccess={saveSuccess}
        isZenMode={isZenMode}
        onToggleZenMode={() =>
          setIsZenMode((p) => {
            const next = !p;
            onToast?.(next ? "Zen Mode: On (Tab to exit)" : "Zen Mode: Off", "info");
            return next;
          })
        }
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

      {/* Main Viewport Container */}
      <div
        ref={canvasRef}
        className={`rv-canvas-viewport rv-canvas-theme-${canvasTheme} ${
          isSpacePressed || canvasTool === "pan" ? "rv-canvas-cursor-grab" : ""
        } ${isEyedropperActive ? "rv-canvas-eyedropper-cursor" : ""}`}
        style={{
          backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          backgroundSize: `${36 * viewport.zoom}px ${36 * viewport.zoom}px`,
        }}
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
        onWheel={handleWheel}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onContextMenu={(e) => handleContextMenu(e, null)}
      >
        {/* Infinite Transformed World Layer */}
        <div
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

          {/* Magnetic Snapping Guide Lines */}
          {activeSnapGuides.map((guide) => {
            if (guide.type === "vertical") {
              return (
                <div
                  key={guide.id}
                  className="rv-canvas-snap-guide-vertical"
                  style={{
                    position: "absolute",
                    left: `${guide.position}px`,
                    top: `${guide.start}px`,
                    width: "1.5px",
                    height: `${Math.max(4, guide.end - guide.start)}px`,
                    zIndex: 9998,
                  }}
                >
                  <div className="rv-snap-guide-dot top rounded-none" />
                  <div className="rv-snap-guide-dot bottom rounded-none" />
                </div>
              );
            } else {
              return (
                <div
                  key={guide.id}
                  className="rv-canvas-snap-guide-horizontal"
                  style={{
                    position: "absolute",
                    left: `${guide.start}px`,
                    top: `${guide.position}px`,
                    width: `${Math.max(4, guide.end - guide.start)}px`,
                    height: "1.5px",
                    zIndex: 9998,
                  }}
                >
                  <div className="rv-snap-guide-dot left rounded-none" />
                  <div className="rv-snap-guide-dot right rounded-none" />
                </div>
              );
            }
          })}

          {/* Render Groups Containers */}
          {(currentBoard?.groups || []).map((group) => {
            const groupNodes = (currentBoard?.nodes || []).filter((n) => n.groupId === group.id);
            if (groupNodes.length === 0) return null;

            const minX = Math.min(...groupNodes.map((n) => n.x)) - 16;
            const minY = Math.min(...groupNodes.map((n) => n.y)) - 32;
            const maxX = Math.max(...groupNodes.map((n) => n.x + n.width)) + 16;
            const maxY = Math.max(...groupNodes.map((n) => n.y + n.height)) + 16;
            const width = maxX - minX;
            const height = maxY - minY;

            return (
              <div
                key={group.id}
                className="rv-canvas-group-container rounded-none"
                style={{
                  position: "absolute",
                  left: `${minX}px`,
                  top: `${minY}px`,
                  width: `${width}px`,
                  height: `${height}px`,
                  zIndex: 0,
                }}
              >
                <div
                  className="rv-canvas-group-header rounded-none"
                  onPointerDown={(e) => {
                    if (e.button === 0) {
                      e.stopPropagation();
                      const gNodeIds = groupNodes.map((n) => n.id);
                      setSelectedNodeIds(gNodeIds);
                      if (groupNodes[0]) {
                        handleStartDragSelectedNodes(groupNodes[0].id, e.altKey);
                      }
                    }
                  }}
                >
                  <Folder size={12} className="rv-group-icon" />
                  <input
                    type="text"
                    value={group.title}
                    onChange={(e) => handleRenameGroup(group.id, e.target.value)}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="rv-group-title-input rounded-none font-mono"
                  />
                  <span className="rv-group-count rounded-none font-mono">{groupNodes.length} items</span>
                </div>
              </div>
            );
          })}

          {/* Render Nodes — wrapped in AnimatePresence for spring pop-in/out */}
          <AnimatePresence initial={false}>
            {currentBoard?.nodes.map((node) => (
              <CanvasNodeComponent
                key={node.id}
                node={node}
                libraryRoot={libraryRoot}
                zoom={viewport.zoom}
                isSelected={selectedNodeIds.includes(node.id)}
                isCropping={croppingNodeId === node.id}
                onToggleCrop={(crop) => setCroppingNodeId(crop ? node.id : null)}
                onSelect={(e) => {
                  handleSelectNode(node.id, e.shiftKey || e.ctrlKey || e.metaKey);
                  handleStartDragSelectedNodes(node.id, e.altKey);
                }}
                onUpdate={(updated) =>
                  updateNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
                }
                onDelete={(id) => handleDeleteNode(id)}
                onContextMenu={(e, targetNode) => handleContextMenu(e, targetNode)}
                onDragDelta={handleDragSelectedNodesDelta}
                onDragEnd={handleDragSelectedNodesEnd}
                onDoubleClickNode={() => setSelectedNodeIds([node.id])}
              />
            ))}
          </AnimatePresence>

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

        {/* Unified Bottom Selection Action Bar & Media Wall Dock Row */}
        {!isZenMode && (
          <div
            ref={bottomBarRef}
            className="rv-canvas-bottom-dock-row"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <AnimatePresence>
              {selectedNodes.length > 0 && (
                <motion.div
                  className="rv-canvas-bottom-action-bar rounded-none"
                  onPointerDown={(e) => e.stopPropagation()}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {isAnyCropping ? (
                      <motion.div
                        key="crop-bar"
                        className="rv-bar-mode-row"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.1 }}
                      >
                        <div className="rv-bar-segment">
                          <div className="rv-bar-badge-crop">
                            <Crop size={13} className="text-[var(--accent)]" />
                            <span>Crop Trim</span>
                          </div>
                          {croppingNode && (
                            <span className="rv-bar-readout font-mono">
                              {Math.round(croppingNode.width)}×{Math.round(croppingNode.height)}
                            </span>
                          )}
                          <span className="rv-bar-hint">
                            Drag edges to trim • Drag image to pan
                          </span>
                        </div>
                        <div className="rv-bar-divider" />
                        <div className="rv-bar-segment">
                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-primary"
                            onClick={() => setCroppingNodeId(null)}
                            title="Apply Crop (Enter / E)"
                          >
                            <Check size={13} className="stroke-[2.5]" />
                            <span>Done</span>
                          </button>
                          <button
                            type="button"
                            className="rv-bar-btn"
                            onClick={() => {
                              if (croppingNodeId) {
                                handleResetAdjustments(croppingNodeId);
                              }
                            }}
                            title="Reset Crop to Full (R)"
                          >
                            <RotateCcw size={13} />
                            <span>Reset</span>
                          </button>
                        </div>
                      </motion.div>
                    ) : hasTextSelected && isSingle && singleNode?.type === "text" ? (
                      <motion.div
                        key="text-bar"
                        className="rv-bar-mode-row"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.1 }}
                      >
                        {/* Segment 1: Note Readout */}
                        <div className="rv-bar-segment">
                          <div className="rv-bar-label">
                            <FileText size={13} className="text-[var(--accent)]" />
                            <span>Note</span>
                          </div>
                          <span className="rv-bar-readout font-mono">
                            {Math.round(singleNode.width)}×{Math.round(singleNode.height)}
                          </span>
                        </div>

                        <div className="rv-bar-divider" />

                        {/* Segment 2: Typography */}
                        <div className="rv-bar-segment">
                          <button
                            type="button"
                            className={`rv-bar-btn rv-bar-btn-icon ${
                              singleNode.bold ? "rv-bar-btn-active" : ""
                            }`}
                            onClick={() =>
                              updateNodes(
                                (prev) =>
                                  prev.map((n) =>
                                    n.id === singleNode.id ? { ...n, bold: !n.bold } : n
                                  ),
                                "Toggle Bold"
                              )
                            }
                            title="Bold"
                          >
                            <Bold size={13} />
                          </button>
                          <button
                            type="button"
                            className={`rv-bar-btn rv-bar-btn-icon ${
                              singleNode.italic ? "rv-bar-btn-active" : ""
                            }`}
                            onClick={() =>
                              updateNodes(
                                (prev) =>
                                  prev.map((n) =>
                                    n.id === singleNode.id ? { ...n, italic: !n.italic } : n
                                  ),
                                "Toggle Italic"
                              )
                            }
                            title="Italic"
                          >
                            <Italic size={13} />
                          </button>
                          <div className="rv-bar-size-group">
                            {[14, 16, 20, 24].map((size) => (
                              <button
                                key={size}
                                type="button"
                                className={`rv-bar-size-btn font-mono ${
                                  (singleNode.fontSize || 16) === size ? "rv-bar-size-active" : ""
                                }`}
                                onClick={() =>
                                  updateNodes(
                                    (prev) =>
                                      prev.map((n) =>
                                        n.id === singleNode.id ? { ...n, fontSize: size } : n
                                      ),
                                    "Font Size"
                                  )
                                }
                                title={`Font size ${size}px`}
                              >
                                {size}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="rv-bar-divider" />

                        {/* Segment 3: Flat Square Color Swatches */}
                        <div className="rv-bar-segment">
                          <div className="rv-bar-colors">
                            {[
                              "#fbbf24",
                              "#38bdf8",
                              "#34d399",
                              "#7fb0bf",
                              "#f43f5e",
                              "#ffffff",
                            ].map((c) => (
                              <button
                                key={c}
                                type="button"
                                className={`rv-bar-color-dot ${
                                  singleNode.color === c ? "rv-color-dot-active" : ""
                                }`}
                                style={{ backgroundColor: c }}
                                onClick={() =>
                                  updateNodes(
                                    (prev) =>
                                      prev.map((n) =>
                                        n.id === singleNode.id ? { ...n, color: c } : n
                                      ),
                                    "Note Color"
                                  )
                                }
                                title={`Color ${c}`}
                              />
                            ))}
                          </div>
                        </div>

                        <div className="rv-bar-divider" />

                        {/* Segment 4: Layer, Duplicate, Lock, Delete, Deselect */}
                        <div className="rv-bar-segment">
                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-icon"
                            onClick={() => handleBringToFront(singleNode.id)}
                            title="Bring to Front"
                          >
                            <ArrowUpToLine size={13} />
                          </button>
                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-icon"
                            onClick={() => handleSendToBack(singleNode.id)}
                            title="Send to Back"
                          >
                            <ArrowDownToLine size={13} />
                          </button>
                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-icon"
                            onClick={handleDuplicateSelected}
                            title="Duplicate Note (Ctrl+D)"
                          >
                            <Copy size={13} />
                          </button>
                          <button
                            type="button"
                            className={`rv-bar-btn rv-bar-btn-icon ${
                              singleNode.locked ? "rv-bar-btn-active" : ""
                            }`}
                            onClick={() => handleToggleLockNode(singleNode.id)}
                            title={singleNode.locked ? "Unlock Note (L)" : "Lock Note (L)"}
                          >
                            {singleNode.locked ? <Lock size={13} /> : <Unlock size={13} />}
                          </button>
                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-icon rv-bar-btn-danger"
                            onClick={() => handleDeleteNode(singleNode.id)}
                            title="Delete Note (Delete)"
                          >
                            <Trash2 size={13} />
                          </button>
                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-icon rv-bar-deselect-btn"
                            onClick={() => setSelectedNodeIds([])}
                            title="Deselect (Esc)"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="default-bar"
                        className="rv-bar-mode-row"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.1 }}
                      >
                        {/* Segment 1: Selection Readout & Dimensions */}
                        <div className="rv-bar-segment">
                          <div className="rv-bar-label">
                            {isSingle && singleNode ? (
                              <span>
                                {singleNode.type === "video"
                                  ? "Video"
                                  : singleNode.type === "text"
                                    ? "Note"
                                    : "Image"}
                              </span>
                            ) : (
                              <span className="font-mono font-bold text-[var(--accent)]">
                                {selectedNodes.length}
                              </span>
                            )}
                            {!isSingle && <span>Selected</span>}
                          </div>
                          {isSingle && singleNode && (
                            <span
                              className="rv-bar-readout font-mono"
                              title="Canvas dimensions (px)"
                            >
                              {Math.round(singleNode.width)}×{Math.round(singleNode.height)}
                            </span>
                          )}
                          {isSingle &&
                            singleNode?.rotation !== undefined &&
                            singleNode.rotation % 360 !== 0 && (
                              <span
                                className="rv-bar-readout rv-bar-readout-accent font-mono"
                                title="Rotation angle"
                              >
                                {Math.round(singleNode.rotation)}°
                              </span>
                            )}
                        </div>

                        {/* Segment 2: Multi-Selection Arrange & Align Flyout */}
                        {selectedNodes.length >= 2 && (
                          <>
                            <div className="rv-bar-divider" />
                            <div className="rv-bar-segment">
                              <button
                                type="button"
                                className="rv-bar-btn"
                                onClick={handleAutoPack}
                                title="Auto-Pack Selected References (Ctrl+P)"
                              >
                                <LayoutGrid size={13} className="text-[var(--accent)]" />
                                <span>Pack</span>
                              </button>

                              <div className="rv-bar-popover-anchor">
                                <button
                                  type="button"
                                  className={`rv-bar-btn ${
                                    activeBottomPopover === "align" ? "rv-bar-btn-open" : ""
                                  }`}
                                  onClick={() =>
                                    setActiveBottomPopover((prev) =>
                                      prev === "align" ? null : "align"
                                    )
                                  }
                                  title="Align, Distribute & Match Size"
                                  aria-expanded={activeBottomPopover === "align"}
                                >
                                  <AlignStartVertical size={13} />
                                  <span>Align</span>
                                  <ChevronUp
                                    size={11}
                                    className={`transition-transform duration-150 ${
                                      activeBottomPopover === "align" ? "rotate-180" : ""
                                    }`}
                                  />
                                </button>

                                <AnimatePresence>
                                  {activeBottomPopover === "align" && (
                                    <motion.div
                                      className="rv-bar-upward-popover rounded-none"
                                      initial={{ opacity: 0, y: 6 }}
                                      animate={{ opacity: 1, y: 0 }}
                                      exit={{ opacity: 0, y: 4 }}
                                      transition={{ duration: 0.12 }}
                                      onPointerDown={(e) => e.stopPropagation()}
                                    >
                                      <div className="rv-popover-section-header">
                                        <span>Align Edges</span>
                                      </div>
                                      <div className="rv-bar-popover-grid rv-bar-popover-grid-3">
                                        <button
                                          type="button"
                                          className="rv-bar-popover-btn"
                                          onClick={() => handleAlign("left")}
                                          title="Align Left Edges"
                                        >
                                          <AlignStartVertical size={13} />
                                          <span>Left</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="rv-bar-popover-btn"
                                          onClick={() => handleAlign("centerX")}
                                          title="Align Horizontal Centers"
                                        >
                                          <AlignCenterVertical size={13} />
                                          <span>Center X</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="rv-bar-popover-btn"
                                          onClick={() => handleAlign("right")}
                                          title="Align Right Edges"
                                        >
                                          <AlignEndVertical size={13} />
                                          <span>Right</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="rv-bar-popover-btn"
                                          onClick={() => handleAlign("top")}
                                          title="Align Top Edges"
                                        >
                                          <AlignStartHorizontal size={13} />
                                          <span>Top</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="rv-bar-popover-btn"
                                          onClick={() => handleAlign("centerY")}
                                          title="Align Vertical Centers"
                                        >
                                          <AlignCenterHorizontal size={13} />
                                          <span>Center Y</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="rv-bar-popover-btn"
                                          onClick={() => handleAlign("bottom")}
                                          title="Align Bottom Edges"
                                        >
                                          <AlignEndHorizontal size={13} />
                                          <span>Bottom</span>
                                        </button>
                                      </div>

                                      <div className="rv-popover-divider" />
                                      <div className="rv-popover-section-header">
                                        <span>Distribute & Match Size</span>
                                      </div>
                                      <div className="rv-bar-popover-grid rv-bar-popover-grid-2">
                                        <button
                                          type="button"
                                          className="rv-bar-popover-btn"
                                          onClick={() => handleDistribute("horizontal")}
                                          disabled={selectedNodes.length < 3}
                                          title="Distribute Horizontally (requires 3+ items, Shift+H)"
                                        >
                                          <AlignJustify size={13} className="rotate-90" />
                                          <span>Distribute H</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="rv-bar-popover-btn"
                                          onClick={() => handleDistribute("vertical")}
                                          disabled={selectedNodes.length < 3}
                                          title="Distribute Vertically (requires 3+ items, Shift+V)"
                                        >
                                          <AlignJustify size={13} />
                                          <span>Distribute V</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="rv-bar-popover-btn"
                                          onClick={() => handleNormalize("matchWidth")}
                                          title="Match Width across Selected"
                                        >
                                          <Maximize2 size={13} />
                                          <span>Match Width</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="rv-bar-popover-btn"
                                          onClick={() => handleNormalize("matchHeight")}
                                          title="Match Height across Selected"
                                        >
                                          <Maximize2 size={13} />
                                          <span>Match Height</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="rv-bar-popover-btn rv-bar-popover-btn-span"
                                          onClick={() => handleNormalize("normalizeScale")}
                                          title="Normalize Area Scale across Selected"
                                        >
                                          <LayoutGrid size={13} />
                                          <span>Normalize Visual Scale</span>
                                        </button>
                                      </div>
                                    </motion.div>
                                  )}
                                </AnimatePresence>
                              </div>
                            </div>
                          </>
                        )}

                        {/* Segment 3: Transform, Crop & Palette */}
                        <div className="rv-bar-divider" />
                        <div className="rv-bar-segment">
                          {isSingle &&
                            (singleNode?.type === "image" || singleNode?.type === "video") && (
                              <>
                                <button
                                  type="button"
                                  className={`rv-bar-btn ${
                                    singleNode.crop ? "rv-bar-btn-active" : ""
                                  }`}
                                  onClick={() => setCroppingNodeId(singleNode.id)}
                                  title="Crop / Trim Media (E)"
                                >
                                  <Crop size={13} />
                                  <span>Crop</span>
                                </button>
                                <button
                                  type="button"
                                  className="rv-bar-btn"
                                  onClick={() => handleExtractPalette(singleNode)}
                                  title="Extract Dominant Color Palette (Ctrl+Alt+P)"
                                >
                                  <Palette size={13} className="text-[var(--accent)]" />
                                  <span>Palette</span>
                                </button>
                              </>
                            )}

                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-icon"
                            onClick={() => handleRotateCounterClockwise()}
                            title="Rotate 90° CCW ([)"
                          >
                            <RotateCcw size={13} />
                          </button>
                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-icon"
                            onClick={() => handleRotateClockwise()}
                            title="Rotate 90° CW (] / R)"
                          >
                            <RotateCw size={13} />
                          </button>

                          <button
                            type="button"
                            className={`rv-bar-btn rv-bar-btn-icon ${
                              selectedNodes.some((n) => n.flipH) ? "rv-bar-btn-active" : ""
                            }`}
                            onClick={() => handleFlipHorizontal()}
                            title="Flip Horizontal (H)"
                          >
                            <FlipHorizontal size={13} />
                          </button>
                          <button
                            type="button"
                            className={`rv-bar-btn rv-bar-btn-icon ${
                              selectedNodes.some((n) => n.flipV) ? "rv-bar-btn-active" : ""
                            }`}
                            onClick={() => handleFlipVertical()}
                            title="Flip Vertical (V)"
                          >
                            <FlipVertical size={13} />
                          </button>
                        </div>

                        {/* Segment 4: Tone & Opacity Flyout */}
                        <div className="rv-bar-divider" />
                        <div className="rv-bar-segment">
                          <div className="rv-bar-popover-anchor">
                            <button
                              type="button"
                              className={`rv-bar-btn ${
                                activeBottomPopover === "tone"
                                  ? "rv-bar-btn-open"
                                  : hasToneAdjustments
                                    ? "rv-bar-btn-active"
                                    : ""
                              }`}
                              onClick={() =>
                                setActiveBottomPopover((prev) =>
                                  prev === "tone" ? null : "tone"
                                )
                              }
                              title="Tone Filters & Opacity"
                              aria-expanded={activeBottomPopover === "tone"}
                            >
                              <Sliders size={13} />
                              <span>Tone</span>
                              {avgOpacity < 100 && (
                                <span className="font-mono text-[10px] font-bold text-[var(--accent)]">
                                  {avgOpacity}%
                                </span>
                              )}
                              <ChevronUp
                                size={11}
                                className={`transition-transform duration-150 ${
                                  activeBottomPopover === "tone" ? "rotate-180" : ""
                                }`}
                              />
                            </button>

                            <AnimatePresence>
                              {activeBottomPopover === "tone" && (
                                <motion.div
                                  className="rv-bar-upward-popover rv-bar-tone-popover rounded-none"
                                  initial={{ opacity: 0, y: 6 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, y: 4 }}
                                  transition={{ duration: 0.12 }}
                                  onPointerDown={(e) => e.stopPropagation()}
                                >
                                  <div className="rv-popover-section-header">
                                    <span>Value & Color Filters</span>
                                  </div>
                                  <div className="rv-bar-popover-grid rv-bar-popover-grid-3">
                                    <button
                                      type="button"
                                      className={`rv-bar-popover-btn ${
                                        selectedNodes.some((n) => n.grayscale)
                                          ? "rv-bar-popover-btn-active"
                                          : ""
                                      }`}
                                      onClick={() => handleToggleGrayscale()}
                                      title="Grayscale Value Check (Alt+G)"
                                    >
                                      <Contrast size={13} />
                                      <span>Grayscale</span>
                                    </button>
                                    <button
                                      type="button"
                                      className={`rv-bar-popover-btn ${
                                        selectedNodes.some((n) => (n.contrast || 100) > 120)
                                          ? "rv-bar-popover-btn-active"
                                          : ""
                                      }`}
                                      onClick={() => handleToggleHighContrast()}
                                      title="Boost Contrast 145% (Alt+C)"
                                    >
                                      <SunMedium size={13} />
                                      <span>Contrast</span>
                                    </button>
                                    <button
                                      type="button"
                                      className={`rv-bar-popover-btn ${
                                        selectedNodes.some((n) => n.invert)
                                          ? "rv-bar-popover-btn-active"
                                          : ""
                                      }`}
                                      onClick={() => handleToggleInvert()}
                                      title="Invert Values (Alt+I)"
                                    >
                                      <Eclipse size={13} />
                                      <span>Invert</span>
                                    </button>
                                  </div>

                                  <div className="rv-popover-divider" />

                                  <div className="rv-popover-section-header">
                                    <span>Opacity</span>
                                    <span className="font-mono text-[11px] font-bold text-[var(--text-primary)]">
                                      {avgOpacity}%
                                    </span>
                                  </div>
                                  <div className="rv-bar-opacity-control">
                                    <input
                                      type="range"
                                      min={10}
                                      max={100}
                                      step={5}
                                      value={avgOpacity}
                                      className="rv-bar-opacity-slider"
                                      onChange={(e) => {
                                        const val = Number(e.target.value) / 100;
                                        updateNodes(
                                          (prev) =>
                                            prev.map((n) =>
                                              selectedNodeIds.includes(n.id)
                                                ? { ...n, opacity: val }
                                                : n
                                            ),
                                          "Adjust Opacity"
                                        );
                                      }}
                                    />
                                    <div className="rv-bar-opacity-presets">
                                      {[25, 50, 75, 100].map((pct) => (
                                        <button
                                          key={pct}
                                          type="button"
                                          className={`rv-bar-preset-btn font-mono ${
                                            Math.abs(avgOpacity - pct) <= 2
                                              ? "rv-bar-preset-active"
                                              : ""
                                          }`}
                                          onClick={() => {
                                            updateNodes(
                                              (prev) =>
                                                prev.map((n) =>
                                                  selectedNodeIds.includes(n.id)
                                                    ? { ...n, opacity: pct / 100 }
                                                    : n
                                                ),
                                              "Adjust Opacity"
                                            );
                                          }}
                                        >
                                          {pct}%
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {hasActiveAdjustments && (
                                    <>
                                      <div className="rv-popover-divider" />
                                      <button
                                        type="button"
                                        className="rv-bar-popover-reset-btn"
                                        onClick={() => handleResetAdjustments()}
                                      >
                                        <RotateCcw size={12} />
                                        <span>Reset All Filters & Transforms</span>
                                      </button>
                                    </>
                                  )}
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>

                          {hasActiveAdjustments && (
                            <button
                              type="button"
                              className="rv-bar-btn rv-bar-btn-icon rv-bar-btn-reset"
                              onClick={() => handleResetAdjustments()}
                              title="Reset All Adjustments"
                            >
                              <RotateCcw size={13} />
                            </button>
                          )}
                        </div>

                        {/* Segment 5: Layer Ordering, Group/Ungroup & Duplicate */}
                        <div className="rv-bar-divider" />
                        <div className="rv-bar-segment">
                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-icon"
                            onClick={() => handleBringToFront()}
                            title="Bring to Front"
                          >
                            <ArrowUpToLine size={13} />
                          </button>
                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-icon"
                            onClick={() => handleSendToBack()}
                            title="Send to Back"
                          >
                            <ArrowDownToLine size={13} />
                          </button>

                          {selectedNodes.length >= 2 && (
                            <button
                              type="button"
                              className="rv-bar-btn"
                              onClick={handleGroupSelected}
                              title="Group Selected (G)"
                            >
                              <Layers size={13} />
                              <span>Group</span>
                            </button>
                          )}

                          {hasGroupSelected && (
                            <button
                              type="button"
                              className="rv-bar-btn rv-bar-btn-active"
                              onClick={handleUngroupSelected}
                              title="Ungroup Selected (Shift+G)"
                            >
                              <Layers size={13} />
                              <span>Ungroup</span>
                            </button>
                          )}

                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-icon"
                            onClick={handleDuplicateSelected}
                            title="Duplicate Selection (Ctrl+D / Alt+Drag)"
                          >
                            <Copy size={13} />
                          </button>
                        </div>

                        {/* Segment 6: Studio Actions, Lock, Delete & Deselect */}
                        <div className="rv-bar-divider" />
                        <div className="rv-bar-segment">
                          {isSingle && singleNode?.relativePath && (
                            <button
                              type="button"
                              className="rv-bar-btn"
                              onClick={() => {
                                sendToBlenderWorkspace({
                                  rootPath: libraryRoot,
                                  mediaPath: singleNode.relativePath!,
                                  title:
                                    singleNode.text ||
                                    singleNode.relativePath!.split("/").pop() ||
                                    "Reference",
                                  mediaType: singleNode.type,
                                });
                              }}
                              title="Send to Blender Workspace"
                            >
                              <Sparkles size={13} className="text-[var(--accent)]" />
                              <span>Blender</span>
                            </button>
                          )}

                          <button
                            type="button"
                            className={`rv-bar-btn rv-bar-btn-icon ${
                              allLocked ? "rv-bar-btn-active" : ""
                            }`}
                            onClick={() => {
                              selectedNodes.forEach((n) => handleToggleLockNode(n.id));
                            }}
                            title={allLocked ? "Unlock Selected (L)" : "Lock Selected (L)"}
                          >
                            {allLocked ? <Lock size={13} /> : <Unlock size={13} />}
                          </button>

                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-icon rv-bar-btn-danger"
                            onClick={() => handleDeleteNode()}
                            title="Delete Selected (Delete / Backspace)"
                          >
                            <Trash2 size={13} />
                          </button>

                          <button
                            type="button"
                            className="rv-bar-btn rv-bar-btn-icon rv-bar-deselect-btn"
                            onClick={() => setSelectedNodeIds([])}
                            title="Deselect All (Esc)"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Canvas Hand / Pan Tool Quick Toggle (Stylus & Touch friendly) */}
            <button
              type="button"
              className={`rv-media-wall-dock-btn rounded-none ${
                canvasTool === "pan" ? "rv-media-wall-dock-btn-active text-[var(--accent)]" : ""
              }`}
              onClick={() => {
                setCanvasTool((p) => {
                  const next = p === "pan" ? "select" : "pan";
                  onToast?.(
                    next === "pan"
                      ? "Hand / Pan Tool: Drag anywhere to pan (H)"
                      : "Marquee Select Tool (H)",
                    "info"
                  );
                  return next;
                });
              }}
              onPointerDown={(e) => e.stopPropagation()}
              title={
                canvasTool === "pan"
                  ? "Hand / Pan Tool Active (Click to switch to Marquee Select, or press H)"
                  : "Hand / Pan Tool (Click or press H to drag canvas with stylus/pen)"
              }
              aria-pressed={canvasTool === "pan"}
            >
              <Hand size={14} className={canvasTool === "pan" ? "text-[var(--accent)]" : ""} />
              <span className="rv-media-wall-dock-label">
                {canvasTool === "pan" ? "Pan" : "Select"}
              </span>
            </button>

            {/* Reference Media Wall Flat Dock Trigger (Click-only, no hover hijack) */}
            <button
              type="button"
              className={`rv-media-wall-dock-btn rounded-none ${
                mediaWallOpen ? "rv-media-wall-dock-btn-active" : ""
              }`}
              onClick={() => setMediaWallOpen((prev) => !prev)}
              onPointerDown={(e) => e.stopPropagation()}
              title="Toggle Reference Media Wall Drawer"
              aria-expanded={mediaWallOpen}
            >
              <Layers size={14} className="text-[var(--accent)]" />
              <span className="rv-media-wall-dock-label">Media</span>
              <span className="rv-media-wall-dock-count font-mono">
                {totalMediaWallCount}
              </span>
            </button>
          </div>
        )}
      </div>

  {/* Radar Mini-Map HUD */}
  <CanvasMiniMap
    nodes={currentBoard?.nodes || []}
    viewport={viewport}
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
  />

      {/* Right-Click Context Menu */}
      <CanvasContextMenu
        position={contextMenuPos}
        targetNode={targetContextMenuNode}
        selectedCount={selectedNodeIds.length}
        onClose={() => setContextMenuPos(null)}
        onAddTextNode={handleAddTextNode}
        onResetView={() => {
          const resetV = { x: 0, y: 0, zoom: 1.0 };
          animateViewportTo(resetV, 220);
        }}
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
      />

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
