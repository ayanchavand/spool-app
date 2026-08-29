import { useState, useEffect, useRef, useCallback } from "react";
import {
  LayoutGrid,
  Plus,
  RotateCcw,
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
  Contrast,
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
  const [contextMenuPos, setContextMenuPos] = useState<ContextMenuPosition | null>(null);
  const [targetContextMenuNode, setTargetContextMenuNode] = useState<CanvasNode | null>(null);
  const [isClipDrawerExpanded, setIsClipDrawerExpanded] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [isSpacePressed, setIsSpacePressed] = useState<boolean>(false);
  const [pinterestModalOpen, setPinterestModalOpen] = useState<boolean>(false);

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
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Load list of boards & initial board
  const loadBoardData = useCallback(
    async (targetId?: string) => {
      try {
        const boardsRes = await fetchBoards(libraryRoot);
        setBoards(boardsRes.boards);

        const firstBoard = boardsRes.boards[0];
        const idToLoad = targetId || boardIdParam || (firstBoard ? firstBoard.id : "main_board");
        const boardRes = await fetchBoard(libraryRoot, idToLoad);
        setCurrentBoard(boardRes.board);
        setViewport(boardRes.board.viewport || { x: 0, y: 0, zoom: 1.0 });
      } catch (err: any) {
        onToast?.(err.message || "Failed to load canvas board.", "error");
      }
    },
    [libraryRoot, boardIdParam, onToast]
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

  // Auto-Save Board State to Server
  const triggerAutoSave = useCallback(
    (boardToSave: CanvasBoard) => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      setIsSaving(true);
      setSaveSuccess(false);

      saveTimeoutRef.current = setTimeout(async () => {
        try {
          await saveBoard(libraryRoot, boardToSave);
          setIsSaving(false);
          setSaveSuccess(true);
          setTimeout(() => setSaveSuccess(false), 2000);
        } catch (err: any) {
          setIsSaving(false);
          onToast?.("Failed to auto-save board layout.", "error");
        }
      }, 500);
    },
    [libraryRoot, onToast]
  );

  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const wheelDebounceRef = useRef<NodeJS.Timeout | null>(null);

  // Commit Viewport Changes to Board & Server
  const commitViewport = useCallback(
    (finalViewport: CanvasViewport) => {
      setCurrentBoard((prev) => {
        if (!prev) return prev;
        const updatedBoard: CanvasBoard = {
          ...prev,
          viewport: finalViewport,
        };
        currentBoardRef.current = updatedBoard;
        triggerAutoSave(updatedBoard);
        return updatedBoard;
      });
    },
    [triggerAutoSave]
  );

  // Update Board Nodes
  const updateNodes = useCallback(
    (updater: (prevNodes: CanvasNode[]) => CanvasNode[]) => {
      setCurrentBoard((prev) => {
        if (!prev) return prev;
        const newNodes = updater(prev.nodes || []);
        const updatedBoard: CanvasBoard = {
          ...prev,
          nodes: newNodes,
          viewport: viewportRef.current,
        };
        currentBoardRef.current = updatedBoard;
        triggerAutoSave(updatedBoard);
        return updatedBoard;
      });
    },
    [triggerAutoSave]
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

      // Bring selected node(s) to the top of the canvas
      updateNodes((prevNodes) => {
        const targetIds = new Set<string>([nodeId]);
        const clickedNode = prevNodes.find((n) => n.id === nodeId);
        if (clickedNode?.groupId) {
          prevNodes
            .filter((n) => n.groupId === clickedNode.groupId)
            .forEach((n) => targetIds.add(n.id));
        }

        const maxZ = Math.max(0, ...prevNodes.map((n) => n.zIndex || 0));
        let offset = 1;
        return prevNodes.map((n) => {
          if (targetIds.has(n.id)) {
            const newZ = maxZ + offset;
            offset++;
            return { ...n, zIndex: newZ };
          }
          return n;
        });
      });
    },
    [updateNodes]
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
    triggerAutoSave(updatedBoard);
    onToast?.(`Grouped ${selectedNodeIds.length} items into ${newGroup.title}`, "success");
  }, [selectedNodeIds, currentBoard, triggerAutoSave, onToast]);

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
    triggerAutoSave(updatedBoard);
    onToast?.("Ungrouped selected items", "success");
  }, [selectedNodeIds, currentBoard, triggerAutoSave, onToast]);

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
      triggerAutoSave(updatedBoard);
    },
    [currentBoard, triggerAutoSave]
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
    (deltaX: number, deltaY: number) => {
      setCurrentBoard((prev) => {
        if (!prev) return prev;
        const updatedNodes = prev.nodes.map((n) => {
          const init = dragStartPositionsRef.current.get(n.id);
          if (init) {
            return {
              ...n,
              x: Math.round(init.x + deltaX),
              y: Math.round(init.y + deltaY),
            };
          }
          return n;
        });
        return { ...prev, nodes: updatedNodes };
      });
    },
    []
  );

  const handleDragSelectedNodesEnd = useCallback(() => {
    if (currentBoard) {
      triggerAutoSave(currentBoard);
    }
  }, [currentBoard, triggerAutoSave]);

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

  const handleResetAdjustments = useCallback(
    (nodeId?: string) => {
      let ids = nodeId ? [nodeId] : selectedNodeIds;
      if (nodeId && selectedNodeIds.includes(nodeId) && selectedNodeIds.length > 1) {
        ids = selectedNodeIds;
      }
      if (ids.length === 0) return;
      updateNodes((prev) =>
        prev.map((n) =>
          ids.includes(n.id)
            ? {
                ...n,
                flipH: false,
                flipV: false,
                grayscale: false,
                contrast: 100,
                invert: false,
                opacity: 1,
              }
            : n
        )
      );
    },
    [selectedNodeIds, updateNodes]
  );

  // Track Keyboard Shortcuts (Space for Pan, Delete/Backspace, G for Grouping, H/V/Alt+G for Artist checks)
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
        if (e.key === "Delete" || e.key === "Backspace") {
          if (selectedNodeIds.length > 0) {
            e.preventDefault();
            handleDeleteNode();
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
    handleDeleteNode,
    handleGroupSelected,
    handleUngroupSelected,
    handleFlipHorizontal,
    handleFlipVertical,
    handleToggleGrayscale,
    handleToggleHighContrast,
    handleToggleInvert,
  ]);

  const hasMovedRef = useRef<boolean>(false);

  // Handle Canvas Pointer Down (Pan vs Marquee Selection vs Multi-Selection Drag)
  const handleCanvasPointerDown = (e: React.PointerEvent) => {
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

      if (selectedNodeIds.length > 0) {
        updateNodes((prevNodes) => {
          const targetIds = new Set(selectedNodeIds);
          const maxZ = Math.max(0, ...prevNodes.map((n) => n.zIndex || 0));
          let offset = 1;
          return prevNodes.map((n) => {
            if (targetIds.has(n.id)) {
              const newZ = maxZ + offset;
              offset++;
              return { ...n, zIndex: newZ };
            }
            return n;
          });
        });
      }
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
      const dim = calculateStandardizedDimensions(params.width, params.height, 720);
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
          resolve({ width: img.naturalWidth || 720, height: img.naturalHeight || 405 });
        };
        img.onerror = () => {
          URL.revokeObjectURL(objectUrl);
          resolve({ width: 720, height: 405 });
        };
        img.src = objectUrl;
      } else if (file.type.startsWith("video/")) {
        const video = document.createElement("video");
        const objectUrl = URL.createObjectURL(file);
        video.onloadedmetadata = () => {
          URL.revokeObjectURL(objectUrl);
          resolve({ width: video.videoWidth || 720, height: video.videoHeight || 405 });
        };
        video.onerror = () => {
          URL.revokeObjectURL(objectUrl);
          resolve({ width: 720, height: 405 });
        };
        video.src = objectUrl;
      } else {
        resolve({ width: 720, height: 405 });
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
    if (extracted.type === "internal" && extracted.internalPayload?.relativePath) {
      const payload = extracted.internalPayload;
      let createdId = "";
      updateNodes((prevNodes) => {
        const newNode = createStandardMediaNode({
          type: payload.type || "image",
          relativePath: payload.relativePath,
          worldPos,
          width: payload.width,
          height: payload.height,
          existingNodes: prevNodes,
        });
        createdId = newNode.id;
        return [...prevNodes, newNode];
      });

      if (createdId) setSelectedNodeId(createdId);
      onToast?.("Added reference clip to canvas!", "success");
      return;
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

  // Create New Board
  const handleCreateNewBoard = async () => {
    const name = prompt("Enter new moodboard name:", "New Moodboard");
    if (!name?.trim()) return;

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
  };

  // Delete Current Board
  const handleDeleteCurrentBoard = async () => {
    if (!currentBoard) return;

    const boardName = currentBoard.name || "Untitled Board";
    const isLastBoard = boards.length <= 1;

    const message = isLastBoard
      ? `Are you sure you want to delete moodboard "${boardName}"?\n\nThis is the only moodboard. A new blank board will be created in its place.`
      : `Are you sure you want to delete moodboard "${boardName}"?\n\nAll references and notes on this board will be permanently deleted. This cannot be undone.`;

    if (!window.confirm(message)) {
      return;
    }

    try {
      await deleteBoard(libraryRoot, currentBoard.id);
      onToast?.(`Deleted board "${boardName}"`, "success");

      if (isLastBoard) {
        // Create a new default board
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
        const nextTarget = remaining[0]?.id;
        await loadBoardData(nextTarget);
      }
    } catch (err: any) {
      onToast?.(err.message || "Failed to delete board.", "error");
    }
  };

  // Clear Board
  const handleClearBoard = () => {
    if (window.confirm("Are you sure you want to clear all elements from this board?")) {
      updateNodes(() => []);
      setSelectedNodeId(null);
    }
  };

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
            {isSaving ? (
              <>
                <Save size={12} className="rv-spin" /> Saving...
              </>
            ) : saveSuccess ? (
              <>
                <Check size={12} style={{ color: "#34d399" }} /> Saved
              </>
            ) : (
              "Auto-saved"
            )}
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
        className={`rv-canvas-viewport ${isSpacePressed ? "rv-canvas-cursor-grab" : ""}`}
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

          {/* Render Nodes */}
          {currentBoard?.nodes.map((node) => (
            <CanvasNodeComponent
              key={node.id}
              node={node}
              libraryRoot={libraryRoot}
              zoom={viewport.zoom}
              isSelected={selectedNodeIds.includes(node.id)}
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

        {/* Canvas Empty Hint */}
        {(!currentBoard || currentBoard.nodes.length === 0) && (
          <div className="rv-canvas-empty-overlay">
            <LayoutGrid size={32} className="rv-empty-icon" />
            <h3>Empty Canvas</h3>
            <p>Drag clips from the drawer below or right-click to add text notes.</p>
          </div>
        )}
      </div>

      {/* Collapsible Clip Drawer Side-Scroller */}
      <ClipDrawer
        libraryRoot={libraryRoot}
        mediaItems={mediaItems}
        videos={videos}
        isExpanded={isClipDrawerExpanded}
        onToggleExpand={() => setIsClipDrawerExpanded((prev) => !prev)}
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
    </div>
  );
}
