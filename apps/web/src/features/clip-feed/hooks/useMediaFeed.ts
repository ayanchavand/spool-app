import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { scanMedia, scanLibrary, getMediaFolders, getLibraryConfig, ApiError } from "../../../lib/api";
import { useFeature } from "../../../lib/featuresContext";
import type { FeedMediaItem, FeedMediaType, SortOption, GridDensity } from "../types";
import type { LibraryConfig, MediaFolderNode } from "@reference-vault/shared";
import { getInitialAspectRatio, shuffleArray, buildMediaUrl, buildThumbnailUrl, feedAspectRatioCache, extractFolderCategories } from "../utils";

function normalizeFolderPath(p: string): string {
  if (!p) return "";
  let clean = p.replace(/\\/g, "/").trim();
  // Strip leading refvault_media/, refvault_videos/, media/
  clean = clean.replace(/^[/\\]*(refvault_media|refvault_videos|media)[/\\]*/i, "");
  // Strip leading images/, videos/, gifs/ if followed by subfolder
  clean = clean.replace(/^(images|videos|gifs)[/\\]+/i, "");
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
export const ONLY_CENSORED_STORAGE_KEY = "rv_clip_feed_only_censored";

export function isCensoredMediaItem(item: { mediaPath: string; tags?: string[]; title?: string }): boolean {
  const p = item.mediaPath.toLowerCase();
  const t = (item.title || "").toLowerCase();
  const hasTag = item.tags ? item.tags.some((tag) => tag.toLowerCase().includes("censor")) : false;
  return (
    p.includes("_censored") ||
    p.includes("/censored/") ||
    p.includes("_showcase") ||
    t.includes("censored") ||
    hasTag
  );
}

interface UseMediaFeedOptions {
  rootPath: string;
}

export function useMediaFeed({ rootPath }: UseMediaFeedOptions) {
  const [items, setItems] = useState<FeedMediaItem[]>([]);
  const [libraryConfig, setLibraryConfig] = useState<LibraryConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const censoringEnabled = useFeature("censoring");

  const [onlyCensored, setOnlyCensored] = useState<boolean>(() => {
    try {
      return localStorage.getItem("rv_clip_feed_only_censored") === "true";
    } catch {
      return false;
    }
  });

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

  // Favorites with localStorage persistence
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem("rv_clip_feed_favorites");
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Reset ALL filter/search state when project (rootPath) changes
  useEffect(() => {
    console.log('[ClipFeed] rootPath changed, resetting filters:', rootPath);
    setFilterType('all');
    setOnlyFavorites(false);
    setSelectedTag(null);
    setSelectedAttributes({});
    setSearchQuery('');
    setDebouncedSearchQuery('');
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

  const handleToggleOnlyCensored = useCallback(() => {
    setOnlyCensored((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("rv_clip_feed_only_censored", String(next));
      } catch {}
      return next;
    });
    setVisibleLimit(INITIAL_BATCH_SIZE);
  }, []);

  const handleToggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      try {
        localStorage.setItem("rv_clip_feed_favorites", JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  }, []);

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

      const [mediaRes, libraryRes, foldersRes, configRes] = await Promise.all([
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

      if (configRes?.config) {
        setLibraryConfig(configRes.config);
      }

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

          const folderPath = item.relativePath.includes("/")
            ? item.relativePath.slice(0, item.relativePath.lastIndexOf("/"))
            : "";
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
            tags: item.tags || [],
          });
        });
      }

      if (libraryRes?.videos) {
        libraryRes.videos.forEach((vid, vIdx) => {
          const vidFolderPath = vid.relativePath.includes("/")
            ? vid.relativePath.slice(0, vid.relativePath.lastIndexOf("/"))
            : "";
          const vidFolderAttrs = getItemAttributes(
            vid.relativePath,
            folderAttrMap,
            (vid.metadata?.attributes as Record<string, string | string[]>) || undefined
          );

          vid.clips.forEach((clip, cIdx) => {
            const clipName = clip.mediaPath.split("/").pop() || `Clip ${cIdx + 1}`;
            const cleanTitle = clipName.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
            const isBig = (vIdx + cIdx) % 5 === 0;

            const clipTags: string[] = [];
            if (vid.metadata?.tags && Array.isArray(vid.metadata.tags)) {
              clipTags.push(...(vid.metadata.tags as string[]));
            }

            const initialClipAspect = getInitialAspectRatio({ mediaPath: clip.mediaPath, mediaType: "clip" });
            const clipAttrs = getItemAttributes(clip.mediaPath, folderAttrMap, vidFolderAttrs);

            mediaItems.push({
              id: `clip-${clip.mediaPath}`,
              title: `${vid.relativePath.split("/").pop() || "Video"} • ${cleanTitle}`,
              mediaType: "clip",
              mediaPath: clip.mediaPath,
              folderPath: vidFolderPath || undefined,
              attributes: clipAttrs,
              mediaUrl: buildMediaUrl(rootPath, clip.mediaPath),
              thumbnailUrl: buildThumbnailUrl(rootPath, clip.mediaPath),
              aspectRatio: initialClipAspect,
              sizeSpan: isBig ? "big" : "small",
              tags: clipTags,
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

  const effectiveOnlyCensored = censoringEnabled && onlyCensored;

  // Total number of censored items in library (0 when censoring is disabled)
  const censoredCount = useMemo(
    () => (censoringEnabled ? items.filter(isCensoredMediaItem).length : 0),
    [items, censoringEnabled]
  );

  // All unique folder categories across items (filtered by onlyCensored mode)
  const allTags = useMemo(() => {
    const baseItems = effectiveOnlyCensored
      ? items.filter(isCensoredMediaItem)
      : items.filter((item) => !isCensoredMediaItem(item));
    const set = new Set<string>();
    baseItems.forEach((item) => {
      const folders = extractFolderCategories(item.mediaPath);
      folders.forEach((f) => set.add(f));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items, effectiveOnlyCensored]);

  // Counts per type (filtered by onlyCensored mode)
  const counts = useMemo(() => {
    const baseItems = effectiveOnlyCensored
      ? items.filter(isCensoredMediaItem)
      : items.filter((item) => !isCensoredMediaItem(item));
    const c = { all: baseItems.length, video: 0, clip: 0, image: 0, gif: 0, favorites: 0, uncategorized: 0 };
    baseItems.forEach((item) => {
      if (item.mediaType in c) c[item.mediaType as keyof typeof c]++;
      if (favorites.has(item.id)) c.favorites++;
      const folders = extractFolderCategories(item.mediaPath);
      if (folders.length === 0) c.uncategorized++;
    });
    return c;
  }, [items, favorites, effectiveOnlyCensored]);

  // Filtered & sorted items (when censoring is disabled or onlyCensored is off, hides all *_censored.* derivative files)
  const filteredItems = useMemo(() => {
    let result = items.filter((item) => {
      if (effectiveOnlyCensored) {
        if (!isCensoredMediaItem(item)) return false;
      } else {
        if (isCensoredMediaItem(item)) return false;
      }
      if (onlyFavorites && !favorites.has(item.id)) return false;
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
  }, [items, effectiveOnlyCensored, filterType, selectedTag, selectedAttributes, debouncedSearchQuery, onlyFavorites, favorites, sortOption]);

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
    censoredCount,
    // State
    isLoading,
    error,
    onlyCensored: effectiveOnlyCensored,
    setOnlyCensored,
    handleToggleOnlyCensored,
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
