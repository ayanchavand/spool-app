import React, { useEffect, useMemo, useState, useRef, useCallback } from 'react';
import type { VideoDetail as VideoDetailType } from '@reference-vault/shared';
import { saveSplitPlan, ApiError } from '../../../lib/api';
import { TagInput } from '../../../components/ui/TagInput';
import { StarRating } from '../../../components/ui/StarRating';
import {
  Scissors,
  Plus,
  Play,
  Pause,
  Repeat,
  Trash2,
  Copy,
  Save,
  X,
  Clock,
  Sparkles,
  Layers,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Film,
  Zap,
  GripVertical,
  MoveHorizontal,
} from 'lucide-react';

export interface SegmentPlan {
  start: number;
  end: number;
  tags: string[];
  notes?: string;
  rating?: number;
}

export interface SplitPlanEditorProps {
  rootPath: string;
  video: VideoDetailType;
  globalTags: string[];
  currentTime: number;
  duration?: number;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  onSaveSuccess(): void | Promise<void>;
  onCancel(): void;
}

function extractTags(metadata?: any): string[] {
  if (!metadata) return [];
  const tags = metadata.tags;
  if (typeof tags === 'string') return [tags];
  if (Array.isArray(tags)) return tags.filter((t): t is string => typeof t === 'string');
  return [];
}

