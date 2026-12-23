import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Contrast,
  Copy,
  ExternalLink,
  Flame,
  FlipHorizontal,
  FlipVertical,
  Grid,
  Film,
  Scissors,
  SunMedium,
  SunMoon,
  X,
  type LucideIcon,
} from "lucide-react";
import type { ScannedVideo } from "@reference-vault/shared";
import { useToast } from "../../components/ui";
import { apiUrl } from "../../lib/api";
import { useVaultNavigate } from "../../lib/router";
import { GestureGridOverlay } from "../gesture-drawing/GestureGridOverlay";
import type { GridOverlayType } from "../gesture-drawing/types";
import { CHIP_STYLES } from "./FacetPanel";
import { CLIP_TAGS, VIDEO_TAGS, fileName, mediaUrlParams, videoTitle, type TaggedClip } from "./matching";

const GRID_CYCLE: GridOverlayType[] = ["none", "thirds", "golden", "square"];
const HIDDEN_FIELDS = new Set(["tags", "notes", "rating", "title"]);

type Toggle = "flipH" | "flipV" | "gray" | "contrast" | "invert";
const TOOLS: { id: Toggle; key: string; label: string; icon: LucideIcon }[] = [
  { id: "flipH", key: "h", label: "Flip horizontal", icon: FlipHorizontal },
  { id: "flipV", key: "v", label: "Flip vertical", icon: FlipVertical },
  { id: "gray", key: "g", label: "Grayscale", icon: Contrast },
  { id: "contrast", key: "c", label: "High contrast", icon: SunMedium },
  { id: "invert", key: "i", label: "Invert", icon: SunMoon },
];

function readTags(meta: unknown): string[] {
  const tags = (meta as { tags?: unknown } | undefined)?.tags;
  if (typeof tags === "string") return [tags];
  return Array.isArray(tags) ? tags.filter((t): t is string => typeof t === "string") : [];
}

