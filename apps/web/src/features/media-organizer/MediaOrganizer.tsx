import { useState, useEffect, useMemo, useCallback, useRef, useLayoutEffect, lazy, Suspense } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  scanMedia,
  getMediaFolders,
  createMediaFolder,
  renameMediaFolder,
  moveMediaFolder,
  deleteMediaFolder,
  batchMoveMedia,
  moveMediaToProject,
  batchDeleteMedia,
  cleanOrphanMedia,
  deleteMedia,
  getFolderMeta,
  updateFolderMeta,
  fetchProjectFavorites,
  toggleProjectFavorite,
  setProjectFavorites,
  ApiError,
  apiUrl,
} from "../../lib/api";
import {
  Folder,
  FolderPlus,
  FolderTree as FolderTreeIcon,
  Search,
  LayoutGrid,
  List,
  RefreshCw,
  Brush,
  Shield,
  FileText,
  Upload,
  ChevronDown,
  MoreHorizontal,
} from "lucide-react";
import { menuDropdownVariants } from "../../lib/motionTokens";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { EmptyState } from "../../components/ui/EmptyState";
import { Dialog } from "../../components/ui/Dialog";
import { useToast } from "../../components/ui/ToastProvider";
import { useSendToBlender } from "../../lib/useSendToBlender";
import { MediaLightbox } from "../clip-feed/MediaLightbox";
import { PaletteViewerModal } from "../clip-feed/PaletteViewerModal";
import type { FeedMediaItem } from "../clip-feed/types";

import { FolderTree } from "./FolderTree";
import { MediaCard } from "./MediaCard";
import { MediaRow } from "./MediaRow";
import { MoveToFolderModal } from "./MoveToFolderModal";
import { MoveToProjectModal } from "./MoveToProjectModal";
import { DeleteFolderDialog } from "./DeleteFolderDialog";
import { BatchActionBar } from "./BatchActionBar";
import { PinterestImportModal } from "../pinterest-import/PinterestImportModal";
import { FolderInfoBanner } from "./FolderInfoBanner";
import { FolderMetaModal } from "./FolderMetaModal";
import type {
  OrganizerMediaItem,
  MediaViewMode,
  MediaTypeFilter,
  SmartBucketFilter,
} from "./types";
import { useSearchParams } from "react-router-dom";
import { useLibraryConfig } from "../../lib/queries";
import type {
  MediaFolderNode,
  FolderMetadata,
  LibraryConfig,
  ScannedMediaItem,
  BatchMoveMediaItemResult,
} from "@reference-vault/shared";

/** Same ordering as String.prototype.localeCompare, without per-call locale setup. */
const nameCollator = new Intl.Collator();

function toOrganizerItem(item: ScannedMediaItem, rootPath: string): OrganizerMediaItem {
  const filename = item.relativePath.split("/").pop() || item.relativePath;
  const cleanTitle = filename.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");

  // Compute folder category relative to refvault_media
  const relDir = item.relativePath.substring(0, item.relativePath.lastIndexOf("/"));
  const cleanDir = relDir
    .replace(/^refvault_media\/?/i, "")
    .replace(/^refVault_Media\/?/i, "");

  return {
    ...item,
    id: item.relativePath,
    filename,
    title: cleanTitle,
    folderCategory: cleanDir,
    // relativePath contains the filename; "\n" keeps a query from matching across fields.
    searchText: [item.relativePath, ...(item.tags || [])].join("\n").toLowerCase(),
    mediaUrl: apiUrl(`/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(item.relativePath)}`),
    thumbnailUrl: apiUrl(`/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(item.relativePath)}`),
  };
}

const VideoImport = lazy(() =>
  import("../video-import/VideoImport").then((m) => ({ default: m.VideoImport }))
);

interface MediaOrganizerProps {
  rootPath: string;
  libraryConfig?: LibraryConfig;
}

