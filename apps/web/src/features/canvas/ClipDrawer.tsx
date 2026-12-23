import { useState, useEffect, useRef, useMemo, useCallback, memo } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Search,
  Sparkles,
  Film,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  X,
  Folder,
  ChevronRight,
  ChevronDown,
  Tag as TagIcon,
  SlidersHorizontal,
  User,
  Trees,
  Sword,
  Camera,
  Box,
  Shield,
  Flame,
  Sliders,
  Layers,
  Package,
} from "lucide-react";
import type { ScannedMediaItem, ScannedVideo, LibraryConfig, MediaFolderNode } from "@reference-vault/shared";
import {
  buildMediaUrl,
  buildThumbnailUrl,
  calculateStandardizedDimensions,
  getInitialAspectRatio,
  splitFolderAndCustomTags,
  extractFolderCategories,
} from "../clip-feed/utils";
import { getTagColorClass } from "../../components/ui/TagInput";
import { getLibraryConfig, getMediaFolders } from "../../lib/api";
import { motionPhysics } from "../../lib/motionTokens";
import { useEscapeLayer } from "./useEscapeLayer";

// Signature Apple-style fluid spring physics
const appleSpring = {
  type: "spring" as const,
  stiffness: 380,
  damping: 24,
  mass: 0.85,
};

const appleExitSpring = {
  type: "spring" as const,
  stiffness: 440,
  damping: 26,
  mass: 0.8,
};

const ICON_MAP: Record<string, React.ComponentType<{ className?: string; size?: number }>> = {
  User,
  Trees,
  Sword,
  Camera,
  Box,
  Shield,
  Flame,
  Tag: TagIcon,
  Sliders,
  Sparkles,
  Layers,
};

function getGroupIcon(iconName?: string) {
  if (iconName && ICON_MAP[iconName]) {
    return ICON_MAP[iconName];
  }
  return Package;
}

function normalizeFolderPath(p: string): string {
  if (!p) return "";
  let clean = p.replace(/\\/g, "/").trim();
  clean = clean.replace(/^[/\\]*(refvault_media)[/\\]*/i, "");
  clean = clean.replace(/\/+$/, "");
  return clean.toLowerCase();
}

function flattenFolderAttributes(
  nodes: MediaFolderNode[],
  map: Map<string, Record<string, string | string[]>>
) {
  for (const node of nodes) {
    if (node.attributes && Object.keys(node.attributes).length > 0) {
      const rawPath = node.path.replace(/\\/g, "/").toLowerCase();
      const normPath = normalizeFolderPath(node.path);

      if (rawPath) map.set(rawPath, node.attributes);
      if (normPath) map.set(normPath, node.attributes);
      if (rawPath.startsWith("images/")) map.set(rawPath.slice(7), node.attributes);
      if (rawPath.startsWith("videos/")) map.set(rawPath.slice(7), node.attributes);
    }
    if (node.subfolders && node.subfolders.length > 0) {
      flattenFolderAttributes(node.subfolders, map);
    }
  }
}

function getItemAttributes(
  mediaPath: string,
  folderAttrMap: Map<string, Record<string, string | string[]>>,
  directAttributes?: Record<string, string | string[]>
): Record<string, string | string[]> | undefined {
  const merged: Record<string, string | string[]> = {};
  let foundAny = false;

  const categories = extractFolderCategories(mediaPath);
  for (const cat of categories) {
    const norm = normalizeFolderPath(cat);
    const attrs = folderAttrMap.get(norm) || folderAttrMap.get(cat.toLowerCase());
    if (attrs) {
      Object.assign(merged, attrs);
      foundAny = true;
    }
  }

  const normalized = normalizeFolderPath(mediaPath);
  const lastSlash = normalized.lastIndexOf("/");
  if (lastSlash !== -1) {
    const dir = normalized.substring(0, lastSlash);
    const attrs = folderAttrMap.get(dir);
    if (attrs) {
      Object.assign(merged, attrs);
      foundAny = true;
    }
  }

  const rawNormalized = mediaPath.replace(/\\/g, "/");
  const rawLastSlash = rawNormalized.lastIndexOf("/");
  if (rawLastSlash !== -1) {
    const rawDir = rawNormalized.substring(0, rawLastSlash).toLowerCase();
    const attrs = folderAttrMap.get(rawDir);
    if (attrs) {
      Object.assign(merged, attrs);
      foundAny = true;
    }
  }

  if (directAttributes && Object.keys(directAttributes).length > 0) {
    Object.assign(merged, directAttributes);
    foundAny = true;
  }

  return foundAny ? merged : undefined;
}

function findAttributeValue(
  attrs: Record<string, string | string[]> | undefined,
  targetKey: string
): string | string[] | undefined {
  if (!attrs) return undefined;
  if (attrs[targetKey] !== undefined) return attrs[targetKey];

  const targetClean = targetKey.toLowerCase().replace(/[-_\s]+/g, "");
  for (const [k, v] of Object.entries(attrs)) {
    const kClean = k.toLowerCase().replace(/[-_\s]+/g, "");
    if (kClean === targetClean) {
      return v;
    }
  }
  return undefined;
}

function attributeValuesMatch(
  itemVal: string | string[],
  selectedVals: string[]
): boolean {
  const itemValList: string[] = Array.isArray(itemVal)
    ? itemVal
    : typeof itemVal === "string"
    ? [itemVal]
    : [];

  return selectedVals.some((selected) => {
    const selClean = selected.trim().toLowerCase();
    return itemValList.some((iv) => {
      if (typeof iv !== "string") return false;
      const ivClean = iv.trim().toLowerCase();
      return (
        ivClean === selClean ||
        ivClean.includes(selClean) ||
        selClean.includes(ivClean)
      );
    });
  });
}

