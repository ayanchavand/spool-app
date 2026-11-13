import React, { useRef, useState, useMemo, useEffect, useCallback } from "react";
import {
  Play,
  Pause,
  Camera,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Repeat,
  Bookmark,
  MoreHorizontal,
  Download,
  X,
  Volume2,
  VolumeX,
  Loader2,
  Pencil,
  Film,
  Maximize2,
  Minimize2,
  Plus,
  Trash2,
  Edit3,
  Layers,
} from "lucide-react";
import { HudTooltip } from "../../components/ui/HudTooltip";
import { BlenderIcon } from "../../components/ui/BlenderIcon";
import {
  POSE_ARCHETYPES,
  type VideoFrameAnnotation,
  type LoopRegion,
  type PlaybackCadence,
  type SavedLoopRegion,
  type PoseArchetype,
} from "./types";

interface AnalysisTimelineProps {
  currentTime: number;
  duration: number;
  fps: number;
  isPlaying: boolean;
  playRate: number;
  loopRegion: LoopRegion;
  annotatedFrames: Record<number, VideoFrameAnnotation>;
  currentArchetype?: PoseArchetype;
  onToggleArchetype?: (archetype: PoseArchetype) => void;
  onSeek: (time: number) => void;
  onTogglePlay: () => void;
  onStepFrame: (frameDelta: number) => void;
  onJumpToKeyframe: (direction: "prev" | "next") => void;
  onSetPlayRate: (rate: number) => void;
  onSetLoopIn: () => void;
  onSetLoopOut: () => void;
  onSetLoopRange?: (startTime: number, endTime: number) => void;
  onToggleLoop: () => void;
  onClearLoop: () => void;
  onCaptureSnapshot: () => void;
  onExportCompositePng?: () => void;
  isMuted?: boolean;
  onToggleMute?: () => void;
  zoomLevel?: number;
  onSetZoomLevel?: (z: number) => void;
  onSendLoopToBlender?: (options?: { includeAnnotations: boolean; holdKeyframes: boolean }) => void;
  isSendingToBlender?: boolean;
  isPingPong?: boolean;
  onTogglePingPong?: () => void;
  cadence?: PlaybackCadence;
  onSetCadence?: (cadence: PlaybackCadence) => void;
  savedLoops?: SavedLoopRegion[];
  activeLoopId?: string | null;
  onSelectLoop?: (loopId: string) => void;
  onSaveCurrentLoop?: (name?: string) => void;
  onUpdateLoop?: (loop: SavedLoopRegion) => void;
  onDeleteLoop?: (loopId: string) => void;
  isLoopFocused?: boolean;
  onToggleFocusLoop?: () => void;
  className?: string;
}

