import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  scanMedia,
  scanLibrary,
  getMediaFolders,
  getLibraryConfig,
  fetchProjectFavorites,
  toggleProjectFavorite,
  setProjectFavorites,
  ApiError,
} from "../../../lib/api";
import type { FeedMediaItem, FeedMediaType, SortOption, GridDensity } from "../types";
import type { LibraryConfig, MediaFolderNode } from "@reference-vault/shared";
import {
  getInitialAspectRatio,
  shuffleArray,
  buildMediaUrl,
  buildThumbnailUrl,
  feedAspectRatioCache,
  extractFolderCategories,
  splitFolderAndCustomTags,
} from "../utils";

function normalizeFolderPath(p: string): string {
  if (!p) return "";
  let clean = p.replace(/\\/g, "/").trim();
  // Strip leading refvault_media/
  clean = clean.replace(/^[/\\]*(refvault_media)[/\\]*/i, "");
  // Strip trailing slashes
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

  // 1. Hierarchical folder categories (from root ancestor to leaf folder)
  const categories = extractFolderCategories(mediaPath);
  for (const cat of categories) {
    const norm = normalizeFolderPath(cat);
    const attrs = folderAttrMap.get(norm) || folderAttrMap.get(cat.toLowerCase());
    if (attrs) {
      Object.assign(merged, attrs);
      foundAny = true;
    }
  }

  // 2. Normalized directory of the media file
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

  // 3. Raw mediaPath directory lookup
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

  // 4. Merge any explicit direct attributes (e.g. from companion metadata)
  if (directAttributes && Object.keys(directAttributes).length > 0) {
    Object.assign(merged, directAttributes);
    foundAny = true;
  }

  return foundAny ? merged : undefined;
}

export function extractCustomAttributesFromMetadata(
  meta?: Record<string, any>,
  config?: LibraryConfig | null
): Record<string, string | string[]> {
  if (!meta || typeof meta !== "object") return {};
  const result: Record<string, string | string[]> = {};

  // 1. If meta.attributes is an object, copy those in first
  if (meta.attributes && typeof meta.attributes === "object") {
    for (const [k, v] of Object.entries(meta.attributes)) {
      if (v !== undefined && v !== null && v !== "") {
        if (Array.isArray(v)) {
          if (v.length > 0) result[k] = v.map(String);
        } else {
          result[k] = String(v);
        }
      }
    }
  }

  // 2. Extract configured library fields stored directly on meta (as saved in MetadataPanel)
  if (config?.fields) {
    for (const field of config.fields) {
      const val = meta[field.name];
      if (val !== undefined && val !== null && val !== "") {
        if (field.isMulti) {
          const arr = Array.isArray(val) ? val : [val];
          const cleanArr = arr.map(String).filter((s) => s.trim().length > 0);
          if (cleanArr.length > 0) {
            result[field.name] = cleanArr;
          }
        } else {
          const str = String(val).trim();
          if (str) {
            result[field.name] = str;
          }
        }
      }
    }
  }

  // 3. Fallback: Any custom keys that are not standard built-in keys
  const reservedKeys = new Set([
    "title", "notes", "rating", "tags", "duration", "start", "end",
    "framerate", "width", "height", "artist", "source", "attributes", "favorite",
    "mediapath", "thumbnailpath", "hasmainvideo", "relativepath"
  ]);
  for (const [k, v] of Object.entries(meta)) {
    if (!reservedKeys.has(k.toLowerCase()) && result[k] === undefined && v !== undefined && v !== null && v !== "") {
      if (Array.isArray(v) && v.length > 0) {
        result[k] = v.map(String);
      } else if (typeof v === "string" && v.trim()) {
        result[k] = v.trim();
      }
    }
  }

  return result;
}

