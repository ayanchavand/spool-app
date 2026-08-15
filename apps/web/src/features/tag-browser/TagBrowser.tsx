import { useEffect, useMemo, useRef, useState, useDeferredValue, useTransition, memo } from "react";
import type { KeyboardEvent } from "react";
import type {
  JsonObject,
  ScannedVideo,
  VideoDetail as VideoDetailType,
  LibraryConfig,
  LibraryConfigField,
} from "@reference-vault/shared";

import { getVideoDetail, ApiError } from "../../lib/api";
import { useLazyThumbnail, usePrefetchOnHover } from "../video-browser/Uselazythumbnail";
import {
  Tag,
  Scissors,
  X,
  Film,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  Search,
  ArrowUpDown,
  Save,
} from "lucide-react";
import { EmptyState } from "../../components/ui/EmptyState";

interface TagBrowserProps {
  rootPath: string;
  videos: ScannedVideo[];
  onSelectVideo(video: ScannedVideo): void;
  libraryConfig?: LibraryConfig;
}

interface TaggedClip {
  clip: VideoDetailType["clips"][number];
  video: VideoDetailType;
  source: "clip" | "video";
}

type SortOption =
  | "name-asc"
  | "name-desc"
  | "fields-desc"
  | "fields-asc"
  | "source-video-first"
  | "source-clip-first";

type MatchMode = "all" | "any";

interface FilterPreset {
  id: string;
  name: string;
  videoTags: string[];
  clipTags: string[];
  categories: Record<string, string[]>;
  matchMode: MatchMode;
}

type SearchSuggestion = {
  category: string;
  value: string;
  type: "video-tag" | "clip-tag" | "custom";
  fieldType?: "video" | "clip";
};

const PRESETS_STORAGE_KEY = "reference-vault:tag-browser-presets";
const PAGE_SIZE = 48;

const SORT_LABELS: Record<SortOption, string> = {
  "name-asc": "Name (A\u2013Z)",
  "name-desc": "Name (Z\u2013A)",
  "fields-desc": "Most metadata",
  "fields-asc": "Least metadata",
  "source-video-first": "Main videos first",
  "source-clip-first": "Clips first",
};

function extractTags(metadata?: JsonObject): string[] {
  if (!metadata) {
    return [];
  }

  const tags = metadata.tags;

  if (typeof tags === "string") {
    return [tags];
  }

  if (!Array.isArray(tags)) {
    return [];
  }

  return tags.filter((item): item is string => typeof item === "string");
}

function tagsMatch(selected: string[], actual: string[], mode: MatchMode): boolean {
  if (selected.length === 0) return true;
  return mode === "all" ? selected.every((t) => actual.includes(t)) : selected.some((t) => actual.includes(t));
}

function formatTagCount(count: number): string {
  return `${count} clip${count === 1 ? "" : "s"}`;
}

function getTagColorClass(tag: string): string {
  const clean = tag.toLowerCase().trim();
  if (
    clean.includes("camera") ||
    clean.includes("angle") ||
    clean.includes("shot") ||
    clean.includes("lens")
  ) {
    return "border-cyan-500/30 bg-cyan-500/10 text-cyan-300 shadow-[0_0_10px_rgba(6,182,212,0.15)]";
  }
  if (
    clean.includes("light") ||
    clean.includes("warm") ||
    clean.includes("cool") ||
    clean.includes("color")
  ) {
    return "border-amber-500/30 bg-amber-500/10 text-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.15)]";
  }
  if (
    clean.includes("action") ||
    clean.includes("motion") ||
    clean.includes("speed") ||
    clean.includes("run") ||
    clean.includes("walk") ||
    clean.includes("jump")
  ) {
    return "border-purple-500/30 bg-purple-500/10 text-purple-300 shadow-[0_0_10px_rgba(139,92,246,0.15)]";
  }
  if (clean.includes("fight") || clean.includes("combat") || clean.includes("hit")) {
    return "border-rose-500/30 bg-rose-500/10 text-rose-300 shadow-[0_0_10px_rgba(244,63,94,0.15)]";
  }
  if (clean.includes("env") || clean.includes("nature") || clean.includes("forest")) {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.15)]";
  }
  return "border-white/[0.1] bg-white/[0.04] text-white/80 hover:border-amber-400/40";
}

function highlightMatch(text: string, query: string) {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const idx = text.toLowerCase().indexOf(trimmed.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded-sm bg-amber-400/30 text-amber-200">{text.slice(idx, idx + trimmed.length)}</mark>
      {text.slice(idx + trimmed.length)}
    </>
  );
}

