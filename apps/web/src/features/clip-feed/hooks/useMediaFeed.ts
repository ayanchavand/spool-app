import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { scanMedia, scanLibrary, ApiError } from "../../../lib/api";
import { useFeature } from "../../../lib/featuresContext";
import type { FeedMediaItem, FeedMediaType, SortOption, GridDensity } from "../types";
import { getInitialAspectRatio, shuffleArray, buildMediaUrl, buildThumbnailUrl, feedAspectRatioCache, extractFolderCategories } from "../utils";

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

      const [mediaRes, libraryRes] = await Promise.all([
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

      // If BOTH calls failed, show an error instead of silent empty state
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

          mediaItems.push({
            id: `media-${item.relativePath}`,
            title: cleanTitle,
            mediaType: type,
            mediaPath: item.relativePath,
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
          vid.clips.forEach((clip, cIdx) => {
            const clipName = clip.mediaPath.split("/").pop() || `Clip ${cIdx + 1}`;
            const cleanTitle = clipName.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
            const isBig = (vIdx + cIdx) % 5 === 0;

            const clipTags: string[] = [];
            if (vid.metadata?.tags && Array.isArray(vid.metadata.tags)) {
              clipTags.push(...(vid.metadata.tags as string[]));
            }

            const initialClipAspect = getInitialAspectRatio({ mediaPath: clip.mediaPath, mediaType: "clip" });

            mediaItems.push({
              id: `clip-${clip.mediaPath}`,
              title: `${vid.relativePath.split("/").pop() || "Video"} • ${cleanTitle}`,
              mediaType: "clip",
              mediaPath: clip.mediaPath,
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

      console.log('Total feed items assembled:', mediaItems.length);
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
  }, [items, effectiveOnlyCensored, filterType, selectedTag, debouncedSearchQuery, onlyFavorites, favorites, sortOption]);

  const visibleItems = useMemo(() => filteredItems.slice(0, visibleLimit), [filteredItems, visibleLimit]);

  const hasActiveFilters =
    filterType !== "all" || onlyFavorites || selectedTag !== null || debouncedSearchQuery.trim() !== "";

  const handleShuffle = useCallback(() => {
    setSortOption("shuffle");
    setItems((prev) => shuffleArray(prev));
    setVisibleLimit(INITIAL_BATCH_SIZE);
  }, []);

  const handleClearAllFilters = useCallback(() => {
    setFilterType("all");
    setOnlyFavorites(false);
    setSelectedTag(null);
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
