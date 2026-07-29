import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import type { ScannedMediaItem, ScannedVideo, ScannedClip } from "@reference-vault/shared";
import { scanMedia, scanLibrary, ApiError } from "../../lib/api";
import {
  Sparkles,
  Shuffle,
  Filter,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  X,
  Tag as TagIcon,
  Video,
  Film,
  RefreshCw,
  Search,
  ExternalLink,
} from "lucide-react";

interface ClipFeedProps {
  rootPath: string;
}

export interface VideoClipItem {
  id: string;
  title: string;
  source: "refvault_media" | "library_clip";
  mediaPath: string;
  videoUrl: string;
  aspectRatio: "16:9" | "9:16" | "4:3" | "1:1";
  sizeSpan: "small" | "big"; // small card vs big featured card
  tags: string[];
  durationStr?: string;
  videoRelPath?: string;
}

function buildMediaUrl(rootPath: string, relativePath: string): string {
  return `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(relativePath)}`;
}

function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export function ClipFeed({ rootPath }: ClipFeedProps) {
  const [items, setItems] = useState<VideoClipItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterSource, setFilterSource] = useState<"all" | "refvault_media" | "library_clip">("refvault_media");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeModalItem, setActiveModalItem] = useState<VideoClipItem | null>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const videoRefs = useRef<{ [key: string]: HTMLVideoElement | null }>({});

  const loadFeedData = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const [mediaRes, libraryRes] = await Promise.all([
        scanMedia(rootPath).catch(() => null),
        scanLibrary(rootPath).catch(() => null),
      ]);

      const clipItems: VideoClipItem[] = [];

      // 1. Process items from refvault_media/videos
      if (mediaRes && mediaRes.items) {
        const mediaVideos = mediaRes.items.filter((item) => {
          const lower = item.relativePath.toLowerCase();
          return item.type === "video" || lower.includes("refvault_media/videos") || lower.includes("refvault_media/video");
        });

        mediaVideos.forEach((item, idx) => {
          const filename = item.relativePath.split("/").pop() || `Video ${idx + 1}`;
          const cleanTitle = filename.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");

          // Assign alternating / dynamic aspect ratios and sizes for Pinterest feel
          // 16:9 widescreen vs 9:16 portrait shorts vs square
          const isPortrait = idx % 3 === 1;
          const isSquare = idx % 5 === 4;
          const isBig = idx % 4 === 0;

          let aspect: "16:9" | "9:16" | "4:3" | "1:1" = "16:9";
          if (isPortrait) aspect = "9:16";
          else if (isSquare) aspect = "1:1";

          clipItems.push({
            id: `media-${item.relativePath}`,
            title: cleanTitle,
            source: "refvault_media",
            mediaPath: item.relativePath,
            videoUrl: buildMediaUrl(rootPath, item.relativePath),
            aspectRatio: aspect,
            sizeSpan: isBig ? "big" : "small",
            tags: item.tags || [],
          });
        });
      }

      // 2. Process clips from library (refvault_videos)
      if (libraryRes && libraryRes.videos) {
        libraryRes.videos.forEach((vid, vIdx) => {
          vid.clips.forEach((clip, cIdx) => {
            const clipName = clip.mediaPath.split("/").pop() || `Clip ${cIdx + 1}`;
            const cleanTitle = clipName.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");

            const isPortrait = (vIdx + cIdx) % 3 === 2;
            const isBig = (vIdx + cIdx) % 5 === 0;
            const aspect: "16:9" | "9:16" | "4:3" | "1:1" = isPortrait ? "9:16" : "16:9";

            const clipTags: string[] = [];
            if (vid.metadata?.tags && Array.isArray(vid.metadata.tags)) {
              clipTags.push(...(vid.metadata.tags as string[]));
            }

            clipItems.push({
              id: `clip-${clip.mediaPath}`,
              title: `${vid.relativePath.split("/").pop() || "Video"} • ${cleanTitle}`,
              source: "library_clip",
              mediaPath: clip.mediaPath,
              videoUrl: buildMediaUrl(rootPath, clip.mediaPath),
              aspectRatio: aspect,
              sizeSpan: isBig ? "big" : "small",
              tags: clipTags,
              videoRelPath: vid.relativePath,
            });
          });
        });
      }

      // Default random shuffle for dynamic Pinterest wall layout ("div all randomwhere")
      setItems(shuffleArray(clipItems));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Failed to load video clips feed.");
    } finally {
      setIsLoading(false);
    }
  }, [rootPath]);

  useEffect(() => {
    loadFeedData();
  }, [loadFeedData]);

  // Extract all unique tags
  const allTags = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      item.tags.forEach((t) => set.add(t));
    });
    return Array.from(set).sort();
  }, [items]);

  // Filter items
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (filterSource !== "all" && item.source !== filterSource) return false;
      if (selectedTag && !item.tags.includes(selectedTag)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesPath = item.mediaPath.toLowerCase().includes(q);
        const matchesTags = item.tags.some((t) => t.toLowerCase().includes(q));
        if (!matchesTitle && !matchesPath && !matchesTags) return false;
      }
      return true;
    });
  }, [items, filterSource, selectedTag, searchQuery]);

  const handleShuffle = () => {
    setItems((prev) => shuffleArray(prev));
  };

  const handleMouseEnter = (id: string) => {
    setHoveredId(id);
    const video = videoRefs.current[id];
    if (video) {
      video.play().catch(() => {});
    }
  };

  const handleMouseLeave = (id: string) => {
    setHoveredId(null);
    const video = videoRefs.current[id];
    if (video) {
      video.pause();
      video.currentTime = 0;
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full space-y-6 animate-[rv-fade-up_0.35s_ease-out_both]">
      {/* Feed Header Controls */}
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-amber-400 animate-pulse" />
            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              Pinterest Video Feed
            </h2>
            <span className="rounded-full bg-amber-400/10 border border-amber-400/20 px-2.5 py-0.5 font-mono text-[0.65rem] font-semibold uppercase tracking-wider text-amber-300">
              {filteredItems.length} {filteredItems.length === 1 ? "Clip" : "Clips"}
            </span>
          </div>
          <p className="mt-1 text-xs text-white/50 font-mono">
            Dynamic Pinterest layout featuring 16:9 widescreen & 9:16 portrait video clips from <span className="text-amber-300/80">refvault_media/videos</span>
          </p>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Source Tabs */}
          <div className="flex items-center rounded-lg border border-white/[0.08] bg-white/[0.02] p-1 font-mono text-[0.7rem]">
            {[
              { id: "refvault_media" as const, label: "refvault_media/videos" },
              { id: "library_clip" as const, label: "Library Clips" },
              { id: "all" as const, label: "All Clips" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setFilterSource(tab.id)}
                className={`rounded-md px-3 py-1.5 transition ${
                  filterSource === tab.id
                    ? "bg-amber-400 text-black font-semibold shadow-[0_0_10px_rgba(251,191,36,0.3)]"
                    : "text-white/60 hover:text-white hover:bg-white/[0.05]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Shuffle Button */}
          <button
            onClick={handleShuffle}
            title="Randomize clip layout"
            className="flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3.5 py-2 font-mono text-[0.72rem] font-medium text-amber-300 transition hover:bg-amber-400/20 hover:border-amber-400/50 active:scale-95 shadow-[0_0_12px_rgba(251,191,36,0.15)]"
          >
            <Shuffle className="h-3.5 w-3.5" />
            Shuffle Feed
          </button>

          {/* Rescan Button */}
          <button
            onClick={loadFeedData}
            title="Reload videos"
            disabled={isLoading}
            className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 font-mono text-[0.72rem] text-white/70 hover:bg-white/[0.08] hover:text-white disabled:opacity-40 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Search input */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search video title, path or tags…"
            className="w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-9 pr-4 py-2 font-mono text-[0.75rem] text-white placeholder-white/30 focus:border-amber-400/50 focus:outline-none focus:ring-1 focus:ring-amber-400/50"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Tag Filters */}
        {allTags.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto py-1 max-w-full">
            <span className="text-[0.65rem] font-mono text-white/40 uppercase tracking-wider shrink-0 flex items-center gap-1">
              <Filter className="h-3 w-3" /> Tags:
            </span>
            <button
              onClick={() => setSelectedTag(null)}
              className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] transition ${
                selectedTag === null
                  ? "bg-amber-400 text-black font-semibold"
                  : "bg-white/[0.05] text-white/60 hover:bg-white/[0.1] hover:text-white"
              }`}
            >
              All
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[0.65rem] transition ${
                  selectedTag === tag
                    ? "bg-amber-400 text-black font-semibold"
                    : "bg-white/[0.05] text-white/60 hover:bg-white/[0.1] hover:text-white"
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-amber-400 border-t-transparent shadow-[0_0_15px_rgba(251,191,36,0.5)]" />
          <p className="mt-4 font-mono text-xs uppercase tracking-widest text-white/50">
            Scanning video clips from refvault_media/videos…
          </p>
        </div>
      )}

      {/* Error state */}
      {!isLoading && error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-center text-rose-300">
          <p className="font-mono text-xs uppercase tracking-wider font-semibold">Error Loading Feed</p>
          <p className="mt-2 text-sm text-white/70">{error}</p>
          <button
            onClick={loadFeedData}
            className="mt-4 rounded-lg bg-rose-500/20 border border-rose-500/40 px-4 py-2 font-mono text-xs text-white hover:bg-rose-500/30"
          >
            Retry
          </button>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !error && filteredItems.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.1] bg-white/[0.01] py-20 px-6 text-center">
          <Film className="h-12 w-12 text-white/20" />
          <h3 className="mt-4 text-base font-medium text-white/80">No Video Clips Found</h3>
          <p className="mt-1 max-w-md font-mono text-xs text-white/40">
            {filterSource === "refvault_media"
              ? "No videos found under refvault_media/videos in this project library. Place .mp4 files inside refvault_media/videos/ to see them here!"
              : "No clips match your current search or filter criteria."}
          </p>
          {filterSource === "refvault_media" && (
            <button
              onClick={() => setFilterSource("all")}
              className="mt-5 rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-2 font-mono text-xs text-amber-300 hover:bg-amber-400/20"
            >
              Show All Available Video Clips
            </button>
          )}
        </div>
      )}

      {/* Pinterest Masonry Columns Grid */}
      {!isLoading && !error && filteredItems.length > 0 && (
        <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5 space-y-4">
          {filteredItems.map((item, index) => {
            const isHovered = hoveredId === item.id;

            // Determine aspect ratio class
            let aspectClass = "aspect-[16/9]";
            if (item.aspectRatio === "9:16") aspectClass = "aspect-[9/16]";
            else if (item.aspectRatio === "4:3") aspectClass = "aspect-[4/3]";
            else if (item.aspectRatio === "1:1") aspectClass = "aspect-[1/1]";

            // Span height variations for Pinterest staggered layout
            const heightStyle = item.sizeSpan === "big" ? "min-h-[280px]" : "min-h-[180px]";

            return (
              <div
                key={item.id}
                onMouseEnter={() => handleMouseEnter(item.id)}
                onMouseLeave={() => handleMouseLeave(item.id)}
                onClick={() => setActiveModalItem(item)}
                className="group relative break-inside-avoid overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121418] shadow-lg transition-all duration-300 hover:-translate-y-1 hover:border-amber-400/50 hover:shadow-[0_8px_30px_rgba(251,191,36,0.18)] cursor-pointer"
              >
                {/* Video container with dynamic aspect ratio */}
                <div className={`relative w-full ${aspectClass} ${heightStyle} bg-black/40 overflow-hidden`}>
                  <video
                    ref={(el) => {
                      videoRefs.current[item.id] = el;
                    }}
                    src={item.videoUrl}
                    preload="metadata"
                    muted={isMuted}
                    loop
                    playsInline
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />

                  {/* Glassmorphic Gradient Overlay on Hover */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-60 transition-opacity duration-300 group-hover:opacity-90" />

                  {/* Aspect Ratio Badge Top Left */}
                  <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/60 backdrop-blur-md px-2.5 py-1 font-mono text-[0.6rem] font-semibold text-white/90 border border-white/10 shadow-sm">
                    <Video className="h-3 w-3 text-amber-400" />
                    <span>{item.aspectRatio}</span>
                    {item.sizeSpan === "big" && (
                      <span className="ml-1 rounded bg-amber-400/30 px-1 text-[0.55rem] text-amber-300 uppercase">
                        Featured
                      </span>
                    )}
                  </div>

                  {/* Play / Mute indicator Top Right */}
                  <div className="absolute right-3 top-3 flex items-center gap-1 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsMuted(!isMuted);
                      }}
                      title={isMuted ? "Unmute preview" : "Mute preview"}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-black/70 backdrop-blur-md text-white/90 border border-white/15 transition hover:scale-110 hover:bg-amber-400 hover:text-black"
                    >
                      {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    </button>
                    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-400 text-black shadow-md">
                      {isHovered ? <Pause className="h-3.5 w-3.5 fill-black" /> : <Play className="h-3.5 w-3.5 fill-black ml-0.5" />}
                    </div>
                  </div>

                  {/* Bottom Information overlay */}
                  <div className="absolute inset-x-0 bottom-0 p-4 transition-transform duration-300">
                    <h4 className="line-clamp-2 text-sm font-semibold text-white group-hover:text-amber-300 transition-colors">
                      {item.title}
                    </h4>

                    {/* Source tag & path */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[0.58rem] font-medium uppercase tracking-wider ${
                          item.source === "refvault_media"
                            ? "bg-amber-400/20 text-amber-300 border border-amber-400/30"
                            : "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30"
                        }`}
                      >
                        {item.source === "refvault_media" ? "media/videos" : "library clip"}
                      </span>

                      {item.tags.slice(0, 2).map((t) => (
                        <span key={t} className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.58rem] text-white/70">
                          #{t}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox / Video Preview Modal */}
      {activeModalItem && (
        <div
          onClick={() => setActiveModalItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xl p-4 sm:p-8 animate-[rv-fade-up_0.2s_ease-out]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex flex-col w-full max-w-4xl max-h-[90vh] overflow-hidden rounded-3xl border border-white/15 bg-[#0D0F12] shadow-2xl"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/10 border border-amber-400/30 text-amber-400">
                  <Film className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-white line-clamp-1">
                    {activeModalItem.title}
                  </h3>
                  <p className="font-mono text-[0.65rem] text-white/50">
                    {activeModalItem.mediaPath}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveModalItem(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.15] hover:text-white transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Video Player Area */}
            <div className="relative flex-1 bg-black flex items-center justify-center min-h-[300px] overflow-hidden">
              <video
                src={activeModalItem.videoUrl}
                controls
                autoPlay
                className="max-h-[65vh] w-full object-contain"
              />
            </div>

            {/* Modal Footer / Info Bar */}
            <div className="flex flex-col gap-3 border-t border-white/10 bg-[#12151B] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 font-mono text-[0.65rem] font-semibold text-amber-300">
                  Aspect: {activeModalItem.aspectRatio}
                </span>
                <span className="rounded-md bg-white/[0.08] px-2 py-0.5 font-mono text-[0.65rem] text-white/70">
                  Source: {activeModalItem.source}
                </span>
                {activeModalItem.tags.map((t) => (
                  <span key={t} className="rounded-md bg-white/[0.05] px-2 py-0.5 font-mono text-[0.65rem] text-white/60">
                    #{t}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={activeModalItem.videoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3.5 py-1.5 font-mono text-xs text-white hover:bg-white/[0.1] transition"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Direct
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