export function AnalysisTimeline({
  currentTime,
  duration,
  fps,
  isPlaying,
  playRate,
  loopRegion,
  annotatedFrames,
  currentArchetype,
  onToggleArchetype,
  onSeek,
  onTogglePlay,
  onStepFrame,
  onJumpToKeyframe,
  onSetPlayRate,
  onSetLoopIn,
  onSetLoopOut,
  onSetLoopRange,
  onToggleLoop,
  onClearLoop,
  onCaptureSnapshot,
  onExportCompositePng,
  isMuted = true,
  onToggleMute,
  zoomLevel = 1,
  onSendLoopToBlender,
  isSendingToBlender = false,
  isPingPong = false,
  onTogglePingPong,
  cadence = 1,
  onSetCadence,
  savedLoops = [],
  activeLoopId = null,
  onSelectLoop,
  onSaveCurrentLoop,
  onUpdateLoop,
  onDeleteLoop,
  isLoopFocused = false,
  onToggleFocusLoop,
  className = "",
}: AnalysisTimelineProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const overflowMenuRef = useRef<HTMLDivElement | null>(null);
  const blenderMenuRef = useRef<HTMLDivElement | null>(null);
  const loopsMenuRef = useRef<HTMLDivElement | null>(null);

  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState<number>(0);
  const [showFrameMode, setShowFrameMode] = useState(false);
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);
  const [showBlenderMenu, setShowBlenderMenu] = useState(false);
  const [showLoopsMenu, setShowLoopsMenu] = useState(false);
  const [editingLoopId, setEditingLoopId] = useState<string | null>(null);
  const [editingLoopName, setEditingLoopName] = useState("");
  const [holdKeyframes, setHoldKeyframes] = useState(true);
  const wasPlayingRef = useRef(false);
  const lastLoopClickRef = useRef<{ id: string; time: number }>({ id: "", time: 0 });

  const safeFps = fps > 0 ? fps : 24;
  const currentFrame = Math.floor(currentTime * safeFps);
  const totalFrames = Math.max(1, Math.floor(duration * safeFps));

  // ── Loop Analysis Mode ──
  // When a loop is active, the timeline automatically shows loop-relative frame numbers
  // so the loop start = frame 0 for easier frame-by-frame analysis.
  const hasLoopRange = loopRegion.startTime !== null && loopRegion.endTime !== null;
  const loopStart = hasLoopRange ? Math.min(loopRegion.startTime!, loopRegion.endTime!) : null;
  const loopEnd = hasLoopRange ? Math.max(loopRegion.startTime!, loopRegion.endTime!) : null;
  const isLoopAnalysisMode = loopRegion.enabled && loopStart !== null && loopEnd !== null;

  // ── Focus on Loop (Timeline Domain Zoom) ──
  // When active, the entire timeline track stretches to 100% of the active loop span
  const isEffectiveFocus = Boolean(
    isLoopFocused && isLoopAnalysisMode && loopStart !== null && loopEnd !== null && loopEnd > loopStart
  );
  const viewStart = isEffectiveFocus && loopStart !== null ? loopStart : 0;
  const viewEnd = isEffectiveFocus && loopEnd !== null ? loopEnd : duration;
  const viewDuration = Math.max(0.001, viewEnd - viewStart);

  const timeToPct = useCallback(
    (t: number) => {
      return Math.max(0, Math.min(100, ((t - viewStart) / viewDuration) * 100));
    },
    [viewStart, viewDuration]
  );

  const pctToTime = useCallback(
    (pct: number) => {
      return viewStart + pct * viewDuration;
    },
    [viewStart, viewDuration]
  );

  const activeLoop = useMemo(() => {
    return savedLoops?.find((l) => l.id === activeLoopId) || null;
  }, [savedLoops, activeLoopId]);

  // Number of annotated frames within the active loop region
  const annotationsInLoopCount = useMemo(() => {
    if (!loopRegion.enabled || loopRegion.startTime === null || loopRegion.endTime === null) return 0;
    const startF = Math.floor(Math.min(loopRegion.startTime, loopRegion.endTime) * safeFps);
    const endF = Math.floor(Math.max(loopRegion.startTime, loopRegion.endTime) * safeFps);
    let count = 0;
    for (let f = startF; f <= endF; f++) {
      if (annotatedFrames[f]?.strokes && annotatedFrames[f]!.strokes.length > 0) {
        count++;
      }
    }
    return count;
  }, [loopRegion, safeFps, annotatedFrames]);

  // Loop-relative frame of the current playhead (clamped to 0)
  const loopRelativeFrame = isLoopAnalysisMode
    ? Math.max(0, Math.floor((currentTime - loopStart!) * safeFps))
    : null;

  // Total frame count in the loop span
  const loopTotalFrames = isLoopAnalysisMode
    ? Math.max(1, Math.round((loopEnd! - loopStart!) * safeFps))
    : null;

  // Close overflow menu on outside click or Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (overflowMenuRef.current && !overflowMenuRef.current.contains(e.target as Node)) {
        setShowOverflowMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowOverflowMenu(false);
    };

    if (showOverflowMenu) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showOverflowMenu]);

  // Close blender export menu on outside click or Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (blenderMenuRef.current && !blenderMenuRef.current.contains(e.target as Node)) {
        setShowBlenderMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowBlenderMenu(false);
    };

    if (showBlenderMenu) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showBlenderMenu]);

  // Close loops menu on outside click or Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (loopsMenuRef.current && !loopsMenuRef.current.contains(e.target as Node)) {
        setShowLoopsMenu(false);
        setEditingLoopId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowLoopsMenu(false);
        setEditingLoopId(null);
      }
    };

    if (showLoopsMenu) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showLoopsMenu]);

  // Format standard time (MM:SS or HH:MM:SS)
  const formatTime = (t: number) => {
    const safeT = Math.max(0, t);
    const mins = Math.floor(safeT / 60);
    const secs = Math.floor(safeT % 60);
    const pad = (n: number) => n.toString().padStart(2, "0");
    if (mins >= 60) {
      const hrs = Math.floor(mins / 60);
      const remMins = mins % 60;
      return `${hrs}:${pad(remMins)}:${pad(secs)}`;
    }
    return `${pad(mins)}:${pad(secs)}`;
  };

  // Format SMPTE Timecode (HH:MM:SS:FF)
  const formatSMPTE = (t: number) => {
    const totalF = Math.floor(t * safeFps);
    const fpsInt = Math.round(safeFps);
    const mins = Math.floor(totalF / (60 * fpsInt));
    const secs = Math.floor((totalF % (60 * fpsInt)) / fpsInt);
    const frames = totalF % fpsInt;
    const pad = (n: number) => n.toString().padStart(2, "0");
    return `${pad(mins)}:${pad(secs)}:${pad(frames)}`;
  };

  // Extract keyframe frame numbers
  const keyframeList = useMemo(() => {
    return Object.keys(annotatedFrames)
      .map(Number)
      .sort((a, b) => a - b);
  }, [annotatedFrames]);

  // Generate frame ticks when zoomed or when Focus on Loop is active
  const frameTicks = useMemo(() => {
    if (duration <= 0) return [];

    if (isEffectiveFocus && loopStart !== null && loopEnd !== null) {
      const startF = Math.floor(loopStart * safeFps);
      const endF = Math.ceil(loopEnd * safeFps);
      const loopFrameCount = Math.max(1, endF - startF);
      const step = loopFrameCount > 150 ? (loopFrameCount > 300 ? 10 : 5) : (loopFrameCount > 60 ? 2 : 1);
      const ticks: { frame: number; time: number; pct: number; isMajor: boolean; label: string }[] = [];

      for (let f = startF; f <= endF; f += step) {
        const t = f / safeFps;
        const pct = timeToPct(t);
        const relF = f - startF;
        ticks.push({
          frame: f,
          time: t,
          pct,
          isMajor: relF % Math.round(safeFps) === 0 || f === startF || f === endF,
          label: `L+${relF}f`,
        });
      }
      return ticks;
    }

    if (zoomLevel <= 1) return [];
    const step = zoomLevel >= 4 ? 1 : zoomLevel >= 2 ? (safeFps >= 30 ? 5 : 2) : safeFps;
    const ticks: { frame: number; time: number; pct: number; isMajor: boolean; label: string }[] = [];
    for (let f = 0; f <= totalFrames; f += step) {
      const t = f / safeFps;
      if (t > duration) break;
      ticks.push({
        frame: f,
        time: t,
        pct: (t / duration) * 100,
        isMajor: f % Math.round(safeFps) === 0,
        label: `${f}f`,
      });
    }
    return ticks;
  }, [isEffectiveFocus, loopStart, loopEnd, zoomLevel, duration, totalFrames, safeFps, timeToPct]);

  // Keep playhead in view when zoomed
  useEffect(() => {
    if (zoomLevel > 1 && scrollContainerRef.current && duration > 0) {
      const container = scrollContainerRef.current;
      const progress = isEffectiveFocus ? timeToPct(currentTime) / 100 : currentTime / duration;
      const targetScrollLeft = progress * container.scrollWidth - container.clientWidth / 2;
      container.scrollLeft = Math.max(0, targetScrollLeft);
    }
  }, [currentTime, duration, zoomLevel, isEffectiveFocus, timeToPct]);

  // Scrub handler on mouse move or drag (pauses video during scrub)
  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !trackRef.current || duration <= 0) return;

    if (isPlaying) {
      wasPlayingRef.current = true;
      onTogglePlay();
    } else {
      wasPlayingRef.current = false;
    }

    const seekFromClientX = (clientX: number) => {
      if (!trackRef.current || duration <= 0) return;
      const rect = trackRef.current.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      onSeek(pctToTime(pct));
    };

    seekFromClientX(e.clientX);

    const handlePointerMove = (moveEvt: PointerEvent) => {
      seekFromClientX(moveEvt.clientX);
    };

    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      if (wasPlayingRef.current) {
        wasPlayingRef.current = false;
        onTogglePlay();
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
  };

  // Draggable Loop Handle handlers
  const handleLoopHandleDrag = (e: React.PointerEvent, handleType: "in" | "out") => {
    e.stopPropagation();
    if (isEffectiveFocus) return;
    if (e.button !== 0 || !trackRef.current || duration <= 0) return;

    const updateLoopFromClientX = (clientX: number) => {
      if (!trackRef.current || duration <= 0) return;
      const rect = trackRef.current.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const rawTargetTime = pct * duration;
      const targetFrame = Math.round(rawTargetTime * safeFps);

      if (handleType === "in") {
        const curEnd = loopRegion.endTime !== null ? loopRegion.endTime : duration;
        const curEndFrame = Math.round(curEnd * safeFps);
        const newStartFrame = Math.min(targetFrame, curEndFrame - 1);
        const newStart = Math.max(0, newStartFrame / safeFps);
        if (onSetLoopRange) {
          onSetLoopRange(newStart, curEnd);
        }
      } else {
        const curStart = loopRegion.startTime !== null ? loopRegion.startTime : 0;
        const curStartFrame = Math.round(curStart * safeFps);
        const newEndFrame = Math.max(targetFrame, curStartFrame + 1);
        const newEnd = Math.min(duration, newEndFrame / safeFps);
        if (onSetLoopRange) {
          onSetLoopRange(curStart, newEnd);
        }
      }
    };

    const handleMove = (mEvt: PointerEvent) => {
      updateLoopFromClientX(mEvt.clientX);
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  // Draggable Middle Loop Span handler (slides entire loop range window across timeline)
  const handleLoopSpanDrag = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (isEffectiveFocus) return;
    if (e.button !== 0 || !trackRef.current || duration <= 0) return;
    const startX = e.clientX;
    const curStart = Math.min(loopRegion.startTime ?? 0, loopRegion.endTime ?? duration);
    const curEnd = Math.max(loopRegion.startTime ?? 0, loopRegion.endTime ?? duration);
    const spanDuration = Math.max(0.05, curEnd - curStart);

    const handleMove = (mEvt: PointerEvent) => {
      if (!trackRef.current || duration <= 0) return;
      const rect = trackRef.current.getBoundingClientRect();
      const deltaX = mEvt.clientX - startX;
      const deltaTime = (deltaX / rect.width) * duration;
      const deltaFrames = Math.round(deltaTime * safeFps);
      const startFrame = Math.round(curStart * safeFps);
      const spanFrames = Math.max(1, Math.round(spanDuration * safeFps));
      const totalVideoFrames = Math.round(duration * safeFps);

      let newStartFrame = startFrame + deltaFrames;
      if (newStartFrame < 0) newStartFrame = 0;
      if (newStartFrame + spanFrames > totalVideoFrames) newStartFrame = Math.max(0, totalVideoFrames - spanFrames);
      const newEndFrame = newStartFrame + spanFrames;

      if (onSetLoopRange) {
        onSetLoopRange(newStartFrame / safeFps, newEndFrame / safeFps);
      }
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  // Loop strip click handler: when no loops are active, requires double-click to select
  // so users can freely scrub across the timeline without accidentally locking into a loop.
  const handleLoopStripClick = (e: React.MouseEvent, loopId: string) => {
    e.stopPropagation();
    const now = performance.now();
    const isDoubleClick =
      lastLoopClickRef.current.id === loopId && now - lastLoopClickRef.current.time < 400;
    lastLoopClickRef.current = { id: loopId, time: now };

    if (!activeLoopId) {
      // When no loops are selected: must double-click to select
      if (isDoubleClick) {
        onSelectLoop?.(loopId);
      }
      return;
    }

    // When a loop is already selected:
    if (activeLoopId === loopId) {
      // Single click deactivates the active loop (ignore subsequent click of double-click)
      if (!isDoubleClick) {
        onSelectLoop?.(loopId);
      }
      return;
    }

    // Switch to another loop on single click
    if (!isDoubleClick) {
      onSelectLoop?.(loopId);
    }
  };

  const handleTrackHover = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!trackRef.current || duration <= 0) return;
    const rect = trackRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const pct = Math.max(0, Math.min(1, x / rect.width));
    setHoverTime(pctToTime(pct));
    setHoverX(x);
  };

  const handleTrackLeave = () => {
    setHoverTime(null);
  };

  const progressPct = timeToPct(currentTime);

  // Normalized safe loop percentages
  const loopStartPct = isEffectiveFocus
    ? 0
    : loopRegion.startTime !== null && duration > 0
    ? (Math.min(loopRegion.startTime, loopRegion.endTime ?? duration) / duration) * 100
    : null;
  const loopEndPct = isEffectiveFocus
    ? 100
    : loopRegion.endTime !== null && duration > 0
    ? (Math.max(loopRegion.startTime ?? 0, loopRegion.endTime) / duration) * 100
    : null;


  const loopDuration = hasLoopRange && loopStart !== null && loopEnd !== null ? loopEnd - loopStart : null;
  const loopFrames = loopDuration !== null ? Math.round(loopDuration * safeFps) : null;

  return (
    <div
      className={`flex flex-col gap-1.5 rounded-2xl bg-[rgba(18,18,24,0.94)] border border-[rgba(255,255,255,0.12)] p-2.5 shadow-2xl backdrop-blur-2xl select-none ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* ── Focus on Loop Mode Indicator Banner ── */}
      {isEffectiveFocus && hasLoopRange && loopStart !== null && loopEnd !== null && (
        <div className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/40 text-[var(--accent)] font-mono text-xs shadow-xs animate-[rv-fade-in_0.15s_ease-out]">
          <div className="flex items-center gap-2">
            <Maximize2 className="h-3.5 w-3.5 animate-pulse" />
            <span className="font-bold">
              FOCUSED LOOP: {activeLoop?.name || "Active Range"}
            </span>
            <span className="text-white/70 text-[11px]">
              Frames {Math.floor(loopStart * safeFps)}–{Math.ceil(loopEnd * safeFps)} ({loopDuration!.toFixed(2)}s · {loopFrames}f)
            </span>
          </div>
          {onToggleFocusLoop && (
            <button
              type="button"
              onClick={onToggleFocusLoop}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-black/50 hover:bg-black/80 border border-[var(--accent)]/40 text-white text-[11px] cursor-pointer transition font-semibold"
            >
              <Minimize2 className="h-3 w-3" />
              <span>Exit Focus (F / Esc)</span>
            </button>
          )}
        </div>
      )}

      {/* ── 1. Timeline Scrubber Track ── */}
      <div
        ref={scrollContainerRef}
        className="w-full overflow-x-auto overflow-y-hidden pb-0.5 cursor-pointer custom-scrollbar"
      >
        <div
          ref={trackRef}
          onPointerDown={handleTrackPointerDown}
          onMouseMove={handleTrackHover}
          onMouseLeave={handleTrackLeave}
          className="group relative h-7 w-full touch-none flex items-center"
          style={{ minWidth: zoomLevel > 1 ? `${zoomLevel * 100}%` : "100%" }}
        >
          {/* Frame Ticks (Visible when zoomed or focused) */}
          {frameTicks.map((tick) => (
            <div
              key={tick.frame}
              className={`absolute top-0 bottom-0 pointer-events-none ${
                tick.isMajor ? "border-l border-white/20" : "border-l border-white/8"
              }`}
              style={{ left: `${tick.pct}%` }}
            >
              {tick.isMajor && (
                <span className="text-[9px] font-mono text-white/30 pl-0.5 select-none">
                  {tick.label || (isLoopAnalysisMode && loopStart !== null
                    ? `L+${Math.max(0, Math.round((tick.time - loopStart) * safeFps))}f`
                    : `${tick.frame}f`)}
                </span>
              )}
            </div>
          ))}

          {/* Saved Loops Range Strips (Rendered in normal unfocused mode) */}
          {!isEffectiveFocus && savedLoops && duration > 0 && (
            <div className="absolute inset-0 pointer-events-none z-15">
              {savedLoops.map((sLoop) => {
                const isActive = sLoop.id === activeLoopId;
                const lStartPct = Math.max(0, Math.min(100, (sLoop.startTime / duration) * 100));
                const lEndPct = Math.max(0, Math.min(100, (sLoop.endTime / duration) * 100));
                const lWidth = Math.max(0.5, lEndPct - lStartPct);
                const color = sLoop.color || "#3b82f6";

                return (
                  <div
                    key={sLoop.id}
                    onClick={(e) => handleLoopStripClick(e, sLoop.id)}
                    onDoubleClick={(e) => e.stopPropagation()}
                    title={`Loop: "${sLoop.name}" (Frames ${Math.floor(sLoop.startTime * safeFps)} - ${Math.ceil(sLoop.endTime * safeFps)}) - ${
                      isActive
                        ? "Click to deactivate (free playback)"
                        : activeLoopId
                        ? "Click to switch to this loop"
                        : "Double-click to select"
                    }`}
                    className={`absolute top-0 bottom-0 pointer-events-auto cursor-pointer rounded-xs transition-all group/loopstrip ${
                      isActive
                        ? "ring-2 ring-white/90 shadow-[0_0_10px_rgba(255,255,255,0.4)] opacity-100"
                        : "opacity-60 hover:opacity-100 hover:ring-1 hover:ring-white/40"
                    }`}
                    style={{
                      left: `${lStartPct}%`,
                      width: `${lWidth}%`,
                      backgroundColor: isActive ? `${color}40` : `${color}25`,
                      borderBottom: `${isActive ? 3.5 : 2.5}px solid ${color}`,
                    }}
                  >
                    <div
                      className={`absolute top-0.5 left-0.5 text-[8px] font-mono px-1 rounded truncate max-w-full text-white font-semibold shadow-xs transition-opacity pointer-events-auto cursor-pointer select-none ${
                        isActive ? "opacity-100 ring-1 ring-white/80" : "opacity-0 group-hover/loopstrip:opacity-100"
                      }`}
                      style={{ backgroundColor: `${color}dd` }}
                      onClick={(e) => handleLoopStripClick(e, sLoop.id)}
                      onDoubleClick={(e) => e.stopPropagation()}
                      title={
                        isActive
                          ? `Click to deactivate loop "${sLoop.name}"`
                          : activeLoopId
                          ? `Click to switch to loop "${sLoop.name}"`
                          : `Double-click to select loop "${sLoop.name}"`
                      }
                    >
                      {isActive && <span className="mr-0.5 text-[7px] text-emerald-300">●</span>}
                      {sLoop.name}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Track Background Rail */}
          <div className="relative h-2.5 w-full rounded-full bg-white/10 overflow-hidden group-hover:h-3.5 transition-all">
            {/* Progress fill */}
            <div
              className="h-full bg-[var(--accent)] rounded-full"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Interactive Draggable Loop Span (Middle bar slides the loop range window in normal timeline mode) */}
          {!isEffectiveFocus && loopStartPct !== null && loopEndPct !== null && (
            <div
              onPointerDown={handleLoopSpanDrag}
              title={`Loop Window: ${Math.abs((loopRegion.endTime ?? duration) - (loopRegion.startTime ?? 0)).toFixed(2)}s (Click & drag to slide loop window)`}
              className={`absolute top-0 bottom-0 z-20 cursor-grab active:cursor-grabbing rounded overflow-hidden transition-colors ${
                loopRegion.enabled
                  ? "bg-[var(--accent)]/30 border-y-2 border-[var(--accent)] shadow-[0_0_12px_var(--accent-glow)]"
                  : "bg-white/15 border-y border-white/30"
              }`}
              style={{
                left: `${loopStartPct}%`,
                width: `${Math.max(1, loopEndPct - loopStartPct)}%`,
              }}
            >
              {/* Subtle diagonal movement stripes */}
              <div className="w-full h-full opacity-30 bg-[repeating-linear-gradient(45deg,transparent,transparent_4px,rgba(255,255,255,0.4)_4px,rgba(255,255,255,0.4)_8px)] pointer-events-none" />
            </div>
          )}

          {/* Draggable Loop In Handle (Normal timeline mode only) */}
          {!isEffectiveFocus && loopStartPct !== null && (
            <div
              onPointerDown={(e) => handleLoopHandleDrag(e, "in")}
              title={`Loop In: Frame ${Math.floor((loopRegion.startTime ?? 0) * safeFps)} (${formatTime(loopRegion.startTime ?? 0)}) - Drag to adjust`}
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-30 flex items-center justify-center h-6 w-3.5 rounded-l-md bg-white text-black font-extrabold text-[10px] cursor-ew-resize hover:scale-125 transition-transform shadow-xl border border-black/40 touch-none select-none"
              style={{ left: `${loopStartPct}%` }}
            >
              [
            </div>
          )}

          {/* Draggable Loop Out Handle (Normal timeline mode only) */}
          {!isEffectiveFocus && loopEndPct !== null && (
            <div
              onPointerDown={(e) => handleLoopHandleDrag(e, "out")}
              title={`Loop Out: Frame ${Math.floor((loopRegion.endTime ?? duration) * safeFps)} (${formatTime(loopRegion.endTime ?? duration)}) - Drag to adjust`}
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-30 flex items-center justify-center h-6 w-3.5 rounded-r-md bg-white text-black font-extrabold text-[10px] cursor-ew-resize hover:scale-125 transition-transform shadow-xl border border-black/40 touch-none select-none"
              style={{ left: `${loopEndPct}%` }}
            >
              ]
            </div>
          )}

          {/* Interactive Keyframe Annotation Markers (Red = Key, Blue = Breakdown) */}
          {duration > 0 &&
            keyframeList
              .filter((fIndex) => {
                if (!isEffectiveFocus) return true;
                const fTime = fIndex / safeFps;
                return fTime >= viewStart && fTime <= viewEnd;
              })
              .map((fIndex) => {
                const fTime = fIndex / safeFps;
                const leftPct = timeToPct(fTime);
                const ann = annotatedFrames[fIndex];
                const hasNote = !!ann?.note?.trim();
                const isSelected = Math.floor(currentTime * safeFps) === fIndex;
                const archetype = ann?.archetype || "key";
                const archeMeta = POSE_ARCHETYPES[archetype] || POSE_ARCHETYPES.key;
                const isKey = archetype === "key";
                const isBreakdown = archetype === "breakdown";
                const markerColor = isKey ? "#ef4444" : isBreakdown ? "#3b82f6" : archeMeta.color;

                return (
                  <div
                    key={fIndex}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSeek(fTime);
                    }}
                    title={`Frame ${fIndex} (${formatSMPTE(fTime)}) [${isKey ? "Key" : isBreakdown ? "Breakdown" : archeMeta.label}]${
                      hasNote ? `: ${ann?.note}` : ""
                    }`}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-25 cursor-pointer group/pip flex flex-col items-center justify-center p-1"
                    style={{ left: `${leftPct}%` }}
                  >
                    {/* Vertical Precision Stem through Rail */}
                    <div
                      className="absolute top-[-4px] bottom-[-4px] w-[1.5px] pointer-events-none transition-opacity"
                      style={{
                        backgroundColor: markerColor,
                        opacity: isSelected ? 1 : 0.6,
                      }}
                    />

                    {/* Classic Animation Diamond Marker */}
                    <div
                      className={`relative z-10 w-3 h-3 rotate-45 rounded-[1px] transition-all duration-150 border group-hover/pip:scale-135 ${
                        isSelected
                          ? "scale-135 ring-2 ring-white bg-white shadow-lg"
                          : ""
                      }`}
                      style={{
                        backgroundColor: isSelected ? "#ffffff" : markerColor,
                        borderColor: isSelected ? markerColor : "rgba(255, 255, 255, 0.9)",
                        boxShadow: isSelected
                          ? `0 0 12px ${markerColor}, 0 0 4px #ffffff`
                          : `0 0 8px ${markerColor}bb`,
                      }}
                    />

                    {/* Hover Tooltip Card */}
                    <div
                      className="absolute -top-7 left-1/2 -translate-x-1/2 hidden group-hover/pip:flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/95 border text-[9px] font-mono whitespace-nowrap shadow-xl pointer-events-none z-50 animate-[rv-fade-in_0.1s_ease-out]"
                      style={{ borderColor: `${markerColor}80` }}
                    >
                      <span className="font-bold" style={{ color: markerColor }}>
                        {isKey ? "◆ KEY" : isBreakdown ? "◆ BREAKDOWN" : `◆ ${archeMeta.shortLabel.toUpperCase()}`}
                      </span>
                      <span className="text-white/90">F{fIndex}</span>
                      {hasNote && <span className="text-white/50 max-w-[120px] truncate">· {ann?.note}</span>}
                    </div>
                  </div>
                );
              })}

          {/* Playhead thumb indicator */}
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-25 pointer-events-none flex flex-col items-center"
            style={{ left: `${progressPct}%` }}
          >
            <div className="h-4 w-3 rounded bg-white shadow-xl border border-black/30 group-hover:scale-125 transition-transform" />
          </div>

          {/* Hover Tooltip Preview */}
          {hoverTime !== null && (
            <div
              className="absolute -top-8 -translate-x-1/2 rounded-md bg-black/95 border border-white/20 px-2 py-0.5 text-[10px] font-mono text-white pointer-events-none shadow-2xl backdrop-blur-md z-40 flex items-center gap-1.5"
              style={{ left: `${hoverX}px` }}
            >
              <span>{formatTime(hoverTime)}</span>
              <span className="text-[var(--accent)] font-bold">
                {isLoopAnalysisMode && loopStart !== null
                  ? `(L+${Math.max(0, Math.floor((hoverTime - loopStart) * safeFps))}f)`
                  : `(${Math.floor(hoverTime * safeFps)}f)`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ── 2. Unified Minimal Transport Row: play ‹ › 00:00 / 02:54 1x IN OUT Loop Snap ⋯ ── */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        {/* Left cluster: Play/Pause, Step back/forward, Timecode/Frame toggle */}
        <div className="flex items-center gap-1.5">
          {/* Play / Pause */}
          <HudTooltip label={isPlaying ? "Pause (Space / K)" : "Play (Space / K)"} side="top">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-text)] hover:opacity-90 transition cursor-pointer font-bold shadow-xs shrink-0"
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
              )}
            </button>
          </HudTooltip>

          {/* Step Back 1 Frame */}
          <HudTooltip label="Step Back 1 Frame (,)" side="top">
            <button
              type="button"
              onClick={() => onStepFrame(-1)}
              aria-label="Step Back 1 Frame"
              className="flex h-8 w-7 items-center justify-center rounded-lg bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* Step Forward 1 Frame */}
          <HudTooltip label="Step Forward 1 Frame (.)" side="top">
            <button
              type="button"
              onClick={() => onStepFrame(1)}
              aria-label="Step Forward 1 Frame"
              className="flex h-8 w-7 items-center justify-center rounded-lg bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* Merged Timecode & Frame chip (Click to toggle) */}
          <HudTooltip
            label={
              isLoopAnalysisMode
                ? `Loop Analysis Mode — Frame ${loopRelativeFrame} of ${loopTotalFrames} in loop (auto when loop active)`
                : showFrameMode
                ? "Click to switch to Timecode (MM:SS)"
                : `Click to switch to Frame count (@${safeFps}fps)`
            }
            side="top"
          >
            <button
              type="button"
              onClick={() => setShowFrameMode((prev) => !prev)}
              aria-label="Toggle Timecode and Frame view"
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/40 border border-white/10 text-xs font-mono text-white hover:bg-white/10 transition cursor-pointer"
            >
              {isLoopAnalysisMode ? (
                <>
                  <span className="text-emerald-400 font-bold">L+{loopRelativeFrame}</span>
                  <span className="text-white/40">/</span>
                  <span className="text-white/60">{loopTotalFrames}f</span>
                </>
              ) : showFrameMode ? (
                <>
                  <span className="text-[var(--accent)] font-bold">F {currentFrame}</span>
                  <span className="text-white/40">/</span>
                  <span className="text-white/60">{totalFrames}</span>
                </>
              ) : (
                <>
                  <span className="font-bold tracking-tight">{formatTime(currentTime)}</span>
                  <span className="text-white/40">/</span>
                  <span className="text-white/60">{formatTime(duration)}</span>
                </>
              )}
            </button>
          </HudTooltip>
        </div>

        {/* Right cluster: Speed, IN, OUT, Loop, Snap, ⋯ Overflow */}
        <div className="flex items-center gap-1.5 text-xs font-mono">
          {/* Speed Selector */}
          <div className="relative flex items-center">
            <select
              value={playRate}
              onChange={(e) => onSetPlayRate(parseFloat(e.target.value))}
              aria-label="Playback Speed"
              className="h-7 rounded-lg bg-black/50 border border-white/10 px-1.5 text-[11px] font-mono text-[var(--text-primary)] hover:border-white/30 focus:outline-none focus:border-[var(--accent)] cursor-pointer"
            >
              <option value="0.1" className="bg-[#121218] text-white">0.1x</option>
              <option value="0.25" className="bg-[#121218] text-white">0.25x</option>
              <option value="0.5" className="bg-[#121218] text-white">0.5x</option>
              <option value="0.75" className="bg-[#121218] text-white">0.75x</option>
              <option value="1" className="bg-[#121218] text-white">1.0x</option>
              <option value="1.25" className="bg-[#121218] text-white">1.25x</option>
              <option value="1.5" className="bg-[#121218] text-white">1.5x</option>
              <option value="2" className="bg-[#121218] text-white">2.0x</option>
            </select>
          </div>

          {/* Active Loop Range Readout & Clear Button */}
          {hasLoopRange && (
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/40 text-[var(--accent)] font-mono text-[10px] shadow-xs">
              <span className={`h-1.5 w-1.5 rounded-full ${loopRegion.enabled ? "bg-[var(--accent)] animate-pulse" : "bg-white/40"}`} />
              {activeLoop ? (
                <span
                  className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-white truncate max-w-[120px] shadow-xs"
                  style={{ backgroundColor: activeLoop.color || "#3b82f6" }}
                  title={`Active Saved Loop: "${activeLoop.name}" (Click × to deactivate)`}
                >
                  {activeLoop.name}
                </span>
              ) : (
                <span className="px-1 py-0.5 rounded text-[9px] bg-white/10 text-white/70">
                  New Loop
                </span>
              )}
              <span className="font-bold">
                {formatTime(loopStart!)} - {formatTime(loopEnd!)}
              </span>
              <span className="text-white/60 hidden sm:inline">
                ({loopDuration!.toFixed(2)}s · {loopFrames}f)
              </span>
              {onSendLoopToBlender && loopRegion.enabled && (
                <div className="relative" ref={blenderMenuRef}>
                  <HudTooltip
                    label={
                      annotationsInLoopCount > 0
                        ? `Send loop to Blender (${annotationsInLoopCount} ${annotationsInLoopCount === 1 ? "sketch" : "sketches"})`
                        : "Send trimmed loop clip to Blender"
                    }
                    side="top"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (annotationsInLoopCount > 0) {
                          setShowBlenderMenu((prev) => !prev);
                        } else {
                          onSendLoopToBlender({ includeAnnotations: false, holdKeyframes: false });
                        }
                      }}
                      disabled={isSendingToBlender}
                      className="p-1 rounded hover:bg-white/20 text-white/80 hover:text-white transition cursor-pointer disabled:opacity-40 flex items-center justify-center ml-0.5"
                      title="Send loop to Blender"
                      aria-label="Send loop to Blender"
                    >
                      {isSendingToBlender ? (
                        <Loader2 className="h-3 w-3 animate-spin text-white" />
                      ) : (
                        <BlenderIcon size={12} className="text-white" />
                      )}
                    </button>
                  </HudTooltip>

                  {showBlenderMenu && (
                    <div
                      className="absolute bottom-8 left-1/2 -translate-x-1/2 w-64 rounded-none bg-[rgba(12,13,18,0.98)] border border-white/20 p-2.5 shadow-2xl backdrop-blur-2xl z-50 flex flex-col gap-2 text-xs animate-[rv-fade-up_0.15s_ease-out]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-between border-b border-white/10 pb-1.5 font-bold text-white text-[11px]">
                        <span>Send Loop to Blender</span>
                        <button
                          type="button"
                          onClick={() => setShowBlenderMenu(false)}
                          className="text-white/40 hover:text-white cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>

                      {/* Option 1: Annotated Loop */}
                      <div className="flex flex-col gap-1 p-1.5 rounded-none bg-[var(--accent)]/15 border border-[var(--accent)]/40 hover:bg-[var(--accent)]/20 transition">
                        <button
                          type="button"
                          onClick={() => {
                            setShowBlenderMenu(false);
                            onSendLoopToBlender({ includeAnnotations: true, holdKeyframes });
                          }}
                          className="flex items-start gap-2 text-left cursor-pointer text-white w-full"
                        >
                          <Pencil className="h-4 w-4 text-[var(--accent)] mt-0.5 shrink-0" />
                          <div className="flex flex-col">
                            <span className="font-semibold text-xs text-white">Send with Sketches</span>
                            <span className="text-[10px] text-white/70">
                              Bakes {annotationsInLoopCount} breakdown {annotationsInLoopCount === 1 ? "sketch" : "sketches"} into loop frames
                            </span>
                          </div>
                        </button>

                        <label className="flex items-center gap-1.5 mt-1 pt-1 border-t border-[var(--accent)]/20 text-[10px] text-white/80 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={holdKeyframes}
                            onChange={(e) => setHoldKeyframes(e.target.checked)}
                            className="accent-[var(--accent)] cursor-pointer"
                          />
                          <span>Hold sketch until next keyframe</span>
                        </label>
                      </div>

                      {/* Option 2: Plain Loop */}
                      <button
                        type="button"
                        onClick={() => {
                          setShowBlenderMenu(false);
                          onSendLoopToBlender({ includeAnnotations: false, holdKeyframes: false });
                        }}
                        className="flex items-start gap-2 p-1.5 rounded-none bg-white/5 border border-white/10 hover:bg-white/10 text-left transition cursor-pointer text-white w-full"
                      >
                        <Film className="h-4 w-4 text-white/60 mt-0.5 shrink-0" />
                        <div className="flex flex-col">
                          <span className="font-semibold text-xs text-white">Send Plain Video</span>
                          <span className="text-[10px] text-white/50">Clean reference video without sketches</span>
                        </div>
                      </button>
                    </div>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearLoop();
                }}
                className="p-0.5 rounded hover:bg-white/20 text-white/70 hover:text-white transition cursor-pointer"
                title={activeLoop ? `Deactivate "${activeLoop.name}" (return to full playback)` : "Clear loop range"}
                aria-label={activeLoop ? "Deactivate loop" : "Clear loop range"}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Set In Point */}
          <HudTooltip label="Set Loop In Point (I)" side="top">
            <button
              type="button"
              onClick={onSetLoopIn}
              aria-label="Set Loop In Point (I)"
              className="h-7 w-7 flex items-center justify-center font-mono font-bold text-xs rounded-lg bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 hover:border-white/30 transition cursor-pointer"
            >
              [
            </button>
          </HudTooltip>

          {/* Set Out Point */}
          <HudTooltip label="Set Loop Out Point (O)" side="top">
            <button
              type="button"
              onClick={onSetLoopOut}
              aria-label="Set Loop Out Point (O)"
              className="h-7 w-7 flex items-center justify-center font-mono font-bold text-xs rounded-lg bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 hover:border-white/30 transition cursor-pointer"
            >
              ]
            </button>
          </HudTooltip>

          {/* Loop Region Toggle Button */}
          <HudTooltip label={loopRegion.enabled ? "Disable Movement Loop (R)" : "Enable Movement Loop (R)"} side="top">
            <button
              type="button"
              onClick={onToggleLoop}
              aria-label="Toggle Movement Loop (R)"
              className={`flex items-center justify-center h-7 w-7 rounded-lg transition-all cursor-pointer ${
                loopRegion.enabled
                  ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-[0_0_14px_var(--accent-glow)] border border-transparent"
                  : "bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 hover:border-white/30"
              }`}
            >
              <Repeat className={`h-3.5 w-3.5 ${loopRegion.enabled ? "stroke-[2.5]" : ""}`} />
            </button>
          </HudTooltip>

          {/* Ping-Pong (Yo-Yo) Loop Toggle Button */}
          {onTogglePingPong && loopRegion.enabled && (
            <HudTooltip
              label={isPingPong ? "Yo-Yo Loop Active: Forward ↔ Reverse (Shift+R)" : "Enable Yo-Yo (Ping-Pong) Loop (Shift+R)"}
              side="top"
            >
              <button
                type="button"
                onClick={onTogglePingPong}
                aria-label="Toggle Yo-Yo Loop (Shift+R)"
                className={`flex items-center justify-center h-7 w-7 rounded-lg font-mono text-xs font-bold transition-all cursor-pointer border ${
                  isPingPong
                    ? "bg-amber-500/20 text-amber-300 border-amber-500/60 shadow-[0_0_10px_rgba(245,158,11,0.3)]"
                    : "bg-white/5 border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
                }`}
              >
                <span>⇄</span>
              </button>
            </HudTooltip>
          )}

          {/* Focus on Loop Toggle Button */}
          {onToggleFocusLoop && (
            <HudTooltip
              label={
                !hasLoopRange
                  ? "Set In/Out points first to focus"
                  : isEffectiveFocus
                  ? "Exit Focus on Loop (F / Esc)"
                  : "Focus on Loop (100% Timeline Width) [F]"
              }
              side="top"
            >
              <button
                type="button"
                onClick={onToggleFocusLoop}
                disabled={!hasLoopRange}
                aria-label="Toggle Focus on Loop (F)"
                className={`flex items-center justify-center h-7 w-7 rounded-lg transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isEffectiveFocus
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-[0_0_14px_var(--accent-glow)] border border-transparent"
                    : "bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 hover:border-white/30"
                }`}
              >
                {isEffectiveFocus ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
            </HudTooltip>
          )}

          {/* Saved Loops Manager Popover Menu */}
          <div className="relative" ref={loopsMenuRef}>
            <HudTooltip
              label={
                activeLoop
                  ? `Saved Loops: "${activeLoop.name}" (Click to manage)`
                  : savedLoops && savedLoops.length > 0
                  ? `Saved Loops (${savedLoops.length} saved)`
                  : "Saved Reference Loops (Click to manage)"
              }
              side="top"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowLoopsMenu((prev) => !prev);
                }}
                aria-label="Saved Loops Manager"
                className={`flex items-center justify-center gap-1 h-7 min-w-[28px] px-1.5 rounded-lg font-mono text-[11px] font-semibold transition-all cursor-pointer ${
                  showLoopsMenu || activeLoop
                    ? "bg-[var(--accent)]/15 border border-[var(--accent)]/50 text-[var(--accent)]"
                    : "bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 hover:border-white/30"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                {savedLoops && savedLoops.length > 0 && (
                  <span className="text-[10px] font-mono font-bold leading-none">{savedLoops.length}</span>
                )}
              </button>
            </HudTooltip>

            {showLoopsMenu && (
              <div
                className="absolute bottom-full mb-1.5 right-0 w-72 max-w-[calc(100vw-24px)] rounded-none bg-[rgba(12,13,18,0.98)] border border-white/20 p-2.5 shadow-2xl backdrop-blur-2xl z-50 flex flex-col gap-2 text-xs animate-[rv-fade-up_0.15s_ease-out]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-1.5 font-bold text-white text-[11px]">
                  <span className="flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Saved Loops ({savedLoops?.length || 0})</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    {activeLoopId && (
                      <button
                        type="button"
                        onClick={() => onClearLoop()}
                        className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white/80 hover:text-white font-mono text-[10px] cursor-pointer transition"
                        title="Deselect active loop and return to full playback"
                      >
                        Deselect
                      </button>
                    )}
                    {hasLoopRange && onSaveCurrentLoop && (
                      <button
                        type="button"
                        onClick={() => {
                          onSaveCurrentLoop();
                        }}
                        className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-text)] font-bold hover:brightness-110 text-[10px] cursor-pointer transition shadow-xs"
                      >
                        <Plus className="h-3 w-3 stroke-[2.5]" />
                        <span>Save Current</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-1 max-h-56 overflow-y-auto custom-scrollbar">
                  {(!savedLoops || savedLoops.length === 0) ? (
                    <div className="text-white/40 text-[11px] py-4 text-center italic">
                      No saved loops yet.<br />Set [IN and OUT] on timeline and click "Save Current".
                    </div>
                  ) : (
                    savedLoops.map((loop) => {
                      const isActive = loop.id === activeLoopId;
                      const isEditing = editingLoopId === loop.id;
                      const loopFStart = Math.floor(loop.startTime * safeFps);
                      const loopFEnd = Math.ceil(loop.endTime * safeFps);
                      const loopDur = Math.max(0, loop.endTime - loop.startTime);

                      return (
                        <div
                          key={loop.id}
                          className={`flex items-center justify-between p-1.5 rounded-none border transition ${
                            isActive
                              ? "bg-[var(--accent)]/15 border-[var(--accent)]/60 text-white shadow-xs"
                              : "bg-white/5 border-white/10 hover:bg-white/10 text-white/80"
                          }`}
                        >
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0 shadow-xs"
                              style={{ backgroundColor: loop.color || "#3b82f6" }}
                            />
                            {isEditing ? (
                              <input
                                type="text"
                                value={editingLoopName}
                                autoFocus
                                onChange={(e) => setEditingLoopName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    if (editingLoopName.trim()) {
                                      onUpdateLoop?.({ ...loop, name: editingLoopName.trim() });
                                    }
                                    setEditingLoopId(null);
                                  } else if (e.key === "Escape") {
                                    setEditingLoopId(null);
                                  }
                                }}
                                onBlur={() => {
                                  if (editingLoopName.trim()) {
                                    onUpdateLoop?.({ ...loop, name: editingLoopName.trim() });
                                  }
                                  setEditingLoopId(null);
                                }}
                                className="bg-black/80 border border-[var(--accent)] px-1.5 py-0.5 text-xs text-white rounded w-full focus:outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectLoop?.(loop.id);
                                }}
                                className="text-left flex-1 min-w-0 cursor-pointer group/title"
                              >
                                <div className="font-semibold text-[11px] truncate text-white group-hover/title:text-[var(--accent)] transition-colors">
                                  {loop.name} {isActive && <span className="text-emerald-400 text-[9px] font-mono ml-1 font-bold">● Active</span>}
                                </div>
                                <div className="text-[9px] text-white/50 font-mono">
                                  Frames {loopFStart}–{loopFEnd} ({loopDur.toFixed(2)}s)
                                </div>
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0 ml-1.5">
                            {!isEditing && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingLoopId(loop.id);
                                  setEditingLoopName(loop.name);
                                }}
                                title="Rename loop"
                                className="p-1 rounded text-white/50 hover:text-white hover:bg-white/10 cursor-pointer transition"
                              >
                                <Edit3 className="h-3 w-3" />
                              </button>
                            )}
                            {onDeleteLoop && (
                              <button
                                type="button"
                                onClick={() => onDeleteLoop(loop.id)}
                                title="Delete loop"
                                className="p-1 rounded text-white/40 hover:text-red-400 hover:bg-red-500/20 cursor-pointer transition"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Capture Frame Snapshot */}
          <HudTooltip label="Capture Frame Snapshot (C)" side="top">
            <button
              type="button"
              onClick={onCaptureSnapshot}
              aria-label="Capture Frame Snapshot (C)"
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 border border-white/10 text-white transition cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {/* Audio Mute Toggle */}
          {onToggleMute && (
            <HudTooltip label={isMuted ? "Unmute Audio (M)" : "Mute Audio (M)"} side="top">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label="Toggle Audio Mute"
                className={`flex h-7 w-7 items-center justify-center rounded-lg border transition cursor-pointer ${
                  isMuted
                    ? "bg-white/5 border-white/10 text-[var(--text-tertiary)] hover:text-white hover:bg-white/10"
                    : "bg-white/10 border-white/20 text-white hover:bg-white/20"
                }`}
              >
                {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
            </HudTooltip>
          )}

          {/* ⋯ Overflow Menu */}
          <div className="relative" ref={overflowMenuRef}>
            <button
              type="button"
              title="More playback options"
              onClick={() => setShowOverflowMenu((prev) => !prev)}
              aria-label="More options"
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>

            {showOverflowMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowOverflowMenu(false)}
                />
                <div className="absolute bottom-9 right-0 w-52 rounded-xl bg-[rgba(18,18,24,0.98)] border border-white/20 p-1.5 shadow-2xl backdrop-blur-2xl z-50 flex flex-col gap-0.5 text-xs font-sans">
                  {/* 5-frame stepping */}
                  <div className="flex items-center gap-1 px-2 py-1 text-white/50 text-[10px] font-mono">
                    <span>Stepping:</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 px-1 pb-1">
                    <button
                      type="button"
                      onClick={() => {
                        onStepFrame(-5);
                        setShowOverflowMenu(false);
                      }}
                      className="flex items-center justify-center gap-1 py-1 rounded bg-white/5 hover:bg-white/15 text-white/80 text-[11px] font-mono"
                    >
                      <ChevronsLeft className="h-3.5 w-3.5" />
                      <span>-5f</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onStepFrame(5);
                        setShowOverflowMenu(false);
                      }}
                      className="flex items-center justify-center gap-1 py-1 rounded bg-white/5 hover:bg-white/15 text-white/80 text-[11px] font-mono"
                    >
                      <span>+5f</span>
                      <ChevronsRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Keyframe bookmark jumping */}
                  <div className="flex items-center gap-1 px-2 py-1 text-white/50 text-[10px] font-mono border-t border-white/10 pt-1">
                    <span>Keyframes:</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 px-1 pb-1">
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToKeyframe("prev");
                        setShowOverflowMenu(false);
                      }}
                      className="flex items-center justify-center gap-1 py-1 rounded bg-white/5 hover:bg-white/15 text-white/80 text-[11px] font-mono"
                    >
                      <Bookmark className="h-3 w-3 rotate-180" />
                      <span>Prev</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToKeyframe("next");
                        setShowOverflowMenu(false);
                      }}
                      className="flex items-center justify-center gap-1 py-1 rounded bg-white/5 hover:bg-white/15 text-white/80 text-[11px] font-mono"
                    >
                      <span>Next</span>
                      <Bookmark className="h-3 w-3" />
                    </button>
                  </div>

                  {/* Mark Frame as Key / Breakdown */}
                  {onToggleArchetype && (
                    <>
                      <div className="flex items-center gap-1 px-2 py-1 text-white/50 text-[10px] font-mono border-t border-white/10 pt-1">
                        <span>Mark Frame:</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 px-1 pb-1">
                        <button
                          type="button"
                          onClick={() => {
                            onToggleArchetype("key");
                            setShowOverflowMenu(false);
                          }}
                          className={`flex items-center justify-center gap-1.5 py-1 rounded border text-[11px] font-mono font-bold transition cursor-pointer select-none ${
                            currentArchetype === "key"
                              ? "bg-red-500/25 border-red-500 text-red-400 shadow-[0_0_10px_rgba(239,68,68,0.35)]"
                              : "bg-white/5 border-white/10 text-white/70 hover:text-red-400 hover:border-red-500/40 hover:bg-red-500/10"
                          }`}
                        >
                          <span className="w-2 h-2 rotate-45 bg-red-500 rounded-none shadow-[0_0_4px_#ef4444]" />
                          <span>Key</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onToggleArchetype("breakdown");
                            setShowOverflowMenu(false);
                          }}
                          className={`flex items-center justify-center gap-1.5 py-1 rounded border text-[11px] font-mono font-bold transition cursor-pointer select-none ${
                            currentArchetype === "breakdown"
                              ? "bg-blue-500/25 border-blue-500 text-blue-400 shadow-[0_0_10px_rgba(59,130,246,0.35)]"
                              : "bg-white/5 border-white/10 text-white/70 hover:text-blue-400 hover:border-blue-500/40 hover:bg-blue-500/10"
                          }`}
                        >
                          <span className="w-2 h-2 rotate-45 bg-blue-500 rounded-none shadow-[0_0_4px_#3b82f6]" />
                          <span>Breakdown</span>
                        </button>
                      </div>
                    </>
                  )}

                  {/* Animation Cadence Stepper */}
                  {onSetCadence && (
                    <div className="flex items-center justify-between px-2 py-1.5 border-t border-white/10 text-white/70 text-xs">
                      <span className="text-[10px] font-mono">Cadence:</span>
                      <select
                        value={cadence}
                        onChange={(e) => {
                          onSetCadence(parseInt(e.target.value, 10) as PlaybackCadence);
                        }}
                        className="rounded bg-black/60 border border-white/10 px-1.5 py-0.5 text-[11px] font-mono text-white focus:outline-none cursor-pointer"
                      >
                        <option value="1" className="bg-[#121218] text-white">1s (Smooth)</option>
                        <option value="2" className="bg-[#121218] text-white">2s (12fps)</option>
                        <option value="3" className="bg-[#121218] text-white">3s (8fps)</option>
                      </select>
                    </div>
                  )}

                  {/* Export frame + drawing */}
                  {onExportCompositePng && (
                    <button
                      type="button"
                      onClick={() => {
                        onExportCompositePng();
                        setShowOverflowMenu(false);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer border-t border-white/10"
                    >
                      <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Export Frame + Drawing</span>
                    </button>
                  )}

                  {/* Clear loop */}
                  {loopRegion.enabled && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearLoop();
                        setShowOverflowMenu(false);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-rose-400 hover:bg-rose-500/10 transition cursor-pointer border-t border-white/10"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Clear Loop Range</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
