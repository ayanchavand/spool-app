import React, { useState, useMemo } from "react";
import {
  ChevronUp,
  ChevronDown,
  Bookmark,
  Trash2,
  Search,
  Check,
  X,
  Plus,
} from "lucide-react";
import { POSE_ARCHETYPES, type VideoFrameAnnotation, type PoseArchetype } from "./types";

interface KeyframesDrawerProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  currentFrameIndex: number;
  currentTime: number;
  fps: number;
  allFramesMap: Record<number, VideoFrameAnnotation>;
  currentNote: string;
  onUpdateNote: (note: string) => void;
  onUpdateArchetype?: (frameIndex: number, archetype?: PoseArchetype) => void;
  onJumpToFrame: (frameIndex: number) => void;
  onDeleteFrameAnnotation: (frameIndex: number) => void;
  onExportCompositePng?: () => void;
  className?: string;
}

const ANIMATION_POSE_TAGS = [
  "Anticipation",
  "Contact",
  "Passing Pose",
  "Breakdown",
  "Apex / Peak",
  "Overshoot",
  "Cushion",
  "Line of Action",
];

export function KeyframesDrawer({
  isOpen,
  onToggleOpen,
  currentFrameIndex,
  currentTime,
  fps,
  allFramesMap,
  currentNote,
  onUpdateNote,
  onUpdateArchetype,
  onJumpToFrame,
  onDeleteFrameAnnotation,
  className = "",
}: KeyframesDrawerProps) {
  const safeFps = fps > 0 ? fps : 24;
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmDeleteFrame, setConfirmDeleteFrame] = useState<number | null>(null);

  const keyframeList = useMemo(() => {
    return Object.values(allFramesMap).sort((a, b) => a.frameIndex - b.frameIndex);
  }, [allFramesMap]);

  const { keyCount, breakdownCount } = useMemo(() => {
    let kCount = 0;
    let bCount = 0;
    for (const k of keyframeList) {
      const arch = k.archetype || "key";
      if (arch === "key") kCount++;
      else if (arch === "breakdown") bCount++;
    }
    return { keyCount: kCount, breakdownCount: bCount };
  }, [keyframeList]);

  const filteredKeyframes = useMemo(() => {
    if (!searchQuery.trim()) return keyframeList;
    const q = searchQuery.toLowerCase();
    return keyframeList.filter(
      (k) =>
        k.frameIndex.toString().includes(q) ||
        (k.note && k.note.toLowerCase().includes(q))
    );
  }, [keyframeList, searchQuery]);

  const formatSMPTE = (t: number) => {
    const totalF = Math.floor(t * safeFps);
    const fpsInt = Math.round(safeFps);
    const mins = Math.floor(totalF / (60 * fpsInt));
    const secs = Math.floor((totalF % (60 * fpsInt)) / fpsInt);
    const frames = totalF % fpsInt;
    const pad = (n: number) => n.toString().padStart(2, "0");
    return `${pad(mins)}:${pad(secs)}:${pad(frames)}`;
  };

  return (
    <div
      className={`flex flex-col rounded-2xl bg-[rgba(18,18,24,0.96)] border border-[rgba(255,255,255,0.12)] shadow-2xl backdrop-blur-2xl transition-all duration-200 overflow-hidden ${
        isOpen ? "max-h-64" : "max-h-9"
      } ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* ── Collapsed Single-Line Header ── */}
      <div
        onClick={onToggleOpen}
        className="flex items-center justify-between px-3 py-1.5 cursor-pointer hover:bg-white/5 transition-colors select-none text-xs"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Bookmark className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
          <span className="font-semibold text-white/90 truncate">
            {currentNote ? (
              <>
                <span className="text-[var(--accent)] font-mono">F{currentFrameIndex}:</span>{" "}
                <span className="text-white/80">{currentNote}</span>
              </>
            ) : keyframeList.length > 0 ? (
              <span className="inline-flex items-center gap-2">
                <span className="text-white/90">Annotations:</span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-red-500/20 text-red-400 border border-red-500/40">
                  <span className="w-1.5 h-1.5 rotate-45 bg-red-500 rounded-none inline-block shadow-[0_0_4px_#ef4444]" />
                  {keyCount} {keyCount === 1 ? "Key" : "Keys"}
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-blue-500/20 text-blue-400 border border-blue-500/40">
                  <span className="w-1.5 h-1.5 rotate-45 bg-blue-500 rounded-none inline-block shadow-[0_0_4px_#3b82f6]" />
                  {breakdownCount} {breakdownCount === 1 ? "Breakdown" : "Breakdowns"}
                </span>
                {keyframeList.length - keyCount - breakdownCount > 0 && (
                  <span className="text-white/40 font-mono text-[10px]">
                    +{keyframeList.length - keyCount - breakdownCount} other
                  </span>
                )}
              </span>
            ) : (
              <span className="text-white/50">Add Keyframe Sketches or Notes…</span>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[10px] text-white/40 flex items-center gap-1">
            {isOpen ? "Collapse" : "Expand"}
          </span>
          <div className="p-0.5 rounded text-white/60">
            {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </div>
        </div>
      </div>

      {/* ── Expanded Drawer Body ── */}
      {isOpen && (
        <div className="flex flex-col md:flex-row gap-3 p-3 pt-2 border-t border-white/8 overflow-y-auto max-h-[14rem]">
          {/* Left: Active Frame Remark Input & Tag Shortcuts */}
          <div className="flex flex-col gap-2 md:w-72 shrink-0">
            <div className="flex items-center justify-between font-mono text-[11px] text-[var(--accent)]">
              <span>Remark: Frame {currentFrameIndex}</span>
              <span className="text-white/40">{formatSMPTE(currentTime)}</span>
            </div>

            {/* Pose Archetype Tagging */}
            {onUpdateArchetype && (
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[10px] text-white/50 font-mono font-semibold">ROLE:</span>
                {(["key", "breakdown", "anticipation", "contact"] as const).map((arch) => {
                  const meta = POSE_ARCHETYPES[arch];
                  const currentArch = allFramesMap[currentFrameIndex]?.archetype || (allFramesMap[currentFrameIndex]?.strokes?.length ? "key" : undefined);
                  const isCurrent = currentArch === arch;
                  return (
                    <button
                      key={arch}
                      type="button"
                      onClick={() => onUpdateArchetype(currentFrameIndex, isCurrent ? undefined : arch)}
                      title={`${meta.label} — ${meta.description}`}
                      className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono transition cursor-pointer border ${
                        isCurrent
                          ? `${meta.badgeClass} font-bold shadow-xs scale-105`
                          : "bg-white/5 border-white/10 text-white/50 hover:text-white"
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 rotate-45 rounded-none"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span>{meta.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <textarea
              value={currentNote}
              onChange={(e) => onUpdateNote(e.target.value)}
              placeholder="Add breakdown notes (e.g., anticipation, breakdown pose, centerline arc)…"
              rows={2}
              className="w-full rounded-xl bg-black/50 border border-white/12 p-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[var(--accent)] resize-none font-sans"
            />

            {/* Quick Pose Tag Shortcuts */}
            <div className="flex flex-wrap gap-1">
              {ANIMATION_POSE_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    const next = currentNote.trim()
                      ? `${currentNote.trim()} · ${tag}`
                      : tag;
                    onUpdateNote(next);
                  }}
                  className="rounded-md bg-white/5 hover:bg-white/15 border border-white/8 px-1.5 py-0.5 text-[10px] text-white/70 transition cursor-pointer flex items-center gap-0.5"
                >
                  <Plus className="h-2.5 w-2.5" />
                  <span>{tag}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Right: Keyframes List Gallery with Search Filter */}
          <div className="flex-1 flex flex-col gap-2 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono text-white/50 uppercase tracking-wider">
                All Keyframe Marks ({filteredKeyframes.length})
              </span>

              {keyframeList.length > 2 && (
                <div className="relative flex items-center">
                  <Search className="absolute left-2 h-3 w-3 text-white/40 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search notes / frame…"
                    className="h-5.5 w-36 sm:w-44 pl-6 pr-2 rounded-lg bg-black/40 border border-white/10 text-[10px] text-white placeholder-white/30 focus:outline-none focus:border-[var(--accent)] font-sans"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-1 text-white/40 hover:text-white"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {keyframeList.length === 0 ? (
              <div className="flex items-center justify-center h-20 rounded-xl border border-dashed border-white/10 text-xs text-white/40 font-mono">
                No frames sketched or noted yet. Draw or write a note on any frame to create a keyframe.
              </div>
            ) : filteredKeyframes.length === 0 ? (
              <div className="flex items-center justify-center h-16 rounded-xl border border-dashed border-white/10 text-xs text-white/40 font-mono">
                No keyframes match "{searchQuery}"
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto pr-1">
                {filteredKeyframes.map((ann) => {
                  const isSelected = ann.frameIndex === currentFrameIndex;
                  const strokesCount = ann.strokes?.length || 0;
                  const isConfirmingDelete = confirmDeleteFrame === ann.frameIndex;
                  const arch = ann.archetype || "key";
                  const archMeta = POSE_ARCHETYPES[arch] || POSE_ARCHETYPES.key;
                  const isKey = arch === "key";
                  const isBreakdown = arch === "breakdown";
                  const borderLeftClass = isKey
                    ? "border-l-4 border-l-red-500"
                    : isBreakdown
                    ? "border-l-4 border-l-blue-500"
                    : "border-l-4 border-l-emerald-500";

                  return (
                    <div
                      key={ann.frameIndex}
                      onClick={() => onJumpToFrame(ann.frameIndex)}
                      className={`flex items-start justify-between gap-1.5 p-1.5 px-2 rounded-xl border transition cursor-pointer ${borderLeftClass} ${
                        isSelected
                          ? "bg-[var(--accent-subtle)] border-[var(--accent)] shadow-xs"
                          : "bg-black/40 border-white/8 hover:bg-white/5 hover:border-white/20"
                      }`}
                    >
                      <div className="flex flex-col min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-mono text-[10px] flex-wrap">
                          <span
                            className="w-2 h-2 rotate-45 rounded-none shrink-0"
                            style={{
                              backgroundColor: archMeta.color,
                              boxShadow: `0 0 6px ${archMeta.color}88`,
                            }}
                          />
                          <span
                            className={`font-bold ${
                              isSelected ? "text-[var(--accent)]" : "text-white"
                            }`}
                          >
                            Frame {ann.frameIndex}
                          </span>
                          <span
                            className={`px-1 rounded-none text-[8px] font-mono font-bold border ${archMeta.badgeClass}`}
                          >
                            {isKey ? "KEY" : isBreakdown ? "BREAKDOWN" : archMeta.shortLabel.toUpperCase()}
                          </span>
                          <span className="text-white/40">
                            {formatSMPTE(ann.time)}
                          </span>
                          {strokesCount > 0 && (
                            <span className="text-[10px] text-white/50">
                              · {strokesCount} {strokesCount === 1 ? "stroke" : "strokes"}
                            </span>
                          )}
                        </div>

                        {ann.note ? (
                          <p className="text-[11px] text-white/80 line-clamp-1 leading-snug">
                            {ann.note}
                          </p>
                        ) : (
                          <span className="text-[10px] text-white/30 italic">No remark</span>
                        )}
                      </div>

                      {/* Delete button */}
                      {isConfirmingDelete ? (
                        <div
                          className="flex items-center gap-1 shrink-0 bg-rose-950/80 border border-rose-500/50 p-0.5 rounded-lg"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteFrameAnnotation(ann.frameIndex);
                              setConfirmDeleteFrame(null);
                            }}
                            title="Confirm delete"
                            className="p-1 rounded bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                          >
                            <Check className="h-2.5 w-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFrame(null)}
                            title="Cancel"
                            className="p-1 rounded bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteFrame(ann.frameIndex);
                          }}
                          aria-label={`Delete annotation for frame ${ann.frameIndex}`}
                          className="p-1 rounded text-white/30 hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
