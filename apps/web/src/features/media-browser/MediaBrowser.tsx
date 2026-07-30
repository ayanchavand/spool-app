import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import type { ScannedMediaItem } from "@reference-vault/shared";
import { scanMedia, deleteMedia, categorizeMedia, updateMediaTags, ApiError } from "../../lib/api";
import { 
  Button, 
  IconButton, 
  Input, 
  Badge, 
  Card, 
  Dialog, 
  EmptyState, 
  VirtualGrid,
  TagInput,
} from "../../components/ui";
import { 
  SkeletonCard, 
  MediaCard, 
  MediaLightbox, 
  LocationManager, 
  TagTreeExplorer, 
  CatTreeExplorer, 
  MediaUploadModal 
} from "./components";
import type { TagNode } from "./components/types";
import { 
  Folder, 
  FolderPlus, 
  UploadCloud, 
  Grid, 
  Film, 
  Shuffle, 
  RefreshCw, 
  AlertCircle, 
  Tag as TagIcon 
} from "lucide-react";

const MEDIA_ROOT_KEY = "reference-vault.media-root";
const MEDIA_LOCATIONS_KEY = "reference-vault.media-locations";

function loadSavedLocations(): string[] {
  try {
    const raw = localStorage.getItem(MEDIA_LOCATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) return parsed.filter((v) => typeof v === "string");
    return [];
  } catch {
    return [];
  }
}

function saveLocations(locs: string[]): void {
  localStorage.setItem(MEDIA_LOCATIONS_KEY, JSON.stringify(locs));
}

function addLocation(locs: string[], newPath: string): string[] {
  if (locs.includes(newPath)) return locs;
  return [newPath, ...locs].slice(0, 8);
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i]!;
    a[i] = a[j]!;
    a[j] = tmp;
  }
  return a;
}

interface MediaItemWithId extends ScannedMediaItem {
  id: string;
}

const gridAspectRatioCache = new Map<string, number>();

function GridMediaItemCard({
  item,
  mediaRoot,
  onClick,
}: {
  item: MediaItemWithId;
  mediaRoot: string;
  onClick: () => void;
}) {
  const isVid = item.type === "video";
  const isG = item.type === "gif";
  const name = item.relativePath.split("/").pop() ?? "";
  const initialRatio = item.aspectRatio ?? (isVid ? 16 / 9 : 4 / 3);
  const [detectedRatio, setDetectedRatio] = useState<number>(() => {
    return gridAspectRatioCache.get(item.relativePath) ?? initialRatio;
  });

  const mediaUrl = `/api/media?rootPath=${encodeURIComponent(mediaRoot)}&mediaPath=${encodeURIComponent(item.relativePath)}`;

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", item.relativePath);
      }}
      className="group relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#121418] hover:border-amber-400/60 hover:shadow-[0_12px_36px_rgba(245,158,11,0.2)] hover:-translate-y-1.5 transition-all duration-300 cursor-pointer shadow-lg"
      onClick={onClick}
    >
      <div
        className="relative overflow-hidden bg-black/80 w-full"
        style={{ aspectRatio: `${detectedRatio}` }}
      >
        {isVid ? (
          <video
            src={mediaUrl}
            muted
            loop
            preload="metadata"
            playsInline
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth && v.videoHeight) {
                const ratio = v.videoWidth / v.videoHeight;
                gridAspectRatioCache.set(item.relativePath, ratio);
                setDetectedRatio(ratio);
              }
            }}
            onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
            onMouseLeave={(e) => e.currentTarget.pause()}
            className="w-full h-full object-cover"
          />
        ) : (
          <img
            src={mediaUrl}
            alt={name}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth && img.naturalHeight) {
                const ratio = img.naturalWidth / img.naturalHeight;
                gridAspectRatioCache.set(item.relativePath, ratio);
                setDetectedRatio(ratio);
              }
            }}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        )}

        <div className="absolute top-2.5 right-2.5 flex gap-1 z-10">
          {isG && <span className="rv-badge rv-badge-violet text-[9px] px-2 py-0.5 font-mono shadow-sm">GIF</span>}
          {isVid && <span className="rv-badge rv-badge-cyan text-[9px] px-2 py-0.5 font-mono shadow-sm">VIDEO</span>}
          {!isG && !isVid && <span className="rv-badge rv-badge-mint text-[9px] px-2 py-0.5 font-mono shadow-sm">IMAGE</span>}
        </div>

        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
      </div>

      <div className="p-3 space-y-1 bg-[#121418]">
        <p className="font-mono text-xs text-white truncate font-semibold group-hover:text-amber-300 transition-colors">
          {name}
        </p>
        <p className="font-mono text-[10px] text-white/40 truncate">
          {item.relativePath}
        </p>
      </div>
    </div>
  );
}

