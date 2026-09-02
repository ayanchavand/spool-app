import { useState, useEffect, useRef, useCallback } from "react";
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
  Palette,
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
        setViewport(boardRes.board.viewport || { x: 0, y: 0, zoom: 1.0 });
        lastSavedHashRef.current = computeBoardHash(boardRes.board);
        pendingBoardToSaveRef.current = null;
      } catch (err: any) {
        onToast?.(err.message || "Failed to load canvas board.", "error");
      }
    },
    [libraryRoot, boardIdParam, onToast, flushPendingSave]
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

  // Update Board Nodes (1000ms debounce for user edits)
  const updateNodes = useCallback(
    (updater: (prevNodes: CanvasNode[]) => CanvasNode[]) => {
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
        scheduleDebouncedSave(updatedBoard, 1000);
        return updatedBoard;
      });
    },
    [scheduleDebouncedSave]
  );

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
      color: "#fbbf24",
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

  // Multi-Node Drag Handlers
  const handleStartDragSelectedNodes = useCallback(
    (targetNodeId: string) => {
      let targetIds = selectedNodeIds.includes(targetNodeId)
        ? selectedNodeIds
        : [targetNodeId];

      const targetNode = currentBoard?.nodes.find((n) => n.id === targetNodeId);
      if (targetNode?.groupId) {
        const gNodeIds = (currentBoard?.nodes || [])
          .filter((n) => n.groupId === targetNode.groupId)
          .map((n) => n.id);
        targetIds = Array.from(new Set([...targetIds, ...gNodeIds]));
      }

      setSelectedNodeIds(targetIds);

      const posMap = new Map<string, { x: number; y: number }>();
      for (const id of targetIds) {
        const n = currentBoard?.nodes.find((item) => item.id === id);
        if (n) posMap.set(id, { x: n.x, y: n.y });
      }
      dragStartPositionsRef.current = posMap;
    },
    [selectedNodeIds, currentBoard]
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
      scheduleDebouncedSave(currentBoardRef.current, 1000);
    }
  }, [scheduleDebouncedSave]);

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
      updateNodes((prev) =>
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
        })
      );
    },
    [selectedNodeIds, updateNodes]
  );

  // Auto-Pack Nodes (PureRef standard 'Ctrl+P')
  const handleAutoPack = useCallback(() => {
    if (!currentBoard || currentBoard.nodes.length === 0) return;

    const selective = selectedNodeIds.length > 1 ? selectedNodeIds : undefined;
    const packed = autoPackNodes(currentBoard.nodes, selective, { gap: 24, targetAspectRatio: 1.6 });

    updateNodes(() => packed);
    onToast?.(
      selective
        ? `Auto-packed ${selective.length} selected elements`
        : `Auto-packed all ${currentBoard.nodes.length} canvas elements`,
      "success"
    );
  }, [currentBoard, onToast, selectedNodeIds, updateNodes]);

  // Alignment Tools (Left, CenterX, Right, Top, CenterY, Bottom)
  const handleAlign = useCallback(
    (alignment: AlignmentType) => {
      if (selectedNodeIds.length < 2) return;
      updateNodes((prev) => alignNodes(prev, selectedNodeIds, alignment));
      onToast?.(`Aligned ${selectedNodeIds.length} items (${alignment})`, "info");
    },
    [onToast, selectedNodeIds, updateNodes]
  );

  // Distribution Tools (Horizontal, Vertical)
  const handleDistribute = useCallback(
    (direction: DistributionType) => {
      if (selectedNodeIds.length < 3) {
        onToast?.("Select at least 3 items to distribute", "info");
        return;
      }
      updateNodes((prev) => distributeNodes(prev, selectedNodeIds, direction));
      onToast?.(`Distributed ${selectedNodeIds.length} items ${direction}`, "info");
    },
    [onToast, selectedNodeIds, updateNodes]
  );

  // Dimension Normalization Tools (Match Width, Match Height, Normalize Scale)
  const handleNormalize = useCallback(
    (mode: NormalizeDimensionType) => {
      if (selectedNodeIds.length < 2) return;
      updateNodes((prev) => normalizeNodeDimensions(prev, selectedNodeIds, mode));
      onToast?.(
        mode === "matchWidth"
          ? "Matched widths across selection"
          : mode === "matchHeight"
          ? "Matched heights across selection"
          : "Normalized scales",
        "info"
      );
    },
    [onToast, selectedNodeIds, updateNodes]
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
      setViewport(resetV);
      commitViewport(resetV);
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

    setViewport(newViewport);
    commitViewport(newViewport);
  }, [currentBoard?.nodes, commitViewport]);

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
        if ((e.key === "p" || e.key === "P") && (e.ctrlKey || e.metaKey) && e.altKey) {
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
        } else if (e.key === "Escape") {
          if (isEyedropperActiveRef.current) {
            e.preventDefault();
            setIsEyedropperActive(false);
            setEyedropperHoverColor(null);
          } else if (croppingNodeId) {
            e.preventDefault();
            setCroppingNodeId(null);
          }
        } else if (e.key === "Delete" || e.key === "Backspace") {
          if (selectedNodeIds.length > 0) {
            e.preventDefault();
            handleDeleteNode();
          }
        } else if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey && !croppingNodeId) {
          e.preventDefault();
          handleFitToScreen();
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
    onToast,
  ]);

  const hasMovedRef = useRef<boolean>(false);

  // Handle Canvas Pointer Down (Pan vs Marquee Selection vs Multi-Selection Drag vs Eyedropper)
  const handleCanvasPointerDown = (e: React.PointerEvent) => {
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

    if (e.button === 1 || e.button === 2 || (e.button === 0 && isSpacePressed)) {
      // Pan Mode (Right-Click, Middle-Click, or Spacebar + Left-Click)
      if (e.button === 2) {
        e.preventDefault();
      }
      isPanningRef.current = true;
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        initialVx: viewportRef.current.x,
        initialVy: viewportRef.current.y,
      };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } else if (e.button === 0 && (isNodeClick || isGroupClick || (isInsideSelectionBox && selectedNodes.length > 0))) {
      // Dragging elements within active multi-selection
      if (selectedNodes[0] && !isNodeClick) {
        handleStartDragSelectedNodes(selectedNodes[0].id);
      }
    } else if (e.button === 0) {
      // Left-Click on Empty Space -> Marquee Box Selection
      setIsSelecting(true);
      setSelectionStart(worldPos);
      setSelectionCurrent(worldPos);

      if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
        setSelectedNodeIds([]);
      }
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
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
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        hasMovedRef.current = true;
      }
      setViewport({
        ...viewportRef.current,
        x: panStartRef.current.initialVx + dx,
        y: panStartRef.current.initialVy + dy,
      });
    } else if (isSelecting) {
      const worldPos = screenToWorld(e.clientX, e.clientY);
      setSelectionCurrent(worldPos);

      const minX = Math.min(selectionStart.x, worldPos.x);
      const maxX = Math.max(selectionStart.x, worldPos.x);
      const minY = Math.min(selectionStart.y, worldPos.y);
      const maxY = Math.max(selectionStart.y, worldPos.y);

      // AABB Intersects nodes
      const hitIds = (currentBoard?.nodes || [])
        .filter((n) => {
          return (
            n.x < maxX &&
            n.x + n.width > minX &&
            n.y < maxY &&
            n.y + n.height > minY
          );
        })
        .map((n) => n.id);

      setSelectedNodeIds(hitIds);
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent) => {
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
      color: "#fbbf24",
    };
    updateNodes((prev) => [...prev, newNode]);
    setSelectedNodeId(newNode.id);
  };

  const handleToggleLockNode = (nodeId: string) => {
    updateNodes((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, locked: !n.locked } : n))
    );
  };

  const handleBringToFront = (nodeId: string) => {
    const maxZ = Math.max(0, ...(currentBoard?.nodes.map((n) => n.zIndex) || [0])) + 1;
    updateNodes((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, zIndex: maxZ } : n))
    );
  };

  const handleSendToBack = (nodeId: string) => {
    const minZ = Math.min(0, ...(currentBoard?.nodes.map((n) => n.zIndex) || [0])) - 1;
    updateNodes((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, zIndex: minZ } : n))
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
  const hasTextSelected = selectedNodes.some((n) => n.type === "text");
  const allLocked = selectedNodes.length > 0 && selectedNodes.every((n) => n.locked);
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

  return (
    <div className="rv-canvas-view-root">
      {/* Canvas Top Toolbar */}
      <div className="rv-canvas-toolbar">
        {/* Board Switcher */}
        <div className="rv-canvas-board-select-wrapper">
          <LayoutGrid size={16} className="rv-accent-icon" />
          <select
            value={currentBoard?.id || ""}
            onChange={(e) => loadBoardData(e.target.value)}
            className="rv-canvas-board-select"
          >
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.nodeCount} items)
              </option>
            ))}
          </select>
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm"
            title="Create new board"
            onClick={handleCreateNewBoard}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm rv-danger-hover"
            title={`Delete board "${currentBoard?.name || "current"}"`}
            onClick={handleDeleteCurrentBoard}
          >
            <Trash2 size={13} />
          </button>
        </div>

        {/* Action Controls */}
        <div className="rv-canvas-toolbar-group">
          <button
            type="button"
            className="rv-btn rv-btn-sm rv-btn-secondary"
            onClick={() => {
              const centerWorld = screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
              handleAddTextNode(centerWorld.x, centerWorld.y);
            }}
          >
            <FileText size={14} /> Add Text Note
          </button>

          <button
            type="button"
            className="rv-btn rv-btn-sm rv-btn-secondary"
            onClick={() => setPinterestModalOpen(true)}
            title="Import public Pinterest board or pin folder"
          >
            <span style={{ color: "#E60023", fontWeight: 800, fontSize: "13px", lineHeight: 1, marginRight: "1px" }}>P</span>
            Import Pinterest
          </button>

          {currentBoard && currentBoard.nodes.some((n) => n.type === "image" || n.type === "video") && (
            <button
              type="button"
              className="rv-btn rv-btn-sm rv-btn-accent"
              style={{
                background: "linear-gradient(135deg, var(--accent) 0%, #f97316 100%)",
                color: "#ffffff",
                border: "none",
                gap: "5px",
              }}
              title="Start Timed Gesture Practice with references from this board"
              onClick={() => {
                navigate({
                  view: "GESTURE_DRAWING",
                  boardId: currentBoard.id,
                });
              }}
            >
              <Timer size={14} /> Practice Board
            </button>
          )}
        </div>

        {/* Layout & Alignment Tools Group */}
        <div className="rv-canvas-toolbar-group">
          <button
            type="button"
            className="rv-btn rv-btn-sm rv-btn-secondary"
            title="Auto-Pack Layout (Ctrl+P)"
            onClick={handleAutoPack}
          >
            <LayoutGrid size={13} className="text-amber-400" />
            <span>Auto-Pack</span>
          </button>

          <button
            type="button"
            className={`rv-icon-btn rv-icon-btn-sm ${isSnappingEnabled ? "rv-btn-active" : ""}`}
            title={`Magnetic Snapping (S): ${isSnappingEnabled ? "ON" : "OFF"}`}
            onClick={() => {
              setIsSnappingEnabled((prev) => {
                const next = !prev;
                onToast?.(next ? "Magnetic Snapping: Enabled" : "Magnetic Snapping: Disabled", "info");
                return next;
              });
            }}
          >
            <Magnet size={14} className={isSnappingEnabled ? "text-cyan-400" : ""} />
          </button>

          <button
            type="button"
            className={`rv-icon-btn rv-icon-btn-sm ${isEyedropperActive ? "rv-btn-active" : ""}`}
            title={`Color Eyedropper (I): ${isEyedropperActive ? "ACTIVE" : "READY"}`}
            onClick={handleToggleEyedropper}
          >
            <Pipette size={14} className={isEyedropperActive ? "text-amber-400" : ""} />
          </button>
        </div>

        {/* Viewport Zoom Controls */}
        <div className="rv-canvas-toolbar-group">
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm"
            title="Zoom Out"
            onClick={() => {
              const newV = { ...viewport, zoom: Math.max(0.2, viewport.zoom - 0.15) };
              setViewport(newV);
              commitViewport(newV);
            }}
          >
            <ZoomOut size={14} />
          </button>
          <span className="rv-canvas-zoom-text">{Math.round(viewport.zoom * 100)}%</span>
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm"
            title="Zoom In"
            onClick={() => {
              const newV = { ...viewport, zoom: Math.min(3.0, viewport.zoom + 0.15) };
              setViewport(newV);
              commitViewport(newV);
            }}
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm"
            title="Fit All to Viewport (F)"
            onClick={handleFitToScreen}
          >
            <Maximize2 size={14} />
          </button>
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm"
            title="Reset Zoom & Pan"
            onClick={() => {
              const newV = { x: 0, y: 0, zoom: 1.0 };
              setViewport(newV);
              commitViewport(newV);
            }}
          >
            <RotateCcw size={14} />
          </button>
        </div>

        {/* Save Status & Clear */}
        <div className="rv-canvas-toolbar-right">
          <span className="rv-canvas-save-status">
            <AnimatePresence mode="wait">
              {isSaving ? (
                <motion.span
                  key="saving"
                  style={{ display: "flex", alignItems: "center", gap: 4 }}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ duration: 0.14 }}
                >
                  <Save size={12} className="rv-spin" /> Saving...
                </motion.span>
              ) : saveSuccess ? (
                <motion.span
                  key="saved"
                  style={{ display: "flex", alignItems: "center", gap: 4, color: "#34d399" }}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ duration: 0.14 }}
                >
                  <Check size={12} /> Saved
                </motion.span>
              ) : (
                <motion.span
                  key="autosaved"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ duration: 0.14 }}
                >
                  Auto-saved
                </motion.span>
              )}
            </AnimatePresence>
          </span>

          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm rv-danger-hover"
            title="Clear canvas"
            onClick={handleClearBoard}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* Main Viewport Container */}
      <div
        ref={canvasRef}
        className={`rv-canvas-viewport ${isSpacePressed ? "rv-canvas-cursor-grab" : ""} ${
          isEyedropperActive ? "rv-canvas-eyedropper-cursor" : ""
        }`}
        style={{
          backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          backgroundSize: `${36 * viewport.zoom}px ${36 * viewport.zoom}px`,
        }}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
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
            <div className="rv-origin-badge">
              <span className="rv-origin-dot" />
              <span>Canvas Center</span>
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
                  <div className="rv-snap-guide-dot top" />
                  <div className="rv-snap-guide-dot bottom" />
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
                  <div className="rv-snap-guide-dot left" />
                  <div className="rv-snap-guide-dot right" />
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
                className="rv-canvas-group-container"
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
                  className="rv-canvas-group-header"
                  onPointerDown={(e) => {
                    if (e.button === 0) {
                      e.stopPropagation();
                      const gNodeIds = groupNodes.map((n) => n.id);
                      setSelectedNodeIds(gNodeIds);
                      if (groupNodes[0]) {
                        handleStartDragSelectedNodes(groupNodes[0].id);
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
                    className="rv-group-title-input"
                  />
                  <span className="rv-group-count">{groupNodes.length} items</span>
                </div>
              </div>
            );
          })}

          {/* Render Nodes — wrapped in AnimatePresence for spring pop-in/out */}
          <AnimatePresence>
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
                  handleStartDragSelectedNodes(node.id);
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
              className="rv-canvas-marquee-box"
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
              className="rv-canvas-empty-overlay"
              initial={{ opacity: 0, x: "-50%", y: "-50%" }}
              animate={{ opacity: 1, x: "-50%", y: "-50%" }}
              exit={{ opacity: 0, scale: 0.96, x: "-50%", y: "-50%" }}
              transition={{ duration: 0.2 }}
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
            className="rv-eyedropper-hud"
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
                className="rv-eyedropper-hud-swatch"
                style={{ backgroundColor: eyedropperHoverColor || "#ffffff" }}
              />
              <span className="rv-eyedropper-hud-hex">
                {eyedropperHoverColor || "Pick pixel (Esc to exit)"}
              </span>
            </div>
          </div>
        )}

        {/* Unified Bottom Selection Action Bar — AnimatePresence slide-up with horizontal centering */}
        <AnimatePresence>
          {selectedNodes.length > 0 && (
          <motion.div
            className="rv-canvas-bottom-action-bar"
            onPointerDown={(e) => e.stopPropagation()}
            initial={{ opacity: 0, x: "-50%", y: 16, scale: 0.96 }}
            animate={{ opacity: 1, x: "-50%", y: 0, scale: 1 }}
            exit={{ opacity: 0, x: "-50%", y: 10, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 500, damping: 34 }}
          >
            {isAnyCropping ? (
              <>
                <div className="rv-bar-badge-crop">
                  <Crop size={14} className="text-amber-400" />
                  <span className="font-bold text-amber-300">Crop Trim Mode</span>
                </div>
                <span className="rv-bar-hint">Drag edges to crop • Drag image to pan</span>
                <div className="rv-bar-divider" />
                <button
                  type="button"
                  className="rv-bar-btn rv-bar-btn-primary"
                  onClick={() => setCroppingNodeId(null)}
                  title="Done (Enter / E)"
                >
                  <Check size={13} className="stroke-[3]" />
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
              </>
            ) : hasTextSelected && isSingle && singleNode?.type === "text" ? (
              <>
                <div className="rv-bar-label">
                  <FileText size={13} className="text-amber-400" />
                  <span>Note</span>
                </div>
                <div className="rv-bar-divider" />
                <button
                  type="button"
                  className={`rv-bar-btn ${singleNode.bold ? "rv-bar-btn-active" : ""}`}
                  onClick={() =>
                    updateNodes((prev) =>
                      prev.map((n) => (n.id === singleNode.id ? { ...n, bold: !n.bold } : n))
                    )
                  }
                  title="Bold"
                >
                  <Bold size={13} />
                </button>
                <button
                  type="button"
                  className={`rv-bar-btn ${singleNode.italic ? "rv-bar-btn-active" : ""}`}
                  onClick={() =>
                    updateNodes((prev) =>
                      prev.map((n) => (n.id === singleNode.id ? { ...n, italic: !n.italic } : n))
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
                      className={`rv-bar-size-btn ${
                        (singleNode.fontSize || 16) === size ? "rv-bar-size-active" : ""
                      }`}
                      onClick={() =>
                        updateNodes((prev) =>
                          prev.map((n) => (n.id === singleNode.id ? { ...n, fontSize: size } : n))
                        )
                      }
                    >
                      {size}
                    </button>
                  ))}
                </div>
                <div className="rv-bar-colors">
                  {["#fbbf24", "#38bdf8", "#34d399", "#c084fc", "#f43f5e", "#ffffff"].map(
                    (c) => (
                      <button
                        key={c}
                        type="button"
                        className={`rv-bar-color-dot ${
                          singleNode.color === c ? "rv-color-dot-active" : ""
                        }`}
                        style={{ backgroundColor: c }}
                        onClick={() =>
                          updateNodes((prev) =>
                            prev.map((n) => (n.id === singleNode.id ? { ...n, color: c } : n))
                          )
                        }
                        title="Change Color"
                      />
                    )
                  )}
                </div>
                <div className="rv-bar-divider" />
                <button
                  type="button"
                  className={`rv-bar-btn ${singleNode.locked ? "rv-bar-btn-active" : ""}`}
                  onClick={() => handleToggleLockNode(singleNode.id)}
                  title={singleNode.locked ? "Unlock element" : "Lock element"}
                >
                  <Lock size={13} />
                </button>
                <button
                  type="button"
                  className="rv-bar-btn rv-bar-btn-danger"
                  onClick={() => handleDeleteNode(singleNode.id)}
                  title="Delete (Delete / Backspace)"
                >
                  <Trash2 size={13} />
                </button>
              </>
            ) : (
              <>
                <div className="rv-bar-label">
                  {selectedNodes.length === 1 ? (
                    <span>1 element</span>
                  ) : (
                    <span>{selectedNodes.length} selected</span>
                  )}
                </div>

                {/* Auto-Pack Tool for Multi-Selection */}
                {selectedNodes.length >= 2 && (
                  <button
                    type="button"
                    className="rv-bar-btn"
                    onClick={handleAutoPack}
                    title="Auto-Pack Selected Layout (Ctrl+P)"
                  >
                    <LayoutGrid size={13} className="text-amber-400" />
                    <span>Pack</span>
                  </button>
                )}

                {/* Align Tools for Multi-Selection */}
                {selectedNodes.length >= 2 && (
                  <>
                    <div className="rv-bar-divider" />
                    <button
                      type="button"
                      className="rv-bar-btn"
                      onClick={() => handleAlign("left")}
                      title="Align Left"
                    >
                      <AlignLeft size={13} />
                    </button>
                    <button
                      type="button"
                      className="rv-bar-btn"
                      onClick={() => handleAlign("centerX")}
                      title="Align Center X"
                    >
                      <AlignCenter size={13} />
                    </button>
                    <button
                      type="button"
                      className="rv-bar-btn"
                      onClick={() => handleAlign("right")}
                      title="Align Right"
                    >
                      <AlignRight size={13} />
                    </button>
                    <button
                      type="button"
                      className="rv-bar-btn"
                      onClick={() => handleAlign("top")}
                      title="Align Top"
                    >
                      <span className="text-[10px] font-bold">Top</span>
                    </button>
                    <button
                      type="button"
                      className="rv-bar-btn"
                      onClick={() => handleAlign("centerY")}
                      title="Align Center Y"
                    >
                      <span className="text-[10px] font-bold">Mid</span>
                    </button>
                    <button
                      type="button"
                      className="rv-bar-btn"
                      onClick={() => handleAlign("bottom")}
                      title="Align Bottom"
                    >
                      <span className="text-[10px] font-bold">Btm</span>
                    </button>
                  </>
                )}

                {/* Distribute Tools for 3+ Selection */}
                {selectedNodes.length >= 3 && (
                  <>
                    <div className="rv-bar-divider" />
                    <button
                      type="button"
                      className="rv-bar-btn"
                      onClick={() => handleDistribute("horizontal")}
                      title="Distribute Horizontally (Shift+H)"
                    >
                      <AlignJustify size={13} className="rotate-90" />
                    </button>
                    <button
                      type="button"
                      className="rv-bar-btn"
                      onClick={() => handleDistribute("vertical")}
                      title="Distribute Vertically (Shift+V)"
                    >
                      <AlignJustify size={13} />
                    </button>
                  </>
                )}

                {/* Normalize / Match Dimensions for Multi-Selection */}
                {selectedNodes.length >= 2 && (
                  <>
                    <div className="rv-bar-divider" />
                    <button
                      type="button"
                      className="rv-bar-btn"
                      onClick={() => handleNormalize("matchWidth")}
                      title="Match Width"
                    >
                      <Maximize2 size={13} />
                      <span>Width</span>
                    </button>
                    <button
                      type="button"
                      className="rv-bar-btn"
                      onClick={() => handleNormalize("matchHeight")}
                      title="Match Height"
                    >
                      <Maximize2 size={13} />
                      <span>Height</span>
                    </button>
                  </>
                )}

                {/* Crop & Palette Tools (if single media selected) */}
                {isSingle &&
                  (singleNode?.type === "image" || singleNode?.type === "video") && (
                    <>
                      <button
                        type="button"
                        className="rv-bar-btn"
                        onClick={() => setCroppingNodeId(singleNode.id)}
                        title="Crop Media (E)"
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
                        <Palette size={13} className="text-amber-400" />
                        <span>Palette</span>
                      </button>
                    </>
                  )}

                <div className="rv-bar-divider" />

                {/* Rotate 90 CCW & CW */}
                <button
                  type="button"
                  className="rv-bar-btn"
                  onClick={() => handleRotateCounterClockwise()}
                  title="Rotate 90° CCW ([)"
                >
                  <RotateCcw size={13} />
                </button>
                <button
                  type="button"
                  className="rv-bar-btn"
                  onClick={() => handleRotateClockwise()}
                  title="Rotate 90° CW (] / R)"
                >
                  <RotateCw size={13} />
                </button>

                <div className="rv-bar-divider" />

                {/* Flip H / V */}
                <button
                  type="button"
                  className={`rv-bar-btn ${
                    selectedNodes.some((n) => n.flipH) ? "rv-bar-btn-active" : ""
                  }`}
                  onClick={() => handleFlipHorizontal()}
                  title="Flip Horizontal (H)"
                >
                  <FlipHorizontal size={13} />
                </button>
                <button
                  type="button"
                  className={`rv-bar-btn ${
                    selectedNodes.some((n) => n.flipV) ? "rv-bar-btn-active" : ""
                  }`}
                  onClick={() => handleFlipVertical()}
                  title="Flip Vertical (V)"
                >
                  <FlipVertical size={13} />
                </button>

                <div className="rv-bar-divider" />

                {/* Filters: Grayscale, Contrast, Invert */}
                <button
                  type="button"
                  className={`rv-bar-btn ${
                    selectedNodes.some((n) => n.grayscale) ? "rv-bar-btn-active" : ""
                  }`}
                  onClick={() => handleToggleGrayscale()}
                  title="Grayscale (Alt+G)"
                >
                  <Contrast size={13} />
                </button>
                <button
                  type="button"
                  className={`rv-bar-btn ${
                    selectedNodes.some((n) => (n.contrast || 100) > 120) ? "rv-bar-btn-active" : ""
                  }`}
                  onClick={() => handleToggleHighContrast()}
                  title="Boost Contrast (Alt+C)"
                >
                  <SunMedium size={13} />
                </button>
                <button
                  type="button"
                  className={`rv-bar-btn ${
                    selectedNodes.some((n) => n.invert) ? "rv-bar-btn-active" : ""
                  }`}
                  onClick={() => handleToggleInvert()}
                  title="Invert Colors (Alt+I)"
                >
                  <Eclipse size={13} />
                </button>

                {/* Opacity Cycle (100% -> 75% -> 50% -> 25%) */}
                <button
                  type="button"
                  className={`rv-bar-btn ${
                    selectedNodes.some((n) => n.opacity !== undefined && n.opacity < 1)
                      ? "rv-bar-btn-active"
                      : ""
                  }`}
                  onClick={() => {
                    updateNodes((prev) =>
                      prev.map((n) => {
                        if (!selectedNodeIds.includes(n.id)) return n;
                        const cur = n.opacity !== undefined ? n.opacity : 1;
                        let next = 1;
                        if (cur > 0.8) next = 0.75;
                        else if (cur > 0.6) next = 0.5;
                        else if (cur > 0.3) next = 0.25;
                        else next = 1;
                        return { ...n, opacity: next };
                      })
                    );
                  }}
                  title="Cycle Opacity"
                >
                  <Eye size={13} />
                  {isSingle && singleNode?.opacity !== undefined && singleNode.opacity < 1 && (
                    <span className="text-[10px] font-mono font-bold text-amber-300">
                      {Math.round(singleNode.opacity * 100)}%
                    </span>
                  )}
                </button>

                {/* Send to Blender if single media */}
                {isSingle && singleNode?.relativePath && (
                  <>
                    <div className="rv-bar-divider" />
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
                      <Sparkles size={13} className="text-amber-400" />
                      <span>Blender</span>
                    </button>
                  </>
                )}

                {/* Reset Adjustments */}
                {hasActiveAdjustments && (
                  <button
                    type="button"
                    className="rv-bar-btn rv-bar-btn-reset"
                    onClick={() => handleResetAdjustments()}
                    title="Reset All Adjustments"
                  >
                    <RotateCcw size={13} />
                  </button>
                )}

                <div className="rv-bar-divider" />

                {/* Group Selection */}
                {selectedNodes.length >= 2 && (
                  <button
                    type="button"
                    className="rv-bar-btn"
                    onClick={handleGroupSelected}
                    title="Group Elements (G)"
                  >
                    <Sparkles size={13} />
                    <span>Group</span>
                  </button>
                )}

                {/* Lock / Unlock */}
                <button
                  type="button"
                  className={`rv-bar-btn ${allLocked ? "rv-bar-btn-active" : ""}`}
                  onClick={() => {
                    selectedNodes.forEach((n) => handleToggleLockNode(n.id));
                  }}
                  title={allLocked ? "Unlock selected" : "Lock selected"}
                >
                  <Lock size={13} />
                </button>

                {/* Delete */}
                <button
                  type="button"
                  className="rv-bar-btn rv-bar-btn-danger"
                  onClick={() => handleDeleteNode()}
                  title="Delete (Delete / Backspace)"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Floating Bottom Media Wall Overlay */}
      <ClipDrawer
        libraryRoot={libraryRoot}
        mediaItems={mediaItems}
        videos={videos}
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
          setViewport(resetV);
          commitViewport(resetV);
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