export function QuickLookModal({
  entry,
  rootPath,
  video,
  onClose,
  onOpenVideo,
  onSelectTag,
}: {
  entry: TaggedClip;
  rootPath: string;
  video?: ScannedVideo;
  onClose(): void;
  onOpenVideo(video: ScannedVideo): void;
  onSelectTag(facetId: string, tag: string): void;
}) {
  const { showToast } = useToast();
  const navigate = useVaultNavigate();
  const [on, setOn] = useState<Record<Toggle, boolean>>({ flipH: false, flipV: false, gray: false, contrast: false, invert: false });
  const [grid, setGrid] = useState<GridOverlayType>("none");

  const toggle = (id: Toggle) => setOn((prev) => ({ ...prev, [id]: !prev[id] }));
  const cycleGrid = () => setGrid((g) => GRID_CYCLE[(GRID_CYCLE.indexOf(g) + 1) % GRID_CYCLE.length]!);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const k = e.key.toLowerCase();
      if (e.key === "Escape") return onClose();
      const tool = TOOLS.find((t) => t.key === k);
      if (tool) {
        e.preventDefault();
        toggle(tool.id);
      } else if (k === "o") {
        e.preventDefault();
        cycleGrid();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const tags = [
    ...readTags(entry.video.metadata).map((t) => ({ facetId: VIDEO_TAGS, tag: t })),
    ...(entry.source === "clip" ? readTags(entry.clip.metadata).map((t) => ({ facetId: CLIP_TAGS, tag: t })) : []),
  ];
  const fields = Object.entries(entry.clip.metadata ?? {}).filter(([k]) => !HIDDEN_FIELDS.has(k));
  const title = entry.source === "video" ? videoTitle(entry.video) : fileName(entry.clip.mediaPath);

  const transform = [on.flipH && "scaleX(-1)", on.flipV && "scaleY(-1)"].filter(Boolean).join(" ") || undefined;
  const filter =
    [on.gray && "grayscale(100%)", on.contrast && "contrast(165%) brightness(95%)", on.invert && "invert(100%)"]
      .filter(Boolean)
      .join(" ") || undefined;

  const actionBtn =
    "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-4)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] transition cursor-pointer select-none";

  return createPortal(
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-black/85 p-4 sm:p-6 backdrop-blur-[var(--glass-blur-md)] animate-[rv-fade-in_0.2s_ease-out]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-2)] text-[var(--text-primary)] shadow-[var(--shadow-2xl)] animate-[rv-scale-in_0.2s_var(--ease-spring)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-3)] px-4 py-3">
          {entry.source === "clip" ? (
            <Scissors className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
          ) : (
            <Film className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
          )}
          <h3 className="min-w-0 flex-1 truncate text-sm font-bold" title={title}>
            {title}
          </h3>
          {tags.length > 0 && (
            <button
              type="button"
              className={actionBtn}
              onClick={() => {
                onClose();
                navigate({ view: "GESTURE_DRAWING", tag: tags[0]!.tag });
              }}
              title={`Practice with #${tags[0]!.tag} in Gesture Studio`}
            >
              <Flame className="h-3.5 w-3.5" /> Practice
            </button>
          )}
          <button
            type="button"
            className={actionBtn}
            onClick={() => {
              navigator.clipboard.writeText(entry.clip.mediaPath);
              showToast({ type: "success", title: "Path copied", message: entry.clip.mediaPath });
            }}
          >
            <Copy className="h-3.5 w-3.5" /> Copy path
          </button>
          {video && (
            <button
              type="button"
              className={actionBtn}
              onClick={() => {
                onClose();
                onOpenVideo(video);
              }}
            >
              <ExternalLink className="h-3.5 w-3.5" /> Timeline
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="rounded-lg p-1.5 text-[var(--text-tertiary)] hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rv-on-dark relative flex min-h-[280px] items-center justify-center overflow-hidden bg-black">
          <video
            src={apiUrl(`/api/media?${mediaUrlParams(rootPath, entry.clip.mediaPath)}`)}
            controls
            autoPlay
            loop
            className="max-h-[55vh] w-full object-contain transition-all duration-150"
            style={{ transform, filter }}
          />
          <GestureGridOverlay type={grid} />
          <div className="rv-on-dark absolute bottom-3 right-3 z-30 flex items-center gap-1 rounded-full border border-white/10 bg-black/70 p-1 backdrop-blur-md">
            {TOOLS.map(({ id, key, label, icon: Icon }) => (
              <ToolButton key={id} active={on[id]} title={`${label} (${key.toUpperCase()})`} onClick={() => toggle(id)}>
                <Icon className="h-3.5 w-3.5" />
              </ToolButton>
            ))}
            <ToolButton active={grid !== "none"} title={`Grid overlay: ${grid} (O)`} onClick={cycleGrid}>
              <Grid className="h-3.5 w-3.5" />
            </ToolButton>
          </div>
        </div>

        <div className="space-y-3 overflow-y-auto p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {tags.length === 0 ? (
              <span className="text-xs italic text-[var(--text-ghost)]">No tags</span>
            ) : (
              tags.map(({ facetId, tag }) => (
                <button
                  key={`${facetId}:${tag}`}
                  type="button"
                  onClick={() => {
                    onSelectTag(facetId, tag);
                    onClose();
                  }}
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs cursor-pointer ${CHIP_STYLES.neutral}`}
                  title={`Filter by ${facetId === VIDEO_TAGS ? "video" : "clip"} tag #${tag}`}
                >
                  #{tag}
                </button>
              ))
            )}
          </div>
          {fields.length > 0 && (
            <dl className="flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--border-subtle)] pt-3 text-xs">
              {fields.map(([key, value]) => (
                <div key={key} className="flex gap-1.5">
                  <dt className="text-[var(--text-tertiary)]">{key}</dt>
                  <dd className="text-[var(--text-secondary)]">{Array.isArray(value) ? value.join(", ") : String(value)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

function ToolButton({
  active,
  title,
  onClick,
  children,
}: {
  active: boolean;
  title: string;
  onClick(): void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={`rounded-full p-1.5 transition cursor-pointer ${
        active ? "bg-[var(--accent)] text-[var(--accent-text)]" : "text-white/70 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}