export function MediaOrganizer({ rootPath, libraryConfig }: MediaOrganizerProps) {
  const { showToast } = useToast();
  const { sendItem: sendToBlenderWorkspace, sendMultiple: sendMultipleToBlender } = useSendToBlender();

  const configQuery = useLibraryConfig(rootPath);
  const resolvedConfig = libraryConfig || configQuery.data || { fields: [] };

  // ─── Data State ────────────────────────────────────────────────────────────
  const [folders, setFolders] = useState<MediaFolderNode[]>([]);
  const [mediaItems, setMediaItems] = useState<OrganizerMediaItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pinterestModalOpen, setPinterestModalOpen] = useState(false);
  const [mediaImportModalOpen, setMediaImportModalOpen] = useState(false);
  const [showImportDropdown, setShowImportDropdown] = useState(false);
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);

  // ─── Filter & Navigation State ─────────────────────────────────────────────
  const [mediaTypeFilter, setMediaTypeFilter] = useState<MediaTypeFilter>("all");
  const [activeFolderPath, setActiveFolderPath] = useState<string | null>(null);
  const [activeSmartBucket, setActiveSmartBucket] = useState<SmartBucketFilter>("all");
  const [activeFolderMeta, setActiveFolderMeta] = useState<FolderMetadata | null>(null);
  const [isFolderMetaModalOpen, setIsFolderMetaModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [revealParams, setRevealParams] = useSearchParams();
  const revealPath = revealParams.get("reveal");
  const [sortBy, setSortBy] = useState<"name-asc" | "name-desc" | "size-desc" | "size-asc">("name-asc");
  const [viewMode, setViewMode] = useState<MediaViewMode>(() => {
    try {
      return (localStorage.getItem("rv_organizer_view_mode") as MediaViewMode) || "grid";
    } catch {
      return "grid";
    }
  });

  // Fetch active folder metadata whenever activeFolderPath changes
  useEffect(() => {
    if (activeSmartBucket === null && activeFolderPath) {
      let isCancelled = false;
      getFolderMeta(rootPath, activeFolderPath)
        .then((res) => {
          if (!isCancelled) {
            setActiveFolderMeta(res.metadata || null);
          }
        })
        .catch(() => {
          if (!isCancelled) {
            setActiveFolderMeta(null);
          }
        });
      return () => {
        isCancelled = true;
      };
    } else {
      setActiveFolderMeta(null);
    }
  }, [activeSmartBucket, activeFolderPath, rootPath]);

  // Compute whether active folder is a leaf node (no subfolders)
  const activeFolderNode = useMemo(() => {
    if (!activeFolderPath) return null;
    const findNode = (nodes: MediaFolderNode[]): MediaFolderNode | null => {
      for (const n of nodes) {
        if (n.path.toLowerCase() === activeFolderPath.toLowerCase()) return n;
        if (n.subfolders && n.subfolders.length > 0) {
          const found = findNode(n.subfolders);
          if (found) return found;
        }
      }
      return null;
    };
    return findNode(folders);
  }, [folders, activeFolderPath]);

  const isCurrentFolderLeaf = useMemo(() => {
    if (!activeFolderNode) return true;
    return !activeFolderNode.subfolders || activeFolderNode.subfolders.length === 0;
  }, [activeFolderNode]);

  // ─── Debounced Search ──────────────────────────────────────────────────────
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchQuery(searchQuery), 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // ─── Selection State ───────────────────────────────────────────────────────
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  // A ref, not state: changing it must not re-create handleToggleSelect (which
  // would re-render every mounted card on each click).
  const lastSelectedIdxRef = useRef<number | null>(null);

  // ─── Modals State ──────────────────────────────────────────────────────────
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [itemsToMove, setItemsToMove] = useState<OrganizerMediaItem[]>([]);

  const [showMoveToProjectModal, setShowMoveToProjectModal] = useState(false);
  const [itemsToMoveToProject, setItemsToMoveToProject] = useState<OrganizerMediaItem[]>([]);

  const [showDeleteFolderDialog, setShowDeleteFolderDialog] = useState(false);
  const [folderToDelete, setFolderToDelete] = useState<MediaFolderNode | null>(null);

  const [showCreateFolderModal, setShowCreateFolderModal] = useState(false);
  const [createFolderParent, setCreateFolderParent] = useState<{ path: string } | null>(null);
  const [newFolderNameInput, setNewFolderNameInput] = useState("");

  const [showRenameModal, setShowRenameModal] = useState(false);
  const [folderToRename, setFolderToRename] = useState<{ path: string; currentName: string } | null>(null);
  const [renameInput, setRenameInput] = useState("");

  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [paletteModalItem, setPaletteModalItem] = useState<FeedMediaItem | null>(null);
  // Favorites live on the server (.vault/favorites.json), shared with the Media Wall.
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set<string>());

  useEffect(() => {
    if (!rootPath) return;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetchProjectFavorites(rootPath, { signal: controller.signal });
        let list = res.favorites || [];
        // One-time migration of the legacy localStorage favorites.
        try {
          const legacyRaw = localStorage.getItem("rv_clip_feed_favorites");
          if (legacyRaw) {
            const parsed = JSON.parse(legacyRaw) as string[];
            if (list.length === 0 && Array.isArray(parsed) && parsed.length > 0) {
              const legacyPaths = parsed.map((p) => p.replace(/^media-|^clip-/, "")).filter(Boolean);
              if (legacyPaths.length > 0) {
                await setProjectFavorites(rootPath, legacyPaths);
                list = legacyPaths;
              }
            }
            localStorage.removeItem("rv_clip_feed_favorites");
          }
        } catch {}
        if (!controller.signal.aborted) setFavorites(new Set(list));
      } catch {
        // Offline/aborted: keep the empty set; toggles still try the server.
      }
    })();
    return () => controller.abort();
  }, [rootPath]);

  const handleToggleFavorite = useCallback(
    (id: string) => {
      if (!rootPath || !id) return;
      let isNowFav = false;
      setFavorites((prev) => {
        const next = new Set(prev);
        isNowFav = !next.has(id);
        if (isNowFav) next.add(id);
        else next.delete(id);
        return next;
      });
      toggleProjectFavorite(rootPath, id, isNowFav).catch(() => {
        // Revert the optimistic update when the server rejects it.
        setFavorites((prev) => {
          const reverted = new Set(prev);
          if (isNowFav) reverted.delete(id);
          else reverted.add(id);
          return reverted;
        });
        showToast({ type: "error", title: "Favorite not saved", message: "Could not update favorites on the server." });
      });
    },
    [rootPath, showToast]
  );

  // ─── Load Data ─────────────────────────────────────────────────────────────
  // force=true makes the server rescan the disk; only the Refresh button and
  // imports need that. After our own changes the server cache is already up to
  // date, so mutations patch local state instead (see below).
  const loadData = useCallback(async (force = false, quiet = false) => {
    try {
      if (force || quiet) setIsRefreshing(true);
      else setIsLoading(true);

      const [foldersRes, mediaRes] = await Promise.all([
        getMediaFolders(rootPath),
        scanMedia(rootPath, { force }),
      ]);

      setFolders(foldersRes.folders || []);
      setMediaItems((mediaRes.items || []).map((item) => toOrganizerItem(item, rootPath)));
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load media",
        message: err instanceof Error ? err.message : "An error occurred while loading files.",
      });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [rootPath, showToast]);

  /** Re-read the server cache without a disk rescan and without the loading state. */
  const reloadQuiet = useCallback(() => loadData(false, true), [loadData]);

  const refreshFolders = useCallback(async () => {
    try {
      const res = await getMediaFolders(rootPath);
      setFolders(res.folders || []);
    } catch {
      // Folder tree stays as it was; the next reload fixes it.
    }
  }, [rootPath]);

  /** Apply server-reported moves to local items and selection. */
  const applyMoved = useCallback((moved: BatchMoveMediaItemResult[] | undefined) => {
    if (!moved || moved.length === 0) return;
    const byOld = new Map(moved.map((m) => [m.oldPath, m]));
    setMediaItems((prev) =>
      prev.map((item) => {
        const m = byOld.get(item.relativePath);
        if (!m) return item;
        return toOrganizerItem({ ...item, relativePath: m.newPath, tags: m.tags ?? item.tags }, rootPath);
      })
    );
  }, [rootPath]);

  const applyDeleted = useCallback((paths: string[]) => {
    if (paths.length === 0) return;
    const gone = new Set(paths);
    setMediaItems((prev) => prev.filter((item) => !gone.has(item.relativePath)));
    setSelectedIds((prev) => {
      if (![...prev].some((id) => gone.has(id))) return prev;
      const next = new Set(prev);
      gone.forEach((id) => next.delete(id));
      return next;
    });
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Handle view mode change
  const handleChangeViewMode = (mode: MediaViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem("rv_organizer_view_mode", mode);
    } catch {}
  };

  const visibleMediaItems = mediaItems;

  // ─── Dynamic Folder Tree Counts ─────────────────────────────────────────────
  // O(n) approach: build a Map of folderPath → count in one pass over items,
  // crediting all ancestor paths so parent folder counts include subfolder items.
  const folderCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of visibleMediaItems) {
      const folder = item.folderCategory.toLowerCase();
      if (!folder) continue;
      // Walk every prefix segment so parent counts include child items
      const segments = folder.split("/");
      let prefix = "";
      for (const seg of segments) {
        prefix = prefix ? `${prefix}/${seg}` : seg;
        map.set(prefix, (map.get(prefix) ?? 0) + 1);
      }
    }
    return map;
  }, [visibleMediaItems]);

  const computedFolders = useMemo(() => {
    const computeCounts = (nodes: MediaFolderNode[]): MediaFolderNode[] =>
      nodes.map((node) => ({
        ...node,
        fileCount: folderCountMap.get(node.path.toLowerCase()) ?? 0,
        subfolders: node.subfolders ? computeCounts(node.subfolders) : [],
      }));
    return computeCounts(folders);
  }, [folders, folderCountMap]);

  // ─── Reveal a file requested via /organize?reveal=<relativePath> (e.g. from the canvas) ───
  useEffect(() => {
    if (!revealPath || isLoading) return;
    const item = mediaItems.find((i) => i.relativePath === revealPath);
    if (item) {
      setMediaTypeFilter("all");
      setActiveSmartBucket(item.folderCategory ? null : "all");
      setActiveFolderPath(item.folderCategory || null);
      setSearchQuery(item.filename);
      setSelectedIds(new Set([item.id]));
    }
    setRevealParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("reveal");
        return next;
      },
      { replace: true }
    );
  }, [revealPath, isLoading, mediaItems, setRevealParams]);

  // ─── Filtered Items Calculation ────────────────────────────────────────────
  const filteredItems = useMemo(() => {
    const q = debouncedSearchQuery.trim() ? debouncedSearchQuery.toLowerCase() : "";
    const normActiveFolder = activeFolderPath ? activeFolderPath.toLowerCase() : "";
    return visibleMediaItems.filter((item) => {
      // 1. Media type filter
      if (mediaTypeFilter !== "all") {
        if (mediaTypeFilter === "images" && item.type !== "image") return false;
        if (mediaTypeFilter === "videos" && item.type !== "video") return false;
        if (mediaTypeFilter === "gifs" && item.type !== "gif") return false;
      }

      // 2. Folder / Smart Bucket filter
      if (activeSmartBucket === "uncategorized") {
        if (item.folderCategory !== "") return false;
      } else if (activeSmartBucket === null && activeFolderPath) {
        const normItemFolder = item.folderCategory.toLowerCase();
        if (normItemFolder !== normActiveFolder && !normItemFolder.startsWith(normActiveFolder + "/")) {
          return false;
        }
      }

      // 3. Search query (filename is part of relativePath, so searchText covers it)
      if (q && !item.searchText.includes(q)) return false;

      return true;
    }).sort((a, b) => {
      if (sortBy === "name-asc") return nameCollator.compare(a.filename, b.filename);
      if (sortBy === "name-desc") return nameCollator.compare(b.filename, a.filename);
      if (sortBy === "size-desc") return b.sizeBytes - a.sizeBytes;
      if (sortBy === "size-asc") return a.sizeBytes - b.sizeBytes;
      return 0;
    });
  }, [visibleMediaItems, mediaTypeFilter, activeSmartBucket, activeFolderPath, debouncedSearchQuery, sortBy]);

  // ─── Virtualization Setup ──────────────────────────────────────────────────
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Responsive column count for grid view via ResizeObserver
  const CARD_MIN_WIDTH = 180; // matches ~grid-cols-2 → grid-cols-7 breakpoints
  const [columnCount, setColumnCount] = useState(4);

  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        setColumnCount(Math.max(2, Math.floor(w / CARD_MIN_WIDTH)));
      }
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // Grid virtualizer: each virtual row = columnCount items (square media-only cards)
  const gridRowCount = Math.ceil(filteredItems.length / columnCount);
  const gridVirtualizer = useVirtualizer({
    count: gridRowCount,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => {
      const containerWidth = scrollContainerRef.current?.clientWidth || 1000;
      const colWidth = (containerWidth - (columnCount - 1) * 12 - 32) / columnCount;
      return Math.max(120, colWidth + 12);
    },
    overscan: 4,
  });

  // Row height depends on column count; drop cached sizes when it changes.
  useEffect(() => {
    gridVirtualizer.measure();
  }, [columnCount, gridVirtualizer]);

  // Table virtualizer: each virtual row = 1 item
  const TABLE_ROW_HEIGHT = 52;
  const tableVirtualizer = useVirtualizer({
    count: filteredItems.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => TABLE_ROW_HEIGHT,
    overscan: 8,
  });

  // Reset scroll position when filters change
  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [activeFolderPath, activeSmartBucket, mediaTypeFilter, debouncedSearchQuery, sortBy]);

  // Total uncategorized count
  const uncategorizedCount = useMemo(() => {
    return visibleMediaItems.filter(
      (i) =>
        i.folderCategory === "images" ||
        i.folderCategory === "videos" ||
        i.folderCategory === "gifs" ||
        i.folderCategory === ""
    ).length;
  }, [visibleMediaItems]);

  const itemById = useMemo(() => new Map(visibleMediaItems.map((i) => [i.id, i])), [visibleMediaItems]);

  // Selected items array (O(selected), not O(library), per selection change)
  const selectedItems = useMemo(() => {
    const out: OrganizerMediaItem[] = [];
    selectedIds.forEach((id) => {
      const item = itemById.get(id);
      if (item) out.push(item);
    });
    return out;
  }, [itemById, selectedIds]);

  const selectedPaths = useMemo(() => {
    return selectedItems.map((i) => i.relativePath);
  }, [selectedItems]);

  // Keep selection accessible to drag handler without passing as prop to every card
  const selectedPathsRef = useRef<string[]>([]);
  selectedPathsRef.current = selectedPaths;
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;

  // Position of each item in the current view, read through refs so the card
  // callbacks below keep a stable identity.
  const filteredIndexById = useMemo(() => {
    const map = new Map<string, number>();
    filteredItems.forEach((item, idx) => map.set(item.id, idx));
    return map;
  }, [filteredItems]);
  const filteredItemsRef = useRef(filteredItems);
  filteredItemsRef.current = filteredItems;
  const filteredIndexByIdRef = useRef(filteredIndexById);
  filteredIndexByIdRef.current = filteredIndexById;

  // ─── Selection Handlers ────────────────────────────────────────────────────
  const handleToggleSelect = useCallback((item: OrganizerMediaItem, e: React.MouseEvent) => {
    const itemIndex = filteredIndexByIdRef.current.get(item.id) ?? -1;
    const lastSelectedIdx = lastSelectedIdxRef.current;

    if (e.shiftKey && lastSelectedIdx !== null && itemIndex !== -1) {
      // Range selection
      const start = Math.min(lastSelectedIdx, itemIndex);
      const end = Math.max(lastSelectedIdx, itemIndex);
      const rangeIds = filteredItemsRef.current.slice(start, end + 1).map((i) => i.id);

      setSelectedIds((prev) => {
        const next = new Set(prev);
        rangeIds.forEach((id) => next.add(id));
        return next;
      });
    } else {
      // Toggle single item
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(item.id)) next.delete(item.id);
        else next.add(item.id);
        return next;
      });
      lastSelectedIdxRef.current = itemIndex;
    }
  }, []);

  const handleSelectAll = useCallback(() => {
    setSelectedIds(new Set(filteredItems.map((i) => i.id)));
  }, [filteredItems]);

  const handleDeselectAll = useCallback(() => {
    setSelectedIds(new Set());
    lastSelectedIdxRef.current = null;
  }, []);

  // Global Escape key listener to clear active selection or close menus
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showImportDropdown || showOverflowMenu) {
          setShowImportDropdown(false);
          setShowOverflowMenu(false);
          return;
        }
        if (
          selectedIds.size > 0 &&
          !showMoveModal &&
          !showMoveToProjectModal &&
          !showDeleteFolderDialog &&
          !showCreateFolderModal &&
          !showRenameModal
        ) {
          e.preventDefault();
          handleDeselectAll();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    showImportDropdown,
    showOverflowMenu,
    selectedIds.size,
    showMoveModal,
    showMoveToProjectModal,
    showDeleteFolderDialog,
    showCreateFolderModal,
    showRenameModal,
    handleDeselectAll,
  ]);

  // ─── Folder Navigation Handlers ────────────────────────────────────────────
  const handleSelectFolder = useCallback((path: string) => {
    setActiveFolderPath(path);
    setActiveSmartBucket(null);
    setSelectedIds(new Set());
  }, []);

  const handleSelectSmartBucket = useCallback((bucket: SmartBucketFilter) => {
    setActiveSmartBucket(bucket);
    setActiveFolderPath(null);
    setSelectedIds(new Set());
  }, []);

  // ─── Action Handlers ───────────────────────────────────────────────────────
  const handleMoveBatch = () => {
    if (selectedItems.length === 0) return;
    setItemsToMove(selectedItems);
    setShowMoveModal(true);
  };

  const handleMoveSingle = useCallback((item: OrganizerMediaItem) => {
    setItemsToMove([item]);
    setShowMoveModal(true);
  }, []);

  const handleMoveToProjectBatch = () => {
    if (selectedItems.length === 0) return;
    setItemsToMoveToProject(selectedItems);
    setShowMoveToProjectModal(true);
  };

  const handleMoveToProjectSingle = useCallback((item: OrganizerMediaItem) => {
    setItemsToMoveToProject([item]);
    setShowMoveToProjectModal(true);
  }, []);

  // Stable callback for sending a single item to Blender (avoids inline arrow per card)
  const handleSendToBlender = useCallback((item: OrganizerMediaItem) => {
    sendToBlenderWorkspace({
      rootPath,
      mediaPath: item.relativePath,
      title: item.title,
      mediaType: item.type,
    });
  }, [sendToBlenderWorkspace, rootPath]);

  // Stable callback for drag-start — reads selectedPaths from ref, no prop drilling
  const handleItemDragStart = useCallback((item: OrganizerMediaItem, e: React.DragEvent) => {
    const currentSelected = selectedPathsRef.current;
    const isItemSelected = selectedIdsRef.current.has(item.id);
    const pathsToMove = isItemSelected && currentSelected.length > 0 ? currentSelected : [item.relativePath];
    const payload = JSON.stringify({ mediaPaths: pathsToMove });
    e.dataTransfer.setData("application/json", payload);
    e.dataTransfer.setData("application/x-refvault-item", "true");
    e.dataTransfer.setData("application/x-refvault-media", payload);
    e.dataTransfer.effectAllowed = "move";
  }, []);

  // ─── Lightbox Navigation Handlers ──────────────────────────────────────────
  const previewItem = useMemo<FeedMediaItem | null>(() => {
    if (previewIndex === null || previewIndex < 0 || previewIndex >= filteredItems.length) {
      return null;
    }
    const item = filteredItems[previewIndex];
    if (!item) return null;
    return {
      id: item.id,
      title: item.title,
      mediaType: item.type === "video" ? "video" : item.type === "gif" ? "gif" : "image",
      mediaPath: item.relativePath,
      mediaUrl: item.mediaUrl,
      thumbnailUrl: item.thumbnailUrl,
      aspectRatio: item.aspectRatio || (item.width && item.height ? item.width / item.height : 1),
      sizeSpan: "small",
      tags: item.tags || [],
    };
  }, [previewIndex, filteredItems]);

  const handlePreviewItem = useCallback((item: OrganizerMediaItem) => {
    setPreviewIndex(filteredIndexByIdRef.current.get(item.id) ?? 0);
  }, []);

  const handlePrevPreviewItem = useCallback(() => {
    if (filteredItems.length === 0) return;
    setPreviewIndex((prev) => {
      if (prev === null || prev <= 0) return filteredItems.length - 1;
      return prev - 1;
    });
  }, [filteredItems.length]);

  const handleNextPreviewItem = useCallback(() => {
    if (filteredItems.length === 0) return;
    setPreviewIndex((prev) => {
      if (prev === null || prev >= filteredItems.length - 1) return 0;
      return prev + 1;
    });
  }, [filteredItems.length]);

  const handleLightboxDelete = useCallback(async (item: FeedMediaItem) => {
    if (!confirm(`Delete "${item.title}"?`)) return;
    try {
      await deleteMedia({ rootPath, mediaRelativePath: item.mediaPath });
      showToast({
        type: "success",
        title: "File Deleted",
        message: `Deleted "${item.title}".`,
      });
      applyDeleted([item.mediaPath]);
    } catch (err) {
      showToast({
        type: "error",
        title: "Delete Failed",
        message: err instanceof Error ? err.message : "Failed to delete file.",
      });
    }
  }, [rootPath, showToast, applyDeleted]);

  const handleCopyPath = useCallback((path: string) => {
    navigator.clipboard.writeText(path);
    showToast({
      type: "info",
      title: "Path Copied",
      message: path,
    });
  }, [showToast]);

  const handleSelectTagFromLightbox = useCallback((tag: string) => {
    setSearchQuery(tag);
    setPreviewIndex(null);
  }, []);

  const handleConfirmMoveToProject = async (targetProjectPath: string, targetFolder?: string) => {
    const pathsToMove = itemsToMoveToProject.map((i) => i.relativePath);
    if (pathsToMove.length === 0) return;

    try {
      const res = await moveMediaToProject({
        sourceRootPath: rootPath,
        targetProjectPath,
        mediaRelativePaths: pathsToMove,
        targetFolder,
      });

      showToast({
        type: "success",
        title: "Media Moved to Project",
        message: `Successfully transferred ${res.movedCount} item${res.movedCount === 1 ? "" : "s"} to destination project.`,
      });

      setSelectedIds(new Set());
      await reloadQuiet();
      window.dispatchEvent(new CustomEvent("rv-media-moved"));
    } catch (err) {
      showToast({
        type: "error",
        title: "Project Move Failed",
        message: err instanceof Error ? err.message : "Failed to move media to project.",
      });
    }
  };

  const handleConfirmMove = async (targetCategory: string) => {
    const pathsToMove = itemsToMove.map((i) => i.relativePath);
    if (pathsToMove.length === 0) return;

    try {
      const res = await batchMoveMedia({
        rootPath,
        mediaRelativePaths: pathsToMove,
        targetCategory,
      });

      showToast({
        type: "success",
        title: "Media Moved",
        message: `Successfully moved ${res.movedCount} file${res.movedCount === 1 ? "" : "s"}.`,
      });

      setSelectedIds(new Set());
      applyMoved(res.movedItems);
      void refreshFolders();
      if (targetCategory) {
        setActiveFolderPath(targetCategory.replace(/^refvault_media\/?/i, ""));
        setActiveSmartBucket(null);
      }
    } catch (err) {
      showToast({
        type: "error",
        title: "Move Failed",
        message: err instanceof Error ? err.message : "Failed to move selected items.",
      });
    }
  };

  const handleDropMediaToFolder = useCallback(async (targetFolderPath: string, paths: string[]) => {
    try {
      const res = await batchMoveMedia({
        rootPath,
        mediaRelativePaths: paths,
        targetCategory: targetFolderPath,
      });

      showToast({
        type: "success",
        title: "Files Moved",
        message: `Moved ${res.movedCount} file${res.movedCount === 1 ? "" : "s"} to "${targetFolderPath}".`,
      });

      setSelectedIds(new Set());
      applyMoved(res.movedItems);
      window.dispatchEvent(new CustomEvent("rv-media-moved"));
    } catch (err) {
      showToast({
        type: "error",
        title: "Drop Move Failed",
        message: err instanceof Error ? err.message : "Failed to move dropped files.",
      });
    }
  }, [rootPath, showToast, applyMoved]);

  const handleDeleteBatch = async () => {
    if (selectedPaths.length === 0) return;
    if (!confirm(`Are you sure you want to permanently delete ${selectedPaths.length} selected files?`)) {
      return;
    }

    try {
      const res = await batchDeleteMedia({
        rootPath,
        mediaRelativePaths: selectedPaths,
      });

      showToast({
        type: "success",
        title: "Files Deleted",
        message: `Deleted ${res.deletedCount} file${res.deletedCount === 1 ? "" : "s"}.`,
      });

      setSelectedIds(new Set());
      if (res.deletedCount === selectedPaths.length) {
        applyDeleted(selectedPaths);
      } else {
        // Some files were kept (e.g. locked): re-read the cache to see which.
        await reloadQuiet();
      }
    } catch (err) {
      showToast({
        type: "error",
        title: "Delete Failed",
        message: err instanceof Error ? err.message : "Failed to delete files.",
      });
    }
  };

  const handleDeleteSingle = useCallback(async (item: OrganizerMediaItem) => {
    if (!confirm(`Delete "${item.filename}"?`)) return;
    try {
      await deleteMedia({ rootPath, mediaRelativePath: item.relativePath });
      showToast({
        type: "success",
        title: "File Deleted",
        message: `Deleted "${item.filename}".`,
      });
      applyDeleted([item.relativePath]);
    } catch (err) {
      showToast({
        type: "error",
        title: "Delete Failed",
        message: err instanceof Error ? err.message : "Failed to delete file.",
      });
    }
  }, [rootPath, showToast, applyDeleted]);

  // ─── Folder CRUD Handlers ──────────────────────────────────────────────────
  const handleOpenCreateFolder = useCallback((parentPath = "") => {
    setCreateFolderParent({ path: parentPath });
    setNewFolderNameInput("");
    setShowCreateFolderModal(true);
  }, []);

  const handleConfirmCreateFolder = async () => {
    if (!newFolderNameInput.trim() || !createFolderParent) return;
    try {
      const res = await createMediaFolder({
        rootPath,
        parentFolder: createFolderParent.path,
        folderName: newFolderNameInput.trim(),
      });

      showToast({
        type: "success",
        title: "Folder Created",
        message: `Created folder "${res.folderPath}".`,
      });

      setShowCreateFolderModal(false);
      await refreshFolders();
      setActiveFolderPath(res.folderPath);
      setActiveSmartBucket(null);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to Create Folder",
        message: err instanceof Error ? err.message : "Folder creation failed.",
      });
    }
  };

  const handleOpenRenameFolder = useCallback((folderPath: string, currentName: string) => {
    setFolderToRename({ path: folderPath, currentName });
    setRenameInput(currentName);
    setShowRenameModal(true);
  }, []);

  const handleConfirmRenameFolder = async () => {
    if (!folderToRename || !renameInput.trim()) return;
    try {
      const res = await renameMediaFolder({
        rootPath,
        folderPath: folderToRename.path,
        newFolderName: renameInput.trim(),
      });

      showToast({
        type: "success",
        title: "Folder Renamed",
        message: `Renamed to "${res.newFolderPath}".`,
      });

      setShowRenameModal(false);
      if (activeFolderPath === folderToRename.path) {
        setActiveFolderPath(res.newFolderPath);
      }
      await reloadQuiet();
      window.dispatchEvent(new CustomEvent("rv-media-moved"));
    } catch (err) {
      showToast({
        type: "error",
        title: "Rename Failed",
        message: err instanceof Error ? err.message : "Failed to rename folder.",
      });
    }
  };

  const handleOpenDeleteFolder = useCallback((folder: MediaFolderNode) => {
    setFolderToDelete(folder);
    setShowDeleteFolderDialog(true);
  }, []);

  const handleConfirmDeleteFolder = async (folderPath: string, mode: "delete_all" | "move_to_parent") => {
    try {
      const res = await deleteMediaFolder({
        rootPath,
        folderPath,
        mode,
      });

      showToast({
        type: "success",
        title: "Folder Deleted",
        message:
          mode === "move_to_parent"
            ? `Moved ${res.movedFilesCount} files to parent and removed folder.`
            : `Deleted folder and ${res.deletedFilesCount} enclosed files.`,
      });

      if (activeFolderPath === folderPath) {
        setActiveFolderPath(null);
        setActiveSmartBucket("all");
      }
      await reloadQuiet();
      window.dispatchEvent(new CustomEvent("rv-media-moved"));
    } catch (err) {
      showToast({
        type: "error",
        title: "Delete Folder Failed",
        message: err instanceof Error ? err.message : "Failed to delete folder.",
      });
    }
  };

  const handleMoveFolderToFolder = useCallback(async (sourceFolderPath: string, targetFolderPath: string) => {
    try {
      const res = await moveMediaFolder({
        rootPath,
        sourceFolderPath,
        targetFolderPath,
      });

      const folderName = sourceFolderPath.split("/").pop() || "folder";
      const targetName = targetFolderPath.split("/").pop() || "target";

      showToast({
        type: "success",
        title: "Folder Moved",
        message: `Moved "${folderName}" into "${targetName}" (${res.movedFilesCount} items).`,
      });

      // Update activeFolderPath if the moved folder (or ancestor) was active
      setActiveFolderPath((current) => {
        if (!current) return current;
        if (current.toLowerCase() === sourceFolderPath.toLowerCase()) return res.newFolderPath;
        if (current.toLowerCase().startsWith(sourceFolderPath.toLowerCase() + "/")) {
          return res.newFolderPath + current.substring(sourceFolderPath.length);
        }
        return current;
      });

      await reloadQuiet();
      window.dispatchEvent(new CustomEvent("rv-media-moved"));
    } catch (err) {
      showToast({
        type: "error",
        title: "Move Folder Failed",
        message: err instanceof Error ? err.message : "Failed to move folder.",
      });
    }
  }, [rootPath, showToast, reloadQuiet]);

  const handleCleanOrphans = async () => {
    try {
      const res = await cleanOrphanMedia({ rootPath });
      showToast({
        type: "success",
        title: "Clean Up Complete",
        message: `Removed ${res.prunedFoldersCount} empty folder${res.prunedFoldersCount === 1 ? "" : "s"} and refreshed metadata.`,
      });
      await loadData(true);
    } catch (err) {
      showToast({
        type: "error",
        title: "Cleanup Failed",
        message: err instanceof Error ? err.message : "Failed to clean up folders.",
      });
    }
  };

  const handleSaveFolderMeta = async (meta: FolderMetadata) => {
    if (!activeFolderPath) return;
    try {
      const res = await updateFolderMeta({
        rootPath,
        folderPath: activeFolderPath,
        description: meta.description,
        sources: meta.sources,
        attributes: meta.attributes,
        enabledGroups: meta.enabledGroups,
      });

      setActiveFolderMeta(res.metadata);

      // Optimistically update folder in folder tree
      const updateNodeMeta = (nodes: MediaFolderNode[]): MediaFolderNode[] =>
        nodes.map((node) => {
          if (node.path.toLowerCase() === activeFolderPath.toLowerCase()) {
            const hasAttrs = meta.attributes && Object.keys(meta.attributes).length > 0;
            const hasGroups = meta.enabledGroups && meta.enabledGroups.length > 0;
            return {
              ...node,
              hasMetadata: !!meta.description.trim() || meta.sources.length > 0 || !!hasAttrs || !!hasGroups,
              description: meta.description,
              sourcesCount: meta.sources.length,
              attributes: meta.attributes,
              enabledGroups: meta.enabledGroups,
            };
          }
          return {
            ...node,
            subfolders: node.subfolders ? updateNodeMeta(node.subfolders) : [],
          };
        });

      setFolders((prev) => updateNodeMeta(prev));

      showToast({
        type: "success",
        title: "Folder Details Saved",
        message: "Folder attributes, description, and source links updated successfully.",
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to Save Details",
        message: err instanceof Error ? err.message : "Could not save folder details.",
      });
      throw err;
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-6rem)] w-full overflow-hidden text-[var(--text-primary)] font-sans">
      {/* ── Top Header Toolbar ──────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)] shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <FolderTreeIcon className="h-5 w-5 text-[var(--accent)]" />
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">Media Organizer</h1>
          </div>

          {/* Media Type Tabs */}
          <div className="flex items-center bg-[var(--tab-bg)] p-1 rounded-xl border border-[var(--border-default)] text-xs font-mono">
            {(["all", "images", "videos", "gifs"] as MediaTypeFilter[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setMediaTypeFilter(t);
                  setSelectedIds(new Set());
                }}
                className={`px-2.5 py-1 rounded-lg capitalize transition-all cursor-pointer ${
                  mediaTypeFilter === t
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
                    : "text-[var(--tab-inactive-text)] hover:text-[var(--tab-inactive-hover-text)] hover:bg-[var(--surface-3)]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Global Toolbar Actions */}
        <div className="flex items-center gap-2">
          {/* Import Dropdown Button */}
          <div className="relative">
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setShowImportDropdown((prev) => !prev);
                setShowOverflowMenu(false);
              }}
              className="flex items-center gap-1.5 text-xs font-bold"
              aria-expanded={showImportDropdown}
              aria-haspopup="true"
            >
              <Upload size={14} />
              <span>Import</span>
              <ChevronDown
                size={12}
                className={`transition-transform duration-150 ${showImportDropdown ? "rotate-180" : ""}`}
              />
            </Button>

            <AnimatePresence>
              {showImportDropdown && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowImportDropdown(false)}
                  />
                  <motion.div
                    variants={menuDropdownVariants}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    className="absolute right-0 top-full mt-1.5 w-48 rounded-xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xl p-1 z-50 font-sans text-xs space-y-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowImportDropdown(false);
                        setMediaImportModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
                    >
                      <Upload size={13} className="text-[var(--accent)] shrink-0" />
                      <span>Import Media</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowImportDropdown(false);
                        setPinterestModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
                    >
                      <span className="w-3.5 text-center font-extrabold text-[#E60023] text-xs shrink-0">P</span>
                      <span>Import Pinterest</span>
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>

          {/* New Folder Button */}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => handleOpenCreateFolder("")}
            className="flex items-center gap-1.5 text-xs bg-[var(--surface-2)] hover:bg-[var(--surface-3)]"
          >
            <FolderPlus size={14} className="text-[var(--text-secondary)]" />
            <span>New Folder</span>
          </Button>

          {/* More Actions Overflow Menu ("⋯") */}
          <div className="relative">
            <button
              type="button"
              title="More actions"
              onClick={() => {
                setShowOverflowMenu((prev) => !prev);
                setShowImportDropdown(false);
              }}
              className="p-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer flex items-center justify-center"
              aria-expanded={showOverflowMenu}
              aria-haspopup="true"
            >
              {isRefreshing ? (
                <RefreshCw size={13} className="animate-spin text-[var(--accent)]" />
              ) : (
                <MoreHorizontal size={13} />
              )}
            </button>

            <AnimatePresence>
              {showOverflowMenu && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowOverflowMenu(false)}
                  />
                  <motion.div
                    variants={menuDropdownVariants}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    className="absolute right-0 top-full mt-1.5 w-44 rounded-xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xl p-1 z-50 font-sans text-xs space-y-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowOverflowMenu(false);
                        loadData(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
                    >
                      <RefreshCw size={13} className={`text-[var(--text-secondary)] shrink-0 ${isRefreshing ? "animate-spin text-[var(--accent)]" : ""}`} />
                      <span>Refresh</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowOverflowMenu(false);
                        handleCleanOrphans();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
                    >
                      <Brush size={13} className="text-[var(--text-secondary)] shrink-0" />
                      <span>Clean Folders</span>
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* ── Main Dual-Pane Workspace ────────────────────────────────────────── */}
      <div className="flex flex-1 min-h-0 pt-3 gap-4 overflow-hidden">
        {/* Left Pane: Folder Tree Sidebar */}
        <div className="w-64 xl:w-72 flex flex-col shrink-0 border-r border-[var(--border-subtle)] pr-3 overflow-hidden">
          <FolderTree
            folders={computedFolders}
            activePath={activeFolderPath}
            activeSmartBucket={activeSmartBucket}
            mediaTypeFilter={mediaTypeFilter}
            uncategorizedCount={uncategorizedCount}
            totalFileCount={mediaItems.length}
            onSelectFolder={handleSelectFolder}
            onSelectSmartBucket={handleSelectSmartBucket}
            onCreateSubfolder={handleOpenCreateFolder}
            onRenameFolder={handleOpenRenameFolder}
            onDeleteFolder={handleOpenDeleteFolder}
            onDropMediaToFolder={handleDropMediaToFolder}
            onMoveFolderToFolder={handleMoveFolderToFolder}
          />
        </div>

        {/* Right Pane: Media File Grid / Table */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Sub-header Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 shrink-0">
            {/* Active scope title */}
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold text-sm truncate flex items-center gap-1.5 text-[var(--text-primary)]">
                <Folder size={15} className="text-[var(--accent)] shrink-0" />
                {activeSmartBucket === "all"
                  ? "All Media Files"
                  : activeSmartBucket === "uncategorized"
                  ? "Uncategorized Media"
                  : activeFolderPath || "Root Media"}
              </span>
              <span className="font-mono text-xs text-[var(--text-tertiary)] bg-[var(--surface-2)] px-2 py-0.5 rounded-full border border-[var(--border-subtle)]">
                {filteredItems.length} {filteredItems.length === 1 ? "item" : "items"}
              </span>
            </div>

            {/* Search, Sort, View Toggle */}
            <div className="flex items-center gap-2">
              <div className="relative w-48 xl:w-60">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search in view…"
                  className="pl-8 py-1 text-xs h-8"
                />
              </div>

              {/* Sort Selector */}
              <div className="relative flex items-center">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="appearance-none h-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] pl-2.5 pr-7 py-1 text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none cursor-pointer hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)] transition"
                >
                  <option value="name-asc" className="bg-[var(--surface-1)] text-[var(--text-primary)]">Name (A → Z)</option>
                  <option value="name-desc" className="bg-[var(--surface-1)] text-[var(--text-primary)]">Name (Z → A)</option>
                  <option value="size-desc" className="bg-[var(--surface-1)] text-[var(--text-primary)]">Size (Large → Small)</option>
                  <option value="size-asc" className="bg-[var(--surface-1)] text-[var(--text-primary)]">Size (Small → Large)</option>
                </select>
                <ChevronDown size={12} className="absolute right-2 text-[var(--text-tertiary)] pointer-events-none" aria-hidden="true" />
              </div>

              {/* View mode toggle */}
              <div className="flex items-center bg-[var(--surface-2)] p-0.5 rounded-xl border border-[var(--border-subtle)]">
                <button
                  type="button"
                  title="Grid view"
                  onClick={() => handleChangeViewMode("grid")}
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === "grid"
                      ? "bg-[var(--accent)] text-[var(--accent-text)] shadow-xs font-semibold"
                      : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
                  }`}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  title="Table view"
                  onClick={() => handleChangeViewMode("table")}
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === "table"
                      ? "bg-[var(--accent)] text-[var(--accent-text)] shadow-xs font-semibold"
                      : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
                  }`}
                >
                  <List size={14} />
                </button>
              </div>
            </div>
          </div>

          {/* Folder Info & Description Banner */}
          {activeSmartBucket === null && activeFolderPath && (
            <FolderInfoBanner
              folderPath={activeFolderPath}
              folderName={activeFolderPath.split("/").pop() || activeFolderPath}
              metadata={activeFolderMeta}
              libraryConfig={libraryConfig}
              onEdit={() => setIsFolderMetaModalOpen(true)}
            />
          )}

          {/* Media Items Scroll Area */}
          <div ref={scrollContainerRef} className="flex-1 min-h-0 overflow-y-auto pr-1">
            {isLoading ? (
              <div
                className="grid gap-3 p-1"
                style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
              >
                {Array.from({ length: columnCount * 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="rv-skeleton-card rounded-xl aspect-square"
                    style={{ animationDelay: `${i * 80}ms` }}
                  />
                ))}
              </div>
            ) : filteredItems.length === 0 ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
              >
                <EmptyState
                  title="No media in this folder"
                  description={
                    activeSmartBucket === "uncategorized"
                      ? "Great job! All loose media files are organized into subfolders."
                      : searchQuery
                      ? "No files match your search query."
                      : "Drag media items from another folder or upload files here."
                  }
                  action={
                    searchQuery ? (
                      <Button size="sm" variant="secondary" onClick={() => setSearchQuery("")}>
                        Clear Search
                      </Button>
                    ) : undefined
                  }
                />
              </motion.div>
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                {viewMode === "grid" ? (
                  <motion.div
                    key="grid"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    style={{
                      height: `${gridVirtualizer.getTotalSize()}px`,
                      width: "100%",
                      position: "relative",
                    }}
                  >
                    {gridVirtualizer.getVirtualItems().map((virtualRow) => {
                      const startIdx = virtualRow.index * columnCount;
                      const rowItems = filteredItems.slice(startIdx, startIdx + columnCount);

                      return (
                        <div
                          key={virtualRow.key}
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            width: "100%",
                            height: `${virtualRow.size}px`,
                            transform: `translateY(${virtualRow.start}px)`,
                          }}
                        >
                          <div
                            className="grid gap-3"
                            style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
                          >
                            {rowItems.map((item, colIdx) => (
                              <MediaCard
                                key={item.id}
                                item={item}
                                isSelected={selectedIds.has(item.id)}
                                staggerIndex={virtualRow.index * columnCount + colIdx}
                                isPriority={virtualRow.index === 0}
                                onToggleSelect={handleToggleSelect}
                                onClickItem={handlePreviewItem}
                                onMoveSingle={handleMoveSingle}
                                onMoveToProjectSingle={handleMoveToProjectSingle}
                                onDeleteSingle={handleDeleteSingle}
                                onSendToBlender={handleSendToBlender}
                                onDragStart={handleItemDragStart}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                    {filteredItems.length > 0 && (
                      <div
                        className="text-center font-mono text-[10px] text-[var(--text-tertiary)]"
                        style={{
                          position: "absolute",
                          bottom: 0,
                          left: 0,
                          right: 0,
                          paddingTop: "1.5rem",
                          paddingBottom: "6rem",
                        }}
                      >
                        {filteredItems.length} {filteredItems.length === 1 ? "item" : "items"}
                      </div>
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key="table"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    style={{
                      height: `${tableVirtualizer.getTotalSize()}px`,
                      width: "100%",
                      position: "relative",
                    }}
                  >
                    {tableVirtualizer.getVirtualItems().map((virtualRow) => {
                      const item = filteredItems[virtualRow.index];
                      if (!item) return null;

                      return (
                        <div
                          key={virtualRow.key}
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            width: "100%",
                            height: `${virtualRow.size}px`,
                            transform: `translateY(${virtualRow.start}px)`,
                            paddingBottom: "6px",
                          }}
                        >
                          <MediaRow
                            item={item}
                            isSelected={selectedIds.has(item.id)}
                            staggerIndex={virtualRow.index}
                            isPriority={virtualRow.index < 8}
                            onToggleSelect={handleToggleSelect}
                            onClickItem={handlePreviewItem}
                            onMoveSingle={handleMoveSingle}
                            onMoveToProjectSingle={handleMoveToProjectSingle}
                            onDeleteSingle={handleDeleteSingle}
                            onSendToBlender={handleSendToBlender}
                            onDragStart={handleItemDragStart}
                          />
                        </div>
                      );
                    })}
                    {filteredItems.length > 0 && (
                      <div
                        className="text-center font-mono text-[10px] text-[var(--text-tertiary)]"
                        style={{
                          position: "absolute",
                          bottom: 0,
                          left: 0,
                          right: 0,
                          paddingTop: "1.5rem",
                          paddingBottom: "6rem",
                        }}
                      >
                        {filteredItems.length} {filteredItems.length === 1 ? "item" : "items"}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            )}
          </div>
        </div>
      </div>

      {/* ── Floating Batch Action Bar ────────────────────────────────────────── */}
      <BatchActionBar
        selectedCount={selectedIds.size}
        totalCount={filteredItems.length}
        onMoveClick={handleMoveBatch}
        onMoveToProjectClick={handleMoveToProjectBatch}
        onDeleteClick={handleDeleteBatch}
        onSendToBlenderClick={() => {
          if (selectedItems.length === 0) return;
          sendMultipleToBlender(
            selectedItems.map((i) => ({
              rootPath,
              mediaPath: i.relativePath,
              title: i.title,
              mediaType: i.type,
            }))
          );
        }}
        onSelectAll={handleSelectAll}
        onDeselectAll={handleDeselectAll}
        isAllSelected={selectedIds.size === filteredItems.length && filteredItems.length > 0}
      />

      {/* ── Move To Folder Modal ─────────────────────────────────────────────── */}
      <MoveToFolderModal
        isOpen={showMoveModal}
        onClose={() => setShowMoveModal(false)}
        folders={folders}
        selectedCount={itemsToMove.length}
        onConfirmMove={handleConfirmMove}
      />

      {/* ── Move To Project Modal ────────────────────────────────────────────── */}
      <MoveToProjectModal
        isOpen={showMoveToProjectModal}
        onClose={() => setShowMoveToProjectModal(false)}
        currentRootPath={rootPath}
        selectedCount={itemsToMoveToProject.length}
        onConfirmMove={handleConfirmMoveToProject}
      />

      {/* ── Delete Folder Dialog ─────────────────────────────────────────────── */}
      <DeleteFolderDialog
        isOpen={showDeleteFolderDialog}
        onClose={() => setShowDeleteFolderDialog(false)}
        folder={folderToDelete}
        onConfirmDelete={handleConfirmDeleteFolder}
      />

      {/* ── Create Folder Modal ──────────────────────────────────────────────── */}
      <Dialog
        open={showCreateFolderModal}
        onClose={() => setShowCreateFolderModal(false)}
        title={createFolderParent?.path ? `New Subfolder in "${createFolderParent.path}"` : "Create New Media Folder"}
        maxWidth="440px"
      >
        <div className="flex flex-col space-y-3 py-2">
          <p className="text-xs text-[var(--text-secondary)]">Enter a name for the organizational category.</p>
          <Input
            value={newFolderNameInput}
            onChange={(e) => setNewFolderNameInput(e.target.value)}
            placeholder="e.g. anatomy_studies"
            autoFocus
            className="text-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter") handleConfirmCreateFolder();
            }}
          />
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setShowCreateFolderModal(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleConfirmCreateFolder}
              disabled={!newFolderNameInput.trim()}
            >
              Create Folder
            </Button>
          </div>
        </div>
      </Dialog>

      {/* ── Rename Folder Modal ──────────────────────────────────────────────── */}
      <Dialog
        open={showRenameModal}
        onClose={() => setShowRenameModal(false)}
        title={`Rename Folder "${folderToRename?.currentName}"`}
        maxWidth="440px"
      >
        <div className="flex flex-col space-y-3 py-2">
          <p className="text-xs text-[var(--text-secondary)]">Enter a new folder name.</p>
          <Input
            value={renameInput}
            onChange={(e) => setRenameInput(e.target.value)}
            placeholder="New folder name"
            autoFocus
            className="text-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter") handleConfirmRenameFolder();
            }}
          />
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setShowRenameModal(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleConfirmRenameFolder}
              disabled={!renameInput.trim() || renameInput.trim() === folderToRename?.currentName}
            >
              Rename
            </Button>
          </div>
        </div>
      </Dialog>

      {/* ── Lightbox Preview ─────────────────────────────────────────────────── */}
      {previewItem && previewIndex !== null && (
        <MediaLightbox
          item={previewItem}
          itemIndex={previewIndex}
          totalItems={filteredItems.length}
          isFavorite={favorites.has(previewItem.id)}
          playbackRate={playbackRate}
          rootPath={rootPath}
          onClose={() => setPreviewIndex(null)}
          onPrev={handlePrevPreviewItem}
          onNext={handleNextPreviewItem}
          onToggleFavorite={handleToggleFavorite}
          onCopyPath={handleCopyPath}
          onOpenPalette={(item) => setPaletteModalItem(item)}
          onDeleteRequest={handleLightboxDelete}
          onSelectTag={handleSelectTagFromLightbox}
          onSetPlaybackRate={setPlaybackRate}
        />
      )}

      {/* ── Palette Viewer Modal ────────────────────────────────────────────── */}
      {paletteModalItem && (
        <PaletteViewerModal
          imageSrc={
            paletteModalItem.mediaType === "image" || paletteModalItem.mediaType === "gif"
              ? paletteModalItem.mediaUrl
              : paletteModalItem.thumbnailUrl
          }
          imageTitle={paletteModalItem.title}
          onClose={() => setPaletteModalItem(null)}
          onDeleteMedia={() => handleLightboxDelete(paletteModalItem)}
        />
      )}

      {/* ── Pinterest Board Import Modal ────────────────────────────────────── */}
      <PinterestImportModal
        open={pinterestModalOpen}
        onClose={() => setPinterestModalOpen(false)}
        rootPath={rootPath}
        onSuccess={() => {
          loadData(true);
        }}
      />

      {/* ── Direct Media Asset Import Modal ─────────────────────────────────── */}
      {mediaImportModalOpen && (
        <Dialog
          open={mediaImportModalOpen}
          onClose={() => setMediaImportModalOpen(false)}
          title="Import Media to Vault"
          maxWidth="950px"
        >
          <Suspense fallback={<div className="p-8 text-center text-xs font-mono text-[var(--text-tertiary)]">Loading import modal...</div>}>
            <VideoImport
              rootPath={rootPath}
              libraryConfig={resolvedConfig}
              initialImportType="media"
              initialTargetFolder={activeSmartBucket === null && activeFolderPath ? activeFolderPath : ""}
              onImportSuccess={() => {
                setMediaImportModalOpen(false);
                loadData(true);
              }}
              onBack={() => setMediaImportModalOpen(false)}
            />
          </Suspense>
        </Dialog>
      )}

      {/* ── Folder Attributes, Notes & Sources Modal ──────────────────────── */}
      {activeFolderPath && (
        <FolderMetaModal
          isOpen={isFolderMetaModalOpen}
          onClose={() => setIsFolderMetaModalOpen(false)}
          folderPath={activeFolderPath}
          folderName={activeFolderPath.split("/").pop() || activeFolderPath}
          isLeaf={isCurrentFolderLeaf}
          libraryConfig={resolvedConfig}
          initialMetadata={activeFolderMeta}
          onSave={handleSaveFolderMeta}
        />
      )}
    </div>
  );
}
