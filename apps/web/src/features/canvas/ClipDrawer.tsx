import { useState, useEffect, useRef, useMemo } from "react";
import {
  Search,
  Tag as TagIcon,
  ChevronUp,
  ChevronDown,
  Sparkles,
  Filter,
  Film,
  Image as ImageIcon,
  Grid,
} from "lucide-react";
import type { ScannedMediaItem, ScannedVideo } from "@reference-vault/shared";
import { buildMediaUrl, buildThumbnailUrl, calculateStandardizedDimensions } from "../clip-feed/utils";

export interface ClipDrawerProps {
  libraryRoot: string;
  mediaItems: ScannedMediaItem[];
  videos: ScannedVideo[];
  isExpanded: boolean;
  onToggleExpand: () => void;
}

export interface DragMediaPayload {
  type: "image" | "video";
  relativePath: string;
  width?: number;
  height?: number;
}

export function ClipDrawer({
  libraryRoot,
  mediaItems,
  videos,
  isExpanded,
  onToggleExpand,
}: ClipDrawerProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<"all" | "image" | "gif" | "video">("all");
  const [selectedTag, setSelectedTag] = useState<string>("all");
  const [visibleCount, setVisibleCount] = useState<number>(30);

  const bodyRef = useRef<HTMLDivElement>(null);

  // Collect all unique tags across items
  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    for (const item of mediaItems) {
      for (const t of item.tags) tagSet.add(t);
    }
    for (const v of videos) {
      const vTags = v.metadata?.tags;
      if (Array.isArray(vTags)) {
        for (const t of vTags) {
          if (typeof t === "string") tagSet.add(t);
        }
      }
    }
    return Array.from(tagSet).sort();
  }, [mediaItems, videos]);

  // Combine mediaItems and trimmed video clips into a single draggable list
  const combinedItems = useMemo(() => {
    const list: {
      id: string;
      title: string;
      type: "image" | "gif" | "video";
      relativePath: string;
      tags: string[];
      thumbUrl: string;
      width?: number;
      height?: number;
    }[] = [];

    // Add media items (images, GIFs)
    for (const item of mediaItems) {
      list.push({
        id: `media-${item.relativePath}`,
        title: item.relativePath.split("/").pop() || item.relativePath,
        type: item.type,
        relativePath: item.relativePath,
        tags: item.tags,
        thumbUrl: buildMediaUrl(libraryRoot, item.relativePath),
        width: item.width,
        height: item.height,
      });
    }

    // Add scanned video main files & clips
    for (const v of videos) {
      if (v.mainVideoPath) {
        const vTags = Array.isArray(v.metadata?.tags)
          ? (v.metadata.tags as string[])
          : [];
        const rel = v.thumbnailPath || v.mainVideoPath;
        list.push({
          id: `video-${v.relativePath}`,
          title: v.relativePath.split("/").pop() || v.relativePath,
          type: "video",
          relativePath: v.mainVideoPath,
          tags: vTags,
          thumbUrl: buildThumbnailUrl(libraryRoot, rel),
        });
      }
      for (const clip of v.clips) {
        const clipTags = Array.isArray(clip.metadata?.tags)
          ? (clip.metadata.tags as string[])
          : [];
        list.push({
          id: `clip-${clip.mediaPath}`,
          title: clip.mediaPath.split("/").pop() || clip.mediaPath,
          type: "video",
          relativePath: clip.mediaPath,
          tags: clipTags,
          thumbUrl: buildThumbnailUrl(libraryRoot, clip.mediaPath),
        });
      }
    }

    return list;
  }, [libraryRoot, mediaItems, videos]);

  // Filter items based on user inputs
  const filteredItems = useMemo(() => {
    return combinedItems.filter((item) => {
      // Category filter
      if (selectedCategory !== "all" && item.type !== selectedCategory) {
        return false;
      }
      // Tag filter
      if (selectedTag !== "all" && !item.tags.includes(selectedTag)) {
        return false;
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
  }, [combinedItems, selectedCategory, selectedTag, searchQuery]);

  // Reset lazy load limit when filters change or collapsed/expanded
  useEffect(() => {
    setVisibleCount(30);
  }, [searchQuery, selectedCategory, selectedTag, isExpanded]);

  // Handle horizontal scroll to lazy load more items
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 250) {
      if (visibleCount < filteredItems.length) {
        setVisibleCount((prev) => Math.min(filteredItems.length, prev + 30));
      }
    }
  };

  const visibleItems = useMemo(() => {
    return filteredItems.slice(0, visibleCount);
  }, [filteredItems, visibleCount]);

  const handleDragStart = (
    e: React.DragEvent,
    item: (typeof combinedItems)[0]
  ) => {
    const dim = calculateStandardizedDimensions(item.width, item.height, 720);
    const payload: DragMediaPayload = {
      type: item.type === "video" ? "video" : "image",
      relativePath: item.relativePath,
      width: dim.width,
      height: dim.height,
    };
    const jsonStr = JSON.stringify(payload);
    e.dataTransfer.setData("application/json", jsonStr);
    e.dataTransfer.setData("text/plain", jsonStr);
    e.dataTransfer.effectAllowed = "copy";
  };

  return (
    <div className={`rv-clip-drawer ${isExpanded ? "rv-clip-drawer-expanded" : "rv-clip-drawer-collapsed"}`}>
      {/* Header bar */}
      <div className="rv-clip-drawer-header">
        <button
          type="button"
          className="rv-clip-drawer-toggle"
          onClick={onToggleExpand}
        >
          <Sparkles size={14} className="rv-accent-icon" />
          <span className="rv-drawer-title">Reference Media Wall</span>
          <span className="rv-drawer-badge">{filteredItems.length} items</span>
          {isExpanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>

        {isExpanded && (
          <div className="rv-clip-drawer-filters">
            {/* Search */}
            <div className="rv-drawer-search">
              <Search size={12} className="rv-search-icon" />
              <input
                type="text"
                placeholder="Search clips & media..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {/* Category */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as any)}
              className="rv-drawer-select"
            >
              <option value="all">All Types</option>
              <option value="image">Images</option>
              <option value="gif">GIFs</option>
              <option value="video">Videos</option>
            </select>

            {/* Tags dropdown */}
            {allTags.length > 0 && (
              <select
                value={selectedTag}
                onChange={(e) => setSelectedTag(e.target.value)}
                className="rv-drawer-select"
              >
                <option value="all">All Tags</option>
                {allTags.map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {/* Side Scroller Carousel */}
      {isExpanded && (
        <div ref={bodyRef} className="rv-clip-drawer-body" onScroll={handleScroll}>
          {filteredItems.length === 0 ? (
            <div className="rv-clip-drawer-empty">
              <span>No reference clips found matching filters.</span>
            </div>
          ) : (
            <div className="rv-clip-drawer-carousel">
              {visibleItems.map((item) => (
                <DrawerItemCard
                  key={item.id}
                  item={item}
                  libraryRoot={libraryRoot}
                  onDragStart={(e) => handleDragStart(e, item)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DrawerItemCard({
  item,
  libraryRoot,
  onDragStart,
}: {
  item: {
    id: string;
    title: string;
    type: "image" | "gif" | "video";
    relativePath: string;
    tags: string[];
    thumbUrl: string;
    width?: number;
    height?: number;
  };
  libraryRoot: string;
  onDragStart: (e: React.DragEvent) => void;
}) {
  const [thumbError, setThumbError] = useState(false);

  const mediaUrl = useMemo(
    () => buildMediaUrl(libraryRoot, item.relativePath),
    [libraryRoot, item.relativePath]
  );

  return (
    <div
      className="rv-drawer-item-card"
      draggable={true}
      onDragStart={onDragStart}
      title={`Drag onto canvas: ${item.title}`}
    >
      <div className="rv-drawer-thumbnail-wrapper">
        {item.type === "video" && thumbError ? (
          <video
            src={mediaUrl}
            preload="metadata"
            muted
            className="rv-drawer-thumbnail"
          />
        ) : (
          <img
            src={item.thumbUrl}
            alt={item.title}
            className="rv-drawer-thumbnail"
            loading="lazy"
            decoding="async"
            onError={() => {
              setThumbError(true);
            }}
          />
        )}
        <span className="rv-drawer-type-badge">
          {item.type === "video" ? <Film size={10} /> : <ImageIcon size={10} />}
          {item.type}
        </span>
      </div>
      <div className="rv-drawer-item-info">
        <span className="rv-drawer-item-title">{item.title}</span>
      </div>
    </div>
  );
}
