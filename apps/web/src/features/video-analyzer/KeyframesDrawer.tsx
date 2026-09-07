import React, { useState, useMemo } from "react";
import {
  ChevronUp,
  ChevronDown,
  Bookmark,
  Trash2,
  Download,
  Search,
  Check,
  X,
  AlertTriangle,
} from "lucide-react";
import type { VideoFrameAnnotation } from "./types";

interface KeyframesDrawerProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  currentFrameIndex: number;
  currentTime: number;
  fps: number;
  allFramesMap: Record<number, VideoFrameAnnotation>;
  currentNote: string;
  onUpdateNote: (note: string) => void;
  onJumpToFrame: (frameIndex: number) => void;
  onDeleteFrameAnnotation: (frameIndex: number) => void;
  onExportCompositePng: () => void;
  className?: string;
}

const ANIMATION_POSE_TAGS = [
  "Anticipation",
  "Contact",
  "Passing Pose",
  "Breakdown",
  "Apex / Peak",
  "Overshoot",
  "Cushion / Settle",
  "Line of Action",
  "Center of Gravity",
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
  onJumpToFrame,
  onDeleteFrameAnnotation,
  onExportCompositePng,
  className = "",
}: KeyframesDrawerProps) {
  const safeFps = fps > 0 ? fps : 24;
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmDeleteFrame, setConfirmDeleteFrame] = useState<number | null>(null);

  const keyframeList = useMemo(() => {
    return Object.values(allFramesMap).sort((a, b) => a.frameIndex - b.frameIndex);
  }, [allFramesMap]);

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
    const hrs = Math.floor(totalF / (3600 * fpsInt));
    const mins = Math.floor((totalF % (3600 * fpsInt)) / (60 * fpsInt));
    const secs = Math.floor((totalF % (60 * fpsInt)) / fpsInt);
    const frames = totalF % fpsInt;
    const pad = (n: number) => n.toString().padStart(2, "0");
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
  };

  return (
    <div
      className={`flex flex-col rounded-2xl bg-[rgba(18,18,24,0.96)] border border-[rgba(255,255,255,0.12)] shadow-2xl backdrop-blur-2xl transition-all duration-300 overflow-hidden ${
        isOpen ? "max-h-60" : "max-h-11"
      } ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* ── Drawer Header Bar ── */}
      <div
        onClick={onToggleOpen}
        className="flex items-center justify-between px-4 py-2.5 cursor-pointer hover:bg-white/5 transition-colors select-none"
      >
        <div className="flex items-center gap-2">
          <Bookmark className="h-4 w-4 text-[var(--accent)]" />
          <span className="text-xs font-bold text-white tracking-wide">
            Animation Breakdown & Keyframe Notes
          </span>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-mono text-[var(--text-secondary)]">
            {keyframeList.length} {keyframeList.length === 1 ? "keyframe" : "keyframes"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onExportCompositePng();
            }}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <Download className="h-3 w-3 text-[var(--accent)]" />
            <span>Export Frame + Drawing</span>
          </button>

          <button
            type="button"
            aria-label={isOpen ? "Collapse Notes Drawer" : "Expand Notes Drawer"}
            className="p-1 rounded-lg text-[var(--text-secondary)] hover:text-white cursor-pointer"
          >
            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* ── Drawer Body ── */}
      {isOpen && (
        <div className="flex flex-col md:flex-row gap-4 p-4 pt-2 border-t border-white/8 overflow-y-auto max-h-[22rem]">
          {/* Left: Active Frame Remark Input & Tag Shortcuts */}
          <div className="flex flex-col gap-2.5 md:w-80 shrink-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono text-[var(--accent)] font-semibold">
                Remark for Frame {currentFrameIndex} ({formatSMPTE(currentTime)})
              </span>
            </div>

            <textarea
              value={currentNote}
              onChange={(e) => onUpdateNote(e.target.value)}
              placeholder="Add breakdown notes (e.g., anticipation, breakdown pose, centerline arc)…"
              rows={2}
              className="w-full rounded-xl bg-black/50 border border-white/12 p-2.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[var(--accent)] resize-none font-sans"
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
                  className="rounded-md bg-white/5 hover:bg-[var(--accent-subtle)] hover:text-[var(--accent)] hover:border-[var(--accent-border)] border border-white/8 px-1.5 py-0.5 text-[10px] text-white/70 transition cursor-pointer"
                >
                  + {tag}
                </button>
              ))}
            </div>
          </div>

          {/* Right: Keyframes List Gallery with Search Filter */}
          <div className="flex-1 flex flex-col gap-2 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-white/60 uppercase tracking-wider">
                All Keyframe Marks ({filteredKeyframes.length})
              </span>

              {keyframeList.length > 3 && (
                <div className="relative flex items-center">
                  <Search className="absolute left-2 h-3 w-3 text-white/40 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search notes or frame #…"
                    className="h-6 w-36 sm:w-48 pl-6 pr-2 rounded-lg bg-black/40 border border-white/10 text-[10px] text-white placeholder-white/30 focus:outline-none focus:border-[var(--accent)] font-sans"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-1.5 text-white/40 hover:text-white"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {keyframeList.length === 0 ? (
              <div className="flex items-center justify-center h-24 rounded-xl border border-dashed border-white/10 text-xs text-white/40 font-mono">
                No frames sketched or noted yet. Draw on any frame to create a keyframe mark.
              </div>
            ) : filteredKeyframes.length === 0 ? (
              <div className="flex items-center justify-center h-20 rounded-xl border border-dashed border-white/10 text-xs text-white/40 font-mono">
                No keyframes match "{searchQuery}"
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                {filteredKeyframes.map((ann) => {
                  const isSelected = ann.frameIndex === currentFrameIndex;
                  const strokesCount = ann.strokes?.length || 0;
                  const isConfirmingDelete = confirmDeleteFrame === ann.frameIndex;

                  return (
                    <div
                      key={ann.frameIndex}
                      onClick={() => onJumpToFrame(ann.frameIndex)}
                      className={`flex items-start justify-between gap-2 p-2 rounded-xl border transition cursor-pointer ${
                        isSelected
                          ? "bg-[var(--accent-subtle)] border-[var(--accent)] shadow-sm"
                          : "bg-black/40 border-white/8 hover:bg-white/5 hover:border-white/20"
                      }`}
                    >
                      <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-mono text-[11px]">
                          <span
                            className={`font-bold ${
                              isSelected ? "text-[var(--accent)]" : "text-white"
                            }`}
                          >
                            Frame {ann.frameIndex}
                          </span>
                          <span className="text-white/40 text-[10px]">
                            {formatSMPTE(ann.time)}
                          </span>
                          {strokesCount > 0 && (
                            <span className="text-[10px] text-cyan-400">
                              · {strokesCount} {strokesCount === 1 ? "stroke" : "strokes"}
                            </span>
                          )}
                        </div>

                        {ann.note ? (
                          <p className="text-[11px] text-white/80 line-clamp-2 leading-relaxed">
                            {ann.note}
                          </p>
                        ) : (
                          <span className="text-[10px] text-white/30 italic">No remark text</span>
                        )}
                      </div>

                      {/* Delete button with confirmation safeguard */}
                      {isConfirmingDelete ? (
                        <div
                          className="flex items-center gap-1 shrink-0 bg-rose-950/80 border border-rose-500/50 p-1 rounded-lg"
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
                            <Check className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFrame(null)}
                            title="Cancel"
                            className="p-1 rounded bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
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
                          className="p-1 rounded-lg text-white/30 hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0 cursor-pointer"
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