export interface ClipDrawerProps {
  libraryRoot: string;
  mediaItems: ScannedMediaItem[];
  videos: ScannedVideo[];
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  isOpen?: boolean;
  onClose?: () => void;
  hideDockPill?: boolean;
  /** Click / Enter on an item: place it on the canvas (at the view centre). */
  onPlaceItem?: (payload: DragMediaPayload) => void;
}

export interface DragMediaPayload {
  type: "image" | "video";
  relativePath: string;
  width?: number;
  height?: number;
}

/**
 * Payload of the drawer drag in progress. `dataTransfer.getData` is unreadable
 * during `dragover`, so the canvas reads this to size its drop preview.
 */
let activeDrawerDrag: DragMediaPayload | null = null;
export function getActiveDrawerDrag(): DragMediaPayload | null {
  return activeDrawerDrag;
}
export function clearActiveDrawerDrag(): void {
  activeDrawerDrag = null;
}

export interface ClipDrawerItem {
  id: string;
  title: string;
  type: "image" | "gif" | "video";
  relativePath: string;
  tags: string[];
  folderPath: string | null;
  customTags: string[];
  attributes?: Record<string, string | string[]>;
  thumbUrl: string;
  width?: number;
  height?: number;
  aspectRatio: number;
}

export function ClipDrawer({
  libraryRoot,
  mediaItems,
  videos,
  isOpen: propIsOpen,
  onClose: propOnClose,
  hideDockPill = false,
  onPlaceItem,
}: ClipDrawerProps) {
  const prefersReducedMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);
  const [isFullGridOpen, setIsFullGridOpen] = useState(false);
  const isDrawerOpen = propIsOpen !== undefined ? (propIsOpen || isHovered || isFullGridOpen) : (isHovered || isFullGridOpen);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<"all" | "image" | "gif" | "video">("all");
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [selectedCustomTag, setSelectedCustomTag] = useState<string | null>(null);
  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string[]>>({});
  const [openGroupDropdownId, setOpenGroupDropdownId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(24);
  const [fullGridVisibleCount, setFullGridVisibleCount] = useState<number>(40);

  const [libraryConfig, setLibraryConfig] = useState<LibraryConfig | null>(null);
  const [folderAttrMap, setFolderAttrMap] = useState<Map<string, Record<string, string | string[]>>>(() => new Map());

  const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const attrBarRef = useRef<HTMLDivElement>(null);

  // Load Library Config & Folders for Custom Attributes
  useEffect(() => {
    if (!libraryRoot) return;

    let isMounted = true;
    Promise.all([
      getLibraryConfig({ rootPath: libraryRoot }).catch(() => null),
      getMediaFolders(libraryRoot).catch(() => null),
    ]).then(([configRes, foldersRes]) => {
      if (!isMounted) return;
      if (configRes?.config) {
        setLibraryConfig(configRes.config);
      }
      const map = new Map<string, Record<string, string | string[]>>();
      if (foldersRes?.folders) {
        flattenFolderAttributes(foldersRes.folders, map);
      }
      setFolderAttrMap(map);
    });

    return () => {
      isMounted = false;
    };
  }, [libraryRoot]);

  // Close attribute dropdown popover on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (attrBarRef.current && !attrBarRef.current.contains(e.target as Node)) {
        setOpenGroupDropdownId(null);
      }
    };
    if (openGroupDropdownId) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [openGroupDropdownId]);

  // Clear timeout on unmount
  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    };
  }, []);

  // Escape (via the canvas Escape stack): full grid → drawer, then drawer → closed.
  useEscapeLayer(isDrawerOpen && !isFullGridOpen, () => {
    setIsHovered(false);
    propOnClose?.();
  });
  useEscapeLayer(isFullGridOpen, () => {
    setIsFullGridOpen(false);
    setIsHovered(true); // Catch the spring drop in the bottom bar
  });

  const handleMouseEnter = () => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }
    hoverTimeoutRef.current = setTimeout(() => {
      setIsHovered(false);
      propOnClose?.();
    }, 350); // Generous 350ms grace period to eliminate mouse-slip jitter
  };

  // Build list of combined items with folder, custom tags, and attribute bindings
  const combinedItems = useMemo<ClipDrawerItem[]>(() => {
    const list: ClipDrawerItem[] = [];

    // Add media items (images, GIFs)
    for (const item of mediaItems) {
      const aspect =
        item.width && item.height && item.height > 0
          ? item.width / item.height
          : getInitialAspectRatio({ mediaPath: item.relativePath, mediaType: item.type });

      const { folderPath, customTags } = splitFolderAndCustomTags(item.relativePath, item.tags);
      const attrs = getItemAttributes(item.relativePath, folderAttrMap, undefined);

      list.push({
        id: `media-${item.relativePath}`,
        title: item.relativePath.split("/").pop() || item.relativePath,
        type: item.type,
        relativePath: item.relativePath,
        tags: item.tags,
        folderPath,
        customTags,
        attributes: attrs,
        thumbUrl: buildThumbnailUrl(libraryRoot, item.relativePath) + "&size=300",
        width: item.width,
        height: item.height,
        aspectRatio: aspect,
      });
    }

    // Add scanned video main files & clips
    for (const v of videos) {
      if (v.mainVideoPath) {
        const vTags = Array.isArray(v.metadata?.tags)
          ? (v.metadata.tags as string[])
          : [];
        const rel = v.thumbnailPath || v.mainVideoPath;
        const { folderPath, customTags } = splitFolderAndCustomTags(v.mainVideoPath, vTags);
        const attrs = getItemAttributes(v.mainVideoPath, folderAttrMap, (v.metadata as any)?.attributes);
        list.push({
          id: `video-${v.relativePath}`,
          title: v.relativePath.split("/").pop() || v.relativePath,
          type: "video",
          relativePath: v.mainVideoPath,
          tags: vTags,
          folderPath,
          customTags,
          attributes: attrs,
          thumbUrl: buildThumbnailUrl(libraryRoot, rel) + "&size=300",
          aspectRatio: 16 / 9,
        });
      }
      for (const clip of v.clips) {
        const clipTags = Array.isArray(clip.metadata?.tags)
          ? (clip.metadata.tags as string[])
          : [];
        const { folderPath, customTags } = splitFolderAndCustomTags(clip.mediaPath, clipTags);
        const attrs = getItemAttributes(clip.mediaPath, folderAttrMap, (clip.metadata as any)?.attributes);
        list.push({
          id: `clip-${clip.mediaPath}`,
          title: clip.mediaPath.split("/").pop() || clip.mediaPath,
          type: "video",
          relativePath: clip.mediaPath,
          tags: clipTags,
          folderPath,
          customTags,
          attributes: attrs,
          thumbUrl: buildThumbnailUrl(libraryRoot, clip.mediaPath) + "&size=300",
          aspectRatio: 16 / 9,
        });
      }
    }

    return list;
  }, [libraryRoot, mediaItems, videos, folderAttrMap]);

  // Extract all unique folders and custom tags across library
  const { allFolders, allCustomTags, uncategorizedCount } = useMemo(() => {
    const folders = new Set<string>();
    const tags = new Set<string>();
    let uncatCount = 0;

    for (const item of combinedItems) {
      if (item.folderPath) {
        folders.add(item.folderPath);
      } else {
        uncatCount++;
      }
      for (const t of item.customTags) {
        tags.add(t);
      }
    }

    return {
      allFolders: Array.from(folders).sort(),
      allCustomTags: Array.from(tags).sort(),
      uncategorizedCount: uncatCount,
    };
  }, [combinedItems]);

  // Attribute Groups from Library Configuration
  const availableAttributeGroups = useMemo(() => {
    if (!libraryConfig) return [];
    const groups = (libraryConfig.groups || []).filter((g) => g.enabled !== false);
    const fields = libraryConfig.fields || [];

    const activeGrpIds = new Set(groups.map((g) => g.id.toLowerCase()));
    const activeGrpNames = new Set(groups.map((g) => g.name.toLowerCase()));

    const result: Array<{
      id: string;
      name: string;
      icon?: string;
      fields: Array<{ name: string; isMulti?: boolean; values: string[] }>;
    }> = [];

    for (const grp of groups) {
      const grpFields = fields.filter(
        (f) =>
          f.group &&
          (f.group === grp.id || f.group.toLowerCase() === grp.name.toLowerCase()) &&
          f.values &&
          f.values.length > 0
      );
      if (grpFields.length > 0) {
        result.push({
          id: grp.id,
          name: grp.name,
          icon: grp.icon,
          fields: grpFields,
        });
      }
    }

    const ungrouped = fields.filter(
      (f) =>
        (!f.group ||
          (!activeGrpIds.has(f.group.toLowerCase()) &&
            !activeGrpNames.has(f.group.toLowerCase()))) &&
        f.values &&
        f.values.length > 0
    );
    if (ungrouped.length > 0) {
      result.push({
        id: "__general__",
        name: "Custom Properties",
        icon: "Tag",
        fields: ungrouped,
      });
    }

    return result;
  }, [libraryConfig]);

  const toggleAttributeFilter = (attrKey: string, val: string) => {
    setSelectedAttributes((prev) => {
      const existing = prev[attrKey] || [];
      const isSelected = existing.includes(val);
      const nextVals = isSelected
        ? existing.filter((v) => v !== val)
        : [...existing, val];

      const copy = { ...prev };
      if (nextVals.length === 0) {
        delete copy[attrKey];
      } else {
        copy[attrKey] = nextVals;
      }
      return copy;
    });
  };

  // Hierarchical Folder Navigation Breadcrumbs
  const activeBreadcrumbs = useMemo(() => {
    if (!selectedFolder || selectedFolder === "Uncategorized") return [];
    const parts = selectedFolder.split("/").filter(Boolean);
    let cumulative = "";
    return parts.map((part) => {
      cumulative = cumulative ? `${cumulative}/${part}` : part;
      return { label: part, path: cumulative };
    });
  }, [selectedFolder]);

  // Subfolder options based on current selected folder
  const visibleFolderPills = useMemo(() => {
    if (allFolders.length === 0) return [];
    if (!selectedFolder || selectedFolder === "Uncategorized") {
      const topFolders = new Map<string, { fullPath: string; label: string; count: number }>();
      allFolders.forEach((f) => {
        const top = f.split("/")[0];
        if (!top) return;
        const count = combinedItems.filter((i) => i.folderPath?.startsWith(top)).length;
        topFolders.set(top, { fullPath: top, label: top, count });
      });
      return Array.from(topFolders.values());
    }

    const prefix = `${selectedFolder}/`;
    const childFolders = new Map<string, { fullPath: string; label: string; count: number }>();
    allFolders.forEach((f) => {
      if (f.startsWith(prefix) && f !== selectedFolder) {
        const remainder = f.substring(prefix.length);
        const childName = remainder.split("/")[0];
        if (!childName) return;
        const childPath = `${selectedFolder}/${childName}`;
        const count = combinedItems.filter((i) => i.folderPath?.startsWith(childPath)).length;
        childFolders.set(childName, { fullPath: childPath, label: childName, count });
      }
    });
    return Array.from(childFolders.values());
  }, [allFolders, selectedFolder, combinedItems]);

  // Filter items based on user inputs + attributes
  const filteredItems = useMemo(() => {
    return combinedItems.filter((item) => {
      // Category filter (All, Image, Gif, Video)
      if (selectedCategory !== "all" && item.type !== selectedCategory) {
        return false;
      }
      // Folder filter
      if (selectedFolder) {
        if (selectedFolder === "Uncategorized") {
          if (item.folderPath !== null) return false;
        } else if (!item.folderPath || !item.folderPath.startsWith(selectedFolder)) {
          return false;
        }
      }
      // Custom Tag filter
      if (selectedCustomTag && !item.customTags.includes(selectedCustomTag)) {
        return false;
      }
      // Custom Attributes filter
      for (const [attrKey, vals] of Object.entries(selectedAttributes)) {
        if (vals.length > 0) {
          const itemVal = findAttributeValue(item.attributes, attrKey);
          if (!itemVal || !attributeValuesMatch(itemVal, vals)) {
            return false;
          }
        }
      }
      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesTags = item.tags.some((t) => t.toLowerCase().includes(q));
        if (!matchesTitle && !matchesTags) return false;
      }
      return true;
    });
  }, [combinedItems, selectedCategory, selectedFolder, selectedCustomTag, selectedAttributes, searchQuery]);

  // Reset lazy load limit when filters change
  useEffect(() => {
    setVisibleCount(24);
    setFullGridVisibleCount(40);
  }, [searchQuery, selectedCategory, selectedFolder, selectedCustomTag, selectedAttributes]);

  // Handle horizontal scroll to lazy load more items
  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 300) {
      setVisibleCount((prev) => Math.min(filteredItems.length, prev + 24));
    }
  }, [filteredItems.length]);

  // Handle vertical scroll in full-screen modal
  const handleFullGridScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 500) {
      setFullGridVisibleCount((prev) => Math.min(filteredItems.length, prev + 40));
    }
  }, [filteredItems.length]);

  const visibleItems = useMemo(() => {
    return filteredItems.slice(0, visibleCount);
  }, [filteredItems, visibleCount]);

  const fullGridItems = useMemo(() => {
    return filteredItems.slice(0, fullGridVisibleCount);
  }, [filteredItems, fullGridVisibleCount]);

  // Handle drag start: configure payload first, then defer collapse so native drag session stays active
  const handleDragStart = useCallback(
    (e: React.DragEvent, item: ClipDrawerItem) => {
      // 1. Configure drag payload
      const dim = calculateStandardizedDimensions(item.width, item.height, 380);
      const payload: DragMediaPayload = {
        type: item.type === "video" ? "video" : "image",
        relativePath: item.relativePath,
        width: dim.width,
        height: dim.height,
      };
      activeDrawerDrag = payload;
      const jsonStr = JSON.stringify(payload);
      e.dataTransfer.setData("application/json", jsonStr);
      e.dataTransfer.setData("application/x-refvault-item", "true");
      e.dataTransfer.setData("application/x-refvault-clip", jsonStr);
      e.dataTransfer.setData("application/x-refvault-media", jsonStr);
      e.dataTransfer.setData("text/plain", jsonStr);
      e.dataTransfer.effectAllowed = "copyMove";

      // 2. Defer unmounting/closing slightly (50ms) so browser initializes native drag ghost cleanly
      setTimeout(() => {
        setIsFullGridOpen(false);
        setIsHovered(false);
        if (hoverTimeoutRef.current) {
          clearTimeout(hoverTimeoutRef.current);
          hoverTimeoutRef.current = null;
        }
      }, 50);
    },
    []
  );

  // Click / Enter on a card: place it on the canvas without dragging.
  const handlePlace = useCallback(
    (item: ClipDrawerItem) => {
      if (!onPlaceItem) return;
      const dim = calculateStandardizedDimensions(item.width, item.height, 380);
      onPlaceItem({
        type: item.type === "video" ? "video" : "image",
        relativePath: item.relativePath,
        width: dim.width,
        height: dim.height,
      });
    },
    [onPlaceItem]
  );

  return (
    <>
      {/* ── Overlay Bottom Dock (Hover-Based, Zero Canvas Layout Shifts) ── */}
      <div
        className={`rv-clip-drawer-root fixed inset-x-0 bottom-0 pointer-events-none z-30 flex flex-col items-center justify-end pb-2.5 px-4 ${
          hideDockPill && !isDrawerOpen ? "hidden" : ""
        }`}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <div className="pointer-events-auto flex flex-col items-center w-full max-w-6xl">
          {!isDrawerOpen ? (
            hideDockPill ? null : (
              /* Collapsed Dock Pill */
              <motion.div
                key="dock-pill"
                layoutId="rv-media-wall-panel"
                transition={appleSpring}
                className="rv-drawer-dock-pill flex items-center gap-2 px-3.5 py-1.5 rounded-none cursor-pointer select-none shadow-lg border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-colors origin-bottom"
                onClick={() => setIsHovered(true)}
              >
                <Sparkles size={13} className="text-[var(--accent)] animate-pulse" />
                <span className="text-xs font-medium text-[var(--text-primary)]">Reference Media Wall</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-none bg-[var(--surface-4)] text-[var(--text-tertiary)] font-mono border border-[var(--border-subtle)]">
                  {filteredItems.length}
                </span>
              </motion.div>
            )
          ) : !isFullGridOpen ? (
            /* Hover-Expanded Drawer Strip with Shared Layout Morph */
            <motion.div
              layoutId="rv-media-wall-panel"
              transition={appleSpring}
              className="rv-clip-drawer-floating-panel w-full rounded-none overflow-hidden flex flex-col shadow-2xl border border-[var(--border-default)] origin-bottom"
            >
              {/* Header Bar */}
              <div className="rv-clip-drawer-header flex items-center justify-between px-4 py-2 bg-[var(--surface-1)]/90 border-b border-[var(--border-subtle)] backdrop-blur-md">
                <div className="flex items-center gap-2.5">
                  <Sparkles size={14} className="text-[var(--accent)]" />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">Reference Media Wall</span>
                  <span className="rv-drawer-badge font-mono text-[10px] px-1.5 py-0.5 rounded-none bg-[var(--surface-3)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                    {filteredItems.length} items
                  </span>
                </div>

                {/* Filters & Actions */}
                <div className="flex items-center gap-2">
                  {/* Search */}
                  <div className="rv-drawer-search flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--border-subtle)] text-xs">
                    <Search size={11} className="text-[var(--text-tertiary)]" />
                    <input
                      type="text"
                      placeholder="Search media..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="bg-transparent border-none outline-none text-xs text-[var(--text-primary)] w-28 placeholder:text-[var(--text-tertiary)]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                      >
                        <X size={10} />
                      </button>
                    )}
                  </div>

                  {/* Category Dropdown */}
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value as any)}
                    className="rv-drawer-select text-xs px-2 py-1 rounded-lg bg-[var(--surface-2)] text-[var(--text-secondary)] border border-[var(--border-subtle)] outline-none cursor-pointer hover:border-[var(--border-hover)]"
                  >
                    <option value="all">All Types</option>
                    <option value="image">Images</option>
                    <option value="gif">GIFs</option>
                    <option value="video">Videos</option>
                  </select>

                  {/* Folder Selector Dropdown */}
                  {allFolders.length > 0 && (
                    <select
                      value={selectedFolder || "all"}
                      onChange={(e) => setSelectedFolder(e.target.value === "all" ? null : e.target.value)}
                      className="rv-drawer-select text-xs px-2 py-1 rounded-lg bg-[var(--surface-2)] text-[var(--text-secondary)] border border-[var(--border-subtle)] outline-none cursor-pointer hover:border-[var(--border-hover)] max-w-[110px]"
                    >
                      <option value="all">All Folders</option>
                      {uncategorizedCount > 0 && <option value="Uncategorized">Uncategorized</option>}
                      {allFolders.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  )}

                  {/* Custom Tag Selector Dropdown */}
                  {allCustomTags.length > 0 && (
                    <select
                      value={selectedCustomTag || "all"}
                      onChange={(e) => setSelectedCustomTag(e.target.value === "all" ? null : e.target.value)}
                      className="rv-drawer-select text-xs px-2 py-1 rounded-lg bg-[var(--surface-2)] text-[var(--text-secondary)] border border-[var(--border-subtle)] outline-none cursor-pointer hover:border-[var(--border-hover)] max-w-[100px]"
                    >
                      <option value="all">All Tags</option>
                      {allCustomTags.map((t) => (
                        <option key={t} value={t}>
                          #{t}
                        </option>
                      ))}
                    </select>
                  )}

                  {/* Enlarge Icon-Only Button */}
                  <button
                    type="button"
                    onClick={() => setIsFullGridOpen(true)}
                    className="p-1.5 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-colors cursor-pointer"
                    title="Expand to Full Wall"
                  >
                    <Maximize2 size={13} />
                  </button>

                  {/* Close / Collapse Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsHovered(false);
                      setIsFullGridOpen(false);
                      propOnClose?.();
                    }}
                    className="p-1.5 rounded-lg hover:bg-white/10 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors ml-0.5 cursor-pointer"
                    title="Collapse drawer (Esc)"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

              {/* Horizontal Scroll Body (Images and Icons Only) */}
              <div
                ref={bodyRef}
                className="rv-clip-drawer-body p-3 overflow-x-auto overflow-y-hidden bg-[var(--surface-1)]/95 backdrop-blur-xl max-h-[135px]"
                onScroll={handleScroll}
              >
                {filteredItems.length === 0 ? (
                  <div className="rv-clip-drawer-empty py-4 text-center text-xs text-[var(--text-tertiary)]">
                    <span>No reference clips found matching filters.</span>
                  </div>
                ) : (
                  <div className="rv-clip-drawer-carousel flex items-center gap-3">
                    {visibleItems.map((item, index) => (
                      <DrawerItemCard
                        key={item.id}
                        item={item}
                        libraryRoot={libraryRoot}
                        index={index}
                        prefersReducedMotion={prefersReducedMotion ?? false}
                        onDragStart={(e) => handleDragStart(e, item)}
                        onPlace={onPlaceItem ? () => handlePlace(item) : undefined}
                      />
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          ) : null}
        </div>
      </div>

      {/* ── Fullscreen Pinterest-Style Masonry Grid Modal with Apple Spring Morph ── */}
      <AnimatePresence>
        {isFullGridOpen && (
          <motion.div
            key="full-grid-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setIsFullGridOpen(false);
                setIsHovered(true);
              }
            }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4"
          >
            <motion.div
              key="full-grid-modal"
              layoutId="rv-media-wall-panel"
              initial={{ opacity: 0, scale: 0.75, y: 160, filter: "blur(6px)" }}
              animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
              exit={{
                opacity: 0,
                scale: 0.35,
                y: 360,
                filter: "blur(10px)",
                transition: appleExitSpring,
              }}
              transition={appleSpring}
              className="w-full h-full max-w-[98vw] max-h-[96vh] rounded-3xl bg-[var(--surface-1)]/98 border border-[var(--border-default)] shadow-2xl backdrop-blur-2xl flex flex-col overflow-hidden p-4 sm:p-6 origin-bottom"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)] shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-[var(--accent)]/15 border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)]">
                    <Sparkles size={16} />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      Reference Media Wall
                    </h2>
                    <p className="text-[11px] text-[var(--text-tertiary)]">
                      Drag any image or video clip onto the canvas to place it.
                    </p>
                  </div>
                  <span className="ml-2 font-mono text-xs px-2 py-0.5 rounded-full bg-[var(--surface-3)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                    {filteredItems.length} items
                  </span>
                </div>

                {/* Controls */}
                <div className="flex items-center gap-2.5">
                  {/* Search Bar */}
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] text-xs w-60 focus-within:border-[var(--accent)]">
                    <Search size={13} className="text-[var(--text-tertiary)]" />
                    <input
                      type="text"
                      placeholder="Search reference media..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="bg-transparent border-none outline-none text-xs text-[var(--text-primary)] w-full placeholder:text-[var(--text-tertiary)]"
                      autoFocus
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>

                  {/* Category Pills */}
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--border-subtle)] text-xs">
                    {(["all", "image", "gif", "video"] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-2.5 py-1 rounded-lg capitalize transition-colors font-medium cursor-pointer ${
                          selectedCategory === cat
                            ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
                        }`}
                      >
                        {cat === "all" ? "All" : cat === "video" ? "Videos" : cat.toUpperCase()}
                      </button>
                    ))}
                  </div>

                  {/* Close Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsFullGridOpen(false);
                      setIsHovered(true);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--surface-3)] hover:bg-[var(--surface-4)] text-xs text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors cursor-pointer"
                  >
                    <Minimize2 size={13} />
                    <span>Close (Esc)</span>
                  </button>
                </div>
              </div>

              {/* ClipFeed-Style Hierarchical Folder Navigation Strip (Clean, No Emojis) */}
              {(allFolders.length > 0 || uncategorizedCount > 0) && (
                <div className="flex items-center gap-1.5 py-2 overflow-x-auto shrink-0 border-b border-[var(--border-subtle)]/40 no-scrollbar">
                  <span className="text-[11px] text-[var(--text-tertiary)] font-mono uppercase tracking-wider shrink-0 flex items-center gap-1 mr-1">
                    <Folder className="h-3 w-3 text-[var(--accent)]" />
                    Folders:
                  </span>

                  {/* Root All Button */}
                  <button
                    type="button"
                    onClick={() => setSelectedFolder(null)}
                    className={`text-[11px] px-2.5 py-0.5 rounded-full font-mono transition-colors cursor-pointer ${
                      selectedFolder === null
                        ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
                        : "bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] border border-[var(--border-subtle)]"
                    }`}
                  >
                    All
                  </button>

                  {/* Uncategorized Button */}
                  {uncategorizedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedFolder(selectedFolder === "Uncategorized" ? null : "Uncategorized")}
                      className={`text-[11px] px-2.5 py-0.5 rounded-full font-mono transition-colors cursor-pointer ${
                        selectedFolder === "Uncategorized"
                          ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
                          : "bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] border border-[var(--border-subtle)]"
                      }`}
                    >
                      Uncategorized ({uncategorizedCount})
                    </button>
                  )}

                  {/* Breadcrumb Trail */}
                  {activeBreadcrumbs.length > 0 && (
                    <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[var(--accent)]/15 border border-[var(--accent)]/30 shrink-0 font-mono text-[11px]">
                      {activeBreadcrumbs.map((crumb, idx) => (
                        <span key={crumb.path} className="flex items-center gap-1">
                          {idx > 0 && <ChevronRight size={10} className="text-[var(--accent)] opacity-60" />}
                          <button
                            type="button"
                            onClick={() => setSelectedFolder(crumb.path)}
                            className={`hover:underline cursor-pointer ${
                              idx === activeBreadcrumbs.length - 1 ? "font-bold text-[var(--accent)]" : "text-[var(--text-secondary)]"
                            }`}
                          >
                            {crumb.label}
                          </button>
                        </span>
                      ))}
                      <button
                        type="button"
                        onClick={() => setSelectedFolder(null)}
                        className="ml-1 p-0.5 rounded-full hover:bg-[var(--accent)] hover:text-[var(--accent-text)] text-[var(--accent)] transition-colors cursor-pointer"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  )}

                  {/* Subfolder Pills */}
                  {visibleFolderPills.map((item) => (
                    <button
                      key={item.fullPath}
                      type="button"
                      onClick={() => setSelectedFolder(item.fullPath)}
                      className={`shrink-0 flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] transition-colors cursor-pointer ${
                        selectedFolder === item.fullPath
                          ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
                          : "bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] border border-[var(--border-subtle)]"
                      }`}
                    >
                      <Folder className={`h-3 w-3 shrink-0 ${selectedFolder === item.fullPath ? "text-inherit" : "text-[var(--text-secondary)]"}`} />
                      <span>{item.label}</span>
                      {item.count > 0 && <span className="opacity-60 text-[10px]">({item.count})</span>}
                    </button>
                  ))}
                </div>
              )}

              {/* Custom Tag Spectrum Filter Strip */}
              {allCustomTags.length > 0 && (
                <div className="flex items-center gap-1.5 py-2 overflow-x-auto shrink-0 border-b border-[var(--border-subtle)]/40 no-scrollbar">
                  <span className="text-[11px] text-[var(--text-tertiary)] font-mono uppercase tracking-wider shrink-0 flex items-center gap-1 mr-1">
                    <TagIcon size={11} className="text-emerald-400" /> Tags:
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedCustomTag(null)}
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                      selectedCustomTag === null
                        ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
                        : "bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] border border-[var(--border-subtle)]"
                    }`}
                  >
                    All Tags
                  </button>
                  {allCustomTags.map((tag) => {
                    const isSelected = selectedCustomTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setSelectedCustomTag(isSelected ? null : tag)}
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-md transition-all cursor-pointer whitespace-nowrap ${
                          isSelected
                            ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-xs border border-[var(--accent)] scale-105"
                            : `${getTagColorClass(tag)} opacity-85 hover:opacity-100`
                        }`}
                      >
                        #{tag} {isSelected && "✓"}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Custom Attribute Group Filters Bar (matching ClipFeed) */}
              {availableAttributeGroups.length > 0 && (
                <div ref={attrBarRef} className="relative flex flex-wrap items-center gap-1.5 py-2 shrink-0 border-b border-[var(--border-subtle)]/40">
                  <span className="text-[11px] font-mono text-[var(--text-ghost)] uppercase tracking-wider shrink-0 flex items-center gap-1 mr-0.5">
                    <SlidersHorizontal className="h-3 w-3 text-emerald-400" />
                    Attributes:
                  </span>

                  {availableAttributeGroups.map((group) => {
                    const GroupIcon = getGroupIcon(group.icon);
                    const isOpen = openGroupDropdownId === group.id;
                    const activeCountInGroup = group.fields.reduce((acc, field) => {
                      const selectedVals = selectedAttributes[field.name] || [];
                      return acc + selectedVals.length;
                    }, 0);

                    return (
                      <div key={group.id} className="relative">
                        <button
                          type="button"
                          onClick={() => setOpenGroupDropdownId(isOpen ? null : group.id)}
                          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1 font-mono text-[11px] transition-all cursor-pointer border ${
                            activeCountInGroup > 0
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40 font-semibold shadow-xs"
                              : isOpen
                              ? "bg-[var(--surface-3)] text-[var(--text-primary)] border-[var(--accent)]"
                              : "bg-[var(--surface-2)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
                          }`}
                        >
                          <GroupIcon size={12} className={activeCountInGroup > 0 ? "text-emerald-400" : "text-[var(--text-tertiary)]"} />
                          <span>{group.name}</span>
                          {activeCountInGroup > 0 && (
                            <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/30 text-emerald-200 text-[9px] font-bold">
                              {activeCountInGroup}
                            </span>
                          )}
                          <ChevronDown size={11} className={`transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
                        </button>

                        {/* Dropdown Popover */}
                        <AnimatePresence>
                          {isOpen && (
                            <motion.div
                              initial={{ opacity: 0, y: 6, scale: 0.96 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: 6, scale: 0.96 }}
                              transition={{ duration: 0.15 }}
                              className="absolute left-0 top-full mt-1.5 z-40 w-72 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] p-3 shadow-2xl backdrop-blur-xl space-y-3 max-h-[320px] flex flex-col"
                            >
                              <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border-subtle)] shrink-0">
                                <div className="flex items-center gap-1.5 font-semibold text-xs text-[var(--text-primary)]">
                                  <GroupIcon size={13} className="text-emerald-400" />
                                  <span>{group.name} Filter</span>
                                </div>
                                {activeCountInGroup > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      group.fields.forEach((f) => {
                                        setSelectedAttributes((prev) => {
                                          const copy = { ...prev };
                                          delete copy[f.name];
                                          return copy;
                                        });
                                      });
                                    }}
                                    className="text-[10px] font-mono text-emerald-400 hover:underline cursor-pointer"
                                  >
                                    Reset ({activeCountInGroup})
                                  </button>
                                )}
                              </div>

                              <div className="space-y-3 overflow-y-auto pr-1 flex-1">
                                {group.fields.map((field) => {
                                  const activeVals = selectedAttributes[field.name] || [];
                                  return (
                                    <div key={field.name} className="space-y-1.5">
                                      <div className="flex items-center justify-between text-[10px] font-mono">
                                        <span className="uppercase text-[var(--text-tertiary)] font-semibold">
                                          {field.name}
                                        </span>
                                        {activeVals.length > 0 && (
                                          <span className="text-emerald-400 font-bold">
                                            {activeVals.length} selected
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap gap-1">
                                        {field.values.map((val) => {
                                          const isSelected = activeVals.includes(val);
                                          return (
                                            <button
                                              key={val}
                                              type="button"
                                              onClick={() => toggleAttributeFilter(field.name, val)}
                                              className={`px-2 py-0.5 rounded-lg text-[10px] font-mono transition-all cursor-pointer border ${
                                                isSelected
                                                  ? "bg-emerald-500/25 border-emerald-400 text-emerald-200 font-bold shadow-xs scale-[1.02]"
                                                  : "bg-[var(--surface-2)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
                                              }`}
                                            >
                                              {val} {isSelected && "✓"}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Pinterest-Style Multi-Column Masonry Grid with Lazy Scroll */}
              <div
                className="flex-1 min-h-0 overflow-y-auto pt-4 pr-1"
                onScroll={handleFullGridScroll}
              >
                {filteredItems.length === 0 ? (
                  <div className="h-64 flex flex-col items-center justify-center text-center">
                    <Sparkles size={24} className="text-[var(--text-tertiary)] mb-2 opacity-40" />
                    <p className="text-sm text-[var(--text-secondary)] font-medium">No reference media found</p>
                    <p className="text-xs text-[var(--text-tertiary)] mt-1">Try clearing your search query or filters.</p>
                  </div>
                ) : (
                  <div className="columns-2 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 gap-3 space-y-3 pb-8">
                    {fullGridItems.map((item) => (
                      <MasonryItemCard
                        key={item.id}
                        item={item}
                        libraryRoot={libraryRoot}
                        onDragStart={(e) => handleDragStart(e, item)}
                        onPlace={onPlaceItem ? () => handlePlace(item) : undefined}
                      />
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/** Click/Enter-to-place props for a drawer card (keyboard accessible). */
function placeProps(onPlace: (() => void) | undefined, title: string) {
  if (!onPlace) return { title };
  return {
    role: "button" as const,
    tabIndex: 0,
    title: `${title} — click to add at view centre, or drag onto the canvas`,
    "aria-label": `Add ${title} to canvas`,
    onClick: onPlace,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        onPlace();
      }
    },
  };
}

// ── Horizontal Drawer Carousel Card (Image + Icon Only, Memoized) ────────────

const DrawerItemCard = memo(function DrawerItemCard({
  item,
  libraryRoot,
  index,
  prefersReducedMotion,
  onDragStart,
  onPlace,
}: {
  item: ClipDrawerItem;
  libraryRoot: string;
  index: number;
  prefersReducedMotion: boolean;
  onDragStart: (e: React.DragEvent) => void;
  onPlace?: () => void;
}) {
  const [thumbError, setThumbError] = useState(false);

  const mediaUrl = useMemo(
    () => buildMediaUrl(libraryRoot, item.relativePath),
    [libraryRoot, item.relativePath]
  );

  const staggerDelay = prefersReducedMotion ? 0 : Math.min(index, 20) * 0.025;

  const typeIcon =
    item.type === "video" ? (
      <Film size={11} className="text-cyan-400" />
    ) : item.type === "gif" ? (
      <Sparkles size={11} className="text-purple-400" />
    ) : (
      <ImageIcon size={11} className="text-emerald-400" />
    );

  return (
    <div
      draggable={true}
      onDragStart={onDragStart}
      {...placeProps(onPlace, item.title)}
      className="rv-drawer-item-card cursor-grab active:cursor-grabbing select-none shrink-0"
      style={{
        animation: prefersReducedMotion
          ? "rv-fade-in 0.15s ease-out forwards"
          : `rv-fade-up 0.18s ease-out ${staggerDelay}s forwards`,
      }}
    >
      <div className="rv-on-dark rv-drawer-thumbnail-wrapper w-full h-full relative overflow-hidden bg-black/50 pointer-events-none">
        {item.type === "video" && thumbError ? (
          <video
            src={mediaUrl}
            preload="metadata"
            muted
            className="w-full h-full object-cover select-none"
          />
        ) : (
          <img
            src={item.thumbUrl}
            alt={item.title}
            className="w-full h-full object-cover select-none"
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => {
              setThumbError(true);
            }}
          />
        )}
        {/* Type Icon Badge (top-left) */}
        <span className="rv-on-dark absolute top-1.5 left-1.5 p-1 rounded-md bg-black/75 backdrop-blur-sm border border-white/10 flex items-center justify-center shadow-sm">
          {typeIcon}
        </span>
      </div>
    </div>
  );
});

// ── Pinterest-Style Masonry Card (Image + Icon Only, Clean) ──────────────────

const MasonryItemCard = memo(function MasonryItemCard({
  item,
  libraryRoot,
  onDragStart,
  onPlace,
}: {
  item: ClipDrawerItem;
  libraryRoot: string;
  onDragStart: (e: React.DragEvent) => void;
  onPlace?: () => void;
}) {
  const [thumbError, setThumbError] = useState(false);

  const mediaUrl = useMemo(
    () => buildMediaUrl(libraryRoot, item.relativePath),
    [libraryRoot, item.relativePath]
  );

  const typeIcon =
    item.type === "video" ? (
      <Film size={11} className="text-cyan-400" />
    ) : item.type === "gif" ? (
      <Sparkles size={11} className="text-purple-400" />
    ) : (
      <ImageIcon size={11} className="text-emerald-400" />
    );

  return (
    <div
      draggable={true}
      onDragStart={onDragStart}
      {...placeProps(onPlace, item.title)}
      className="group relative break-inside-avoid rounded-xl overflow-hidden bg-[var(--surface-2)] border border-[var(--border-subtle)] hover:border-[var(--accent)] hover:shadow-lg hover:shadow-[var(--accent)]/10 transition-all duration-200 cursor-grab active:cursor-grabbing select-none"
    >
      {/* Media Image / Video preview with natural aspect ratio */}
      <div
        className="w-full relative bg-black/40 overflow-hidden pointer-events-none"
        style={{
          aspectRatio: `${Math.max(0.5, Math.min(2.2, item.aspectRatio))}`,
        }}
      >
        {item.type === "video" && thumbError ? (
          <video
            src={mediaUrl}
            preload="metadata"
            muted
            className="w-full h-full object-cover select-none"
          />
        ) : (
          <img
            src={item.thumbUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setThumbError(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 select-none"
          />
        )}

        {/* Type Icon Badge (top-left) */}
        <span className="rv-on-dark absolute top-2 left-2 p-1.5 rounded-lg bg-black/75 backdrop-blur-md border border-white/15 flex items-center justify-center shadow-md">
          {typeIcon}
        </span>
      </div>
    </div>
  );
});


