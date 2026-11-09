import { useEffect, useMemo, useRef, useState, useDeferredValue, useTransition, memo } from "react";
import type { KeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import type {
  JsonObject,
  ScannedVideo,
  VideoDetail as VideoDetailType,
  LibraryConfig,
  LibraryConfigField,
} from "@reference-vault/shared";

import { useLazyThumbnail, usePrefetchOnHover } from "../../hooks/useLazyThumbnail";
import { useToast } from "../../components/ui";
import { apiUrl } from "../../lib/api";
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
  Copy,
  Check,
  Eye,
  Maximize2,
  ExternalLink,
  Play,
  RotateCcw,
  Ban,
  Sparkles,
  Flame,
  FlipHorizontal,
  FlipVertical,
  Contrast,
  SunMedium,
  Grid,
  LayoutGrid,
  HelpCircle,
  UploadCloud,
  FolderPlus,
  Shuffle,
  Plus,
  Minus,
  CheckCircle2,
} from "lucide-react";
import { EmptyState } from "../../components/ui/EmptyState";
import { useVaultNavigate } from "../../lib/router";
import { GestureGridOverlay } from "../gesture-drawing/GestureGridOverlay";
import type { GridOverlayType } from "../gesture-drawing/types";

interface TagBrowserProps {
  rootPath: string;
  videos: ScannedVideo[];
  onSelectVideo(video: ScannedVideo): void;
  libraryConfig?: LibraryConfig;
}

export interface TaggedClip {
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
type TagSortMode = "frequency" | "alpha";
type FilterInteractionMode = "include" | "exclude";

interface FilterPreset {
  id: string;
  name: string;
  videoTags: string[];
  excludedVideoTags?: string[];
  clipTags: string[];
  excludedClipTags?: string[];
  categories: Record<string, string[]>;
  excludedCategories?: Record<string, string[]>;
  matchMode: MatchMode;
}

type SearchSuggestion = {
  category: string;
  value: string;
  type: "video-tag" | "clip-tag" | "custom";
  fieldType?: "video" | "clip" | "folder";
};

const PRESETS_STORAGE_KEY = "reference-vault:tag-browser-presets";
const MATCH_MODE_STORAGE_KEY = "reference-vault:tag-browser-match-mode";
const SORT_STORAGE_KEY = "reference-vault:tag-browser-sort";
const TAG_SORT_STORAGE_KEY = "reference-vault:tag-browser-tag-sort";
const PAGE_SIZE = 48;

const SORT_LABELS: Record<SortOption, string> = {
  "name-asc": "Name (A–Z)",
  "name-desc": "Name (Z–A)",
  "fields-desc": "Most tags & details",
  "fields-asc": "Fewest tags & details",
  "source-video-first": "Main videos first",
  "source-clip-first": "Clips first",
};

function extractTags(metadata?: JsonObject): string[] {
  if (!metadata) return [];
  const tags = metadata.tags;
  if (typeof tags === "string") return [tags];
  if (!Array.isArray(tags)) return [];
  return tags.filter((item): item is string => typeof item === "string");
}

function tagsMatchWithExclusions(
  included: string[],
  excluded: string[],
  actual: string[],
  mode: MatchMode
): boolean {
  // If actual contains ANY excluded tag, reject immediately
  if (excluded.length > 0 && excluded.some((t) => actual.includes(t))) {
    return false;
  }
  // If no included tags required, pass
  if (included.length === 0) return true;
  // Match all vs Match any
  return mode === "all"
    ? included.every((t) => actual.includes(t))
    : included.some((t) => actual.includes(t));
}

function getTagColorClass(tag: string): string {
  const clean = tag.toLowerCase().trim();
  if (
    clean.includes("camera") ||
    clean.includes("angle") ||
    clean.includes("shot") ||
    clean.includes("lens")
  ) {
    return "border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan-muted)] text-[var(--accent-cyan)]";
  }
  if (
    clean.includes("light") ||
    clean.includes("warm") ||
    clean.includes("cool") ||
    clean.includes("color")
  ) {
    return "border-[var(--accent)]/40 bg-[var(--accent-muted)] text-[var(--accent)]";
  }
  if (
    clean.includes("action") ||
    clean.includes("motion") ||
    clean.includes("speed") ||
    clean.includes("run") ||
    clean.includes("walk") ||
    clean.includes("jump")
  ) {
    return "border-[var(--accent)]/40 bg-[var(--accent-muted)] text-[var(--accent)]";
  }
  if (clean.includes("fight") || clean.includes("combat") || clean.includes("hit")) {
    return "border-[var(--accent-rose-border)] bg-[var(--accent-rose-muted)] text-[var(--accent-rose)]";
  }
  if (clean.includes("env") || clean.includes("nature") || clean.includes("forest")) {
    return "border-[var(--accent-emerald)]/40 bg-[var(--accent-emerald-muted)] text-[var(--accent-emerald)]";
  }
  return "border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:border-[var(--border-hover)]";
}

function highlightMatch(text: string, query: string) {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const idx = text.toLowerCase().indexOf(trimmed.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded-xs bg-[var(--accent-muted)] text-[var(--accent)] font-semibold">
        {text.slice(idx, idx + trimmed.length)}
      </mark>
      {text.slice(idx + trimmed.length)}
    </>
  );
}

// ── Keyboard Shortcuts Help Modal ─────────────────────────────────────────────
interface ShortcutHelpModalProps {
  onClose: () => void;
}

function ShortcutHelpModal({ onClose }: ShortcutHelpModalProps) {
  useEffect(() => {
    function handleKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape" || e.key === "?") {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const shortcuts = [
    { key: "/", desc: "Focus search bar" },
    { key: "Alt + Click", desc: "Exclude tag / category (NOT filter)" },
    { key: "?", desc: "Toggle this keyboard shortcuts cheat sheet" },
    { key: "Esc", desc: "Close search suggestions / modal / lightboxes" },
    { key: "H", desc: "Flip preview horizontally (in QuickLook modal)" },
    { key: "V", desc: "Flip preview vertically (in QuickLook modal)" },
    { key: "G", desc: "Toggle grayscale filter (in QuickLook modal)" },
    { key: "C", desc: "Toggle high contrast filter (in QuickLook modal)" },
    { key: "O", desc: "Cycle grid overlays: Thirds, Golden, Square (in QuickLook)" },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4 bg-black/80 backdrop-blur-[var(--glass-blur-md)] animate-[rv-fade-in_0.15s_ease-out]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-2)] p-6 shadow-[var(--shadow-2xl)] space-y-4 text-[var(--text-primary)] animate-[rv-scale-in_0.15s_var(--ease-spring)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-[var(--accent)]" />
            <h3 className="font-bold text-base">Keyboard Shortcuts</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-tertiary)] hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)] transition cursor-pointer select-none"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5 max-h-[60vh] overflow-y-auto pr-1">
          {shortcuts.map(({ key, desc }) => (
            <div
              key={key}
              className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] px-3.5 py-2 text-xs"
            >
              <span className="text-[var(--text-secondary)]">{desc}</span>
              <kbd className="inline-flex items-center rounded-md border border-[var(--border-strong)] bg-[var(--surface-1)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)] shadow-2xs select-none">
                {key}
              </kbd>
            </div>
          ))}
        </div>

        <div className="pt-2 text-right">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] hover:bg-[var(--surface-4)] text-xs font-semibold text-[var(--text-primary)] transition cursor-pointer select-none"
          >
            Got it
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ── Inline Media QuickLook Lightbox Modal ──────────────────────────────────────
interface QuickLookModalProps {
  entry: TaggedClip;
  rootPath: string;
  video?: ScannedVideo;
  onClose: () => void;
  onSelectVideo: (video: ScannedVideo) => void;
  onSelectTag?: (tag: string) => void;
}

