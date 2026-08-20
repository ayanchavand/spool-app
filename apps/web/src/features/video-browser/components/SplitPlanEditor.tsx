import React, { useEffect, useMemo, useState } from 'react';
import type { VideoDetail as VideoDetailType } from '@reference-vault/shared';
import { saveSplitPlan, ApiError } from '../../../lib/api';
import { TagInput } from '../../../components/ui/TagInput';
import { StarRating } from '../../../components/ui/StarRating';
import { Plus, Trash2, Save, X } from 'lucide-react';

interface SegmentPlan {
  start: number;
  end: number;
  tags: string[];
  notes?: string;
  rating?: number;
}

interface SplitPlanEditorProps {
  rootPath: string;
  video: VideoDetailType;
  globalTags: string[];
  currentTime: number;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  onSaveSuccess(): void;
  onCancel(): void;
}

function extractTags(metadata?: any): string[] {
  if (!metadata) return [];
  const tags = metadata.tags;
  if (typeof tags === 'string') return [tags];
  if (Array.isArray(tags)) return tags.filter((t): t is string => typeof t === 'string');
  return [];
}

function formatTimecode(secs: number) {
  const minutes = Math.floor(secs / 60);
  const seconds = Math.floor(secs % 60);
  const ms = Math.floor((secs % 1) * 10);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${ms}`;
}

export function SplitPlanEditor({
  rootPath,
  video,
  globalTags,
  currentTime,
  videoRef,
  onSaveSuccess,
  onCancel,
}: SplitPlanEditorProps) {
  const [segments, setSegments] = useState<SegmentPlan[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  function getLiveTime(): number {
    if (videoRef?.current && !isNaN(videoRef.current.currentTime)) {
      return videoRef.current.currentTime;
    }
    return currentTime;
  }

  const allLibraryTags = useMemo(() => {
    const set = new Set<string>();
    video.clips.forEach((c) => {
      extractTags(c.metadata).forEach((tag) => set.add(tag));
    });
    return Array.from(set).sort();
  }, [video.clips]);

  const allSuggestions = useMemo(() => {
    return Array.from(new Set([...allLibraryTags, ...globalTags])).sort();
  }, [allLibraryTags, globalTags]);

  useEffect(() => {
    setSegments([]);
  }, [video]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const activeEl = document.activeElement;
      const isTyping = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
      if (isTyping) return;

      const key = e.key.toLowerCase();
      const liveTime = getLiveTime();
      if (key === 'm') {
        e.preventDefault();
        addSegment(liveTime);
      } else if (key === 'i') {
        e.preventDefault();
        setSegments((prev) => {
          if (prev.length === 0) {
            return [
              {
                start: Math.round(liveTime * 100) / 100,
                end: Math.round((liveTime + 5) * 100) / 100,
                tags: [],
                notes: '',
                rating: 0,
              },
            ];
          }
          return prev.map((seg, idx) =>
            idx === prev.length - 1
              ? { ...seg, start: Math.round(liveTime * 100) / 100 }
              : seg
          );
        });
      } else if (key === 'o') {
        e.preventDefault();
        setSegments((prev) => {
          if (prev.length === 0) {
            return [
              {
                start: Math.max(0, Math.round((liveTime - 5) * 100) / 100),
                end: Math.round(liveTime * 100) / 100,
                tags: [],
                notes: '',
                rating: 0,
              },
            ];
          }
          return prev.map((seg, idx) =>
            idx === prev.length - 1
              ? { ...seg, end: Math.round(liveTime * 100) / 100 }
              : seg
          );
        });
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentTime, videoRef]);

  function addSegment(overrideTime?: number | React.MouseEvent) {
    const t = typeof overrideTime === 'number' ? overrideTime : getLiveTime();
    setSegments((prev) => [
      ...prev,
      {
        start: Math.round(t * 100) / 100,
        end: Math.round((t + 5) * 100) / 100,
        tags: [],
        notes: '',
        rating: 0,
      },
    ]);
  }

  function removeSegment(index: number) {
    setSegments((prev) => prev.filter((_, i) => i !== index));
  }

  function updateSegment(index: number, updated: Partial<SegmentPlan>) {
    setSegments((prev) =>
      prev.map((seg, i) => (i === index ? { ...seg, ...updated } : seg))
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    try {
      await saveSplitPlan({
        rootPath,
        videoRelativePath: video.relativePath,
        segments,
      });
      setSaveSuccess(true);
      onSaveSuccess();
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Failed to save split plan.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
        <div>
          <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--color-accent)] font-semibold">
            Clip Segment Editor
          </h3>
          <p className="text-xs text-[var(--color-text-tertiary)]">
            Mark segments to extract clips from this video.
          </p>
          <div className="mt-1 flex flex-wrap gap-1 text-[0.62rem] font-mono text-[var(--color-text-ghost)] items-center">
            <span>Shortcuts:</span>
            <kbd className="bg-white/10 px-1 rounded text-white/70">M</kbd>
            <span>Add</span>
            <span>·</span>
            <kbd className="bg-white/10 px-1 rounded text-white/70">I</kbd>
            <span>In</span>
            <span>·</span>
            <kbd className="bg-white/10 px-1 rounded text-white/70">O</kbd>
            <span>Out</span>
          </div>
        </div>

        <button
          type="button"
          onClick={addSegment}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-3 py-1.5 text-xs font-semibold text-[#0A0B0D] hover:bg-[var(--color-accent-hover)] transition"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Marker
        </button>
      </div>

      {segments.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-default)] px-4 py-8 text-center">
          <span className="font-mono text-[0.65rem] uppercase tracking-widest text-[var(--color-text-tertiary)]">
            No markers added
          </span>
          <p className="text-xs text-[var(--color-text-ghost)]">
            Click "+ Add Marker" or press "M" while playing to define clip segments.
          </p>
        </div>
      ) : (
        <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
          {segments.map((seg, index) => (
            <div
              key={index}
              className="relative space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[0.65rem] uppercase tracking-wider text-[var(--color-accent)] font-semibold">
                  Marker #{index + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removeSegment(index)}
                  className="inline-flex items-center gap-1 text-xs text-[var(--color-danger)] hover:underline"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Delete</span>
                </button>
              </div>

              {/* Time inputs */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="block font-mono text-[0.55rem] uppercase tracking-wider text-[var(--color-text-tertiary)]">
                    Start (sec)
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      step="0.01"
                      value={seg.start}
                      onChange={(e) =>
                        updateSegment(index, { start: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full rounded bg-[var(--surface-1)] border border-[var(--border-default)] px-2 py-1 text-xs text-[var(--color-text-primary)]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateSegment(index, { start: Math.round(getLiveTime() * 100) / 100 })
                      }
                      title="Set to current playhead"
                      className="rounded bg-[var(--surface-3)] border border-[var(--border-default)] px-1.5 text-xs text-[var(--color-accent)] hover:bg-[var(--surface-4)]"
                    >
                      ⏱
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block font-mono text-[0.55rem] uppercase tracking-wider text-[var(--color-text-tertiary)]">
                    End (sec)
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      step="0.01"
                      value={seg.end}
                      onChange={(e) =>
                        updateSegment(index, { end: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full rounded bg-[var(--surface-1)] border border-[var(--border-default)] px-2 py-1 text-xs text-[var(--color-text-primary)]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateSegment(index, { end: Math.round(getLiveTime() * 100) / 100 })
                      }
                      title="Set to current playhead"
                      className="rounded bg-[var(--surface-3)] border border-[var(--border-default)] px-1.5 text-xs text-[var(--color-accent)] hover:bg-[var(--surface-4)]"
                    >
                      ⏱
                    </button>
                  </div>
                </div>
              </div>

              {/* Timecode previews */}
              <div className="flex justify-between font-mono text-[0.55rem] text-[var(--color-text-ghost)]">
                <span>TC: {formatTimecode(seg.start)}</span>
                <span>TC: {formatTimecode(seg.end)}</span>
              </div>

              {/* Tag Input */}
              <TagInput
                tags={seg.tags}
                onChange={(newTags) => updateSegment(index, { tags: newTags })}
                suggestions={allSuggestions}
                placeholder="Add segment tags..."
                label="Tags"
              />

              {/* Notes */}
              <div className="space-y-1">
                <label className="block font-mono text-[0.55rem] uppercase tracking-wider text-[var(--color-text-tertiary)]">
                  Notes
                </label>
                <input
                  type="text"
                  placeholder="Segment notes..."
                  value={seg.notes || ''}
                  onChange={(e) => updateSegment(index, { notes: e.target.value })}
                  className="w-full rounded bg-[var(--surface-1)] border border-[var(--border-default)] px-2 py-1 text-xs text-[var(--color-text-primary)]"
                />
              </div>

              {/* Rating */}
              <div className="flex items-center gap-2">
                <span className="font-mono text-[0.55rem] uppercase tracking-wider text-[var(--color-text-tertiary)]">
                  Rating:
                </span>
                <StarRating
                  value={seg.rating || 0}
                  onChange={(r) => updateSegment(index, { rating: r })}
                  size="sm"
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Buttons */}
      <div className="flex items-center justify-between border-t border-[var(--border-default)] pt-4 gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || segments.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-[#0A0B0D] hover:bg-[var(--color-accent-hover)] transition disabled:opacity-40"
          >
            <Save className="h-4 w-4" />
            <span>{isSaving ? 'Saving...' : 'Save Split Plan'}</span>
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] px-3 py-2 text-sm font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition"
          >
            <X className="h-4 w-4" />
            <span>Cancel</span>
          </button>
        </div>

        {saveSuccess && (
          <span className="font-mono text-xs text-[var(--color-success)] font-medium">
            Plan saved!
          </span>
        )}

        {saveError && (
          <span className="font-mono text-xs text-[var(--color-danger)] font-medium">
            Error: {saveError}
          </span>
        )}
      </div>
    </div>
  );
}