function formatTimecodePrecise(secs: number): string {
  if (isNaN(secs) || secs < 0) return '00:00.00';
  const minutes = Math.floor(secs / 60);
  const seconds = Math.floor(secs % 60);
  const ms = Math.floor((secs % 1) * 100);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

function formatDurationSec(secs: number): string {
  if (isNaN(secs) || secs <= 0) return '0.0s';
  if (secs < 60) return `${secs.toFixed(2)}s`;
  const m = Math.floor(secs / 60);
  const s = (secs % 60).toFixed(1);
  return `${m}m ${s}s`;
}

export function SplitPlanEditor({
  rootPath,
  video,
  globalTags,
  currentTime,
  duration: propDuration,
  videoRef,
  onSaveSuccess,
  onCancel,
}: SplitPlanEditorProps) {
  // Video total duration
  const effectiveDuration = useMemo(() => {
    if (propDuration && propDuration > 0) return propDuration;
    if (videoRef?.current && !isNaN(videoRef.current.duration) && videoRef.current.duration > 0) {
      return videoRef.current.duration;
    }
    // Fallback: highest end time from existing clips or 60s
    return Math.max(
      60,
      ...video.clips.map((c) => (c.metadata?.end as number) || 0)
    );
  }, [propDuration, videoRef, video.clips]);

  function getLiveTime(): number {
    if (videoRef?.current && !isNaN(videoRef.current.currentTime)) {
      return videoRef.current.currentTime;
    }
    return currentTime;
  }

  // Active In/Out Selection State (draggable on timeline, default duration 0)
  const [inPoint, setInPoint] = useState<number>(() => {
    const t = Math.round(currentTime * 100) / 100;
    return Math.max(0, t);
  });

  const [outPoint, setOutPoint] = useState<number>(() => {
    const t = Math.round(currentTime * 100) / 100;
    return Math.min(effectiveDuration, Math.max(0, t));
  });

  // Staged clips queue
  const [segments, setSegments] = useState<SegmentPlan[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Audition / Loop State
  const [activeAudition, setActiveAudition] = useState<{
    type: 'selection' | 'segment';
    index?: number;
    start: number;
    end: number;
  } | null>(null);

  // Timeline hovering & dragging state
  const timelineTrackRef = useRef<HTMLDivElement | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number | null>(null);
  const [draggingMode, setDraggingMode] = useState<'in' | 'out' | 'window' | null>(null);
  const dragStartRef = useRef<{
    pointerTime: number;
    initialIn: number;
    initialOut: number;
  }>({ pointerTime: 0, initialIn: 0, initialOut: 0 });

  // Collect all tag suggestions from existing clips + video + global tags
  const allSuggestions = useMemo(() => {
    const set = new Set<string>();
    extractTags(video.metadata).forEach((t) => set.add(t));
    video.clips.forEach((c) => {
      extractTags(c.metadata).forEach((tag) => set.add(tag));
    });
    globalTags.forEach((t) => set.add(t));
    return Array.from(set).sort();
  }, [video, globalTags]);

  // Default tags inherited from video
  const defaultVideoTags = useMemo(() => {
    return extractTags(video.metadata);
  }, [video.metadata]);

  // Sync Out-Point if duration changes
  useEffect(() => {
    if (outPoint > effectiveDuration && effectiveDuration > 0) {
      setOutPoint(effectiveDuration);
    }
  }, [effectiveDuration, outPoint]);

  // ── Audition / Loop Playback Handler ──────────────────────────────────────────
  useEffect(() => {
    const videoEl = videoRef?.current;
    if (!videoEl || !activeAudition) return;

    // Start video playback from audition start point
    if (Math.abs(videoEl.currentTime - activeAudition.start) > 0.5 && (videoEl.currentTime < activeAudition.start || videoEl.currentTime > activeAudition.end)) {
      videoEl.currentTime = activeAudition.start;
    }
    if (videoEl.paused) {
      videoEl.play().catch(() => {});
    }

    const handleTimeUpdate = () => {
      if (!activeAudition) return;
      if (videoEl.currentTime >= activeAudition.end - 0.05 || videoEl.currentTime < activeAudition.start - 0.3) {
        videoEl.currentTime = activeAudition.start;
        if (videoEl.paused) {
          videoEl.play().catch(() => {});
        }
      }
    };

    videoEl.addEventListener('timeupdate', handleTimeUpdate);
    return () => {
      videoEl.removeEventListener('timeupdate', handleTimeUpdate);
    };
  }, [activeAudition, videoRef]);

  // Stop audition if user pauses or seeks outside via global controls
  const stopAudition = useCallback(() => {
    setActiveAudition(null);
  }, []);

  const toggleAuditionSelection = useCallback(() => {
    if (activeAudition?.type === 'selection') {
      setActiveAudition(null);
      if (videoRef?.current) videoRef.current.pause();
    } else {
      const start = Math.min(inPoint, outPoint);
      const end = Math.max(inPoint, outPoint);
      if (end <= start) {
        setSaveError('Please drag a range on the timeline or set In & Out points before auditioning.');
        setTimeout(() => setSaveError(null), 3000);
        return;
      }
      if (videoRef?.current) {
        videoRef.current.currentTime = start;
        videoRef.current.play().catch(() => {});
      }
      setActiveAudition({
        type: 'selection',
        start,
        end,
      });
    }
  }, [activeAudition, inPoint, outPoint, videoRef]);

  const toggleAuditionSegment = useCallback((index: number, seg: SegmentPlan) => {
    if (activeAudition?.type === 'segment' && activeAudition.index === index) {
      setActiveAudition(null);
      if (videoRef?.current) videoRef.current.pause();
    } else {
      if (videoRef?.current) {
        videoRef.current.currentTime = seg.start;
        videoRef.current.play().catch(() => {});
      }
      setActiveAudition({
        type: 'segment',
        index,
        start: seg.start,
        end: seg.end,
      });
    }
  }, [activeAudition, videoRef]);

  // ── Snap Actions (Exact timestamps, NO artificial offsets) ──────────────────
  const handleSetInToPlayhead = useCallback(() => {
    const t = Math.round(getLiveTime() * 100) / 100;
    setInPoint(t);
    if (outPoint < t) {
      setOutPoint(t);
    }
  }, [outPoint]);

  const handleSetOutToPlayhead = useCallback(() => {
    const t = Math.round(getLiveTime() * 100) / 100;
    setOutPoint(t);
    if (inPoint > t) {
      setInPoint(t);
    }
  }, [inPoint]);

  // ── Staging Segment Actions (Exact marker boundaries) ──────────────────────
  const handleStageCurrentSelection = useCallback(() => {
    const start = Math.min(inPoint, outPoint);
    const end = Math.max(inPoint, outPoint);
    if (end <= start) {
      setSaveError('Please drag the handles on the timeline or press O at a later timestamp to define the clip range.');
      setTimeout(() => setSaveError(null), 4000);
      return;
    }

    setSegments((prev) => [
      ...prev,
      {
        start,
        end,
        tags: [...defaultVideoTags],
        notes: '',
        rating: 0,
      },
    ]);

    // Advance In point to current Out point with 0s initial span
    setInPoint(end);
    setOutPoint(end);
    stopAudition();
  }, [inPoint, outPoint, defaultVideoTags, stopAudition]);

  const handleQuickDropMarker = useCallback(() => {
    const t = Math.round(getLiveTime() * 100) / 100;
    if (outPoint > inPoint) {
      handleStageCurrentSelection();
    } else {
      setInPoint(t);
      setOutPoint(t);
    }
  }, [inPoint, outPoint, handleStageCurrentSelection]);

  const handleRemoveSegment = (index: number) => {
    if (activeAudition?.type === 'segment' && activeAudition.index === index) {
      stopAudition();
    }
    setSegments((prev) => prev.filter((_, i) => i !== index));
  };

  const handleDuplicateSegment = (index: number) => {
    const target = segments[index];
    if (!target) return;
    setSegments((prev) => {
      const copy = [...prev];
      copy.splice(index + 1, 0, {
        ...target,
        tags: [...target.tags],
      });
      return copy;
    });
  };

  const handleUpdateSegment = (index: number, updated: Partial<SegmentPlan>) => {
    setSegments((prev) =>
      prev.map((seg, i) => (i === index ? { ...seg, ...updated } : seg))
    );
  };

  const handleNudgeSegment = (
    index: number,
    field: 'start' | 'end',
    deltaSec: number
  ) => {
    const seg = segments[index];
    if (!seg) return;

    if (field === 'start') {
      const nextStart = Math.max(0, Math.min(seg.end - 0.1, Math.round((seg.start + deltaSec) * 100) / 100));
      handleUpdateSegment(index, { start: nextStart });
    } else {
      const nextEnd = Math.max(seg.start + 0.1, Math.min(effectiveDuration, Math.round((seg.end + deltaSec) * 100) / 100));
      handleUpdateSegment(index, { end: nextEnd });
    }
  };

  // ── Keyboard Shortcuts Listener ───────────────────────────────────────────
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const activeEl = document.activeElement;
      const isTyping =
        activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
      if (isTyping) return;

      const key = e.key.toLowerCase();
      if (key === 'i') {
        e.preventDefault();
        handleSetInToPlayhead();
      } else if (key === 'o') {
        e.preventDefault();
        handleSetOutToPlayhead();
      } else if (key === 'm') {
        e.preventDefault();
        handleQuickDropMarker();
      } else if (key === 'enter') {
        e.preventDefault();
        handleStageCurrentSelection();
      } else if (e.shiftKey && (e.key === ' ' || e.code === 'Space')) {
        e.preventDefault();
        toggleAuditionSelection();
      } else if (!e.shiftKey && (e.key === ' ' || e.code === 'Space')) {
        // Plain Space: Standard Play/Pause playback
        if (videoRef?.current) {
          e.preventDefault();
          if (videoRef.current.paused) {
            videoRef.current.play().catch(() => {});
          } else {
            videoRef.current.pause();
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    handleSetInToPlayhead,
    handleSetOutToPlayhead,
    handleQuickDropMarker,
    handleStageCurrentSelection,
    toggleAuditionSelection,
  ]);

  // ── DRAGGABLE TIMELINE RANGE INTERACTION ──────────────────────────────────
  const getTimeFromClientX = useCallback(
    (clientX: number): number => {
      if (!timelineTrackRef.current || effectiveDuration <= 0) return 0;
      const rect = timelineTrackRef.current.getBoundingClientRect();
      const fraction = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return fraction * effectiveDuration;
    },
    [effectiveDuration]
  );

  const startDragging = (
    mode: 'in' | 'out' | 'window',
    e: React.PointerEvent
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const clientX = e.clientX;
    const pointerTime = getTimeFromClientX(clientX);

    dragStartRef.current = {
      pointerTime,
      initialIn: inPoint,
      initialOut: outPoint,
    };
    setDraggingMode(mode);
  };

  useEffect(() => {
    if (!draggingMode) return;

    const handlePointerMove = (e: PointerEvent) => {
      const clientX = e.clientX;
      const currentPointerTime = getTimeFromClientX(clientX);
      const { pointerTime: startPointerTime, initialIn, initialOut } = dragStartRef.current;
      const delta = currentPointerTime - startPointerTime;

      if (draggingMode === 'in') {
        const nextIn = Math.max(0, Math.min(initialOut - 0.1, initialIn + delta));
        const roundedIn = Math.round(nextIn * 100) / 100;
        setInPoint(roundedIn);
        if (videoRef?.current) videoRef.current.currentTime = roundedIn;
      } else if (draggingMode === 'out') {
        const nextOut = Math.max(initialIn + 0.1, Math.min(effectiveDuration, initialOut + delta));
        const roundedOut = Math.round(nextOut * 100) / 100;
        setOutPoint(roundedOut);
        if (videoRef?.current) videoRef.current.currentTime = roundedOut;
      } else if (draggingMode === 'window') {
        const span = initialOut - initialIn;
        const nextIn = Math.max(0, Math.min(effectiveDuration - span, initialIn + delta));
        const roundedIn = Math.round(nextIn * 100) / 100;
        const roundedOut = Math.round((roundedIn + span) * 100) / 100;
        setInPoint(roundedIn);
        setOutPoint(roundedOut);
        if (videoRef?.current) videoRef.current.currentTime = roundedIn;
      }
    };

    const handlePointerUp = () => {
      setDraggingMode(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [draggingMode, effectiveDuration, getTimeFromClientX, videoRef]);

  // Timeline track clicks & stylus taps
  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingMode || e.button !== 0) return;
    const seekTime = getTimeFromClientX(e.clientX);
    if (videoRef?.current) {
      videoRef.current.currentTime = seekTime;
    }
  };

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!timelineTrackRef.current || effectiveDuration <= 0) return;
    const rect = timelineTrackRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const fraction = Math.max(0, Math.min(1, clickX / rect.width));
    setHoverTime(fraction * effectiveDuration);
    setHoverPercent(fraction * 100);
  };

  const handleTimelinePointerLeave = () => {
    setHoverTime(null);
    setHoverPercent(null);
  };

  // ── Save / Extract All Staged Clips ───────────────────────────────────────
  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (segments.length === 0) return;

    setIsSaving(true);
    setSaveError(null);

    try {
      await saveSplitPlan({
        rootPath,
        videoRelativePath: video.relativePath,
        segments,
      });
      await onSaveSuccess();
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Failed to create video clips.');
    } finally {
      setIsSaving(false);
    }
  }

  // Active Selection stats
  const activeSelectionDuration = Math.max(0, outPoint - inPoint);
  const totalStagedDuration = useMemo(() => {
    return segments.reduce((acc, seg) => acc + Math.max(0, seg.end - seg.start), 0);
  }, [segments]);

  const livePlayheadPercent =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;

  const inPercent =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (inPoint / effectiveDuration) * 100))
      : 0;

  const outPercent =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (outPoint / effectiveDuration) * 100))
      : 0;

  const selectionWidthPercent = Math.max(0.6, outPercent - inPercent);

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* ── Studio Header & Draggable Range Scrubber ────────────────────────── */}
      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] p-4 md:p-5 shadow-2xl backdrop-blur-xl flex flex-col gap-4">
        
        {/* Top Status & Shortcuts Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[var(--accent-muted)] text-[var(--accent)] shadow-sm">
              <Scissors className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold tracking-wider text-[var(--text-primary)] uppercase font-mono">
                  Interactive Clip Studio
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase bg-[var(--accent-muted)] text-[var(--accent)]">
                  Draggable Trimmer
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Drag range handles or slide the window along the timeline to frame your clip.
              </p>
            </div>
          </div>

          {/* Cheatsheet Badges */}
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-[var(--text-secondary)]">
            <span className="hidden sm:inline text-[var(--text-tertiary)]">Shortcuts:</span>
            <span className="px-1.5 py-0.5 rounded bg-[var(--surface-3)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold">
              I
            </span>
            <span>Snap In</span>
            <span>·</span>
            <span className="px-1.5 py-0.5 rounded bg-[var(--surface-3)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold">
              O
            </span>
            <span>Snap Out</span>
            <span>·</span>
            <span className="flex items-center gap-1 font-bold">
              <span className="px-1.5 py-0.5 rounded bg-[var(--surface-3)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                Shift
              </span>
              <span className="text-[var(--text-tertiary)]">+</span>
              <span className="px-1.5 py-0.5 rounded bg-[var(--surface-3)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                Space
              </span>
            </span>
            <span>Loop Audition</span>
            <span>·</span>
            <span className="px-1.5 py-0.5 rounded bg-[var(--surface-3)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold">
              Enter
            </span>
            <span>Stage Clip</span>
          </div>
        </div>

        {/* ── High-Precision Draggable Timeline Scrubber ──────────────────────── */}
        <div className="flex flex-col gap-2 bg-[var(--surface-2)] p-4 rounded-xl border border-[var(--border-subtle)]">
          {/* Header Timecode Overlay */}
          <div className="flex items-center justify-between font-mono text-xs text-[var(--text-secondary)] px-1">
            <div className="flex items-center gap-2">
              <span className="text-[var(--accent-cyan)] font-bold">
                [IN: {formatTimecodePrecise(inPoint)}]
              </span>
              <button
                type="button"
                onClick={handleSetInToPlayhead}
                className="px-2 py-0.5 rounded text-[10px] bg-[var(--surface-3)] hover:bg-[var(--accent-cyan-muted)] hover:text-[var(--accent-cyan)] text-[var(--text-secondary)] transition cursor-pointer"
                title="Snap In to current playhead (I)"
              >
                Snap to Playhead (I)
              </button>
            </div>

            {/* Range Span Center Pill */}
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--surface-1)] border border-[var(--border-default)] shadow-xs">
              <MoveHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span className="font-bold text-[var(--accent)] text-xs">
                Span: {formatDurationSec(activeSelectionDuration)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSetOutToPlayhead}
                className="px-2 py-0.5 rounded text-[10px] bg-[var(--surface-3)] hover:bg-[var(--accent-muted)] hover:text-[var(--accent)] text-[var(--text-secondary)] transition cursor-pointer"
                title="Snap Out to current playhead (O)"
              >
                Snap to Playhead (O)
              </button>
              <span className="text-[var(--accent)] font-bold">
                [OUT: {formatTimecodePrecise(outPoint)}]
              </span>
            </div>
          </div>

          {/* Interactive Multi-Track Draggable Bar */}
          <div
            ref={timelineTrackRef}
            onPointerDown={handleTimelinePointerDown}
            onPointerMove={handleTimelinePointerMove}
            onPointerLeave={handleTimelinePointerLeave}
            className="relative h-12 w-full rounded-xl bg-[var(--surface-4)] border border-[var(--border-default)] cursor-pointer select-none group touch-none"
            title="Click to seek or drag handles"
          >
            {/* Background Track */}

            {/* Render Existing Saved Clips as muted slate blocks */}
            {video.clips.map((clip, idx) => {
              const start = (clip.metadata?.start as number) || 0;
              const end = (clip.metadata?.end as number) || 0;
              if (end <= start || effectiveDuration <= 0) return null;
              const leftP = (start / effectiveDuration) * 100;
              const widthP = Math.max(0.5, ((end - start) / effectiveDuration) * 100);
              return (
                <div
                  key={`saved-${idx}`}
                  style={{ left: `${leftP}%`, width: `${widthP}%` }}
                  className="absolute top-1.5 bottom-1.5 rounded bg-slate-600/40 border border-slate-500/30 pointer-events-none"
                  title={`Existing Clip #${idx + 1}`}
                />
              );
            })}

            {/* Render Staged Segments as theme accent blocks */}
            {segments.map((seg, idx) => {
              const leftP = (seg.start / effectiveDuration) * 100;
              const widthP = Math.max(0.5, ((seg.end - seg.start) / effectiveDuration) * 100);
              const isAuditioningThis =
                activeAudition?.type === 'segment' && activeAudition.index === idx;
              return (
                <div
                  key={`staged-${idx}`}
                  style={{ left: `${leftP}%`, width: `${widthP}%` }}
                  className={`absolute top-1.5 bottom-1.5 rounded border transition-all pointer-events-none flex items-center justify-center ${
                    isAuditioningThis
                      ? 'bg-cyan-500/50 border-cyan-400 shadow-[0_0_8px_rgba(6,182,212,0.8)]'
                      : 'bg-[var(--accent-muted)] border-[var(--accent-border)]'
                  }`}
                >
                  <span className="text-[9px] font-mono font-bold text-[var(--accent)] px-1 truncate">
                    #{idx + 1}
                  </span>
                </div>
              );
            })}

            {/* ── DRAGGABLE SELECTION WINDOW (Stylus & Touch Friendly) ─────── */}
            {effectiveDuration > 0 && (
              <div
                style={{ left: `${inPercent}%`, width: `${selectionWidthPercent}%` }}
                onPointerDown={(e) => startDragging('window', e)}
                className={`absolute top-0 bottom-0 border-y-2 cursor-grab active:cursor-grabbing transition-colors group/window touch-none select-none ${
                  activeAudition?.type === 'selection'
                    ? 'bg-cyan-500/30 border-cyan-400'
                    : 'bg-[var(--accent-muted)] border-[var(--accent)]'
                }`}
              >
                {/* Center drag label indicator */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-60 group-hover/window:opacity-100 transition">
                  <div className="flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-white bg-black/60 px-1.5 py-0.5 rounded backdrop-blur-xs">
                    <MoveHorizontal className="h-2.5 w-2.5" />
                    <span>Slide Range</span>
                  </div>
                </div>

                {/* Left In-Handle (Draggable) */}
                <div
                  onPointerDown={(e) => startDragging('in', e)}
                  className="absolute -left-2 top-0 bottom-0 w-4 cursor-ew-resize flex items-center justify-center z-30 group/inhandle touch-none select-none"
                  title="Drag to adjust In Point"
                >
                  <div className="h-full w-2.5 bg-cyan-400 rounded-l-md shadow-md flex items-center justify-center group-hover/inhandle:bg-cyan-300 transition">
                    <GripVertical className="h-3 w-3 text-black stroke-[3]" />
                  </div>
                </div>

                {/* Right Out-Handle (Draggable) */}
                <div
                  onPointerDown={(e) => startDragging('out', e)}
                  className="absolute -right-2 top-0 bottom-0 w-4 cursor-ew-resize flex items-center justify-center z-30 group/outhandle touch-none select-none"
                  title="Drag to adjust Out Point"
                >
                  <div className="h-full w-2.5 bg-[var(--accent)] rounded-r-md shadow-md flex items-center justify-center group-hover/outhandle:bg-[var(--accent-hover)] transition">
                    <GripVertical className="h-3 w-3 text-black stroke-[3]" />
                  </div>
                </div>
              </div>
            )}

            {/* Current Video Playhead Needle */}
            <div
              style={{ left: `${livePlayheadPercent}%` }}
              className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_10px_rgba(255,255,255,1)] z-20 pointer-events-none"
            >
              <div className="absolute -top-1.5 -left-1.5 h-3.5 w-3.5 rounded-full bg-white border-2 border-black shadow-md" />
            </div>

            {/* Hover Tooltip Needle */}
            {hoverPercent !== null && hoverTime !== null && !draggingMode && (
              <div
                style={{ left: `${hoverPercent}%` }}
                className="absolute top-0 bottom-0 w-px bg-white/40 pointer-events-none z-10"
              >
                <div className="absolute -top-7 -translate-x-1/2 rounded bg-black/95 px-2 py-0.5 font-mono text-[10px] text-white border border-white/20 whitespace-nowrap shadow-xl">
                  {formatTimecodePrecise(hoverTime)}
                </div>
              </div>
            )}
          </div>

          {/* Audition & Staging Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {/* Audition Loop Button */}
            <button
              type="button"
              onClick={toggleAuditionSelection}
              title="Audition loop playback of current In/Out selection (Shift+Space)"
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl font-mono text-xs font-semibold transition-all cursor-pointer ${
                activeAudition?.type === 'selection'
                  ? 'bg-cyan-500 text-black shadow-[0_0_15px_rgba(6,182,212,0.6)] animate-pulse'
                  : 'bg-[var(--surface-3)] text-[var(--text-primary)] hover:bg-[var(--surface-4)] border border-[var(--border-subtle)]'
              }`}
            >
              {activeAudition?.type === 'selection' ? (
                <>
                  <Pause className="h-3.5 w-3.5 fill-current" />
                  <span>Looping Selection…</span>
                </>
              ) : (
                <>
                  <Repeat className="h-3.5 w-3.5 text-[var(--accent-cyan)]" />
                  <span>Audition Selection Loop (Shift+Space)</span>
                </>
              )}
            </button>

            {/* Action Buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleStageCurrentSelection}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-mono font-bold bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 transition cursor-pointer"
                title="Add current In/Out selection to staged clips (Key: Enter)"
              >
                <Plus className="h-4 w-4 stroke-[2.5]" />
                <span>Stage Clip (Enter)</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ── Staged Clips Tray / Cards List ───────────────────────────────────── */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Layers className="h-4 w-4 text-[var(--accent)]" />
            <h4 className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider font-mono">
              Staged Clips Queue
            </h4>
            <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-[var(--surface-2)] text-[var(--text-secondary)]">
              {segments.length}
            </span>
          </div>

          {segments.length > 0 && (
            <button
              type="button"
              onClick={() => {
                stopAudition();
                setSegments([]);
              }}
              className="text-xs font-mono text-[var(--text-tertiary)] hover:text-rose-400 transition cursor-pointer"
            >
              Clear All Staged
            </button>
          )}
        </div>

        {segments.length === 0 ? (
          /* Empty State */
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--surface-1)] p-8 text-center">
            <div className="p-3 rounded-2xl bg-[var(--surface-2)] text-[var(--text-tertiary)]">
              <Film className="h-7 w-7 text-[var(--accent)]" />
            </div>
            <div className="space-y-1 max-w-sm">
              <p className="text-sm font-bold text-[var(--text-primary)]">No Clips Staged Yet</p>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Drag the handles or range box on the timeline above to frame your clip, then click{' '}
                <strong className="text-[var(--accent)]">Stage Clip (Enter)</strong>.
              </p>
            </div>
          </div>
        ) : (
          /* Staged Cards Grid */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {segments.map((seg, index) => {
              const isAuditioning =
                activeAudition?.type === 'segment' && activeAudition.index === index;
              const clipDuration = Math.max(0, seg.end - seg.start);

              return (
                <div
                  key={index}
                  className={`flex flex-col gap-3 rounded-2xl p-4 transition-all duration-200 border ${
                    isAuditioning
                      ? 'bg-[var(--surface-2)] border-cyan-500/50 shadow-[0_0_15px_rgba(6,182,212,0.15)] ring-1 ring-cyan-500/30'
                      : 'bg-[var(--surface-2)] border-[var(--border-default)] hover:border-[var(--border-hover)]'
                  }`}
                >
                  {/* Card Header: Index, Time Range, Audition & Actions */}
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-lg text-xs font-mono font-bold bg-[var(--surface-3)] text-[var(--accent)] border border-[var(--border-subtle)]">
                        #{String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
                        {formatTimecodePrecise(seg.start)} → {formatTimecodePrecise(seg.end)}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-[var(--accent-muted)] text-[var(--accent)]">
                        {clipDuration.toFixed(2)}s
                      </span>
                    </div>

                    {/* Top Card Actions: Audition, Duplicate, Delete */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleAuditionSegment(index, seg)}
                        className={`p-1.5 rounded-lg text-xs font-mono transition cursor-pointer ${
                          isAuditioning
                            ? 'bg-cyan-500 text-black font-bold shadow-sm'
                            : 'bg-[var(--surface-3)] hover:bg-[var(--surface-4)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                        title="Audition loop for this clip"
                      >
                        {isAuditioning ? (
                          <Pause className="h-3.5 w-3.5 fill-current" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDuplicateSegment(index)}
                        className="p-1.5 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition cursor-pointer"
                        title="Duplicate clip"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRemoveSegment(index)}
                        className="p-1.5 rounded-lg text-[var(--text-tertiary)] hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                        title="Delete staged clip"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* In/Out Micro-Nudgers */}
                  <div className="grid grid-cols-2 gap-2 bg-[var(--surface-1)] p-2.5 rounded-xl border border-[var(--border-subtle)]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-[10px] text-[var(--text-tertiary)] uppercase font-semibold">
                        In: {seg.start.toFixed(2)}s
                      </span>
                      <div className="flex items-center gap-1 font-mono text-[10px]">
                        <button
                          type="button"
                          onClick={() => handleNudgeSegment(index, 'start', -0.5)}
                          className="px-1.5 py-0.5 rounded bg-[var(--surface-3)] hover:bg-[var(--surface-4)] text-[var(--text-secondary)] transition cursor-pointer"
                          title="Nudge In 0.5s backward"
                        >
                          -0.5s
                        </button>
                        <button
                          type="button"
                          onClick={() => handleNudgeSegment(index, 'start', 0.5)}
                          className="px-1.5 py-0.5 rounded bg-[var(--surface-3)] hover:bg-[var(--surface-4)] text-[var(--text-secondary)] transition cursor-pointer"
                          title="Nudge In 0.5s forward"
                        >
                          +0.5s
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-[10px] text-[var(--text-tertiary)] uppercase font-semibold">
                        Out: {seg.end.toFixed(2)}s
                      </span>
                      <div className="flex items-center gap-1 font-mono text-[10px]">
                        <button
                          type="button"
                          onClick={() => handleNudgeSegment(index, 'end', -0.5)}
                          className="px-1.5 py-0.5 rounded bg-[var(--surface-3)] hover:bg-[var(--surface-4)] text-[var(--text-secondary)] transition cursor-pointer"
                          title="Nudge Out 0.5s backward"
                        >
                          -0.5s
                        </button>
                        <button
                          type="button"
                          onClick={() => handleNudgeSegment(index, 'end', 0.5)}
                          className="px-1.5 py-0.5 rounded bg-[var(--surface-3)] hover:bg-[var(--surface-4)] text-[var(--text-secondary)] transition cursor-pointer"
                          title="Nudge Out 0.5s forward"
                        >
                          +0.5s
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Metadata Fields: Tags & Rating */}
                  <div className="space-y-2">
                    <TagInput
                      tags={seg.tags}
                      onChange={(newTags) => handleUpdateSegment(index, { tags: newTags })}
                      suggestions={allSuggestions}
                      placeholder="Add clip tags…"
                      label="Clip Tags"
                    />

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-[var(--text-tertiary)] font-semibold">
                          Rating:
                        </span>
                        <StarRating
                          value={seg.rating || 0}
                          onChange={(r) => handleUpdateSegment(index, { rating: r })}
                          size="sm"
                        />
                      </div>
                    </div>

                    {/* Notes Input */}
                    <input
                      type="text"
                      placeholder="Clip notes, pose cues, keyframe breakdown…"
                      value={seg.notes || ''}
                      onChange={(e) => handleUpdateSegment(index, { notes: e.target.value })}
                      className="rv-input rv-input-sm w-full text-xs bg-[var(--surface-1)]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Sticky Bottom Extraction Summary & Save Bar ─────────────────────── */}
      <div className="sticky bottom-4 z-30 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)]/95 backdrop-blur-2xl p-4 shadow-2xl flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-[var(--accent-muted)] text-[var(--accent)]">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-bold text-[var(--text-primary)] font-mono">
              {segments.length} {segments.length === 1 ? 'Clip' : 'Clips'} Staged for Extraction
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] font-mono">
              Total Chop Time: {formatDurationSec(totalStagedDuration)}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="rv-btn rv-btn-ghost rv-btn-sm text-xs"
          >
            <X className="h-3.5 w-3.5" />
            <span>Cancel</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || segments.length === 0}
            className="rv-btn rv-btn-primary rv-btn-sm font-mono font-bold text-xs"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Chopping & Extracting…</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                <span>Extract & Save {segments.length > 0 ? `(${segments.length})` : ''}</span>
              </>
            )}
          </button>
        </div>

        {saveError && (
          <div className="w-full flex items-center gap-2 text-xs font-mono text-rose-300 bg-rose-500/10 border border-rose-500/30 p-2.5 rounded-xl">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{saveError}</span>
          </div>
        )}
      </div>
    </div>
  );
}