function QuickLookModal({
  entry,
  rootPath,
  video,
  onClose,
  onSelectVideo,
  onSelectTag,
}: QuickLookModalProps) {
  const { showToast } = useToast();
  const navigate = useVaultNavigate();
  const mediaUrl = apiUrl(`/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
    entry.clip.mediaPath
  )}`);
  const title =
    typeof entry.video.metadata?.title === "string" && entry.video.metadata.title.trim()
      ? entry.video.metadata.title.trim()
      : entry.clip.mediaPath.split("/").pop() || entry.clip.mediaPath;

  const clipTags = extractTags(entry.clip.metadata);
  const videoTags = extractTags(entry.video.metadata);
  const allTags = Array.from(new Set([...clipTags, ...videoTags]));

  // Artist inspection checks
  const [isFlippedH, setIsFlippedH] = useState(false);
  const [isFlippedV, setIsFlippedV] = useState(false);
  const [isGrayscale, setIsGrayscale] = useState(false);
  const [isHighContrast, setIsHighContrast] = useState(false);
  const [isInverted, setIsInverted] = useState(false);
  const [gridOverlay, setGridOverlay] = useState<GridOverlayType>("none");

  const handleCopyPath = () => {
    navigator.clipboard.writeText(entry.clip.mediaPath);
    showToast({
      type: "success",
      title: "Path Copied",
      message: `Copied: ${entry.clip.mediaPath}`,
    });
  };

  useEffect(() => {
    function handleKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") onClose();
      else if (e.key === "h" || e.key === "H") {
        e.preventDefault();
        setIsFlippedH((prev) => !prev);
      } else if (e.key === "v" || e.key === "V") {
        e.preventDefault();
        setIsFlippedV((prev) => !prev);
      } else if (e.key === "g" || e.key === "G") {
        e.preventDefault();
        setIsGrayscale((prev) => !prev);
      } else if (e.key === "c" || e.key === "C") {
        e.preventDefault();
        setIsHighContrast((prev) => !prev);
      } else if (e.key === "i" || e.key === "I") {
        e.preventDefault();
        setIsInverted((prev) => !prev);
      } else if (e.key === "o" || e.key === "O") {
        e.preventDefault();
        setGridOverlay((prev) => {
          if (prev === "none") return "thirds";
          if (prev === "thirds") return "golden";
          if (prev === "golden") return "square";
          return "none";
        });
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const mediaTransform = [
    isFlippedH ? "scaleX(-1)" : "",
    isFlippedV ? "scaleY(-1)" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const mediaFilter = [
    isGrayscale ? "grayscale(100%)" : "",
    isHighContrast ? "contrast(165%) brightness(95%)" : "",
    isInverted ? "invert(100%)" : "",
  ]
    .filter(Boolean)
    .join(" ") || undefined;

  return createPortal(
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4 sm:p-6 bg-black/85 backdrop-blur-[var(--glass-blur-md)] animate-[rv-fade-in_0.2s_ease-out]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-2)] shadow-[var(--shadow-2xl)] overflow-hidden flex flex-col max-h-[90vh] animate-[rv-scale-in_0.2s_var(--ease-spring)] text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--surface-3)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[10px] font-semibold uppercase bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent-border)] select-none">
              {entry.source === "clip" ? <Scissors className="h-3 w-3" /> : <Film className="h-3 w-3" />}
              {entry.source === "clip" ? "Clip" : "Main Video"}
            </span>
            <h3 className="font-bold text-sm truncate" title={title}>
              {title}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Practice with Tag Button */}
            {allTags.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate({ view: "GESTURE_DRAWING", tag: allTags[0] });
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-subtle)] text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)] transition cursor-pointer select-none"
                title="Practice in Gesture Studio with this tag"
              >
                <Flame className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Practice Tag</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyPath}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-4)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] transition cursor-pointer select-none"
              title="Copy File Path"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy Path</span>
            </button>

            {video && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSelectVideo(video);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-muted)] text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] transition cursor-pointer select-none"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Timeline</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)] transition cursor-pointer select-none"
              aria-label="Close Preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Video Player / Media Viewport with Artist Inspection Overlays */}
        <div className="relative bg-black flex items-center justify-center min-h-[280px] max-h-[55vh] overflow-hidden">
          <video
            src={mediaUrl}
            controls
            autoPlay
            loop
            className="w-full h-full max-h-[55vh] object-contain transition-all duration-150"
            style={{
              transform: mediaTransform,
              filter: mediaFilter,
              transformOrigin: "center center",
            }}
          />

          <GestureGridOverlay type={gridOverlay} />

          {/* Floating Artist Inspection Toolbar inside Viewport */}
          <div className="absolute bottom-3 right-3 z-30 flex items-center gap-1.5 bg-[rgba(18,18,24,0.85)] border border-[rgba(255,255,255,0.12)] p-1.5 rounded-full backdrop-blur-md shadow-lg select-none">
            <button
              type="button"
              onClick={() => setIsFlippedH((prev) => !prev)}
              title="Flip Horizontal (H)"
              className={`p-1.5 rounded-full text-xs font-mono transition cursor-pointer ${
                isFlippedH ? "bg-[var(--accent)] text-[var(--accent-text)]" : "text-white/70 hover:text-white"
              }`}
            >
              <FlipHorizontal className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsFlippedV((prev) => !prev)}
              title="Flip Vertical (V)"
              className={`p-1.5 rounded-full text-xs font-mono transition cursor-pointer ${
                isFlippedV ? "bg-[var(--accent)] text-[var(--accent-text)]" : "text-white/70 hover:text-white"
              }`}
            >
              <FlipVertical className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsGrayscale((prev) => !prev)}
              title="Toggle Grayscale (G)"
              className={`p-1.5 rounded-full text-xs font-mono transition cursor-pointer ${
                isGrayscale ? "bg-[var(--accent)] text-[var(--accent-text)]" : "text-white/70 hover:text-white"
              }`}
            >
              <Contrast className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsHighContrast((prev) => !prev)}
              title="Toggle High Contrast (C)"
              className={`p-1.5 rounded-full text-xs font-mono transition cursor-pointer ${
                isHighContrast ? "bg-[var(--accent)] text-[var(--accent-text)]" : "text-white/70 hover:text-white"
              }`}
            >
              <SunMedium className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                setGridOverlay((prev) => {
                  if (prev === "none") return "thirds";
                  if (prev === "thirds") return "golden";
                  if (prev === "golden") return "square";
                  return "none";
                })
              }
              title={`Grid Overlay (O): ${gridOverlay.toUpperCase()}`}
              className={`p-1.5 rounded-full text-xs font-mono transition cursor-pointer ${
                gridOverlay !== "none" ? "bg-[var(--accent)] text-[var(--accent-text)]" : "text-white/70 hover:text-white"
              }`}
            >
              <Grid className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Metadata & Tags Footer */}
        <div className="p-4 overflow-y-auto space-y-3 bg-[var(--surface-2)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-tertiary)] mr-1 select-none">
              Tags:
            </span>
            {allTags.length === 0 ? (
              <span className="text-xs text-[var(--text-ghost)] italic">No tags attached</span>
            ) : (
              allTags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    onSelectTag?.(t);
                    onClose();
                  }}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-mono transition cursor-pointer select-none ${getTagColorClass(
                    t
                  )} hover:opacity-85`}
                  title={`Filter by tag #${t}`}
                >
                  <span>#{t}</span>
                </button>
              ))
            )}
          </div>

          {/* Structured Custom Fields */}
          {entry.clip.metadata && Object.keys(entry.clip.metadata).length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-subtle)]">
              {Object.entries(entry.clip.metadata)
                .filter(([k]) => k !== "tags" && k !== "notes" && k !== "rating")
                .map(([key, value]) => {
                  const displayVal = Array.isArray(value) ? value.join(", ") : String(value);
                  return (
                    <div
                      key={key}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] font-mono text-[11px]"
                    >
                      <span className="text-[var(--accent)] font-semibold">{key}:</span>
                      <span className="text-[var(--text-secondary)]">{displayVal}</span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

// ── Card Component ────────────────────────────────────────────────────────────
const TagBrowserClipCard = memo(function TagBrowserClipCard({
  rootPath,
  entry,
  video,
  onSelect,
  onQuickLook,
}: {
  rootPath: string;
  entry: TaggedClip;
  video?: ScannedVideo;
  onSelect(video: ScannedVideo): void;
  onQuickLook(entry: TaggedClip): void;
}) {
  const mediaUrl = apiUrl(`/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
    entry.clip.mediaPath
  )}`);
  const posterUrl = apiUrl(
    video?.thumbnailPath && entry.source === "video"
      ? `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
          video.thumbnailPath
        )}`
      : `/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
          entry.clip.mediaPath
        )}`
  );
  const { containerRef, poster } = useLazyThumbnail({ mediaUrl, posterUrl });
  const prefetchHandlers = usePrefetchOnHover(mediaUrl);

  return (
    <div className="group relative flex flex-col text-left overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] hover:border-[var(--border-hover)] hover:shadow-[var(--shadow-lg)] transition-all duration-200 focus-within:ring-2 focus-within:ring-[var(--accent)] w-full">
      {/* Thumbnail Viewport */}
      <div
        className="relative aspect-video w-full overflow-hidden bg-black cursor-pointer select-none"
        ref={containerRef}
        onClick={() => onQuickLook(entry)}
        {...prefetchHandlers}
      >
        {poster ? (
          <img
            src={poster}
            alt={entry.source === "video" ? "Video thumbnail" : "Clip thumbnail"}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-[var(--surface-3)] text-xs text-[var(--text-ghost)]">
            Loading…
          </div>
        )}

        {/* Hover Quick Preview Button Overlay */}
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 backdrop-blur-[2px]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickLook(entry);
            }}
            className="p-2 rounded-full bg-[var(--accent)] text-[var(--accent-text)] hover:scale-105 active:scale-95 transition cursor-pointer select-none shadow-md"
            title="Quick Preview Clip"
            aria-label="Quick Preview Clip"
          >
            <Play className="h-4 w-4 fill-current ml-0.5" />
          </button>
          {video && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(video);
              }}
              className="p-2 rounded-full bg-[var(--surface-4)] text-[var(--text-primary)] border border-[var(--border-default)] shadow-md hover:scale-110 active:scale-95 transition cursor-pointer select-none"
              title="Open Detail Timeline"
              aria-label="Open Detail Timeline"
            >
              <ExternalLink className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Info Body */}
      <div className="flex flex-col gap-2 p-3 w-full">
        <div className="min-w-0">
          <p
            className="truncate font-semibold text-[var(--text-primary)] text-xs sm:text-sm cursor-pointer hover:text-[var(--accent)] transition"
            onClick={() => onQuickLook(entry)}
            title={entry.clip.mediaPath.split("/").pop()}
          >
            {entry.clip.mediaPath.split("/").pop()}
          </p>
          <p className="truncate text-xs text-[var(--text-tertiary)]">
            {typeof entry.video.metadata?.title === "string" && entry.video.metadata.title.trim()
              ? entry.video.metadata.title.trim()
              : entry.video.relativePath.split("/").pop() || entry.video.relativePath}
          </p>
        </div>

        <div className="flex flex-wrap gap-1 select-none">
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--surface-3)] px-2 py-0.5 text-[10px] font-mono text-[var(--text-secondary)]">
            {entry.source === "clip" ? <Scissors className="h-3 w-3" /> : <Film className="h-3 w-3" />}
            {entry.source === "clip" ? "clip" : "main video"}
          </span>
          <span className="rounded-full border border-[var(--border-default)] bg-[var(--surface-3)] px-2 py-0.5 text-[10px] font-mono text-[var(--text-secondary)]">
            {entry.clip.metadata ? Object.keys(entry.clip.metadata).length : 0} details
          </span>
        </div>

        {/* Render Active Configured Fields Badges */}
        {entry.clip.metadata && (
          <div className="flex flex-wrap gap-1 mt-0.5 border-t border-[var(--border-subtle)] pt-1.5">
            {Object.entries(entry.clip.metadata)
              .filter(([key]) => key !== "tags" && key !== "notes" && key !== "rating")
              .slice(0, 3)
              .map(([key, value]) => {
                const displayVal = Array.isArray(value) ? value.join(", ") : String(value);
                const colorClass = getTagColorClass(key);
                return (
                  <span
                    key={key}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] ${colorClass}`}
                  >
                    <span className="font-semibold">{key}:</span>
                    <span className="truncate max-w-[5rem]">{displayVal}</span>
                  </span>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
});

// ── Main TagBrowser Component ─────────────────────────────────────────────────
export function TagBrowser({ rootPath, videos, onSelectVideo, libraryConfig }: TagBrowserProps) {
  const { showToast } = useToast();
  const navigate = useVaultNavigate();

  const videoMap = useMemo(() => {
    return new Map(videos.map((v) => [v.relativePath, v]));
  }, [videos]);

  const [videoDetails, setVideoDetails] = useState<VideoDetailType[]>([]);

  // Included Tag Filters
  const [selectedVideoTags, setSelectedVideoTags] = useState<string[]>([]);
  const [selectedClipTags, setSelectedClipTags] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<Record<string, string[]>>({});

  // Excluded (NOT) Tag Filters
  const [excludedVideoTags, setExcludedVideoTags] = useState<string[]>([]);
  const [excludedClipTags, setExcludedClipTags] = useState<string[]>([]);
  const [excludedCategories, setExcludedCategories] = useState<Record<string, string[]>>({});

  // Interaction mode switch for touch/desktop: include vs exclude
  const [interactionMode, setInteractionMode] = useState<FilterInteractionMode>("include");

  // Load persistent match mode and sort settings
  const [matchMode, setMatchMode] = useState<MatchMode>(() => {
    try {
      const saved = window.localStorage.getItem(MATCH_MODE_STORAGE_KEY);
      if (saved === "all" || saved === "any") return saved;
    } catch {}
    return "all";
  });

  const [sortBy, setSortBy] = useState<SortOption>(() => {
    try {
      const saved = window.localStorage.getItem(SORT_STORAGE_KEY);
      if (saved && saved in SORT_LABELS) return saved as SortOption;
    } catch {}
    return "name-asc";
  });

  const [tagSortMode, setTagSortMode] = useState<TagSortMode>(() => {
    try {
      const saved = window.localStorage.getItem(TAG_SORT_STORAGE_KEY);
      if (saved === "frequency" || saved === "alpha") return saved;
    } catch {}
    return "frequency";
  });

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Search input state
  const [searchQuery, setSearchQuery] = useState("");
  const deferredQuery = useDeferredValue(searchQuery);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const searchRef = useRef<HTMLDivElement>(null);
  const mainSearchInputRef = useRef<HTMLInputElement>(null);

  // In-Card search queries per category
  const [categorySearchQueries, setCategorySearchQueries] = useState<Record<string, string>>({});

  // QuickLook modal state
  const [quickLookEntry, setQuickLookEntry] = useState<TaggedClip | null>(null);

  // Keyboard shortcut modal state
  const [showShortcutHelp, setShowShortcutHelp] = useState(false);

  // Saved filter presets (persisted locally)
  const [presets, setPresets] = useState<FilterPreset[]>([]);
  const [presetNameDraft, setPresetNameDraft] = useState("");

  // Incremental rendering for large result sets
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Collapsible categories state
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>(() => ({
    "Video Tags": false,
    "Clip Tags": false,
  }));

  // Persist Match Mode
  useEffect(() => {
    try {
      window.localStorage.setItem(MATCH_MODE_STORAGE_KEY, matchMode);
    } catch {}
  }, [matchMode]);

  // Persist Sort By
  useEffect(() => {
    try {
      window.localStorage.setItem(SORT_STORAGE_KEY, sortBy);
    } catch {}
  }, [sortBy]);

  // Persist Tag Sort Mode
  useEffect(() => {
    try {
      window.localStorage.setItem(TAG_SORT_STORAGE_KEY, tagSortMode);
    } catch {}
  }, [tagSortMode]);

  const allCategoryNames = useMemo(() => {
    const names = ["Video Tags", "Clip Tags"];
    libraryConfig?.fields.forEach((f) => names.push(f.name));
    return names;
  }, [libraryConfig]);

  const areAllCategoriesCollapsed = useMemo(() => {
    return allCategoryNames.every((name) => collapsedCategories[name] === true);
  }, [allCategoryNames, collapsedCategories]);

  function toggleCategoryPanel(catName: string) {
    setCollapsedCategories((prev) => ({
      ...prev,
      [catName]: prev[catName] === false ? true : false,
    }));
  }

  function isCollapsed(catName: string): boolean {
    return collapsedCategories[catName] === true;
  }

  function toggleAllCategories() {
    const nextState = !areAllCategoriesCollapsed;
    const next: Record<string, boolean> = {};
    allCategoryNames.forEach((name) => {
      next[name] = nextState;
    });
    setCollapsedCategories(next);
  }

  // Keyboard shortcut '/' to focus search & '?' to show help
  useEffect(() => {
    function handleGlobalKeyDown(e: globalThis.KeyboardEvent) {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        mainSearchInputRef.current?.focus();
      } else if (e.key === "?") {
        e.preventDefault();
        setShowShortcutHelp((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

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
    } catch {}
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
    setIsLoading(false);
  }, [videos]);

  // Reset incremental render window whenever the effective result set changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [
    selectedVideoTags,
    selectedClipTags,
    selectedCategories,
    excludedVideoTags,
    excludedClipTags,
    excludedCategories,
    matchMode,
    sortBy,
  ]);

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
        left.localeCompare(right, undefined, { sensitivity: "base" })
      ),
      clipTagsList: Array.from(cTags).sort((left, right) =>
        left.localeCompare(right, undefined, { sensitivity: "base" })
      ),
    };
  }, [videoDetails]);

  const totalIndexedTags = videoTagsList.length + clipTagsList.length;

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

  // Calculate baseline counts for dynamic structured fields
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

  // ── Matching Engine with 3-State Inclusion & Exclusion (NOT) Support ──────────
  const matchedClips = useMemo(() => {
    const list: TaggedClip[] = [];
    const seenMediaPaths = new Set<string>();

    const configuredVideoFields = libraryConfig?.fields.filter((f) => f.type === "video") ?? [];
    const configuredClipFields = libraryConfig?.fields.filter((f) => f.type === "clip") ?? [];

    for (const detail of videoDetails) {
      // 1. Check flat video tags with exclusions
      const vTags = extractTags(detail.metadata);
      const matchesVideoTags = tagsMatchWithExclusions(
        selectedVideoTags,
        excludedVideoTags,
        vTags,
        matchMode
      );
      if (!matchesVideoTags) continue;

      // 2. Check video-level dynamic category exclusions & inclusions
      let matchesVideoCategories = true;
      for (const field of configuredVideoFields) {
        const excludedVals = excludedCategories[field.name] || [];
        const actual = detail.metadata?.[field.name];
        const actualVals = actual ? (Array.isArray(actual) ? actual.map(String) : [String(actual)]) : [];

        // If actual matches ANY excluded value, reject
        if (excludedVals.length > 0 && excludedVals.some((v) => actualVals.includes(v))) {
          matchesVideoCategories = false;
          break;
        }

        const selectedVals = selectedCategories[field.name] || [];
        if (selectedVals.length > 0) {
          if (actualVals.length === 0 || !selectedVals.some((v) => actualVals.includes(v))) {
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
          excludedClipTags.length > 0 ||
          configuredClipFields.some(
            (field) =>
              (selectedCategories[field.name] || []).length > 0 ||
              (excludedCategories[field.name] || []).length > 0
          );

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
          // 3. Check flat clip tags with exclusions
          const cTags = extractTags(clip.metadata);
          const matchesClipTags = tagsMatchWithExclusions(
            selectedClipTags,
            excludedClipTags,
            cTags,
            matchMode
          );
          if (!matchesClipTags) continue;

          // 4. Check clip-level dynamic categories
          let matchesClipCategories = true;
          for (const field of configuredClipFields) {
            const excludedVals = excludedCategories[field.name] || [];
            const actual = clip.metadata?.[field.name];
            const actualVals = actual ? (Array.isArray(actual) ? actual.map(String) : [String(actual)]) : [];

            // If actual matches ANY excluded value, reject
            if (excludedVals.length > 0 && excludedVals.some((v) => actualVals.includes(v))) {
              matchesClipCategories = false;
              break;
            }

            const selectedVals = selectedCategories[field.name] || [];
            if (selectedVals.length > 0) {
              if (actualVals.length === 0 || !selectedVals.some((v) => actualVals.includes(v))) {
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
  }, [
    videoDetails,
    selectedVideoTags,
    selectedClipTags,
    selectedCategories,
    excludedVideoTags,
    excludedClipTags,
    excludedCategories,
    matchMode,
    libraryConfig,
  ]);

  const isFilterActive =
    selectedVideoTags.length > 0 ||
    selectedClipTags.length > 0 ||
    Object.values(selectedCategories).some((vals) => vals.length > 0) ||
    excludedVideoTags.length > 0 ||
    excludedClipTags.length > 0 ||
    Object.values(excludedCategories).some((vals) => vals.length > 0);

  // ── Live Tag Counts & Graying Out for Narrowed Filters ────────────────────────
  const liveTagStats = useMemo(() => {
    if (!isFilterActive) {
      return {
        videoTagCounts,
        clipTagCounts,
        categoryCounts,
      };
    }

    const liveVCounts: Record<string, number> = {};
    const liveCCounts: Record<string, number> = {};
    const liveCatCounts: Record<string, Record<string, number>> = {};

    if (libraryConfig?.fields) {
      for (const field of libraryConfig.fields) {
        liveCatCounts[field.name] = {};
        const fieldMap = liveCatCounts[field.name];
        if (fieldMap) {
          for (const val of field.values) {
            fieldMap[val] = 0;
          }
        }
      }
    }

    for (const entry of matchedClips) {
      const vTags = extractTags(entry.video.metadata);
      for (const tag of vTags) {
        liveVCounts[tag] = (liveVCounts[tag] || 0) + 1;
      }

      const cTags = extractTags(entry.clip.metadata);
      for (const tag of cTags) {
        liveCCounts[tag] = (liveCCounts[tag] || 0) + 1;
      }

      if (libraryConfig?.fields) {
        for (const field of libraryConfig.fields) {
          const targetMeta = field.type === "video" ? entry.video.metadata : entry.clip.metadata;
          const val = targetMeta?.[field.name];
          if (val) {
            const vals = Array.isArray(val) ? val : [val];
            const fieldMap = liveCatCounts[field.name];
            if (fieldMap) {
              for (const v of vals) {
                const vStr = String(v);
                fieldMap[vStr] = (fieldMap[vStr] || 0) + 1;
              }
            }
          }
        }
      }
    }

    return {
      videoTagCounts: liveVCounts,
      clipTagCounts: liveCCounts,
      categoryCounts: liveCatCounts,
    };
  }, [isFilterActive, matchedClips, videoTagCounts, clipTagCounts, categoryCounts, libraryConfig]);

  // Apply the chosen sort
  const sortedMatchedClips = useMemo(() => {
    const list = [...matchedClips];
    const nameOf = (entry: TaggedClip) =>
      (entry.clip.mediaPath.split("/").pop() || entry.clip.mediaPath).toLowerCase();
    const fieldsOf = (entry: TaggedClip) =>
      entry.clip.metadata ? Object.keys(entry.clip.metadata).length : 0;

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

  const visibleClips = useMemo(
    () => sortedMatchedClips.slice(0, visibleCount),
    [sortedMatchedClips, visibleCount]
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
      { rootMargin: "600px" }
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

  const filteredSuggestions = useMemo(() => {
    const query = deferredQuery.trim().toLowerCase();
    if (!query) return searchSuggestions;

    return searchSuggestions.filter(
      (item) =>
        item.value.toLowerCase().includes(query) || item.category.toLowerCase().includes(query)
    );
  }, [searchSuggestions, deferredQuery]);

  const suggestionIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    filteredSuggestions.forEach((item, idx) => {
      map.set(`${item.category}:::${item.value}`, idx);
    });
    return map;
  }, [filteredSuggestions]);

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

  // ── Smart 3-State Tag Cycling Helper ──────────────────────────────────────────
  // If user clicks normally: Neutral -> Included -> Excluded -> Neutral
  // If user uses explicit mode switch: acts according to active mode
  // If user Alt-clicks: directly toggles exclusion
  function handleTagClick(
    type: "video" | "clip" | "category",
    tagOrVal: string,
    categoryName?: string,
    altKey = false
  ) {
    const isExcluded =
      type === "video"
        ? excludedVideoTags.includes(tagOrVal)
        : type === "clip"
        ? excludedClipTags.includes(tagOrVal)
        : (excludedCategories[categoryName || ""] || []).includes(tagOrVal);

    const isIncluded =
      type === "video"
        ? selectedVideoTags.includes(tagOrVal)
        : type === "clip"
        ? selectedClipTags.includes(tagOrVal)
        : (selectedCategories[categoryName || ""] || []).includes(tagOrVal);

    if (altKey) {
      // Direct exclusion toggle
      toggleExplicit(type, tagOrVal, categoryName, true);
      return;
    }

    if (interactionMode === "exclude") {
      // In Exclude Mode
      if (isExcluded) {
        toggleExplicit(type, tagOrVal, categoryName, "remove");
      } else {
        toggleExplicit(type, tagOrVal, categoryName, true);
      }
      return;
    }

    // Default 3-state cycle: Neutral -> Include -> Exclude -> Neutral
    if (isIncluded) {
      toggleExplicit(type, tagOrVal, categoryName, true); // switch to excluded
    } else if (isExcluded) {
      toggleExplicit(type, tagOrVal, categoryName, "remove"); // switch to neutral
    } else {
      toggleExplicit(type, tagOrVal, categoryName, false); // switch to included
    }
  }

  function toggleExplicit(
    type: "video" | "clip" | "category",
    tagOrVal: string,
    categoryName?: string,
    mode: boolean | "remove" = false
  ) {
    startTransition(() => {
      if (type === "video") {
        if (mode === "remove") {
          setSelectedVideoTags((prev) => prev.filter((t) => t !== tagOrVal));
          setExcludedVideoTags((prev) => prev.filter((t) => t !== tagOrVal));
        } else if (mode === true) {
          // Exclude
          setSelectedVideoTags((prev) => prev.filter((t) => t !== tagOrVal));
          setExcludedVideoTags((prev) =>
            prev.includes(tagOrVal) ? prev : [...prev, tagOrVal]
          );
        } else {
          // Include
          setExcludedVideoTags((prev) => prev.filter((t) => t !== tagOrVal));
          setSelectedVideoTags((prev) =>
            prev.includes(tagOrVal) ? prev : [...prev, tagOrVal]
          );
        }
      } else if (type === "clip") {
        if (mode === "remove") {
          setSelectedClipTags((prev) => prev.filter((t) => t !== tagOrVal));
          setExcludedClipTags((prev) => prev.filter((t) => t !== tagOrVal));
        } else if (mode === true) {
          setSelectedClipTags((prev) => prev.filter((t) => t !== tagOrVal));
          setExcludedClipTags((prev) =>
            prev.includes(tagOrVal) ? prev : [...prev, tagOrVal]
          );
        } else {
          setExcludedClipTags((prev) => prev.filter((t) => t !== tagOrVal));
          setSelectedClipTags((prev) =>
            prev.includes(tagOrVal) ? prev : [...prev, tagOrVal]
          );
        }
      } else if (type === "category" && categoryName) {
        if (mode === "remove") {
          setSelectedCategories((prev) => ({
            ...prev,
            [categoryName]: (prev[categoryName] || []).filter((v) => v !== tagOrVal),
          }));
          setExcludedCategories((prev) => ({
            ...prev,
            [categoryName]: (prev[categoryName] || []).filter((v) => v !== tagOrVal),
          }));
        } else if (mode === true) {
          setSelectedCategories((prev) => ({
            ...prev,
            [categoryName]: (prev[categoryName] || []).filter((v) => v !== tagOrVal),
          }));
          setExcludedCategories((prev) => {
            const cur = prev[categoryName] || [];
            return {
              ...prev,
              [categoryName]: cur.includes(tagOrVal) ? cur : [...cur, tagOrVal],
            };
          });
        } else {
          setExcludedCategories((prev) => ({
            ...prev,
            [categoryName]: (prev[categoryName] || []).filter((v) => v !== tagOrVal),
          }));
          setSelectedCategories((prev) => {
            const cur = prev[categoryName] || [];
            return {
              ...prev,
              [categoryName]: cur.includes(tagOrVal) ? cur : [...cur, tagOrVal],
            };
          });
        }
      }
    });
  }

  function toggleSuggestion(item: SearchSuggestion, isExclude = false) {
    if (item.type === "video-tag") {
      toggleExplicit("video", item.value, undefined, isExclude);
    } else if (item.type === "clip-tag") {
      toggleExplicit("clip", item.value, undefined, isExclude);
    } else {
      toggleExplicit("category", item.value, item.category, isExclude);
    }
  }

  function clearAllFilters() {
    startTransition(() => {
      setSelectedVideoTags([]);
      setSelectedClipTags([]);
      setSelectedCategories({});
      setExcludedVideoTags([]);
      setExcludedClipTags([]);
      setExcludedCategories({});
    });
    showToast({
      type: "info",
      title: "Filters Reset",
      message: "Cleared all active tag and category filters.",
    });
  }

  // ── Batch Clipboard Copy ────────────────────────────────────────────────────
  function handleCopyMatchedPaths() {
    if (sortedMatchedClips.length === 0) return;
    const paths = sortedMatchedClips.map((entry) => entry.clip.mediaPath).join("\n");
    navigator.clipboard.writeText(paths);
    showToast({
      type: "success",
      title: "Paths Copied",
      message: `Copied ${sortedMatchedClips.length} matched media paths to clipboard.`,
    });
  }

  // ── Filter Presets ──────────────────────────────────────────────────────────
  function persistPresets(next: FilterPreset[]) {
    setPresets(next);
    try {
      window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }

  function saveCurrentAsPreset() {
    const name = presetNameDraft.trim();
    if (!name) return;
    const preset: FilterPreset = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      videoTags: selectedVideoTags,
      excludedVideoTags,
      clipTags: selectedClipTags,
      excludedClipTags,
      categories: selectedCategories,
      excludedCategories,
      matchMode,
    };
    persistPresets([...presets, preset]);
    setPresetNameDraft("");
    showToast({
      type: "success",
      title: "Preset Saved",
      message: `Saved filter preset "${name}".`,
    });
  }

  function applyPreset(preset: FilterPreset) {
    startTransition(() => {
      setSelectedVideoTags(preset.videoTags || []);
      setExcludedVideoTags(preset.excludedVideoTags || []);
      setSelectedClipTags(preset.clipTags || []);
      setExcludedClipTags(preset.excludedClipTags || []);
      setSelectedCategories(preset.categories || {});
      setExcludedCategories(preset.excludedCategories || {});
      setMatchMode(preset.matchMode || "all");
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
      if (item) toggleSuggestion(item, event.altKey);
    } else if (event.key === "Escape") {
      setIsSearchFocused(false);
      setActiveSuggestionIndex(-1);
    }
  }

  // Count unique matched videos
  const uniqueVideosMatched = useMemo(() => {
    return new Set(matchedClips.map((c) => c.video.relativePath)).size;
  }, [matchedClips]);

  // Top popular tags for empty state suggestions
  const topPopularTags = useMemo(() => {
    const all = [
      ...videoTagsList.map((t) => ({ tag: t, count: videoTagCounts[t] || 0, type: "video" as const })),
      ...clipTagsList.map((t) => ({ tag: t, count: clipTagCounts[t] || 0, type: "clip" as const })),
    ];
    return all
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
      .filter((item, idx, self) => self.findIndex((i) => i.tag === item.tag) === idx);
  }, [videoTagsList, clipTagsList, videoTagCounts, clipTagCounts]);

  function pickRandomTag() {
    const candidates = [...videoTagsList, ...clipTagsList];
    if (candidates.length === 0) return;
    const randomTag = candidates[Math.floor(Math.random() * candidates.length)];
    if (!randomTag) return;
    if (videoTagsList.includes(randomTag)) {
      handleTagClick("video", randomTag, undefined, false);
    } else {
      handleTagClick("clip", randomTag, undefined, false);
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-7rem)] flex-col gap-4 text-[var(--text-primary)] animate-[rv-fade-up_0.25s_ease-out]">
      {/* ── Top Header ────────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] p-4 sm:flex-row sm:items-center sm:justify-between shadow-[var(--shadow-sm)]">
        <div>
          <div className="flex items-center gap-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent)] font-bold">
              Vault / Tag Explorer
            </p>
            <span className="text-[var(--text-tertiary)] text-xs">·</span>
            <span className="font-mono text-[11px] text-[var(--text-secondary)] font-medium">
              {totalIndexedTags} indexed tags
            </span>
          </div>
          <p className="mt-0.5 text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)]">
            Find clips and videos by combining tags and categories.
          </p>
        </div>

        {/* Global Controls */}
        <div className="flex flex-wrap items-center gap-2 select-none">
          <button
            type="button"
            onClick={toggleAllCategories}
            className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition cursor-pointer select-none flex items-center gap-1.5"
            title={areAllCategoriesCollapsed ? "Expand all category panels" : "Collapse all category panels"}
          >
            {areAllCategoriesCollapsed ? (
              <>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Expand All</span>
              </>
            ) : (
              <>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                <span>Collapse All</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTagSortMode((m) => (m === "frequency" ? "alpha" : "frequency"))}
            className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition cursor-pointer select-none flex items-center gap-1.5"
            title={`Tags sorted by: ${tagSortMode === "frequency" ? "Frequency (Most used)" : "Alphabetical (A-Z)"}`}
          >
            <ArrowUpDown className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>{tagSortMode === "frequency" ? "By Count" : "A–Z"}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowShortcutHelp(true)}
            className="p-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition cursor-pointer select-none"
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard Shortcuts"
          >
            <HelpCircle className="h-4 w-4 text-[var(--text-tertiary)] hover:text-[var(--accent)]" />
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rv-error-banner text-xs">
          {error}
        </p>
      )}

      {/* ── Main Filter & Category Explorer ───────────────────────────────── */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] p-5 space-y-4 shadow-[var(--shadow-md)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent)] font-bold">
              Filter Library
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Click tags to cycle <span className="text-[var(--accent)] font-semibold">(+) Include</span>, <span className="text-rose-400 font-semibold">(-) Exclude</span>, or neutral. Alt+Click to exclude instantly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 select-none">
            {/* Click Mode Toggle for Mobile & Touch */}
            <div className="inline-flex items-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setInteractionMode("include")}
                title="Tap tags to Include (+)"
                className={`rounded-md px-2.5 py-1 transition cursor-pointer select-none flex items-center gap-1 ${
                  interactionMode === "include"
                    ? "bg-[var(--accent-muted)] text-[var(--accent)] font-bold shadow-xs"
                    : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Plus className="h-3 w-3" />
                <span>Include</span>
              </button>
              <button
                type="button"
                onClick={() => setInteractionMode("exclude")}
                title="Tap tags to Exclude (-)"
                className={`rounded-md px-2.5 py-1 transition cursor-pointer select-none flex items-center gap-1 ${
                  interactionMode === "exclude"
                    ? "bg-rose-500/20 text-rose-300 font-bold shadow-xs border border-rose-500/30"
                    : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Minus className="h-3 w-3" />
                <span>Exclude</span>
              </button>
            </div>

            {/* Match Mode Segmented Switch */}
            <div className="inline-flex items-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => startTransition(() => setMatchMode("all"))}
                title="Clips must have every selected tag (AND logic)"
                className={`rounded-md px-2.5 py-1 transition cursor-pointer select-none ${
                  matchMode === "all"
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Match All Tags
              </button>
              <button
                type="button"
                onClick={() => startTransition(() => setMatchMode("any"))}
                title="Clips with at least one selected tag (OR logic)"
                className={`rounded-md px-2.5 py-1 transition cursor-pointer select-none ${
                  matchMode === "any"
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Match Any Tag
              </button>
            </div>

            {/* Sort Dropdown */}
            <div className="relative">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort clips"
                className="appearance-none rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] py-1.5 pl-3 pr-8 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] focus:border-[var(--accent-border)] focus:outline-none cursor-pointer select-none"
              >
                {(Object.keys(SORT_LABELS) as SortOption[]).map((key) => (
                  <option key={key} value={key} className="bg-[var(--surface-3)] text-[var(--text-primary)]">
                    {SORT_LABELS[key]}
                  </option>
                ))}
              </select>
              <ArrowUpDown className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--text-tertiary)]" />
            </div>

            {/* Matched Count Readout */}
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] font-mono">
              <SlidersHorizontal className="h-3 w-3 text-[var(--accent)]" />
              <span>
                {matchedClips.length} clips · {uniqueVideosMatched} videos matched
              </span>
              {isPending && <span className="ml-0.5 animate-pulse text-[var(--accent)]">…</span>}
            </span>

            {/* Start Practice Session Button */}
            <button
              type="button"
              disabled={matchedClips.length === 0}
              onClick={() => {
                const firstTag = selectedVideoTags[0] || selectedClipTags[0];
                navigate({ view: "GESTURE_DRAWING", tag: firstTag });
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all select-none ${
                matchedClips.length > 0
                  ? "bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 active:scale-95 shadow-sm cursor-pointer"
                  : "bg-[var(--surface-2)] text-[var(--text-ghost)] border border-[var(--border-default)] cursor-not-allowed opacity-50"
              }`}
              title={
                matchedClips.length > 0
                  ? `Start timed gesture drawing practice session with ${matchedClips.length} matched clips`
                  : "No matching clips. Select tags above to start practice."
              }
            >
              <Flame className={`h-3.5 w-3.5 ${matchedClips.length > 0 ? "animate-pulse" : ""}`} />
              <span>Start Practice Session</span>
            </button>
          </div>
        </div>

        {/* Global Auto-Complete Search Input */}
        <div ref={searchRef} className="relative w-full max-w-xl">
          <label htmlFor="tag-search" className="sr-only">
            Search tags and categories
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" />
            <input
              ref={mainSearchInputRef}
              id="tag-search"
              type="text"
              placeholder="Search tags, categories, or values…"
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
              className="rv-input pl-11 pr-16"
            />
            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setActiveSuggestionIndex(-1);
                  }}
                  className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)] select-none transition cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd className="hidden sm:inline-flex items-center justify-center h-5 px-1.5 rounded border border-[var(--border-default)] bg-[var(--surface-3)] font-mono text-[10px] font-semibold text-[var(--text-tertiary)] select-none pointer-events-none shadow-2xs">
                  /
                </kbd>
              )}
            </div>
          </div>

          {/* Search Dropdown overlay */}
          {isSearchFocused && (
            <div
              id="tag-search-listbox"
              role="listbox"
              className="absolute left-0 right-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--surface-3)] p-2 shadow-[var(--shadow-xl)] backdrop-blur-[var(--glass-blur-lg)] animate-[rv-slide-down_0.15s_ease-out]"
            >
              {Object.keys(groupedSuggestions).length === 0 ? (
                <div className="px-4 py-3 text-center text-xs text-[var(--text-tertiary)]">
                  No matching tags or categories found.
                </div>
              ) : (
                Object.entries(groupedSuggestions).map(([category, items]) => (
                  <div key={category} className="mb-2 last:mb-0">
                    <span className="block px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-tertiary)] font-bold">
                      {category}
                    </span>
                    <div className="space-y-0.5 mt-0.5">
                      {items.map((item) => {
                        let isSelected = false;
                        let isExcluded = false;
                        if (item.type === "video-tag") {
                          isSelected = selectedVideoTags.includes(item.value);
                          isExcluded = excludedVideoTags.includes(item.value);
                        } else if (item.type === "clip-tag") {
                          isSelected = selectedClipTags.includes(item.value);
                          isExcluded = excludedClipTags.includes(item.value);
                        } else {
                          isSelected = (selectedCategories[item.category] || []).includes(item.value);
                          isExcluded = (excludedCategories[item.category] || []).includes(item.value);
                        }
                        const flatIdx = suggestionIndexMap.get(`${item.category}:::${item.value}`);
                        const isActive = flatIdx === activeSuggestionIndex;

                        return (
                          <div
                            key={item.value}
                            className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs transition cursor-pointer select-none ${
                              isSelected
                                ? "bg-[var(--accent-muted)] text-[var(--accent)] font-semibold border border-[var(--accent-border)]"
                                : isExcluded
                                ? "bg-rose-500/15 text-rose-300 line-through font-semibold border border-rose-500/30"
                                : isActive
                                ? "bg-[var(--surface-4)] text-[var(--text-primary)]"
                                : "text-[var(--text-secondary)] hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)]"
                            }`}
                            onMouseEnter={() => setActiveSuggestionIndex(flatIdx ?? -1)}
                            onClick={() => toggleSuggestion(item, false)}
                          >
                            <span>{highlightMatch(item.value, deferredQuery)}</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleSuggestion(item, true);
                                }}
                                className="p-0.5 rounded text-[10px] font-mono hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 transition"
                                title="Exclude tag"
                              >
                                Exclude
                              </button>
                              {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />}
                              {isExcluded && <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* ── Active Filters Bar Above Results ───────────────────────────────── */}
        {isFilterActive && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)] font-bold mr-1 select-none">
              Active Filters:
            </span>

            {/* Included Video Tags */}
            {selectedVideoTags.map((tag) => (
              <span
                key={`active-v-${tag}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent)] pl-2.5 pr-1.5 py-0.5 text-xs text-[var(--accent-text)] font-semibold shadow-xs select-none"
              >
                <span>+{tag}</span>
                <button
                  type="button"
                  onClick={() => toggleExplicit("video", tag, undefined, "remove")}
                  className="rounded-full p-0.5 hover:opacity-80 text-[var(--accent-text)] transition cursor-pointer"
                  aria-label={`Remove filter ${tag}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}

            {/* Excluded Video Tags */}
            {excludedVideoTags.map((tag) => (
              <span
                key={`active-ev-${tag}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/20 pl-2.5 pr-1.5 py-0.5 text-xs text-rose-300 font-semibold line-through select-none"
              >
                <span>-{tag}</span>
                <button
                  type="button"
                  onClick={() => toggleExplicit("video", tag, undefined, "remove")}
                  className="rounded-full p-0.5 hover:bg-rose-500 hover:text-white text-rose-300 transition cursor-pointer"
                  aria-label={`Remove exclusion ${tag}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}

            {/* Included Clip Tags */}
            {selectedClipTags.map((tag) => (
              <span
                key={`active-c-${tag}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-cyan-border)] bg-[var(--accent-cyan)] pl-2.5 pr-1.5 py-0.5 text-xs text-[var(--accent-text)] font-semibold shadow-xs select-none"
              >
                <span>+{tag}</span>
                <button
                  type="button"
                  onClick={() => toggleExplicit("clip", tag, undefined, "remove")}
                  className="rounded-full p-0.5 hover:opacity-80 text-[var(--accent-text)] transition cursor-pointer"
                  aria-label={`Remove filter ${tag}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}

            {/* Excluded Clip Tags */}
            {excludedClipTags.map((tag) => (
              <span
                key={`active-ec-${tag}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/20 pl-2.5 pr-1.5 py-0.5 text-xs text-rose-300 font-semibold line-through select-none"
              >
                <span>-{tag}</span>
                <button
                  type="button"
                  onClick={() => toggleExplicit("clip", tag, undefined, "remove")}
                  className="rounded-full p-0.5 hover:bg-rose-500 hover:text-white text-rose-300 transition cursor-pointer"
                  aria-label={`Remove exclusion ${tag}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}

            {/* Included Categories */}
            {Object.entries(selectedCategories).map(([category, vals]) =>
              vals.map((val) => (
                <span
                  key={`active-cat-${category}-${val}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/50 bg-[var(--accent)] pl-2.5 pr-1.5 py-0.5 text-xs text-[var(--accent-text)] font-semibold shadow-xs select-none"
                >
                  <span className="opacity-80">{category}:</span>
                  <span>+{val}</span>
                  <button
                    type="button"
                    onClick={() => toggleExplicit("category", val, category, "remove")}
                    className="rounded-full p-0.5 hover:opacity-80 text-[var(--accent-text)] transition cursor-pointer"
                    aria-label={`Remove filter ${val}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))
            )}

            {/* Excluded Categories */}
            {Object.entries(excludedCategories).map(([category, vals]) =>
              vals.map((val) => (
                <span
                  key={`active-ecat-${category}-${val}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/20 pl-2.5 pr-1.5 py-0.5 text-xs text-rose-300 font-semibold line-through select-none"
                >
                  <span className="opacity-80">{category}:</span>
                  <span>-{val}</span>
                  <button
                    type="button"
                    onClick={() => toggleExplicit("category", val, category, "remove")}
                    className="rounded-full p-0.5 hover:bg-rose-500 hover:text-white text-rose-300 transition cursor-pointer"
                    aria-label={`Remove exclusion ${val}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))
            )}

            <button
              type="button"
              onClick={clearAllFilters}
              className="ml-auto text-[11px] font-semibold text-rose-400 hover:text-rose-300 uppercase tracking-wider px-2 py-0.5 transition cursor-pointer select-none"
            >
              Clear all
            </button>
          </div>
        )}

        {/* Saved filter presets */}
        {(presets.length > 0 || isFilterActive) && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-2.5 select-none">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)] font-bold shrink-0">
              Presets:
            </span>
            {presets.length === 0 && (
              <span className="text-xs text-[var(--text-tertiary)] italic">No saved presets yet</span>
            )}
            {presets.map((preset) => (
              <span
                key={preset.id}
                className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/[0.08] pl-2.5 pr-1 py-0.5 text-xs text-emerald-300 font-medium"
              >
                <button type="button" onClick={() => applyPreset(preset)} className="hover:underline cursor-pointer select-none">
                  {preset.name}
                </button>
                <button
                  type="button"
                  onClick={() => deletePreset(preset.id)}
                  aria-label={`Delete preset ${preset.name}`}
                  className="rounded-full p-0.5 hover:bg-emerald-400/25 text-emerald-400/70 hover:text-emerald-300 transition cursor-pointer select-none"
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
                  className="w-32 rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] px-2 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-emerald-400/50 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={saveCurrentAsPreset}
                  disabled={!presetNameDraft.trim()}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/20 disabled:cursor-not-allowed disabled:opacity-40 transition cursor-pointer select-none"
                >
                  <Save className="h-3 w-3" /> Save
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── Category Panels Grid ─────────────────────────────────────────── */}
        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 pt-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-44 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-4 animate-pulse space-y-3"
              >
                <div className="h-4 w-1/2 bg-[var(--surface-3)] rounded" />
                <div className="flex flex-wrap gap-1.5 pt-2">
                  <div className="h-6 w-16 bg-[var(--surface-3)] rounded-full" />
                  <div className="h-6 w-20 bg-[var(--surface-3)] rounded-full" />
                  <div className="h-6 w-14 bg-[var(--surface-3)] rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 pt-2">
            {/* Card: Video Tags */}
            <div className="flex flex-col rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] overflow-hidden shadow-xs">
              <button
                type="button"
                onClick={() => toggleCategoryPanel("Video Tags")}
                className="flex items-center justify-between w-full p-3 font-semibold text-left border-b border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] transition cursor-pointer select-none"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent)] font-bold">
                    Video Tags
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                    ({videoTagsList.length})
                  </span>
                  {selectedVideoTags.length > 0 && (
                    <span className="rounded bg-[var(--accent-muted)] border border-[var(--accent-border)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                      +{selectedVideoTags.length}
                    </span>
                  )}
                  {excludedVideoTags.length > 0 && (
                    <span className="rounded bg-rose-500/15 border border-rose-500/30 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                      -{excludedVideoTags.length}
                    </span>
                  )}
                </div>
                {isCollapsed("Video Tags") ? (
                  <ChevronRight className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                )}
              </button>

              {!isCollapsed("Video Tags") && (
                <div className="flex flex-col p-2.5 gap-2 animate-[rv-slide-down_0.15s_ease-out]">
                  {videoTagsList.length > 8 && (
                    <input
                      type="text"
                      placeholder="Filter video tags…"
                      value={categorySearchQueries["Video Tags"] || ""}
                      onChange={(e) =>
                        setCategorySearchQueries((prev) => ({ ...prev, "Video Tags": e.target.value }))
                      }
                      className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] px-2.5 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
                    />
                  )}
                  <div className="overflow-y-auto max-h-44 flex flex-wrap gap-1.5 pr-1">
                    {videoTagsList.length === 0 ? (
                      <span className="text-xs text-[var(--text-tertiary)] italic p-1">No tags</span>
                    ) : (
                      videoTagsList
                        .filter((tag) => {
                          const q = (categorySearchQueries["Video Tags"] || "").trim().toLowerCase();
                          return !q || tag.toLowerCase().includes(q);
                        })
                        .sort((a, b) => {
                          if (tagSortMode === "frequency") {
                            return (liveTagStats.videoTagCounts[b] || 0) - (liveTagStats.videoTagCounts[a] || 0);
                          }
                          return a.localeCompare(b);
                        })
                        .map((tag) => {
                          const isSelected = selectedVideoTags.includes(tag);
                          const isExcluded = excludedVideoTags.includes(tag);
                          const count = liveTagStats.videoTagCounts[tag] || 0;
                          const isZeroYield = isFilterActive && !isSelected && !isExcluded && count === 0;

                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={(e) => handleTagClick("video", tag, undefined, e.altKey)}
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition cursor-pointer select-none ${
                                isSelected
                                  ? "border-[var(--accent-border)] bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
                                  : isExcluded
                                  ? "border-rose-500/40 bg-rose-500/20 text-rose-300 line-through font-semibold"
                                  : isZeroYield
                                  ? "border-dashed border-[var(--border-subtle)] bg-[var(--surface-3)]/40 text-[var(--text-ghost)] opacity-40 hover:opacity-75"
                                  : "border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
                              }`}
                              title={
                                isZeroYield
                                  ? `Tag #${tag} yields 0 clips with active filters. Click to filter anyway.`
                                  : `Tag #${tag} (${count} clips). Click to cycle +/-, Alt+Click to exclude.`
                              }
                            >
                              <span>{tag}</span>
                              <span className="opacity-70 font-mono text-[10px]">
                                · {count}
                              </span>
                            </button>
                          );
                        })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Card: Clip Tags */}
            <div className="flex flex-col rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] overflow-hidden shadow-xs">
              <button
                type="button"
                onClick={() => toggleCategoryPanel("Clip Tags")}
                className="flex items-center justify-between w-full p-3 font-semibold text-left border-b border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] transition cursor-pointer select-none"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent-cyan)] font-bold">
                    Clip Tags
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                    ({clipTagsList.length})
                  </span>
                  {selectedClipTags.length > 0 && (
                    <span className="rounded bg-[var(--accent-cyan)] border border-[var(--accent-cyan-border)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                      +{selectedClipTags.length}
                    </span>
                  )}
                  {excludedClipTags.length > 0 && (
                    <span className="rounded bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                      -{excludedClipTags.length}
                    </span>
                  )}
                </div>
                {isCollapsed("Clip Tags") ? (
                  <ChevronRight className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                )}
              </button>

              {!isCollapsed("Clip Tags") && (
                <div className="flex flex-col p-2.5 gap-2 animate-[rv-slide-down_0.15s_ease-out]">
                  {clipTagsList.length > 8 && (
                    <input
                      type="text"
                      placeholder="Filter clip tags…"
                      value={categorySearchQueries["Clip Tags"] || ""}
                      onChange={(e) =>
                        setCategorySearchQueries((prev) => ({ ...prev, "Clip Tags": e.target.value }))
                      }
                      className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] px-2.5 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
                    />
                  )}
                  <div className="overflow-y-auto max-h-44 flex flex-wrap gap-1.5 pr-1">
                    {clipTagsList.length === 0 ? (
                      <span className="text-xs text-[var(--text-tertiary)] italic p-1">No tags</span>
                    ) : (
                      clipTagsList
                        .filter((tag) => {
                          const q = (categorySearchQueries["Clip Tags"] || "").trim().toLowerCase();
                          return !q || tag.toLowerCase().includes(q);
                        })
                        .sort((a, b) => {
                          if (tagSortMode === "frequency") {
                            return (liveTagStats.clipTagCounts[b] || 0) - (liveTagStats.clipTagCounts[a] || 0);
                          }
                          return a.localeCompare(b);
                        })
                        .map((tag) => {
                          const isSelected = selectedClipTags.includes(tag);
                          const isExcluded = excludedClipTags.includes(tag);
                          const count = liveTagStats.clipTagCounts[tag] || 0;
                          const isZeroYield = isFilterActive && !isSelected && !isExcluded && count === 0;

                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={(e) => handleTagClick("clip", tag, undefined, e.altKey)}
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition cursor-pointer select-none ${
                                isSelected
                                  ? "border-[var(--accent-cyan-border)] bg-[var(--accent-cyan)] text-[var(--accent-text)] font-semibold shadow-xs"
                                  : isExcluded
                                  ? "border-rose-500/40 bg-rose-500/20 text-rose-300 line-through font-semibold"
                                  : isZeroYield
                                  ? "border-dashed border-[var(--border-subtle)] bg-[var(--surface-3)]/40 text-[var(--text-ghost)] opacity-40 hover:opacity-75"
                                  : "border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
                              }`}
                              title={
                                isZeroYield
                                  ? `Tag #${tag} yields 0 clips with active filters. Click to filter anyway.`
                                  : `Tag #${tag} (${count} clips). Click to cycle +/-, Alt+Click to exclude.`
                              }
                            >
                              <span>{tag}</span>
                              <span className="opacity-70 font-mono text-[10px]">
                                · {count}
                              </span>
                            </button>
                          );
                        })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Cards for Dynamic Schema Categories */}
            {libraryConfig?.fields.map((field) => {
              const activeCount = (selectedCategories[field.name] || []).length;
              const excludedCount = (excludedCategories[field.name] || []).length;
              const valuesCount = liveTagStats.categoryCounts[field.name] || {};
              const q = (categorySearchQueries[field.name] || "").trim().toLowerCase();

              return (
                <div
                  key={field.name}
                  className="flex flex-col rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] overflow-hidden shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => toggleCategoryPanel(field.name)}
                    className="flex items-center justify-between w-full p-3 font-semibold text-left border-b border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] transition cursor-pointer select-none"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent)] font-bold">
                        {field.name}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                        ({field.values.length})
                      </span>
                      {activeCount > 0 && (
                        <span className="rounded bg-[var(--accent)] border border-[var(--accent)]/50 px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                          +{activeCount}
                        </span>
                      )}
                      {excludedCount > 0 && (
                        <span className="rounded bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                          -{excludedCount}
                        </span>
                      )}
                    </div>
                    {isCollapsed(field.name) ? (
                      <ChevronRight className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                    )}
                  </button>

                  {!isCollapsed(field.name) && (
                    <div className="flex flex-col p-2.5 gap-2 animate-[rv-slide-down_0.15s_ease-out]">
                      {field.values.length > 8 && (
                        <input
                          type="text"
                          placeholder={`Filter ${field.name}…`}
                          value={categorySearchQueries[field.name] || ""}
                          onChange={(e) =>
                            setCategorySearchQueries((prev) => ({ ...prev, [field.name]: e.target.value }))
                          }
                          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] px-2.5 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
                        />
                      )}
                      <div className="overflow-y-auto max-h-44 flex flex-wrap gap-1.5 pr-1">
                        {field.values
                          .filter((val) => !q || val.toLowerCase().includes(q))
                          .sort((a, b) => {
                            if (tagSortMode === "frequency") {
                              return (valuesCount[b] || 0) - (valuesCount[a] || 0);
                            }
                            return a.localeCompare(b);
                          })
                          .map((val) => {
                            const isSelected = (selectedCategories[field.name] || []).includes(val);
                            const isExcluded = (excludedCategories[field.name] || []).includes(val);
                            const count = valuesCount[val] || 0;
                            const isZeroYield = isFilterActive && !isSelected && !isExcluded && count === 0;

                            return (
                              <button
                                key={val}
                                type="button"
                                onClick={(e) => handleTagClick("category", val, field.name, e.altKey)}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition cursor-pointer select-none ${
                                  isSelected
                                    ? "border-[var(--accent)]/50 bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-xs"
                                    : isExcluded
                                    ? "border-rose-500/40 bg-rose-500/20 text-rose-300 line-through font-semibold"
                                    : isZeroYield
                                    ? "border-dashed border-[var(--border-subtle)] bg-[var(--surface-3)]/40 text-[var(--text-ghost)] opacity-40 hover:opacity-75"
                                    : "border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
                                }`}
                                title={
                                  isZeroYield
                                    ? `Value "${val}" yields 0 clips with active filters. Click to filter anyway.`
                                    : `Value "${val}" (${count} clips). Click to cycle +/-, Alt+Click to exclude.`
                                }
                              >
                                <span>{val}</span>
                                <span className="opacity-70 font-mono text-[10px]">
                                  · {count}
                                </span>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ── Matched Results & Batch Actions Toolbar ────────────────────────── */}
        <div className="pt-4 border-t border-[var(--border-subtle)] space-y-4">
          {/* Action Ribbon when items matched */}
          {isFilterActive && matchedClips.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border-default)]">
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="font-bold text-[var(--accent)]">{matchedClips.length} clips</span>
                <span className="text-[var(--text-tertiary)]">across</span>
                <span className="font-bold text-[var(--text-primary)]">{uniqueVideosMatched} videos</span>
              </div>

              <div className="flex items-center gap-2 select-none">
                <button
                  type="button"
                  onClick={handleCopyMatchedPaths}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] text-xs text-[var(--text-primary)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-4)] transition cursor-pointer select-none"
                  title="Copy relative media paths to clipboard"
                >
                  <Copy className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Copy Paths</span>
                </button>
              </div>
            </div>
          )}

          {/* ── State 1: True Empty Library (0 Indexed Tags) ────────────────── */}
          {!isLoading && totalIndexedTags === 0 ? (
            <div className="flex flex-col items-center justify-center p-8 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-2)] text-center space-y-4">
              <div className="p-4 rounded-full bg-[var(--surface-3)] border border-[var(--border-default)]">
                <Tag className="h-10 w-10 text-[var(--accent)] stroke-[1.5]" />
              </div>
              <div className="max-w-md space-y-1.5">
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  Your vault has no tags yet
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Tags help you organize, filter, and practice with reference clips. Add tags during video breakdown in the Studio, import tagged collections, or configure metadata fields.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate({ view: "IMPORT_VIDEO" })}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-text)] text-xs font-semibold hover:opacity-90 transition cursor-pointer select-none shadow-sm"
                >
                  <UploadCloud className="h-4 w-4" />
                  <span>Import Videos</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate({ view: "ORGANIZE_MEDIA" })}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-3)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-4)] transition cursor-pointer select-none"
                >
                  <Scissors className="h-4 w-4" />
                  <span>Go to Media Organizer</span>
                </button>
              </div>

              {/* Helpful Explanatory Tips Card */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-xl text-left pt-4 border-t border-[var(--border-subtle)] w-full">
                <div className="p-3 rounded-xl bg-[var(--surface-3)] border border-[var(--border-default)] space-y-1">
                  <span className="font-mono text-[10px] font-bold text-[var(--accent)]">1. Breakdown</span>
                  <p className="text-[11px] text-[var(--text-secondary)]">Tag key moments while clipping videos in the studio.</p>
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-3)] border border-[var(--border-default)] space-y-1">
                  <span className="font-mono text-[10px] font-bold text-[var(--accent-cyan)]">2. Fast Filter</span>
                  <p className="text-[11px] text-[var(--text-secondary)]">Combine camera angles, actions, and lighting styles.</p>
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-3)] border border-[var(--border-default)] space-y-1">
                  <span className="font-mono text-[10px] font-bold text-[var(--accent-emerald)]">3. Gesture Studio</span>
                  <p className="text-[11px] text-[var(--text-secondary)]">Practice timed drawing directly from filtered tags.</p>
                </div>
              </div>
            </div>
          ) : !isFilterActive ? (
            /* ── State 2: Tags exist but none selected (Suggested Starting Points) ── */
            <div className="flex flex-col items-center justify-center p-8 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-2)] text-center space-y-4">
              <div className="p-3 rounded-full bg-[var(--surface-3)] border border-[var(--border-default)]">
                <Tag className="h-8 w-8 text-[var(--accent)] stroke-[1.5]" />
              </div>
              <div className="max-w-md space-y-1">
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  Select or Search Tags
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Choose tags or custom categories above, or jump in with popular suggestions below.
                </p>
              </div>

              {/* Suggested Popular Starting Points */}
              {topPopularTags.length > 0 && (
                <div className="space-y-2 pt-2 max-w-lg w-full">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-tertiary)] font-bold block select-none">
                    Popular Starting Tags:
                  </span>
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {topPopularTags.map(({ tag, count, type }) => (
                      <button
                        key={`suggest-${tag}`}
                        type="button"
                        onClick={() => handleTagClick(type, tag, undefined, false)}
                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-mono transition cursor-pointer select-none hover:scale-105 active:scale-95 ${getTagColorClass(
                          tag
                        )}`}
                        title={`Filter by tag #${tag} (${count} clips)`}
                      >
                        <span className="font-semibold">#{tag}</span>
                        <span className="opacity-70 text-[10px]">· {count}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={pickRandomTag}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--surface-3)] px-3 py-1 text-xs font-mono text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition cursor-pointer select-none"
                      title="Pick a random tag"
                    >
                      <Shuffle className="h-3 w-3 text-[var(--accent)]" />
                      <span>Surprise Me</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : matchedClips.length === 0 ? (
            /* ── State 3: Filter active but 0 matches ────────────────────────── */
            <div className="flex flex-col items-center justify-center p-8 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-2)] text-center space-y-3">
              <div className="p-3 rounded-full bg-[var(--surface-3)] border border-[var(--border-default)]">
                <Film className="h-8 w-8 text-[var(--text-tertiary)] stroke-[1.5]" />
              </div>
              <div className="max-w-md space-y-1">
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  No Matching Videos or Clips
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {matchMode === "all"
                    ? "No media matches every selected filter. Try switching to “Match Any” mode for broader matching."
                    : "No media content matches the active combination of selected filters and exclusions."}
                </p>
              </div>
              <div className="flex items-center gap-2 pt-2 select-none">
                {matchMode === "all" && (
                  <button
                    type="button"
                    onClick={() => startTransition(() => setMatchMode("any"))}
                    className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-text)] text-xs font-semibold hover:opacity-90 transition cursor-pointer"
                  >
                    Switch to Match Any Tag
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] text-xs text-[var(--text-primary)] hover:bg-[var(--surface-4)] transition cursor-pointer"
                >
                  Clear all filters
                </button>
              </div>
            </div>
          ) : (
            /* ── State 4: Matched Results Grid ──────────────────────────────── */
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
                      onQuickLook={(e) => setQuickLookEntry(e)}
                    />
                  );
                })}
              </div>

              {visibleCount < sortedMatchedClips.length && (
                <div ref={sentinelRef} className="flex items-center justify-center py-6 text-xs text-[var(--text-tertiary)] font-mono">
                  Loading more clips…
                </div>
              )}

              <p className="pt-3 text-center text-xs text-[var(--text-tertiary)] font-mono">
                Showing {visibleClips.length} of {sortedMatchedClips.length} clips
              </p>
            </>
          )}
        </div>
      </section>

      {/* Inline QuickLook Preview Modal */}
      {quickLookEntry && (
        <QuickLookModal
          entry={quickLookEntry}
          rootPath={rootPath}
          video={videoMap.get(quickLookEntry.video.relativePath)}
          onClose={() => setQuickLookEntry(null)}
          onSelectVideo={onSelectVideo}
          onSelectTag={(tag) => handleTagClick("clip", tag, undefined, false)}
        />
      )}

      {/* Keyboard Shortcuts Help Modal */}
      {showShortcutHelp && <ShortcutHelpModal onClose={() => setShowShortcutHelp(false)} />}
    </div>
  );
}