const TagBrowserClipCard = memo(function TagBrowserClipCard({
  rootPath,
  entry,
  video,
  onSelect,
}: {
  rootPath: string;
  entry: TaggedClip;
  video?: ScannedVideo;
  onSelect(video: ScannedVideo): void;
}) {
  const mediaUrl = `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
    entry.clip.mediaPath,
  )}`;
  const posterUrl =
    video?.thumbnailPath && entry.source === "video"
      ? `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
          video.thumbnailPath,
        )}`
      : `/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
          entry.clip.mediaPath,
        )}`;
  const { containerRef, poster } = useLazyThumbnail({ mediaUrl, posterUrl });
  const prefetchHandlers = usePrefetchOnHover(mediaUrl);

  return (
    <button
      type="button"
      onClick={() => {
        if (video) {
          onSelect(video);
        }
      }}
      {...prefetchHandlers}
      className="group flex flex-col text-left overflow-hidden rounded-2xl border border-white/[0.06] bg-[#111316] hover:-translate-y-1 hover:border-amber-400/50 hover:shadow-[0_12px_36px_rgba(0,0,0,0.5)] transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0B0D] w-full"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-black/40" ref={containerRef}>
        {poster ? (
          <img
            src={poster}
            alt={entry.source === "video" ? "Video thumbnail" : "Clip thumbnail"}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-white/[0.03] text-sm text-white/30">
            Loading…
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2 p-3 w-full">
        <div className="min-w-0">
          <p className="truncate font-semibold text-white text-sm">{entry.clip.mediaPath.split("/").pop()}</p>
          <p className="truncate text-xs text-white/50">{typeof entry.video.metadata?.title === "string" && entry.video.metadata.title.trim() ? entry.video.metadata.title.trim() : (entry.video.relativePath.split("/").pop() || entry.video.relativePath)}</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[0.6rem] text-white/60">
            {entry.source === "clip" ? <Scissors className="h-3 w-3" /> : <Film className="h-3 w-3" />}
            {entry.source === "clip" ? "clip" : "main video"}
          </span>
          <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[0.6rem] text-white/60">
            {entry.clip.metadata ? Object.keys(entry.clip.metadata).length : 0} fields
          </span>
        </div>

        {/* Render Active Configured Fields Badges */}
        {entry.clip.metadata && (
          <div className="flex flex-wrap gap-1 mt-1 border-t border-white/[0.04] pt-1.5">
            {Object.entries(entry.clip.metadata)
              .filter(([key]) => key !== "tags" && key !== "notes" && key !== "rating")
              .slice(0, 3)
              .map(([key, value]) => {
                const displayVal = Array.isArray(value) ? value.join(", ") : String(value);
                const colorClass = getTagColorClass(key);
                return (
                  <span
                    key={key}
                    className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.2 font-mono text-[0.58rem] ${colorClass}`}
                  >
                    <span className="font-semibold">{key}:</span>
                    <span className="truncate max-w-[4rem]">{displayVal}</span>
                  </span>
                );
              })}
          </div>
        )}
      </div>
    </button>
  );
});

export function TagBrowser({ rootPath, videos, onSelectVideo, libraryConfig }: TagBrowserProps) {
  const videoMap = useMemo(() => {
    return new Map(videos.map((v) => [v.relativePath, v]));
  }, [videos]);

  const [videoDetails, setVideoDetails] = useState<VideoDetailType[]>([]);
  const [selectedVideoTags, setSelectedVideoTags] = useState<string[]>([]);
  const [selectedClipTags, setSelectedClipTags] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<Record<string, string[]>>({});
  const [matchMode, setMatchMode] = useState<MatchMode>("all");
  const [sortBy, setSortBy] = useState<SortOption>("name-asc");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Search input state
  const [searchQuery, setSearchQuery] = useState("");
  const deferredQuery = useDeferredValue(searchQuery);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const searchRef = useRef<HTMLDivElement>(null);

  // Saved filter presets (persisted locally)
  const [presets, setPresets] = useState<FilterPreset[]>([]);
  const [presetNameDraft, setPresetNameDraft] = useState("");

  // Incremental rendering for large result sets
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Collapsible categories state
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>(() => {
    return {
      "Video Tags": false,
      "Clip Tags": false,
    };
  });

  function toggleCategoryPanel(catName: string) {
    setCollapsedCategories((prev) => ({
      ...prev,
      [catName]: prev[catName] === false ? true : false, // custom fields default to true (collapsed) if undefined
    }));
  }

  function isCollapsed(catName: string): boolean {
    return collapsedCategories[catName] !== false; // collapsed if true or undefined
  }

  // Click outside search suggestion list dropdown
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsSearchFocused(false);
        setActiveSuggestionIndex(-1);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Load saved presets from local storage on mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setPresets(parsed as FilterPreset[]);
        }
      }
    } catch {
      // localStorage unavailable or corrupted — start with no presets
    }
  }, []);

  useEffect(() => {
    setIsLoading(true);
    setError(null);
    const uniqueMap = new Map<string, VideoDetailType>();
    for (const v of ((videos || []) as unknown as VideoDetailType[])) {
      if (v && v.relativePath && !uniqueMap.has(v.relativePath.toLowerCase())) {
        uniqueMap.set(v.relativePath.toLowerCase(), v);
      }
    }
    setVideoDetails(Array.from(uniqueMap.values()));
    setSelectedVideoTags([]);
    setSelectedClipTags([]);
    setSelectedCategories({});
    setIsLoading(false);
  }, [videos]);

  // Reset incremental render window whenever the effective result set changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [selectedVideoTags, selectedClipTags, selectedCategories, matchMode, sortBy]);

  const { videoTagsList, clipTagsList } = useMemo(() => {
    const vTags = new Set<string>();
    const cTags = new Set<string>();
    for (const detail of videoDetails) {
      extractTags(detail.metadata).forEach((t) => vTags.add(t));
      for (const clip of detail.clips) {
        extractTags(clip.metadata).forEach((t) => cTags.add(t));
      }
    }
    return {
      videoTagsList: Array.from(vTags).sort((left, right) =>
        left.localeCompare(right, undefined, { sensitivity: "base" }),
      ),
      clipTagsList: Array.from(cTags).sort((left, right) =>
        left.localeCompare(right, undefined, { sensitivity: "base" }),
      ),
    };
  }, [videoDetails]);

  const videoTagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const detail of videoDetails) {
      const vTags = extractTags(detail.metadata);
      const countToAdd = detail.clips.length === 0 ? 1 : detail.clips.length;
      for (const tag of vTags) {
        counts[tag] = (counts[tag] || 0) + countToAdd;
      }
    }
    return counts;
  }, [videoDetails]);

  const clipTagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const detail of videoDetails) {
      const seenClips = new Set<string>();
      for (const clip of detail.clips) {
        const key = clip.mediaPath.toLowerCase();
        if (seenClips.has(key)) continue;
        seenClips.add(key);

        const cTags = extractTags(clip.metadata);
        for (const tag of cTags) {
          counts[tag] = (counts[tag] || 0) + 1;
        }
      }
    }
    return counts;
  }, [videoDetails]);

  // Calculate counts for dynamic structured fields
  const categoryCounts = useMemo(() => {
    const counts: Record<string, Record<string, number>> = {};

    libraryConfig?.fields.forEach((field) => {
      counts[field.name] = {};
      field.values.forEach((val) => {
        const fieldMap = counts[field.name];
        if (fieldMap) {
          fieldMap[val] = 0;
        }
      });
    });

    for (const detail of videoDetails) {
      const videoFields = libraryConfig?.fields.filter((f) => f.type === "video") ?? [];
      const countToAdd = detail.clips.length === 0 ? 1 : detail.clips.length;
      videoFields.forEach((field) => {
        const val = detail.metadata?.[field.name];
        if (val) {
          const vals = Array.isArray(val) ? val : [val];
          vals.forEach((v) => {
            const vStr = String(v);
            const fieldCounts = counts[field.name];
            if (fieldCounts && fieldCounts[vStr] !== undefined) {
              fieldCounts[vStr] += countToAdd;
            }
          });
        }
      });

      const clipFields = libraryConfig?.fields.filter((f) => f.type === "clip") ?? [];
      const seenClips = new Set<string>();
      detail.clips.forEach((clip) => {
        const key = clip.mediaPath.toLowerCase();
        if (seenClips.has(key)) return;
        seenClips.add(key);

        clipFields.forEach((field) => {
          const val = clip.metadata?.[field.name];
          if (val) {
            const vals = Array.isArray(val) ? val : [val];
            vals.forEach((v) => {
              const vStr = String(v);
              const fieldCounts = counts[field.name];
              if (fieldCounts && fieldCounts[vStr] !== undefined) {
                fieldCounts[vStr] += 1;
              }
            });
          }
        });
      });
    }

    return counts;
  }, [videoDetails, libraryConfig]);

  const matchedClips = useMemo(() => {
    const list: TaggedClip[] = [];
    const seenMediaPaths = new Set<string>();

    const configuredVideoFields = libraryConfig?.fields.filter((f) => f.type === "video") ?? [];
    const configuredClipFields = libraryConfig?.fields.filter((f) => f.type === "clip") ?? [];

    for (const detail of videoDetails) {
      // 1. Check flat video tags
      const vTags = extractTags(detail.metadata);
      const matchesVideoTags = tagsMatch(selectedVideoTags, vTags, matchMode);
      if (!matchesVideoTags) continue;

      // 2. Check video-level dynamic categories
      let matchesVideoCategories = true;
      for (const field of configuredVideoFields) {
        const selectedVals = selectedCategories[field.name] || [];
        if (selectedVals.length === 0) continue;
        const actual = detail.metadata?.[field.name];
        if (actual === undefined || actual === null) {
          matchesVideoCategories = false;
          break;
        }
        if (Array.isArray(actual)) {
          if (!selectedVals.some((v) => actual.includes(v))) {
            matchesVideoCategories = false;
            break;
          }
        } else {
          if (!selectedVals.includes(String(actual))) {
            matchesVideoCategories = false;
            break;
          }
        }
      }
      if (!matchesVideoCategories) continue;

      if (detail.clips.length === 0) {
        // Video has 0 clips. Include main video if no clip-level filters are selected.
        const hasClipFilters =
          selectedClipTags.length > 0 ||
          configuredClipFields.some((field) => (selectedCategories[field.name] || []).length > 0);

        if (!hasClipFilters) {
          const pathKey = detail.mainVideoPath.toLowerCase();
          if (!seenMediaPaths.has(pathKey)) {
            seenMediaPaths.add(pathKey);
            list.push({
              clip: {
                mediaPath: detail.mainVideoPath,
                metadata: detail.metadata,
              },
              video: detail,
              source: "video",
            });
          }
        }
      } else {
        for (const clip of detail.clips) {
          // 3. Check flat clip tags
          const cTags = extractTags(clip.metadata);
          const matchesClipTags = tagsMatch(selectedClipTags, cTags, matchMode);
          if (!matchesClipTags) continue;

          // 4. Check clip-level dynamic categories
          let matchesClipCategories = true;
          for (const field of configuredClipFields) {
            const selectedVals = selectedCategories[field.name] || [];
            if (selectedVals.length === 0) continue;
            const actual = clip.metadata?.[field.name];
            if (actual === undefined || actual === null) {
              matchesClipCategories = false;
              break;
            }
            if (Array.isArray(actual)) {
              if (!selectedVals.some((v) => actual.includes(v))) {
                matchesClipCategories = false;
                break;
              }
            } else {
              if (!selectedVals.includes(String(actual))) {
                matchesClipCategories = false;
                break;
              }
            }
          }
          if (!matchesClipCategories) continue;

          const pathKey = clip.mediaPath.toLowerCase();
          if (!seenMediaPaths.has(pathKey)) {
            seenMediaPaths.add(pathKey);
            const source = clip.metadata ? ("clip" as const) : ("video" as const);
            list.push({ clip, video: detail, source });
          }
        }
      }
    }
    return list;
  }, [videoDetails, selectedVideoTags, selectedClipTags, selectedCategories, matchMode, libraryConfig]);

  // Apply the chosen sort without mutating the base matched list
  const sortedMatchedClips = useMemo(() => {
    const list = [...matchedClips];
    const nameOf = (entry: TaggedClip) =>
      (entry.clip.mediaPath.split("/").pop() || entry.clip.mediaPath).toLowerCase();
    const fieldsOf = (entry: TaggedClip) => (entry.clip.metadata ? Object.keys(entry.clip.metadata).length : 0);

    switch (sortBy) {
      case "name-asc":
        list.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
        break;
      case "name-desc":
        list.sort((a, b) => nameOf(b).localeCompare(nameOf(a)));
        break;
      case "fields-desc":
        list.sort((a, b) => fieldsOf(b) - fieldsOf(a));
        break;
      case "fields-asc":
        list.sort((a, b) => fieldsOf(a) - fieldsOf(b));
        break;
      case "source-video-first":
        list.sort((a, b) => (a.source === b.source ? 0 : a.source === "video" ? -1 : 1));
        break;
      case "source-clip-first":
        list.sort((a, b) => (a.source === b.source ? 0 : a.source === "clip" ? -1 : 1));
        break;
    }
    return list;
  }, [matchedClips, sortBy]);

  // Only render a page's worth of cards at a time; grow the window as the user scrolls
  const visibleClips = useMemo(
    () => sortedMatchedClips.slice(0, visibleCount),
    [sortedMatchedClips, visibleCount],
  );

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    if (visibleCount >= sortedMatchedClips.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, sortedMatchedClips.length));
        }
      },
      { rootMargin: "600px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [sortedMatchedClips.length, visibleCount]);

  // All Search Suggestions
  const searchSuggestions = useMemo(() => {
    const list: SearchSuggestion[] = [];

    videoTagsList.forEach((tag) => {
      list.push({ category: "Video Tags", value: tag, type: "video-tag" });
    });

    clipTagsList.forEach((tag) => {
      list.push({ category: "Clip Tags", value: tag, type: "clip-tag" });
    });

    libraryConfig?.fields.forEach((field) => {
      field.values.forEach((val) => {
        list.push({
          category: field.name,
          value: val,
          type: "custom",
          fieldType: field.type,
        });
      });
    });

    return list;
  }, [videoTagsList, clipTagsList, libraryConfig]);

  // Filtered Search Suggestions (deferred so typing stays snappy on huge tag lists)
  const filteredSuggestions = useMemo(() => {
    const query = deferredQuery.trim().toLowerCase();
    if (!query) return searchSuggestions;

    return searchSuggestions.filter(
      (item) =>
        item.value.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query),
    );
  }, [searchSuggestions, deferredQuery]);

  const suggestionIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    filteredSuggestions.forEach((item, idx) => {
      map.set(`${item.category}:::${item.value}`, idx);
    });
    return map;
  }, [filteredSuggestions]);

  // Grouped suggestions
  const groupedSuggestions = useMemo(() => {
    const groups: Record<string, typeof filteredSuggestions> = {};
    filteredSuggestions.forEach((item) => {
      if (!groups[item.category]) {
        groups[item.category] = [];
      }
      groups[item.category]!.push(item);
    });
    return groups;
  }, [filteredSuggestions]);

  const isFilterActive =
    selectedVideoTags.length > 0 ||
    selectedClipTags.length > 0 ||
    Object.values(selectedCategories).some((vals) => vals.length > 0);

  function toggleVideoTag(tag: string) {
    startTransition(() => {
      setSelectedVideoTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
    });
  }

  function toggleClipTag(tag: string) {
    startTransition(() => {
      setSelectedClipTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
    });
  }

  function toggleCategoryValue(fieldName: string, value: string) {
    startTransition(() => {
      setSelectedCategories((prev) => {
        const current = prev[fieldName] || [];
        const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
        return { ...prev, [fieldName]: next };
      });
    });
  }

  function toggleSuggestion(item: SearchSuggestion) {
    if (item.type === "video-tag") {
      toggleVideoTag(item.value);
    } else if (item.type === "clip-tag") {
      toggleClipTag(item.value);
    } else {
      toggleCategoryValue(item.category, item.value);
    }
  }

  function clearAllFilters() {
    startTransition(() => {
      setSelectedVideoTags([]);
      setSelectedClipTags([]);
      setSelectedCategories({});
    });
  }

  function persistPresets(next: FilterPreset[]) {
    setPresets(next);
    try {
      window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // storage may be unavailable (private browsing, quota) — the UI still works this session
    }
  }

  function saveCurrentAsPreset() {
    const name = presetNameDraft.trim();
    if (!name) return;
    const preset: FilterPreset = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      videoTags: selectedVideoTags,
      clipTags: selectedClipTags,
      categories: selectedCategories,
      matchMode,
    };
    persistPresets([...presets, preset]);
    setPresetNameDraft("");
  }

  function applyPreset(preset: FilterPreset) {
    startTransition(() => {
      setSelectedVideoTags(preset.videoTags);
      setSelectedClipTags(preset.clipTags);
      setSelectedCategories(preset.categories);
      setMatchMode(preset.matchMode);
    });
  }

  function deletePreset(id: string) {
    persistPresets(presets.filter((p) => p.id !== id));
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!isSearchFocused || filteredSuggestions.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveSuggestionIndex((prev) => Math.min(prev + 1, filteredSuggestions.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveSuggestionIndex((prev) => Math.max(prev - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = filteredSuggestions[activeSuggestionIndex] ?? filteredSuggestions[0];
      if (item) toggleSuggestion(item);
    } else if (event.key === "Escape") {
      setIsSearchFocused(false);
      setActiveSuggestionIndex(-1);
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-7rem)] flex-col gap-5 bg-[#0A0B0D] text-white">
      <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.06] bg-[#111316] px-4 py-4 sm:px-5 sm:py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-mono text-[0.65rem] uppercase tracking-[0.3em] text-amber-300/80">
            Vault / Tags
          </p>
          <p className="mt-1 text-lg font-semibold tracking-tight text-white sm:text-xl">
            Browse clips and main videos by tags and dynamic categories.
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-300">
          {error}
        </p>
      )}

      <section className="rounded-2xl border border-white/[0.06] bg-[#111316] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.04] pb-4">
          <div>
            <p className="font-mono text-[0.65rem] uppercase tracking-[0.3em] text-amber-300/80">
              Filter Library
            </p>
            <p className="mt-1 text-sm text-white/50">
              Search or expand categories below to filter matching reference clips and main videos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Match mode toggle */}
            <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-white/[0.02] p-0.5 text-[0.62rem] font-semibold">
              <button
                type="button"
                onClick={() => startTransition(() => setMatchMode("all"))}
                title="Every selected tag must be present"
                className={`rounded-md px-2 py-1 transition ${
                  matchMode === "all" ? "bg-amber-400/15 text-amber-300" : "text-white/50 hover:text-white/80"
                }`}
              >
                Match All
              </button>
              <button
                type="button"
                onClick={() => startTransition(() => setMatchMode("any"))}
                title="Any selected tag may be present"
                className={`rounded-md px-2 py-1 transition ${
                  matchMode === "any" ? "bg-amber-400/15 text-amber-300" : "text-white/50 hover:text-white/80"
                }`}
              >
                Match Any
              </button>
            </div>

            {/* Sort control */}
            <div className="relative">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="appearance-none rounded-lg border border-white/[0.08] bg-white/[0.02] py-1.5 pl-2.5 pr-7 text-[0.65rem] font-medium text-white/70 hover:text-white focus:border-amber-400/50 focus:outline-none"
              >
                {(Object.keys(SORT_LABELS) as SortOption[]).map((key) => (
                  <option key={key} value={key} className="bg-[#14171B] text-white">
                    {SORT_LABELS[key]}
                  </option>
                ))}
              </select>
              <ArrowUpDown className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-white/40" />
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-xs font-medium text-white/50">
              <SlidersHorizontal className="h-3 w-3" />
              {matchedClips.length} matched
              {isPending && <span className="ml-0.5 animate-pulse text-amber-300">…</span>}
            </span>
          </div>
        </div>

        {/* Input box with suggestions dropdown */}
        <div ref={searchRef} className="relative w-full max-w-xl">
          <label htmlFor="tag-search" className="sr-only">Search tags and categories</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
            <input
              id="tag-search"
              type="text"
              placeholder="Search tags, categories, or values..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setIsSearchFocused(true);
                setActiveSuggestionIndex(-1);
              }}
              onFocus={() => setIsSearchFocused(true)}
              onKeyDown={handleSearchKeyDown}
              role="combobox"
              aria-expanded={isSearchFocused}
              aria-controls="tag-search-listbox"
              autoComplete="off"
              className="w-full rounded-xl border border-white/[0.08] bg-[#14171B] py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-white/30 focus:border-amber-400/50 focus:outline-none focus:ring-1 focus:ring-amber-400/50"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setActiveSuggestionIndex(-1);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white/70"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Search Dropdown overlay */}
          {isSearchFocused && (
            <div
              id="tag-search-listbox"
              role="listbox"
              className="absolute left-0 right-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#14171B]/95 p-2 shadow-2xl backdrop-blur-md animate-[rv-fade-up_0.15s_ease-out]"
            >
              {Object.keys(groupedSuggestions).length === 0 ? (
                <div className="px-4 py-3 text-center text-xs text-white/40">
                  No matching tags or categories found.
                </div>
              ) : (
                Object.entries(groupedSuggestions).map(([category, items]) => (
                  <div key={category} className="mb-2 last:mb-0">
                    <span className="block px-3 py-1 font-mono text-[0.55rem] uppercase tracking-wider text-white/30">
                      {category}
                    </span>
                    <div className="space-y-0.5 mt-1">
                      {items.map((item) => {
                        let isSelected = false;
                        if (item.type === "video-tag") {
                          isSelected = selectedVideoTags.includes(item.value);
                        } else if (item.type === "clip-tag") {
                          isSelected = selectedClipTags.includes(item.value);
                        } else {
                          isSelected = (selectedCategories[item.category] || []).includes(item.value);
                        }
                        const flatIdx = suggestionIndexMap.get(`${item.category}:::${item.value}`);
                        const isActive = flatIdx === activeSuggestionIndex;

                        return (
                          <button
                            key={item.value}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onMouseEnter={() => setActiveSuggestionIndex(flatIdx ?? -1)}
                            onClick={() => toggleSuggestion(item)}
                            className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs transition ${
                              isSelected
                                ? "bg-amber-400/10 text-amber-300 font-semibold"
                                : isActive
                                  ? "bg-white/[0.08] text-white"
                                  : "text-white/80 hover:bg-white/[0.04]"
                            }`}
                          >
                            <span>{highlightMatch(item.value, deferredQuery)}</span>
                            {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Active Filters Pills List */}
        {isFilterActive && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.04] bg-[#14171B]/30 p-2.5">
            <span className="font-mono text-[0.55rem] uppercase tracking-wider text-white/30 mr-1.5">
              Active filters ({matchMode === "all" ? "match all" : "match any"}):
            </span>
            {selectedVideoTags.map((tag) => (
              <span
                key={`active-v-${tag}`}
                className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/[0.06] pl-2.5 pr-1 py-0.5 text-[0.62rem] text-amber-300 font-medium"
              >
                <span>{tag}</span>
                <button
                  type="button"
                  onClick={() => toggleVideoTag(tag)}
                  className="rounded-full p-0.5 hover:bg-amber-400/25 text-amber-400/70 hover:text-amber-300 transition"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ))}
            {selectedClipTags.map((tag) => (
              <span
                key={`active-c-${tag}`}
                className="inline-flex items-center gap-1 rounded-full border border-sky-400/30 bg-sky-400/[0.06] pl-2.5 pr-1 py-0.5 text-[0.62rem] text-sky-300 font-medium"
              >
                <span>{tag}</span>
                <button
                  type="button"
                  onClick={() => toggleClipTag(tag)}
                  className="rounded-full p-0.5 hover:bg-sky-400/25 text-sky-400/70 hover:text-sky-300 transition"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ))}
            {Object.entries(selectedCategories).map(([category, vals]) =>
              vals.map((val) => (
                <span
                  key={`active-cat-${category}-${val}`}
                  className="inline-flex items-center gap-1 rounded-full border border-purple-400/30 bg-purple-400/[0.06] pl-2.5 pr-1 py-0.5 text-[0.62rem] text-purple-300 font-medium"
                >
                  <span className="opacity-75">{category}:</span>
                  <span className="font-semibold">{val}</span>
                  <button
                    type="button"
                    onClick={() => toggleCategoryValue(category, val)}
                    className="rounded-full p-0.5 hover:bg-purple-400/25 text-purple-400/70 hover:text-purple-300 transition"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              )),
            )}
            <button
              type="button"
              onClick={clearAllFilters}
              className="ml-auto text-[0.58rem] font-semibold text-rose-400 hover:text-rose-300 uppercase tracking-wider px-2 py-0.5 transition"
            >
              Clear all
            </button>
          </div>
        )}

        {/* Saved filter presets */}
        {(presets.length > 0 || isFilterActive) && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.04] bg-[#14171B]/30 p-2.5">
            <span className="font-mono text-[0.55rem] uppercase tracking-wider text-white/30 shrink-0">
              Presets:
            </span>
            {presets.length === 0 && (
              <span className="text-[0.65rem] text-white/30 italic">No saved presets yet</span>
            )}
            {presets.map((preset) => (
              <span
                key={preset.id}
                className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/[0.06] pl-2.5 pr-1 py-0.5 text-[0.62rem] text-emerald-300 font-medium"
              >
                <button type="button" onClick={() => applyPreset(preset)} className="hover:underline">
                  {preset.name}
                </button>
                <button
                  type="button"
                  onClick={() => deletePreset(preset.id)}
                  aria-label={`Delete preset ${preset.name}`}
                  className="rounded-full p-0.5 hover:bg-emerald-400/25 text-emerald-400/70 hover:text-emerald-300 transition"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ))}
            {isFilterActive && (
              <div className="ml-auto flex items-center gap-1.5">
                <input
                  type="text"
                  value={presetNameDraft}
                  onChange={(e) => setPresetNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveCurrentAsPreset();
                  }}
                  placeholder="Preset name…"
                  className="w-32 rounded-lg border border-white/[0.08] bg-[#14171B] px-2 py-1 text-[0.65rem] text-white placeholder:text-white/30 focus:border-emerald-400/50 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={saveCurrentAsPreset}
                  disabled={!presetNameDraft.trim()}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2 py-1 text-[0.62rem] font-semibold text-emerald-300 hover:bg-emerald-400/20 disabled:cursor-not-allowed disabled:opacity-40 transition"
                >
                  <Save className="h-3 w-3" /> Save
                </button>
              </div>
            )}
          </div>
        )}

        {/* Collapsible Categories Grid */}
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 pt-2">
          {/* Card: Video Tags */}
          <div className="flex flex-col rounded-xl border border-white/[0.06] bg-[#14171B]/40 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleCategoryPanel("Video Tags")}
              className="flex items-center justify-between w-full p-3 font-semibold text-left border-b border-white/[0.04] bg-white/[0.02] hover:bg-white/[0.04] transition"
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs uppercase tracking-wider text-amber-300">
                  Video Tags
                </span>
                {selectedVideoTags.length > 0 && (
                  <span className="rounded bg-amber-400/25 px-1.5 py-0.5 text-[0.58rem] font-bold text-amber-300">
                    {selectedVideoTags.length}
                  </span>
                )}
              </div>
              {isCollapsed("Video Tags") ? (
                <ChevronRight className="h-3.5 w-3.5 text-white/50" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-white/50" />
              )}
            </button>
            {!isCollapsed("Video Tags") && (
              <div className="p-3 overflow-y-auto max-h-48 flex flex-wrap gap-1.5 animate-[rv-slide-down_0.2s_ease-out]">
                {isLoading ? (
                  <div className="h-6 w-full rounded bg-white/[0.03] animate-pulse" />
                ) : videoTagsList.length === 0 ? (
                  <span className="text-[0.68rem] text-white/30 italic">No tags</span>
                ) : (
                  videoTagsList.map((tag) => {
                    const isSelected = selectedVideoTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleVideoTag(tag)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.68rem] transition ${
                          isSelected
                            ? "border-amber-400 bg-amber-400/10 text-amber-300 font-semibold"
                            : "border-white/[0.08] bg-white/[0.02] text-white/70 hover:bg-white/[0.05]"
                        }`}
                      >
                        <span>{tag}</span>
                        <span className="opacity-40 font-mono text-[0.58rem]">
                          ({videoTagCounts[tag] || 0})
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Card: Clip Tags */}
          <div className="flex flex-col rounded-xl border border-white/[0.06] bg-[#14171B]/40 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleCategoryPanel("Clip Tags")}
              className="flex items-center justify-between w-full p-3 font-semibold text-left border-b border-white/[0.04] bg-white/[0.02] hover:bg-white/[0.04] transition"
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs uppercase tracking-wider text-sky-300">
                  Clip Tags
                </span>
                {selectedClipTags.length > 0 && (
                  <span className="rounded bg-sky-400/25 px-1.5 py-0.5 text-[0.58rem] font-bold text-sky-300">
                    {selectedClipTags.length}
                  </span>
                )}
              </div>
              {isCollapsed("Clip Tags") ? (
                <ChevronRight className="h-3.5 w-3.5 text-white/50" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-white/50" />
              )}
            </button>
            {!isCollapsed("Clip Tags") && (
              <div className="p-3 overflow-y-auto max-h-48 flex flex-wrap gap-1.5 animate-[rv-slide-down_0.2s_ease-out]">
                {isLoading ? (
                  <div className="h-6 w-full rounded bg-white/[0.03] animate-pulse" />
                ) : clipTagsList.length === 0 ? (
                  <span className="text-[0.68rem] text-white/30 italic">No tags</span>
                ) : (
                  clipTagsList.map((tag) => {
                    const isSelected = selectedClipTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleClipTag(tag)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.68rem] transition ${
                          isSelected
                            ? "border-sky-400 bg-sky-400/10 text-sky-300 font-semibold"
                            : "border-white/[0.08] bg-white/[0.02] text-white/70 hover:bg-white/[0.05]"
                        }`}
                      >
                        <span>{tag}</span>
                        <span className="opacity-40 font-mono text-[0.58rem]">
                          ({clipTagCounts[tag] || 0})
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Cards for Dynamic categories */}
          {libraryConfig?.fields.map((field) => {
            const activeCount = (selectedCategories[field.name] || []).length;
            const valuesCount = categoryCounts[field.name] || {};
            return (
              <div
                key={field.name}
                className="flex flex-col rounded-xl border border-white/[0.06] bg-[#14171B]/40 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleCategoryPanel(field.name)}
                  className="flex items-center justify-between w-full p-3 font-semibold text-left border-b border-white/[0.04] bg-white/[0.02] hover:bg-white/[0.04] transition"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs uppercase tracking-wider text-purple-300">
                      {field.name}
                    </span>
                    <span className="font-mono text-[0.58rem] text-white/30">
                      ({field.type})
                    </span>
                    {activeCount > 0 && (
                      <span className="rounded bg-purple-400/25 px-1.5 py-0.5 text-[0.58rem] font-bold text-purple-300">
                        {activeCount}
                      </span>
                    )}
                  </div>
                  {isCollapsed(field.name) ? (
                    <ChevronRight className="h-3.5 w-3.5 text-white/50" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-white/50" />
                  )}
                </button>
                {!isCollapsed(field.name) && (
                  <div className="p-3 overflow-y-auto max-h-48 flex flex-wrap gap-1.5 animate-[rv-slide-down_0.2s_ease-out]">
                    {field.values.map((val) => {
                      const isSelected = (selectedCategories[field.name] || []).includes(val);
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => toggleCategoryValue(field.name, val)}
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.68rem] transition ${
                            isSelected
                              ? "border-purple-400 bg-purple-400/10 text-purple-300 font-semibold"
                              : "border-white/[0.08] bg-white/[0.02] text-white/70 hover:bg-white/[0.05]"
                          }`}
                        >
                          <span>{val}</span>
                          <span className="opacity-40 font-mono text-[0.58rem]">
                            ({valuesCount[val] || 0})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Matches Area */}
        <div className="pt-4 border-t border-white/[0.04]">
          {!isFilterActive ? (
            <EmptyState
              icon={<Tag />}
              title="Select or Search Tags"
              description="Choose tags or dynamic categories above to filter reference clips and main videos."
            />
          ) : matchedClips.length === 0 ? (
            <EmptyState
              icon={<Film />}
              title="No Matching Videos or Clips"
              description={
                matchMode === "all"
                  ? "No media matches every selected filter. Try switching to “Match Any” for broader results."
                  : "No media content matches the active combination of selected filters."
              }
            />
          ) : (
            <>
              <div
                className="grid grid-cols-1 min-[450px]:grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 transition-opacity duration-200"
                style={isPending ? { opacity: 0.6 } : undefined}
              >
                {visibleClips.map((entry) => {
                  const scannedVideo = videoMap.get(entry.video.relativePath);
                  return (
                    <TagBrowserClipCard
                      key={`${entry.video.relativePath}:${entry.clip.mediaPath}`}
                      rootPath={rootPath}
                      entry={entry}
                      video={scannedVideo}
                      onSelect={onSelectVideo}
                    />
                  );
                })}
              </div>

              {visibleCount < sortedMatchedClips.length && (
                <div ref={sentinelRef} className="flex items-center justify-center py-6 text-xs text-white/30">
                  Loading more…
                </div>
              )}

              <p className="pt-3 text-center text-[0.65rem] text-white/30">
                Showing {visibleClips.length} of {sortedMatchedClips.length}
              </p>
            </>
          )}
        </div>
      </section>
    </div>
  );
}