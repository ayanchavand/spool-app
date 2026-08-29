import { useState, useEffect, useMemo, useCallback } from "react";
import {
  scanMedia,
  getMediaFolders,
  createMediaFolder,
  renameMediaFolder,
  deleteMediaFolder,
  batchMoveMedia,
  moveMediaToProject,
  batchDeleteMedia,
  cleanOrphanMedia,
  deleteMedia,
  ApiError,
} from "../../lib/api";
import {
  Folder,
  FolderPlus,
  FolderTree as FolderTreeIcon,
  Search,
  LayoutGrid,
  List,
  Sparkles,
  RefreshCw,
  Trash2,
  Brush,
  Layers,
  ArrowUpDown,
  Filter,
  CheckSquare,
  Shield,
} from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { EmptyState } from "../../components/ui/EmptyState";
import { Dialog } from "../../components/ui/Dialog";
import { useToast } from "../../components/ui/ToastProvider";
import { useSendToBlender } from "../../lib/useSendToBlender";
import { MediaLightbox } from "../clip-feed/MediaLightbox";
import type { FeedMediaItem } from "../clip-feed/types";
import { isCensoredMediaItem } from "../clip-feed/hooks/useMediaFeed";

import { FolderTree } from "./FolderTree";
import { MediaCard } from "./MediaCard";
import { MediaRow } from "./MediaRow";
import { MoveToFolderModal } from "./MoveToFolderModal";
import { MoveToProjectModal } from "./MoveToProjectModal";
import { DeleteFolderDialog } from "./DeleteFolderDialog";
import { BatchActionBar } from "./BatchActionBar";
import { PinterestImportModal } from "../pinterest-import/PinterestImportModal";
import type {
  OrganizerMediaItem,
  MediaViewMode,
  MediaTypeFilter,
  SmartBucketFilter,
} from "./types";
import type { MediaFolderNode } from "@reference-vault/shared";

interface MediaOrganizerProps {
  rootPath: string;
}