interface MediaBrowserProps {
  rootPath?: string;
  onGoToSettings?: () => void;
}

export function MediaBrowser({ rootPath: propRootPath, onGoToSettings }: MediaBrowserProps) {
  const [mediaRoot, setMediaRoot] = useState(() => propRootPath || localStorage.getItem(MEDIA_ROOT_KEY) || "");
  const [savedLocations, setSavedLocations] = useState<string[]>(loadSavedLocations);
  const [items, setItems] = useState<MediaItemWithId[]>([]);
  const [index, setIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exitDir, setExitDir] = useState<"up" | "down" | null>(null);
  const [pendingDir, setPendingDir] = useState<"up" | "down" | null>(null);
  const [showLocations, setShowLocations] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [mediaTypeFilter, setMediaTypeFilter] = useState<"all" | "image" | "gif" | "video">("all");
  const [viewMode, setViewMode] = useState<"feed" | "grid">("grid");
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [expandedTags, setExpandedTags] = useState<Record<string, boolean>>({});
  const [showFilterOverlay, setShowFilterOverlay] = useState(false);
  const [showCategorizeOverlay, setShowCategorizeOverlay] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [showTagEditorModal, setShowTagEditorModal] = useState(false);
  const [activeTagItem, setActiveTagItem] = useState<ScannedMediaItem | null>(null);
  const [editingItemTags, setEditingItemTags] = useState<string[]>([]);
  const [isSavingTags, setIsSavingTags] = useState(false);

  const handleOpenTagEditor = (item: ScannedMediaItem) => {
    setActiveTagItem(item);
    setEditingItemTags(item.tags || []);
    setShowTagEditorModal(true);
  };

  const handleSaveTags = async () => {
    if (!activeTagItem || !mediaRoot) return;
    setIsSavingTags(true);
    try {
      const res = await updateMediaTags({
        rootPath: mediaRoot,
        mediaRelativePath: activeTagItem.relativePath,
        tags: editingItemTags,
      });
      setItems((prev) =>
        prev.map((i) =>
          i.relativePath === activeTagItem.relativePath ? { ...i, tags: res.tags } : i
        )
      );
      setShowTagEditorModal(false);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "Failed to update tags.");
    } finally {
      setIsSavingTags(false);
    }
  };

  const allLibraryTags = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.tags) {
        for (const t of item.tags) set.add(t);
      }
    }
    return Array.from(set);
  }, [items]);

  const [catExpandedNodes, setCatExpandedNodes] = useState<Record<string, boolean>>({});
  const [catSelectedPath, setCatSelectedPath] = useState<string | null>(null);
  const [newSubName, setNewSubName] = useState("");

  useEffect(() => {
    if (!showCategorizeOverlay) {
      setCatExpandedNodes({});
      setCatSelectedPath(null);
      setNewSubName("");
    }
  }, [showCategorizeOverlay]);

  const tagTree = useMemo(() => {
    const typeFiltered = items.filter(
      (item) => mediaTypeFilter === "all" || item.type === mediaTypeFilter
    );

    const tagCounts: Record<string, number> = {};
    for (const item of typeFiltered) {
      if (!item.tags) continue;
      for (const t of item.tags) {
        tagCounts[t] = (tagCounts[t] || 0) + 1;
      }
    }

    const rootChildren = new Map<string, any>();
    for (const tagPath of Object.keys(tagCounts)) {
      const segments = tagPath.split("/");
      let currentMap = rootChildren;
      let pathAccumulator = "";
      
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i]!;
        pathAccumulator = pathAccumulator ? `${pathAccumulator}/${seg}` : seg;
        
        if (!currentMap.has(seg)) {
          currentMap.set(seg, {
            name: seg,
            fullPath: pathAccumulator,
            children: new Map(),
          });
        }
        currentMap = currentMap.get(seg).children;
      }
    }

    function toSortedNodes(map: Map<string, any>): TagNode[] {
      const nodes: TagNode[] = [];
      for (const val of map.values()) {
        nodes.push({
          name: val.name,
          fullPath: val.fullPath,
          count: tagCounts[val.fullPath] || 0,
          children: toSortedNodes(val.children),
        });
      }
      return nodes.sort((a, b) => a.name.localeCompare(b.name));
    }

    return toSortedNodes(rootChildren);
  }, [items, mediaTypeFilter]);

  const filteredItems = useMemo(() => {
    let result = items;
    if (mediaTypeFilter !== "all") {
      result = result.filter((item) => item.type === mediaTypeFilter);
    }
    if (selectedTag) {
      result = result.filter((item) => item.tags?.includes(selectedTag));
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((item) => item.relativePath.toLowerCase().includes(q));
    }
    return result;
  }, [items, mediaTypeFilter, selectedTag, searchQuery]);

  const loadMedia = useCallback(async (rootPath: string) => {
    setIsLoading(true);
    setError(null);
    setShowLocations(false);
    try {
      const result = await scanMedia(rootPath);
      setItems(
        result.items.map((item) => ({
          ...item,
          id: `${item.relativePath}-${Math.random()}`,
        }))
      );
      setIndex(0);
      localStorage.setItem(MEDIA_ROOT_KEY, rootPath);
      setMediaRoot(rootPath);
      setSavedLocations((prev) => {
        const updated = addLocation(prev, rootPath);
        saveLocations(updated);
        return updated;
      });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load media folder.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const targetRoot = propRootPath || mediaRoot;
    if (targetRoot) {
      setMediaRoot(targetRoot);
      loadMedia(targetRoot);
    }
  }, [propRootPath]);

  const handleShuffle = useCallback(() => {
    setItems((prev) => shuffle(prev));
    setIndex(0);
  }, []);

  const advance = useCallback((dir: "up" | "down") => {
    if (filteredItems.length === 0) return;
    setPendingDir(dir);
    setExitDir(dir);

    // Immediately update index so feed navigation is fast and responsive
    if (dir === "up") {
      setIndex((prev) => (prev > 0 ? prev - 1 : filteredItems.length - 1));
    } else {
      setIndex((prev) => (prev < filteredItems.length - 1 ? prev + 1 : 0));
    }

    // Reset exit animation direction after animation duration
    setTimeout(() => {
      setExitDir(null);
      setPendingDir(null);
    }, 280);
  }, [filteredItems.length]);

  const handleAnimationEnd = useCallback(() => {
    setExitDir(null);
    setPendingDir(null);
  }, []);

  const wheelLockRef = useRef(false);
  const handleFeedWheel = useCallback((e: React.WheelEvent) => {
    if (viewMode !== "feed" || filteredItems.length === 0) return;
    if (Math.abs(e.deltaY) < 15) return;
    if (wheelLockRef.current) return;

    wheelLockRef.current = true;
    if (e.deltaY > 0) {
      advance("down");
    } else {
      advance("up");
    }

    setTimeout(() => {
      wheelLockRef.current = false;
    }, 320);
  }, [viewMode, filteredItems.length, advance]);

  const touchStartRef = useRef<number | null>(null);
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches[0]) {
      touchStartRef.current = e.touches[0].clientY;
    }
  }, []);

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (touchStartRef.current === null || !e.changedTouches[0]) return;
    const diff = touchStartRef.current - e.changedTouches[0].clientY;
    touchStartRef.current = null;
    if (Math.abs(diff) > 30) {
      if (diff > 0) {
        advance("down");
      } else {
        advance("up");
      }
    }
  }, [advance]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        showLocations ||
        showCategorizeOverlay ||
        showUploadModal ||
        lightboxIndex !== null
      ) {
        return;
      }

      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault();
        advance("down");
      } else if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault();
        advance("up");
      } else if (e.key === "m" || e.key === "M") {
        setIsMuted((prev) => !prev);
      } else if (e.key === "c" || e.key === "C") {
        setShowCategorizeOverlay(true);
      } else if (e.key === "v" || e.key === "V") {
        setViewMode((prev) => (prev === "grid" ? "feed" : "grid"));
      }
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance, showLocations, showCategorizeOverlay, showUploadModal, lightboxIndex]);

  const handleDeleteItem = async (targetItem: ScannedMediaItem) => {
    try {
      await deleteMedia({ rootPath: mediaRoot, mediaRelativePath: targetItem.relativePath });
      setItems((prev) => prev.filter((i) => i.relativePath !== targetItem.relativePath));
      if (index >= filteredItems.length - 1 && index > 0) {
        setIndex((prev) => prev - 1);
      }
      if (lightboxIndex !== null) {
        setLightboxIndex(null);
      }
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "Failed to delete file.");
    }
  };

  const handleCategorizeSubmit = async (targetPath: string) => {
    const currentItem = filteredItems[index];
    if (!currentItem || !targetPath) return;

    try {
      await categorizeMedia({
        rootPath: mediaRoot,
        mediaRelativePath: currentItem.relativePath,
        category: targetPath,
      });

      const fileName = currentItem.relativePath.split("/").pop();
      const newRelativePath = `${targetPath}/${fileName}`;

      setItems((prev) =>
        prev.map((i) =>
          i.relativePath === currentItem.relativePath
            ? { ...i, relativePath: newRelativePath }
            : i
        )
      );

      setShowCategorizeOverlay(false);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "Failed to categorize media.");
    }
  };

  const handleDropOnTag = async (mediaPath: string, targetTag: string) => {
    try {
      await categorizeMedia({
        rootPath: mediaRoot,
        mediaRelativePath: mediaPath,
        category: targetTag,
      });

      const fileName = mediaPath.split("/").pop();
      const newRelativePath = `${targetTag}/${fileName}`;

      setItems((prev) =>
        prev.map((i) =>
          i.relativePath === mediaPath
            ? { ...i, relativePath: newRelativePath }
            : i
        )
      );
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "Failed to move media to folder.");
    }
  };

  const categorizeCatTree = useMemo((): TagNode[] => {
    const catMap = new Map<string, any>();
    for (const item of items) {
      const parts = item.relativePath.split("/");
      if (parts.length > 1) {
        const dirPath = parts.slice(0, -1).join("/");
        const segments = dirPath.split("/");
        let curr = catMap;
        let accum = "";
        for (const seg of segments) {
          accum = accum ? `${accum}/${seg}` : seg;
          if (!curr.has(seg)) {
            curr.set(seg, { name: seg, fullPath: accum, children: new Map() });
          }
          curr = curr.get(seg).children;
        }
      }
    }

    function toNodes(map: Map<string, any>): TagNode[] {
      const arr: TagNode[] = [];
      for (const val of map.values()) {
        arr.push({
          name: val.name,
          fullPath: val.fullPath,
          count: 0,
          children: toNodes(val.children),
        });
      }
      return arr.sort((a, b) => a.name.localeCompare(b.name));
    }

    return toNodes(catMap);
  }, [items]);

  if (!mediaRoot) {
    return (
      <div className="flex-1 p-8 flex flex-col items-center justify-center min-h-[70vh]">
        <Card className="max-w-md w-full p-8 text-center space-y-6 border-white/10 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mx-auto">
            <Film className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h2 className="text-xl font-bold text-white">Media Reference Browser</h2>
            <p className="text-xs text-white/50 font-mono">
              Open a local folder path to browse GIFs, reference images, and video loops.
            </p>
          </div>

          <div className="space-y-3">
            <Button
              variant="primary"
              className="w-full justify-center py-2.5"
              onClick={() => setShowLocations(true)}
            >
              <FolderPlus className="w-4 h-4 mr-2" />
              Select Media Directory
            </Button>

            {onGoToSettings && (
              <Button
                variant="ghost"
                className="w-full justify-center text-white/50"
                onClick={onGoToSettings}
              >
                Go to Settings
              </Button>
            )}
          </div>
        </Card>

        <LocationManager
          isOpen={showLocations}
          savedLocations={savedLocations}
          activeRoot={mediaRoot}
          isLoading={isLoading}
          onSelect={(path: string) => loadMedia(path)}
          onAdd={(path: string) => loadMedia(path)}
          onRemove={(path: string) => {
            const updated = savedLocations.filter((p) => p !== path);
            setSavedLocations(updated);
            saveLocations(updated);
          }}
          onClose={() => setShowLocations(false)}
        />
      </div>
    );
  }

  const activeItem = filteredItems[index];

  return (
    <div className="flex flex-col flex-1 h-full min-h-[calc(100vh-64px)] bg-surface-0">
      {/* Top Toolbar */}
      <div className="sticky top-0 z-30 px-6 py-3 bg-surface-1/90 backdrop-blur-md border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowLocations(true)}
            className="font-mono text-xs text-amber-300 border-amber-500/30 hover:border-amber-400"
          >
            <Folder className="w-3.5 h-3.5 mr-1.5 text-amber-400" />
            <span className="truncate max-w-[200px]">{mediaRoot.split("/").pop()}</span>
          </Button>

          <Badge variant="default" className="font-mono text-[10px]">
            {filteredItems.length} items
          </Badge>
        </div>

        <div className="flex items-center gap-2 flex-1 max-w-md">
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search media..."
            className="font-mono text-xs h-8 bg-surface-2"
          />

          <div className="flex items-center bg-surface-2 p-0.5 rounded-lg border border-white/10 text-xs font-mono">
            {(["all", "image", "gif", "video"] as const).map((type) => (
              <button
                key={type}
                onClick={() => setMediaTypeFilter(type)}
                className={`px-2.5 py-1 rounded-md transition-all uppercase text-[10px] font-bold ${
                  mediaTypeFilter === type
                    ? "bg-amber-500 text-black shadow-sm"
                    : "text-white/50 hover:text-white"
                }`}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <IconButton
            icon={<Shuffle size={16} />}
            label="Shuffle Library"
            onClick={handleShuffle}
          />

          <IconButton
            icon={<RefreshCw size={16} />}
            label="Refresh Folder"
            onClick={() => loadMedia(mediaRoot)}
          />

          <IconButton
            icon={<UploadCloud size={16} />}
            label="Upload Media"
            onClick={() => setShowUploadModal(true)}
          />

          <div className="flex items-center bg-surface-2 p-0.5 rounded-lg border border-white/10">
            <IconButton
              icon={<Grid size={16} />}
              label="Masonry Grid View"
              active={viewMode === "grid"}
              onClick={() => setViewMode("grid")}
            />
            <IconButton
              icon={<Film size={16} />}
              label="Feed View"
              active={viewMode === "feed"}
              onClick={() => setViewMode("feed")}
            />
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex flex-1 overflow-hidden">
        {/* Tag Tree Sidebar */}
        <div className="hidden lg:flex flex-col w-64 bg-surface-1/50 border-r border-white/10 p-4 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold flex items-center gap-1.5">
              <TagIcon className="w-3.5 h-3.5" />
              Tag Explorer
            </span>
            {selectedTag && (
              <button
                onClick={() => setSelectedTag(null)}
                className="text-[10px] font-mono text-white/40 hover:text-white"
              >
                Clear
              </button>
            )}
          </div>

          <TagTreeExplorer
            nodes={tagTree}
            selectedTag={selectedTag}
            onSelectTag={(t: string | null) => setSelectedTag(t)}
            expandedTags={expandedTags}
            onToggleExpand={(path: string) =>
              setExpandedTags((prev) => ({ ...prev, [path]: !prev[path] }))
            }
            onDropOnTag={handleDropOnTag}
          />
        </div>

        {/* Content Viewport */}
        <div className="flex-1 overflow-y-auto p-6">
          {isLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          ) : error ? (
            <EmptyState
              icon={<AlertCircle className="w-8 h-8 text-red-400" />}
              title="Folder Loading Error"
              description={error}
              action={
                <Button variant="primary" onClick={() => loadMedia(mediaRoot)}>
                  Retry Scanning
                </Button>
              }
            />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={<Film className="w-8 h-8 text-amber-400" />}
              title="No Media Items Found"
              description="No images, GIFs, or videos match your current search and tag filters."
              action={
                <Button variant="primary" onClick={() => setShowUploadModal(true)}>
                  Upload Media
                </Button>
              }
            />
          ) : viewMode === "grid" ? (
            <VirtualGrid
              totalItems={filteredItems.length}
              batchSize={40}
              className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4"
              renderItem={(idx: number) => {
                const item = filteredItems[idx];
                if (!item) return null;
                return (
                  <GridMediaItemCard
                    key={item.id}
                    item={item}
                    mediaRoot={mediaRoot}
                    onClick={() => setLightboxIndex(idx)}
                  />
                );
              }}
            />
          ) : (
            <div
              className="flex items-center justify-center h-full min-h-[600px] relative select-none w-full"
              onWheel={handleFeedWheel}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              {activeItem ? (
                <MediaCard
                  item={activeItem}
                  rootPath={mediaRoot}
                  exitDirection={exitDir}
                  onAnimationEnd={handleAnimationEnd}
                  isMuted={isMuted}
                  onToggleMute={() => setIsMuted(!isMuted)}
                  index={index}
                  onNext={() => advance("down")}
                  onPrev={() => advance("up")}
                  onDelete={() => handleDeleteItem(activeItem)}
                  onToggleFilter={() => setShowFilterOverlay(!showFilterOverlay)}
                  onCategorize={() => setShowCategorizeOverlay(true)}
                  onEditTags={() => handleOpenTagEditor(activeItem)}
                />
              ) : (
                <EmptyState
                  icon={<Film className="w-8 h-8 text-amber-400" />}
                  title="No Media Selected"
                  description="No media items match your search filter."
                />
              )}
            </div>
          )}
        </div>
      </div>

      {lightboxIndex !== null && (
        <MediaLightbox
          item={filteredItems[lightboxIndex] || null}
          items={filteredItems}
          rootPath={mediaRoot}
          isOpen={lightboxIndex !== null}
          onClose={() => setLightboxIndex(null)}
          onSelectIndex={(newIdx: number) => setLightboxIndex(newIdx)}
          onDelete={(item: ScannedMediaItem) => handleDeleteItem(item)}
        />
      )}

      <LocationManager
        isOpen={showLocations}
        savedLocations={savedLocations}
        activeRoot={mediaRoot}
        isLoading={isLoading}
        onSelect={(path: string) => loadMedia(path)}
        onAdd={(path: string) => loadMedia(path)}
        onRemove={(path: string) => {
          const updated = savedLocations.filter((p) => p !== path);
          setSavedLocations(updated);
          saveLocations(updated);
        }}
        onClose={() => setShowLocations(false)}
      />

      <MediaUploadModal
        isOpen={showUploadModal}
        rootPath={mediaRoot}
        onClose={() => setShowUploadModal(false)}
        onUploadSuccess={() => {
          setShowUploadModal(false);
          loadMedia(mediaRoot);
        }}
      />

      <Dialog
        open={showCategorizeOverlay}
        onClose={() => setShowCategorizeOverlay(false)}
        title="Move to Folder Category"
      >
        <div className="space-y-4">
          <p className="text-xs font-mono text-white/50">
            Select a target category folder or enter a new path:
          </p>

          <CatTreeExplorer
            nodes={categorizeCatTree}
            selectedPath={catSelectedPath}
            onSelect={(path: string) => setCatSelectedPath(path)}
            expandedNodes={catExpandedNodes}
            onToggleExpand={(path: string) =>
              setCatExpandedNodes((prev) => ({ ...prev, [path]: !prev[path] }))
            }
          />

          <div className="space-y-2 pt-2 border-t border-white/10">
            <span className="text-[10px] font-mono uppercase tracking-wider text-white/40">
              Or create subfolder path
            </span>
            <Input
              value={newSubName}
              onChange={(e) => setNewSubName(e.target.value)}
              placeholder="e.g. animation/walk_cycles"
              className="font-mono text-xs"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="ghost" onClick={() => setShowCategorizeOverlay(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!catSelectedPath && !newSubName.trim()}
              onClick={() => handleCategorizeSubmit(newSubName.trim() || catSelectedPath || "")}
            >
              Move File
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Sidecar Tag Editor Dialog */}
      <Dialog
        open={showTagEditorModal}
        onClose={() => setShowTagEditorModal(false)}
        title="Edit Media Sidecar Tags"
      >
        <div className="space-y-4">
          <p className="text-xs font-mono text-white/50 truncate">
            Asset: <span className="text-amber-300 font-semibold">{activeTagItem?.relativePath}</span>
          </p>

          <TagInput
            tags={editingItemTags}
            onChange={setEditingItemTags}
            suggestions={allLibraryTags}
            placeholder="Type tag name and press Enter..."
            label="Sidecar Tags"
          />

          <div className="flex justify-end gap-3 pt-4 border-t border-white/10">
            <Button variant="ghost" onClick={() => setShowTagEditorModal(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={isSavingTags}
              onClick={handleSaveTags}
            >
              {isSavingTags ? "Saving..." : "Save Tags"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