export function findAttributeValue(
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

export function attributeValuesMatch(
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

export const INITIAL_BATCH_SIZE = 60;
export const BATCH_INCREMENT = 36;

interface UseMediaFeedOptions {
  rootPath: string;
}

export function useMediaFeed({ rootPath }: UseMediaFeedOptions) {
  const [items, setItems] = useState<FeedMediaItem[]>([]);
  const [libraryConfig, setLibraryConfig] = useState<LibraryConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterType, setFilterType] = useState<"all" | FeedMediaType>("all");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string[]>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [gridDensity, setGridDensity] = useState<GridDensity>("balanced");
  const [sortOption, setSortOption] = useState<SortOption>("shuffle");
  const [feedViewMode, setFeedViewMode] = useState<"feed" | "grid">(() => {
    try {
      return (localStorage.getItem("rv_clip_feed_view_mode") as "feed" | "grid") || "feed";
    } catch {
      return "feed";
    }
  });
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_BATCH_SIZE);

  // AbortController ref for cancelling in-flight requests on project switch
  const abortRef = useRef<AbortController | null>(null);

  // Favorites loaded from project disk (.vault/favorites.json)
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());

  // Reset ALL filter/search state when project (rootPath) changes
  useEffect(() => {
    console.log('[ClipFeed] rootPath changed, resetting filters and favorites:', rootPath);
    setFilterType('all');
    setOnlyFavorites(false);
    setSelectedTag(null);
    setSelectedAttributes({});
    setSearchQuery('');
    setDebouncedSearchQuery('');
    setFavorites(new Set());
    setVisibleLimit(INITIAL_BATCH_SIZE);
    feedAspectRatioCache.clear();
  }, [rootPath]);

  // Debounce search query by 250ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
      setVisibleLimit(INITIAL_BATCH_SIZE);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleFeedViewModeChange = useCallback((mode: "feed" | "grid") => {
    setFeedViewMode(mode);
    try {
      localStorage.setItem("rv_clip_feed_view_mode", mode);
    } catch {}
  }, []);

  const handleToggleFavorite = useCallback((idOrPath: string) => {
    if (!rootPath || !idOrPath) return;

    // Find the item to determine canonical mediaPath and id
    const item = items.find((i) => i.id === idOrPath || i.mediaPath === idOrPath);
    const mediaPath = item ? item.mediaPath : idOrPath.replace(/^media-|^clip-/, "");
    const itemId = item ? item.id : idOrPath;

    let isNowFav = false;
    setFavorites((prev) => {
      const next = new Set(prev);
      const isCurrentlyFav = next.has(mediaPath) || next.has(itemId) || next.has(`media-${mediaPath}`) || next.has(`clip-${mediaPath}`);
      isNowFav = !isCurrentlyFav;

      if (isNowFav) {
        next.add(mediaPath);
        next.add(itemId);
        next.add(`media-${mediaPath}`);
        next.add(`clip-${mediaPath}`);
      } else {
        next.delete(mediaPath);
        next.delete(itemId);
        next.delete(`media-${mediaPath}`);
        next.delete(`clip-${mediaPath}`);
      }
      return next;
    });

    // Background sync with server
    toggleProjectFavorite(rootPath, mediaPath, isNowFav).catch((err) => {
      console.error("[ClipFeed] Failed to toggle project favorite on server:", err);
      // Revert optimistic update on server failure
      setFavorites((prev) => {
        const reverted = new Set(prev);
        if (!isNowFav) {
          reverted.add(mediaPath);
          reverted.add(itemId);
          reverted.add(`media-${mediaPath}`);
          reverted.add(`clip-${mediaPath}`);
        } else {
          reverted.delete(mediaPath);
          reverted.delete(itemId);
          reverted.delete(`media-${mediaPath}`);
          reverted.delete(`clip-${mediaPath}`);
        }
        return reverted;
      });
    });
  }, [rootPath, items]);

  const loadFeedData = useCallback(async (force = false) => {
    // Abort any previous in-flight request
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    feedAspectRatioCache.clear();

    console.group('[ClipFeed] loadFeedData');
    console.log('rootPath:', rootPath, 'force:', force);
    console.time('[ClipFeed] API calls');

    try {
      let mediaFailed = false;
      let libraryFailed = false;

      const [mediaRes, libraryRes, foldersRes, configRes, favsRes] = await Promise.all([
        scanMedia(rootPath, { force, signal: controller.signal }).catch((err) => {
          if (err?.name === 'AbortError') throw err;
          console.warn('[ClipFeed] scanMedia failed:', err);
          mediaFailed = true;
          return null;
        }),
        scanLibrary(rootPath, { force, signal: controller.signal }).catch((err) => {
          if (err?.name === 'AbortError') throw err;
          console.warn('[ClipFeed] scanLibrary failed:', err);
          libraryFailed = true;
          return null;
        }),
        getMediaFolders(rootPath).catch((err) => {
          console.warn('[ClipFeed] getMediaFolders failed:', err);
          return null;
        }),
        getLibraryConfig({ rootPath }).catch((err) => {
          console.warn('[ClipFeed] getLibraryConfig failed:', err);
          return null;
        }),
        fetchProjectFavorites(rootPath, { signal: controller.signal }).catch((err) => {
          if (err?.name === 'AbortError') throw err;
          console.warn('[ClipFeed] fetchProjectFavorites failed:', err);
          return null;
        }),
      ]);

      // If this request was aborted, don't touch state
      if (controller.signal.aborted) {
        console.log('[ClipFeed] Request aborted, discarding results');
        console.timeEnd('[ClipFeed] API calls');
        console.groupEnd();
        return;
      }

      console.timeEnd('[ClipFeed] API calls');
      console.log('scanMedia items:', mediaRes?.items?.length ?? 'null (failed)');
      console.log('scanLibrary videos:', libraryRes?.videos?.length ?? 'null (failed)');

      let activeConfig = libraryConfig;
      if (configRes?.config) {
        setLibraryConfig(configRes.config);
        activeConfig = configRes.config;
      }

      // Process persistent favorites
      let projectFavList = favsRes?.favorites || [];
      // One-time seamless migration if server has 0 favorites but legacy localStorage exists
      try {
        const legacyRaw = localStorage.getItem("rv_clip_feed_favorites");
        if (projectFavList.length === 0 && legacyRaw) {
          const parsed = JSON.parse(legacyRaw) as string[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            const legacyPaths = parsed.map((p) => p.replace(/^media-|^clip-/, "")).filter(Boolean);
            if (legacyPaths.length > 0) {
              projectFavList = legacyPaths;
              setProjectFavorites(rootPath, legacyPaths).catch(console.warn);
            }
          }
          localStorage.removeItem("rv_clip_feed_favorites");
        }
      } catch {}

      const favSet = new Set<string>();
      projectFavList.forEach((fav) => {
        const clean = fav.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
        favSet.add(clean);
        favSet.add(`media-${clean}`);
        favSet.add(`clip-${clean}`);
      });
      setFavorites(favSet);

      const folderAttrMap = new Map<string, Record<string, string | string[]>>();
      if (foldersRes?.folders) {
        flattenFolderAttributes(foldersRes.folders, folderAttrMap);
      }

      // If BOTH scan calls failed, show an error instead of silent empty state
      if (mediaFailed && libraryFailed) {
        setError("Failed to load media feed — both scan endpoints returned errors.");
        setItems([]);
        console.error('[ClipFeed] Both API calls failed');
        console.groupEnd();
        return;
      }

      const mediaItems: FeedMediaItem[] = [];

      if (mediaRes?.items) {
        mediaRes.items.forEach((item, idx) => {
          const filename = item.relativePath.split("/").pop() || `Item ${idx + 1}`;
          const cleanTitle = filename.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
          const isBig = idx % 4 === 0;

          let type: FeedMediaType = "image";
          if (item.type === "video") type = "video";
          else if (item.type === "gif") type = "gif";

          const initialAspect =
            item.aspectRatio || getInitialAspectRatio({ mediaPath: item.relativePath, mediaType: type });

          const { folderPath, customTags } = splitFolderAndCustomTags(item.relativePath, item.tags || []);
          const resolvedAttrs = getItemAttributes(item.relativePath, folderAttrMap);

          mediaItems.push({
            id: `media-${item.relativePath}`,
            title: cleanTitle,
            mediaType: type,
            mediaPath: item.relativePath,
            folderPath: folderPath || undefined,
            attributes: resolvedAttrs,
            mediaUrl: buildMediaUrl(rootPath, item.relativePath),
            thumbnailUrl: buildThumbnailUrl(rootPath, item.relativePath),
            aspectRatio: initialAspect,
            sizeSpan: isBig ? "big" : "small",
            tags: customTags,
          });
        });
      }

      if (libraryRes?.videos) {
        libraryRes.videos.forEach((vid, vIdx) => {
          const { folderPath: vidFolderPath } = splitFolderAndCustomTags(vid.relativePath);
          const vidCustomAttrs = extractCustomAttributesFromMetadata(vid.metadata, activeConfig);
          const vidFolderAttrs = getItemAttributes(
            vid.relativePath,
            folderAttrMap,
            vidCustomAttrs
          );

          vid.clips.forEach((clip, cIdx) => {
            const clipName = clip.mediaPath.split("/").pop() || `Clip ${cIdx + 1}`;
            const cleanTitle = clipName.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
            const isBig = (vIdx + cIdx) % 5 === 0;

            const clipTags: string[] = [];
            if (vid.metadata?.tags && Array.isArray(vid.metadata.tags)) {
              clipTags.push(...(vid.metadata.tags as string[]));
            }
            if (clip.metadata?.tags && Array.isArray(clip.metadata.tags)) {
              for (const t of clip.metadata.tags) {
                if (typeof t === "string" && !clipTags.includes(t)) {
                  clipTags.push(t);
                }
              }
            }

            const { folderPath: clipFolderPath, customTags: clipCustomTags } = splitFolderAndCustomTags(clip.mediaPath, clipTags);
            const initialClipAspect = getInitialAspectRatio({ mediaPath: clip.mediaPath, mediaType: "clip" });

            // Clip-level custom properties override and extend video and folder attributes
            const clipCustomAttrs = extractCustomAttributesFromMetadata(clip.metadata, activeConfig);
            const mergedClipDirectAttrs = { ...(vidFolderAttrs || {}), ...clipCustomAttrs };
            const clipAttrs = getItemAttributes(clip.mediaPath, folderAttrMap, mergedClipDirectAttrs);

            mediaItems.push({
              id: `clip-${clip.mediaPath}`,
              title: `${vid.relativePath.split("/").pop() || "Video"} • ${cleanTitle}`,
              mediaType: "clip",
              mediaPath: clip.mediaPath,
              folderPath: clipFolderPath || vidFolderPath || undefined,
              attributes: clipAttrs,
              mediaUrl: buildMediaUrl(rootPath, clip.mediaPath),
              thumbnailUrl: buildThumbnailUrl(rootPath, clip.mediaPath),
              aspectRatio: initialClipAspect,
              sizeSpan: isBig ? "big" : "small",
              tags: clipCustomTags,
              videoRelPath: vid.relativePath,
            });
          });
        });
      }

      const itemsWithAttrs = mediaItems.filter(
        (i) => i.attributes && Object.keys(i.attributes).length > 0
      ).length;
      console.log(`[ClipFeed] Total feed items assembled: ${mediaItems.length} (${itemsWithAttrs} with folder/companion attributes)`);
      console.groupEnd();

      setItems(shuffleArray(mediaItems));
      setVisibleLimit(INITIAL_BATCH_SIZE);
    } catch (cause) {
      // Don't overwrite state if this was an abort
      if ((cause as Error)?.name === 'AbortError') {
        console.log('[ClipFeed] loadFeedData aborted (project switched)');
        console.groupEnd();
        return;
      }
      console.error('[ClipFeed] loadFeedData FAILED:', cause);
      console.groupEnd();
      setError(cause instanceof ApiError ? cause.message : "Failed to load media feed.");
    } finally {
      // Only clear loading if this controller is still the active one
      if (abortRef.current === controller) {
        setIsLoading(false);
      }
    }
  }, [rootPath]);

  useEffect(() => {
    loadFeedData();
  }, [loadFeedData]);

  // Cleanup: abort in-flight request on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // All unique folder categories across items
  const allTags = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      const folders = extractFolderCategories(item.mediaPath);
      folders.forEach((f) => set.add(f));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  // Counts per type
  const counts = useMemo(() => {
    const c = { all: items.length, video: 0, clip: 0, image: 0, gif: 0, favorites: 0, uncategorized: 0 };
    items.forEach((item) => {
      if (item.mediaType in c) c[item.mediaType as keyof typeof c]++;
      if (favorites.has(item.id) || favorites.has(item.mediaPath)) c.favorites++;
      const folders = extractFolderCategories(item.mediaPath);
      if (folders.length === 0) c.uncategorized++;
    });
    return c;
  }, [items, favorites]);

  // Filtered & sorted items
  const filteredItems = useMemo(() => {
    let result = items.filter((item) => {
      if (onlyFavorites && !favorites.has(item.id) && !favorites.has(item.mediaPath)) return false;
      if (filterType !== "all" && item.mediaType !== filterType) return false;
      if (selectedTag) {
        const folders = extractFolderCategories(item.mediaPath);
        if (selectedTag === "Uncategorized" || selectedTag === "__uncategorized__") {
          if (folders.length > 0) return false;
        } else {
          const matchesFolder = folders.includes(selectedTag);
          const matchesCustomTag =
            item.tags && item.tags.some((t) => t.toLowerCase() === selectedTag.toLowerCase());
          if (!matchesFolder && !matchesCustomTag) return false;
        }
      }
      // Custom Attribute Filter criteria
      const activeAttrFilters = Object.entries(selectedAttributes).filter(
        ([_, vals]) => Array.isArray(vals) && vals.length > 0
      );
      if (activeAttrFilters.length > 0) {
        for (const [attrKey, selectedVals] of activeAttrFilters) {
          const itemVal = findAttributeValue(item.attributes, attrKey);
          if (!itemVal) return false;
          const hasMatch = attributeValuesMatch(itemVal, selectedVals);
          if (!hasMatch) return false;
        }
      }

      if (debouncedSearchQuery.trim()) {
        const q = debouncedSearchQuery.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesPath = item.mediaPath.toLowerCase().includes(q);
        const matchesTags = item.tags.some((t) => t.toLowerCase().includes(q));
        if (!matchesTitle && !matchesPath && !matchesTags) return false;
      }
      return true;
    });

    if (sortOption === "title-asc") result = [...result].sort((a, b) => a.title.localeCompare(b.title));
    else if (sortOption === "title-desc") result = [...result].sort((a, b) => b.title.localeCompare(a.title));
    else if (sortOption === "type") result = [...result].sort((a, b) => a.mediaType.localeCompare(b.mediaType));
    else if (sortOption === "aspect-wide") result = [...result].sort((a, b) => b.aspectRatio - a.aspectRatio);
    else if (sortOption === "aspect-tall") result = [...result].sort((a, b) => a.aspectRatio - b.aspectRatio);

    return result;
  }, [items, filterType, selectedTag, selectedAttributes, debouncedSearchQuery, onlyFavorites, favorites, sortOption]);

  const visibleItems = useMemo(() => filteredItems.slice(0, visibleLimit), [filteredItems, visibleLimit]);

  const hasActiveAttributeFilters = Object.values(selectedAttributes).some((v) => v.length > 0);

  const hasActiveFilters =
    filterType !== "all" ||
    onlyFavorites ||
    selectedTag !== null ||
    hasActiveAttributeFilters ||
    debouncedSearchQuery.trim() !== "";

  const handleToggleAttributeFilter = useCallback((attrKey: string, val: string) => {
    setSelectedAttributes((prev) => {
      const current = prev[attrKey] || [];
      const exists = current.includes(val);
      const updated = exists ? current.filter((v) => v !== val) : [...current, val];
      const next = { ...prev };
      if (updated.length === 0) {
        delete next[attrKey];
      } else {
        next[attrKey] = updated;
      }
      return next;
    });
    setVisibleLimit(INITIAL_BATCH_SIZE);
  }, []);

  const handleClearAttributeFilter = useCallback((attrKey?: string) => {
    if (attrKey) {
      setSelectedAttributes((prev) => {
        const next = { ...prev };
        delete next[attrKey];
        return next;
      });
    } else {
      setSelectedAttributes({});
    }
    setVisibleLimit(INITIAL_BATCH_SIZE);
  }, []);

  const handleShuffle = useCallback(() => {
    setSortOption("shuffle");
    setItems((prev) => shuffleArray(prev));
    setVisibleLimit(INITIAL_BATCH_SIZE);
  }, []);

  const handleClearAllFilters = useCallback(() => {
    setFilterType("all");
    setOnlyFavorites(false);
    setSelectedTag(null);
    setSelectedAttributes({});
    setSearchQuery("");
    setVisibleLimit(INITIAL_BATCH_SIZE);
  }, []);

  const loadMore = useCallback(() => {
    setVisibleLimit((prev) => Math.min(filteredItems.length, prev + BATCH_INCREMENT));
  }, [filteredItems.length]);

  const handleRefresh = useCallback(() => {
    return loadFeedData(true);
  }, [loadFeedData]);

  return {
    // Data
    items,
    setItems,
    filteredItems,
    visibleItems,
    libraryConfig,
    allTags,
    counts,
    // State
    isLoading,
    error,
    filterType,
    setFilterType,
    onlyFavorites,
    setOnlyFavorites,
    selectedTag,
    setSelectedTag,
    selectedAttributes,
    setSelectedAttributes,
    handleToggleAttributeFilter,
    handleClearAttributeFilter,
    searchQuery,
    setSearchQuery,
    gridDensity,
    setGridDensity,
    sortOption,
    setSortOption,
    feedViewMode,
    handleFeedViewModeChange,
    visibleLimit,
    setVisibleLimit,
    favorites,
    hasActiveFilters,
    // Actions
    loadFeedData,
    handleRefresh,
    handleShuffle,
    handleClearAllFilters,
    handleToggleFavorite,
    loadMore,
  };
}