export function MediaOrganizer({ rootPath }: MediaOrganizerProps) {
  const { showToast } = useToast();
  const { sendItem: sendToBlenderWorkspace, sendMultiple: sendMultipleToBlender } = useSendToBlender();

  // ─── Data State ────────────────────────────────────────────────────────────
  const [folders, setFolders] = useState<MediaFolderNode[]>([]);
  const [mediaItems, setMediaItems] = useState<OrganizerMediaItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pinterestModalOpen, setPinterestModalOpen] = useState(false);

  // ─── Filter & Navigation State ─────────────────────────────────────────────
  const [onlyCensored, setOnlyCensored] = useState<boolean>(() => {
    try {
      return localStorage.getItem("rv_clip_feed_only_censored") === "true";
    } catch {
      return false;
    }
  });

  const [mediaTypeFilter, setMediaTypeFilter] = useState<MediaTypeFilter>("all");
  const [activeFolderPath, setActiveFolderPath] = useState<string | null>(null);
  const [activeSmartBucket, setActiveSmartBucket] = useState<SmartBucketFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"name-asc" | "name-desc" | "size-desc" | "size-asc">("name-asc");
  const [viewMode, setViewMode] = useState<MediaViewMode>(() => {
    try {
      return (localStorage.getItem("rv_organizer_view_mode") as MediaViewMode) || "grid";
    } catch {
      return "grid";
    }
  });

  // Sync onlyCensored across tabs and Settings
  useEffect(() => {
    const onStorage = () => {
      try {
        const current = localStorage.getItem("rv_clip_feed_only_censored") === "true";
        setOnlyCensored(current);
      } catch {}
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const handleToggleOnlyCensored = () => {
    setOnlyCensored((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("rv_clip_feed_only_censored", String(next));
        window.dispatchEvent(new Event("storage"));
      } catch {}
      return next;
    });
    setSelectedIds(new Set());
  };

  // ─── Selection State ───────────────────────────────────────────────────────
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lastSelectedIdx, setLastSelectedIdx] = useState<number | null>(null);

  // ─── Modals State ──────────────────────────────────────────────────────────
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [itemsToMove, setItemsToMove] = useState<OrganizerMediaItem[]>([]);

  const [showMoveToProjectModal, setShowMoveToProjectModal] = useState(false);
  const [itemsToMoveToProject, setItemsToMoveToProject] = useState<OrganizerMediaItem[]>([]);

  const [showDeleteFolderDialog, setShowDeleteFolderDialog] = useState(false);
  const [folderToDelete, setFolderToDelete] = useState<MediaFolderNode | null>(null);

  const [showCreateFolderModal, setShowCreateFolderModal] = useState(false);
  const [createFolderParent, setCreateFolderParent] = useState<{ path: string; type: "images" | "videos" | "gifs" } | null>(null);
  const [newFolderNameInput, setNewFolderNameInput] = useState("");

  const [showRenameModal, setShowRenameModal] = useState(false);
  const [folderToRename, setFolderToRename] = useState<{ path: string; currentName: string } | null>(null);
  const [renameInput, setRenameInput] = useState("");

  const [previewItem, setPreviewItem] = useState<FeedMediaItem | null>(null);

  // ─── Load Data ─────────────────────────────────────────────────────────────
  const loadData = useCallback(async (force = false) => {
    try {
      if (force) setIsRefreshing(true);
      else setIsLoading(true);

      const [foldersRes, mediaRes] = await Promise.all([
        getMediaFolders(rootPath),
        scanMedia(rootPath, { force }),
      ]);

      setFolders(foldersRes.folders || []);

      const items: OrganizerMediaItem[] = (mediaRes.items || []).map((item, idx) => {
        const filename = item.relativePath.split("/").pop() || `Item ${idx + 1}`;
        const cleanTitle = filename.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");

        // Compute folder category (e.g. "images/concepts" or "images" or "uncategorized")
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
          mediaUrl: `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(item.relativePath)}`,
          thumbnailUrl: `/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(item.relativePath)}`,
        };
      });

      setMediaItems(items);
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

  // ─── Base Visible Items (Strict Privacy: Censored vs Uncensored) ───────────
  const visibleMediaItems = useMemo(() => {
    return mediaItems.filter((item) => {
      const isCensored = isCensoredMediaItem({
        mediaPath: item.relativePath,
        tags: item.tags,
        title: item.title,
      });
      return onlyCensored ? isCensored : !isCensored;
    });
  }, [mediaItems, onlyCensored]);

  // ─── Dynamic Folder Tree Counts (matching active censor mode) ───────────────
  const computedFolders = useMemo(() => {
    const computeCounts = (nodes: MediaFolderNode[]): MediaFolderNode[] => {
      return nodes.map((node) => {
        const normNodePath = node.path.toLowerCase();
        const matchingCount = visibleMediaItems.filter((item) => {
          const normItemFolder = item.folderCategory.toLowerCase();
          return normItemFolder === normNodePath || normItemFolder.startsWith(normNodePath + "/");
        }).length;

        const subfolders = node.subfolders ? computeCounts(node.subfolders) : [];
        return {
          ...node,
          fileCount: matchingCount,
          subfolders,
        };
      });
    };
    return computeCounts(folders);
  }, [folders, visibleMediaItems]);

  // ─── Filtered Items Calculation ────────────────────────────────────────────
  const filteredItems = useMemo(() => {
    return visibleMediaItems.filter((item) => {
      // 1. Media type filter
      if (mediaTypeFilter !== "all") {
        if (mediaTypeFilter === "images" && item.type !== "image") return false;
        if (mediaTypeFilter === "videos" && item.type !== "video") return false;
        if (mediaTypeFilter === "gifs" && item.type !== "gif") return false;
      }

      // 2. Folder / Smart Bucket filter
      if (activeSmartBucket === "uncategorized") {
        const isRootLoose =
          item.folderCategory === "images" ||
          item.folderCategory === "videos" ||
          item.folderCategory === "gifs" ||
          item.folderCategory === "";
        if (!isRootLoose) return false;
      } else if (activeSmartBucket === null && activeFolderPath) {
        const normItemFolder = item.folderCategory.toLowerCase();
        const normActiveFolder = activeFolderPath.toLowerCase();
        if (normItemFolder !== normActiveFolder && !normItemFolder.startsWith(normActiveFolder + "/")) {
          return false;
        }
      }

      // 3. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = item.filename.toLowerCase().includes(q);
        const matchesPath = item.relativePath.toLowerCase().includes(q);
        const matchesTags = item.tags && item.tags.some((t) => t.toLowerCase().includes(q));
        if (!matchesName && !matchesPath && !matchesTags) return false;
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === "name-asc") return a.filename.localeCompare(b.filename);
      if (sortBy === "name-desc") return b.filename.localeCompare(a.filename);
      if (sortBy === "size-desc") return b.sizeBytes - a.sizeBytes;
      if (sortBy === "size-asc") return a.sizeBytes - b.sizeBytes;
      return 0;
    });
  }, [visibleMediaItems, mediaTypeFilter, activeSmartBucket, activeFolderPath, searchQuery, sortBy]);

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

  // Selected items array
  const selectedItems = useMemo(() => {
    return visibleMediaItems.filter((i) => selectedIds.has(i.id));
  }, [visibleMediaItems, selectedIds]);

  const selectedPaths = useMemo(() => {
    return selectedItems.map((i) => i.relativePath);
  }, [selectedItems]);

  // ─── Selection Handlers ────────────────────────────────────────────────────
  const handleToggleSelect = useCallback((item: OrganizerMediaItem, e: React.MouseEvent) => {
    const itemIndex = filteredItems.findIndex((i) => i.id === item.id);

    if (e.shiftKey && lastSelectedIdx !== null && itemIndex !== -1) {
      // Range selection
      const start = Math.min(lastSelectedIdx, itemIndex);
      const end = Math.max(lastSelectedIdx, itemIndex);
      const rangeIds = filteredItems.slice(start, end + 1).map((i) => i.id);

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
      setLastSelectedIdx(itemIndex);
    }
  }, [filteredItems, lastSelectedIdx]);

  const handleSelectAll = useCallback(() => {
    setSelectedIds(new Set(filteredItems.map((i) => i.id)));
  }, [filteredItems]);

  const handleDeselectAll = useCallback(() => {
    setSelectedIds(new Set());
    setLastSelectedIdx(null);
  }, []);

  // ─── Folder Navigation Handlers ────────────────────────────────────────────
  const handleSelectFolder = (path: string) => {
    setActiveFolderPath(path);
    setActiveSmartBucket(null);
    setSelectedIds(new Set());
  };

  const handleSelectSmartBucket = (bucket: SmartBucketFilter) => {
    setActiveSmartBucket(bucket);
    setActiveFolderPath(null);
    setSelectedIds(new Set());
  };

  // ─── Action Handlers ───────────────────────────────────────────────────────
  const handleMoveBatch = () => {
    if (selectedItems.length === 0) return;
    setItemsToMove(selectedItems);
    setShowMoveModal(true);
  };

  const handleMoveSingle = (item: OrganizerMediaItem) => {
    setItemsToMove([item]);
    setShowMoveModal(true);
  };

  const handleMoveToProjectBatch = () => {
    if (selectedItems.length === 0) return;
    setItemsToMoveToProject(selectedItems);
    setShowMoveToProjectModal(true);
  };

  const handleMoveToProjectSingle = (item: OrganizerMediaItem) => {
    setItemsToMoveToProject([item]);
    setShowMoveToProjectModal(true);
  };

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
      await loadData(true);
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
        title: "Files Moved",
        message: `Successfully moved ${res.movedCount} file${res.movedCount === 1 ? "" : "s"} into "${targetCategory}".`,
      });

      setSelectedIds(new Set());
      await loadData(true);
      window.dispatchEvent(new CustomEvent("rv-media-moved"));
    } catch (err) {
      showToast({
        type: "error",
        title: "Move Failed",
        message: err instanceof Error ? err.message : "Failed to move files.",
      });
    }
  };

  const handleDropMediaToFolder = async (targetFolderPath: string, paths: string[]) => {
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
      await loadData(true);
      window.dispatchEvent(new CustomEvent("rv-media-moved"));
    } catch (err) {
      showToast({
        type: "error",
        title: "Drop Move Failed",
        message: err instanceof Error ? err.message : "Failed to move dropped files.",
      });
    }
  };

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
      await loadData(true);
    } catch (err) {
      showToast({
        type: "error",
        title: "Delete Failed",
        message: err instanceof Error ? err.message : "Failed to delete files.",
      });
    }
  };

  const handleDeleteSingle = async (item: OrganizerMediaItem) => {
    if (!confirm(`Delete "${item.filename}"?`)) return;
    try {
      await deleteMedia({ rootPath, mediaRelativePath: item.relativePath });
      showToast({
        type: "success",
        title: "File Deleted",
        message: `Deleted "${item.filename}".`,
      });
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      await loadData(true);
    } catch (err) {
      showToast({
        type: "error",
        title: "Delete Failed",
        message: err instanceof Error ? err.message : "Failed to delete file.",
      });
    }
  };

  // ─── Folder CRUD Handlers ──────────────────────────────────────────────────
  const handleOpenCreateFolder = (parentPath = "", mediaType: "images" | "videos" | "gifs" = "images") => {
    setCreateFolderParent({ path: parentPath, type: mediaType });
    setNewFolderNameInput("");
    setShowCreateFolderModal(true);
  };

  const handleConfirmCreateFolder = async () => {
    if (!newFolderNameInput.trim() || !createFolderParent) return;
    try {
      const res = await createMediaFolder({
        rootPath,
        mediaType: createFolderParent.type,
        parentFolder: createFolderParent.path,
        folderName: newFolderNameInput.trim(),
      });

      showToast({
        type: "success",
        title: "Folder Created",
        message: `Created folder "${res.folderPath}".`,
      });

      setShowCreateFolderModal(false);
      await loadData(true);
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

  const handleOpenRenameFolder = (folderPath: string, currentName: string) => {
    setFolderToRename({ path: folderPath, currentName });
    setRenameInput(currentName);
    setShowRenameModal(true);
  };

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
      await loadData(true);
      window.dispatchEvent(new CustomEvent("rv-media-moved"));
    } catch (err) {
      showToast({
        type: "error",
        title: "Rename Failed",
        message: err instanceof Error ? err.message : "Failed to rename folder.",
      });
    }
  };

  const handleOpenDeleteFolder = (folder: MediaFolderNode) => {
    setFolderToDelete(folder);
    setShowDeleteFolderDialog(true);
  };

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
      await loadData(true);
      window.dispatchEvent(new CustomEvent("rv-media-moved"));
    } catch (err) {
      showToast({
        type: "error",
        title: "Delete Folder Failed",
        message: err instanceof Error ? err.message : "Failed to delete folder.",
      });
    }
  };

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

  // Preview Lightbox
  const handlePreviewItem = (item: OrganizerMediaItem) => {
    setPreviewItem({
      id: item.id,
      title: item.title,
      mediaType: item.type === "video" ? "video" : item.type === "gif" ? "gif" : "image",
      mediaPath: item.relativePath,
      mediaUrl: item.mediaUrl,
      thumbnailUrl: item.thumbnailUrl,
      aspectRatio: item.aspectRatio || (item.width && item.height ? item.width / item.height : 1),
      sizeSpan: "small",
      tags: item.tags || [],
    });
  };

  return (
    <div className="flex flex-col h-[calc(100vh-6rem)] w-full overflow-hidden text-[var(--text-primary)] font-sans">
      {/* ── Top Header Toolbar ──────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)] shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <FolderTreeIcon className="h-5 w-5 text-amber-400" />
            <h1 className="text-xl font-bold tracking-tight">Media Organizer</h1>
          </div>

          {/* Media Type Tabs */}
          <div className="flex items-center bg-[var(--surface-2)] p-1 rounded-xl border border-[var(--border-subtle)] text-xs font-mono">
            {(["all", "images", "videos", "gifs"] as MediaTypeFilter[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setMediaTypeFilter(t);
                  setSelectedIds(new Set());
                }}
                className={`px-2.5 py-1 rounded-lg capitalize transition-all ${
                  mediaTypeFilter === t
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-sm"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Privacy Mode Toggle (Censored vs Uncensored) */}
          <button
            type="button"
            onClick={handleToggleOnlyCensored}
            title={
              onlyCensored
                ? "Currently showing censored copies only (*_censored.*). Click to show uncensored originals."
                : "Currently showing uncensored originals. Click to show censored copies only."
            }
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs font-mono transition-all ${
              onlyCensored
                ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.25)]"
                : "bg-[var(--surface-2)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
            }`}
          >
            <Shield size={13} className={onlyCensored ? "text-cyan-400" : "text-[var(--text-tertiary)]"} />
            <span>{onlyCensored ? "Censored Only" : "Uncensored"}</span>
          </button>
        </div>

        {/* Global Toolbar Actions */}
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPinterestModalOpen(true)}
            className="flex items-center gap-1.5 text-xs bg-[var(--surface-2)] hover:bg-[var(--surface-3)]"
          >
            <span style={{ color: "#E60023", fontWeight: 800, fontSize: "12px" }}>P</span>
            <span>Import Pinterest</span>
          </Button>

          <Button
            size="sm"
            variant="secondary"
            onClick={() => handleOpenCreateFolder("", mediaTypeFilter === "all" ? "images" : mediaTypeFilter)}
            className="flex items-center gap-1.5 text-xs bg-[var(--surface-2)] hover:bg-[var(--surface-3)]"
          >
            <FolderPlus size={14} className="text-amber-400" />
            <span>New Folder</span>
          </Button>

          <Button
            size="sm"
            variant="ghost"
            title="Remove empty folders and clean up metadata"
            onClick={handleCleanOrphans}
            className="flex items-center gap-1.5 text-xs text-[var(--text-tertiary)] hover:text-amber-300"
          >
            <Brush size={13} />
            <span>Clean Folders</span>
          </Button>

          <button
            type="button"
            title="Refresh from disk"
            onClick={() => loadData(true)}
            className="p-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            <RefreshCw size={13} className={isRefreshing ? "animate-spin" : ""} />
          </button>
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
            onCreateSubfolder={(parentPath, mType) => handleOpenCreateFolder(parentPath, mType)}
            onRenameFolder={handleOpenRenameFolder}
            onDeleteFolder={handleOpenDeleteFolder}
            onDropMediaToFolder={handleDropMediaToFolder}
          />
        </div>

        {/* Right Pane: Media File Grid / Table */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Sub-header Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 shrink-0">
            {/* Active scope title */}
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold text-sm truncate flex items-center gap-1.5 text-[var(--text-primary)]">
                <Folder size={15} className="text-amber-400 shrink-0" />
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
                  className="h-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] pl-2 pr-7 py-1 text-xs font-mono text-[var(--text-secondary)] focus:outline-none cursor-pointer hover:bg-[var(--surface-3)]"
                >
                  <option value="name-asc">Name (A → Z)</option>
                  <option value="name-desc">Name (Z → A)</option>
                  <option value="size-desc">Size (Large → Small)</option>
                  <option value="size-asc">Size (Small → Large)</option>
                </select>
              </div>

              {/* View mode toggle */}
              <div className="flex items-center bg-[var(--surface-2)] p-0.5 rounded-xl border border-[var(--border-subtle)]">
                <button
                  type="button"
                  title="Grid view"
                  onClick={() => handleChangeViewMode("grid")}
                  className={`p-1.5 rounded-lg transition-all ${
                    viewMode === "grid"
                      ? "bg-[var(--accent)] text-[var(--accent-text)] shadow-sm"
                      : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  title="Table view"
                  onClick={() => handleChangeViewMode("table")}
                  className={`p-1.5 rounded-lg transition-all ${
                    viewMode === "table"
                      ? "bg-[var(--accent)] text-[var(--accent-text)] shadow-sm"
                      : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <List size={14} />
                </button>
              </div>
            </div>
          </div>

          {/* Media Items Scroll Area */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-1">
            {isLoading ? (
              <div className="flex items-center justify-center h-64 text-xs font-mono text-[var(--text-tertiary)]">
                <RefreshCw size={16} className="animate-spin mr-2" />
                Scanning media organization…
              </div>
            ) : filteredItems.length === 0 ? (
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
            ) : viewMode === "grid" ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3 pb-24">
                {filteredItems.map((item) => (
                  <MediaCard
                    key={item.id}
                    item={item}
                    isSelected={selectedIds.has(item.id)}
                    onToggleSelect={handleToggleSelect}
                    onClickItem={handlePreviewItem}
                    onMoveSingle={handleMoveSingle}
                    onMoveToProjectSingle={handleMoveToProjectSingle}
                    onDeleteSingle={handleDeleteSingle}
                    onSendToBlender={(item) =>
                      sendToBlenderWorkspace({
                        rootPath,
                        mediaPath: item.relativePath,
                        title: item.title,
                        mediaType: item.type,
                      })
                    }
                    selectedPaths={selectedPaths}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col space-y-1.5 pb-24">
                {filteredItems.map((item) => (
                  <MediaRow
                    key={item.id}
                    item={item}
                    isSelected={selectedIds.has(item.id)}
                    onToggleSelect={handleToggleSelect}
                    onClickItem={handlePreviewItem}
                    onMoveSingle={handleMoveSingle}
                    onMoveToProjectSingle={handleMoveToProjectSingle}
                    onDeleteSingle={handleDeleteSingle}
                    onSendToBlender={(item) =>
                      sendToBlenderWorkspace({
                        rootPath,
                        mediaPath: item.relativePath,
                        title: item.title,
                        mediaType: item.type,
                      })
                    }
                    selectedPaths={selectedPaths}
                  />
                ))}
              </div>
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
          const selectedItems = mediaItems.filter((i) => selectedIds.has(i.id));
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
      {previewItem && (
        <MediaLightbox
          item={previewItem}
          itemIndex={0}
          totalItems={1}
          isFavorite={false}
          playbackRate={1}
          rootPath={rootPath}
          onClose={() => setPreviewItem(null)}
          onPrev={() => {}}
          onNext={() => {}}
          onToggleFavorite={() => {}}
          onCopyPath={(p) => navigator.clipboard.writeText(p)}
          onOpenPalette={() => {}}
          onDeleteRequest={() => {}}
          onSelectTag={() => {}}
          onSetPlaybackRate={() => {}}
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
    </div>
  );
}
