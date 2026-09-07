import React, { useRef, useState, useMemo, useEffect } from "react";
import {
  Play,
  Pause,
  Camera,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Repeat,
  Bookmark,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { HudTooltip } from "../../components/ui/HudTooltip";
import type { VideoFrameAnnotation, LoopRegion } from "./types";

interface AnalysisTimelineProps {
  currentTime: number;
  duration: number;
  fps: number;
  isPlaying: boolean;
  playRate: number;
  loopRegion: LoopRegion;
  annotatedFrames: Record<number, VideoFrameAnnotation>;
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
  className = "",
}: AnalysisTimelineProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState<number>(0);
  const [zoomLevel, setZoomLevel] = useState<number>(1); // 1x, 2x, 4x, 8x
  const wasPlayingRef = useRef(false);

  const safeFps = fps > 0 ? fps : 24;
  const currentFrame = Math.floor(currentTime * safeFps);
  const totalFrames = Math.max(1, Math.floor(duration * safeFps));

  // Format SMPTE Timecode (HH:MM:SS:FF)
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

  // Extract keyframe frame numbers
  const keyframeList = useMemo(() => {
    return Object.keys(annotatedFrames)
      .map(Number)
      .sort((a, b) => a - b);
  }, [annotatedFrames]);

  // Generate frame ticks when zoomed
  const frameTicks = useMemo(() => {
    if (zoomLevel <= 1 || duration <= 0) return [];
    const step = zoomLevel >= 4 ? 1 : zoomLevel >= 2 ? (safeFps >= 30 ? 5 : 2) : safeFps;
    const ticks: { frame: number; time: number; pct: number; isMajor: boolean }[] = [];
    for (let f = 0; f <= totalFrames; f += step) {
      const t = f / safeFps;
      if (t > duration) break;
      ticks.push({
        frame: f,
        time: t,
        pct: (t / duration) * 100,
        isMajor: f % Math.round(safeFps) === 0,
      });
    }
    return ticks;
  }, [zoomLevel, duration, totalFrames, safeFps]);

  // Keep playhead in view when zoomed
  useEffect(() => {
    if (zoomLevel > 1 && scrollContainerRef.current && duration > 0) {
      const container = scrollContainerRef.current;
      const progress = currentTime / duration;
      const targetScrollLeft = progress * container.scrollWidth - container.clientWidth / 2;
      container.scrollLeft = Math.max(0, targetScrollLeft);
    }
  }, [currentTime, duration, zoomLevel]);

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
      onSeek(pct * duration);
    };

    seekFromClientX(e.clientX);

    const handlePointerMove = (moveEvt: PointerEvent) => {
      seekFromClientX(moveEvt.clientX);
    };

    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
  };

  // Draggable Loop Handle handlers
  const handleLoopHandleDrag = (e: React.PointerEvent, handleType: "in" | "out") => {
    e.stopPropagation();
    if (e.button !== 0 || !trackRef.current || duration <= 0) return;

    const updateLoopFromClientX = (clientX: number) => {
      if (!trackRef.current || duration <= 0) return;
      const rect = trackRef.current.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const targetTime = pct * duration;

      if (handleType === "in") {
        const curEnd = loopRegion.endTime !== null ? loopRegion.endTime : duration;
        const newStart = Math.min(targetTime, curEnd - 0.05);
        if (onSetLoopRange) {
          onSetLoopRange(Math.max(0, newStart), curEnd);
        }
      } else {
        const curStart = loopRegion.startTime !== null ? loopRegion.startTime : 0;
        const newEnd = Math.max(targetTime, curStart + 0.05);
        if (onSetLoopRange) {
          onSetLoopRange(curStart, Math.min(duration, newEnd));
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

  const handleTrackHover = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!trackRef.current || duration <= 0) return;
    const rect = trackRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const pct = Math.max(0, Math.min(1, x / rect.width));
    setHoverTime(pct * duration);
    setHoverX(x);
  };

  const handleTrackLeave = () => {
    setHoverTime(null);
  };

  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;

  // Normalized safe loop percentages
  const loopStartPct =
    loopRegion.startTime !== null && duration > 0
      ? (Math.min(loopRegion.startTime, loopRegion.endTime ?? duration) / duration) * 100
      : null;
  const loopEndPct =
    loopRegion.endTime !== null && duration > 0
      ? (Math.max(loopRegion.startTime ?? 0, loopRegion.endTime) / duration) * 100
      : null;

  return (
    <div
      className={`flex flex-col gap-2 rounded-2xl bg-[rgba(18,18,24,0.92)] border border-[rgba(255,255,255,0.12)] p-3 shadow-2xl backdrop-blur-2xl select-none ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* ── 1. Timeline Scrubber Track (With Zoom Scroll Support) ── */}
      <div
        ref={scrollContainerRef}
        className="w-full overflow-x-auto overflow-y-hidden pb-1 cursor-pointer custom-scrollbar"
      >
        <div
          ref={trackRef}
          onPointerDown={handleTrackPointerDown}
          onMouseMove={handleTrackHover}
          onMouseLeave={handleTrackLeave}
          className="group relative h-9 w-full touch-none flex items-center"
          style={{ minWidth: zoomLevel > 1 ? `${zoomLevel * 100}%` : "100%" }}
        >
          {/* Frame Ticks (Visible when zoomed) */}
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
                  {tick.frame}f
                </span>
              )}
            </div>
          ))}

          {/* Track Background Rail */}
          <div className="relative h-3 w-full rounded-full bg-white/10 overflow-hidden group-hover:h-4 transition-all">
            {/* Loop In-Out highlighted region */}
            {loopStartPct !== null && loopEndPct !== null && (
              <div
                className={`absolute top-0 bottom-0 ${
                  loopRegion.enabled
                    ? "bg-amber-500/30 border-x-2 border-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.2)]"
                    : "bg-white/15 border-x border-white/30"
                }`}
                style={{
                  left: `${loopStartPct}%`,
                  width: `${Math.max(0.5, loopEndPct - loopStartPct)}%`,
                }}
              />
            )}

            {/* Progress fill */}
            <div
              className="h-full bg-gradient-to-r from-[var(--accent)] to-[var(--accent-hover,var(--accent))] rounded-full"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Draggable Loop In Handle */}
          {loopStartPct !== null && (
            <div
              onPointerDown={(e) => handleLoopHandleDrag(e, "in")}
              title={`Loop In: Frame ${Math.floor((loopRegion.startTime ?? 0) * safeFps)} (Drag to adjust)`}
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-30 flex items-center justify-center h-6 w-3.5 rounded-l bg-amber-400 text-black font-bold text-[9px] cursor-ew-resize hover:scale-125 transition-transform shadow-md"
              style={{ left: `${loopStartPct}%` }}
            >
              [
            </div>
          )}

          {/* Draggable Loop Out Handle */}
          {loopEndPct !== null && (
            <div
              onPointerDown={(e) => handleLoopHandleDrag(e, "out")}
              title={`Loop Out: Frame ${Math.floor((loopRegion.endTime ?? duration) * safeFps)} (Drag to adjust)`}
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-30 flex items-center justify-center h-6 w-3.5 rounded-r bg-amber-400 text-black font-bold text-[9px] cursor-ew-resize hover:scale-125 transition-transform shadow-md"
              style={{ left: `${loopEndPct}%` }}
            >
              ]
            </div>
          )}

          {/* Interactive Keyframe Annotation Pips */}
          {duration > 0 &&
            keyframeList.map((fIndex) => {
              const fTime = fIndex / safeFps;
              const leftPct = (fTime / duration) * 100;
              const hasNote = !!annotatedFrames[fIndex]?.note?.trim();
              const isSelected = Math.floor(currentTime * safeFps) === fIndex;

              return (
                <div
                  key={fIndex}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(fTime);
                  }}
                  title={`Frame ${fIndex} (${formatSMPTE(fTime)})${
                    hasNote ? `: ${annotatedFrames[fIndex]?.note}` : ""
                  }`}
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-20 cursor-pointer group/pip p-1"
                  style={{ left: `${leftPct}%` }}
                >
                  <div
                    className={`h-3.5 w-2 rounded-sm transition-all group-hover/pip:scale-150 ${
                      isSelected
                        ? "bg-white ring-2 ring-[var(--accent)] shadow-[0_0_10px_rgba(255,255,255,0.9)] scale-125"
                        : hasNote
                        ? "bg-amber-400 ring-1 ring-amber-200 shadow-[0_0_8px_rgba(251,191,36,0.8)]"
                        : "bg-cyan-400 ring-1 ring-cyan-200 shadow-[0_0_6px_rgba(6,182,212,0.8)]"
                    }`}
                  />
                </div>
              );
            })}

          {/* Playhead thumb indicator */}
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-25 pointer-events-none flex flex-col items-center"
            style={{ left: `${progressPct}%` }}
          >
            <div className="h-5 w-3.5 rounded bg-white shadow-xl border border-black/30 group-hover:scale-125 transition-transform" />
          </div>

          {/* Hover Tooltip Preview */}
          {hoverTime !== null && (
            <div
              className="absolute -top-9 -translate-x-1/2 rounded-md bg-black/95 border border-white/20 px-2 py-1 text-[11px] font-mono text-white pointer-events-none shadow-2xl backdrop-blur-md z-40 flex items-center gap-1.5"
              style={{ left: `${hoverX}px` }}
            >
              <span>{formatSMPTE(hoverTime)}</span>
              <span className="text-[var(--accent)] font-bold">
                ({Math.floor(hoverTime * safeFps)}f)
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ── 2. Timecodes & Controls Strip ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        {/* Left: Playhead info & Timeline Zoom */}
        <div className="flex items-center gap-2 text-xs font-mono">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/40 border border-white/10">
            <span className="text-white font-bold tracking-wider">{formatSMPTE(currentTime)}</span>
            <span className="text-white/40">/</span>
            <span className="text-white/60">{formatSMPTE(duration)}</span>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/40 border border-white/10 text-[11px]">
            <span className="text-[var(--accent)] font-bold">F {currentFrame}</span>
            <span className="text-white/40">/</span>
            <span className="text-white/60">{totalFrames}</span>
            <span className="text-white/40 text-[10px]">@{safeFps}fps</span>
          </div>

          {/* Timeline Zoom Controls */}
          <div className="flex items-center gap-0.5 bg-black/40 border border-white/10 rounded-lg p-0.5">
            <button
              type="button"
              disabled={zoomLevel <= 1}
              onClick={() => setZoomLevel((z) => (z === 8 ? 4 : z === 4 ? 2 : 1))}
              aria-label="Zoom Out Timeline"
              className="p-1 rounded text-white/50 hover:text-white disabled:opacity-20 cursor-pointer"
            >
              <ZoomOut className="h-3 w-3" />
            </button>
            <span className="text-[10px] font-mono font-bold px-1 text-white/70">
              {zoomLevel}x
            </span>
            <button
              type="button"
              disabled={zoomLevel >= 8}
              onClick={() => setZoomLevel((z) => (z === 1 ? 2 : z === 2 ? 4 : 8))}
              aria-label="Zoom In Timeline"
              className="p-1 rounded text-white/50 hover:text-white disabled:opacity-20 cursor-pointer"
            >
              <ZoomIn className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Center: Main Transport & Stepping Controls */}
        <div className="flex items-center gap-1">
          {/* Jump Prev Keyframe */}
          <HudTooltip label="Jump Previous Keyframe ([)" side="top">
            <button
              type="button"
              onClick={() => onJumpToKeyframe("prev")}
              aria-label="Previous Keyframe"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <Bookmark className="h-3.5 w-3.5 rotate-180" />
            </button>
          </HudTooltip>

          {/* Step Back 5 Frames */}
          <HudTooltip label="Step Back 5 Frames (Shift+,)" side="top">
            <button
              type="button"
              onClick={() => onStepFrame(-5)}
              aria-label="Step Back 5 Frames"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <ChevronsLeft className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* Step Back 1 Frame */}
          <HudTooltip label="Step Back 1 Frame (,)" side="top">
            <button
              type="button"
              onClick={() => onStepFrame(-1)}
              aria-label="Step Back 1 Frame"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* Play / Pause */}
          <HudTooltip label={isPlaying ? "Pause (Space / K)" : "Play (Space / K)"} side="top">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? "Pause" : "Play"}
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition cursor-pointer shadow-md ${
                isPlaying
                  ? "bg-amber-500 text-black font-bold shadow-[0_0_12px_rgba(245,158,11,0.4)]"
                  : "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-[var(--shadow-glow-sm)]"
              }`}
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </button>
          </HudTooltip>

          {/* Step Forward 1 Frame */}
          <HudTooltip label="Step Forward 1 Frame (.)" side="top">
            <button
              type="button"
              onClick={() => onStepFrame(1)}
              aria-label="Step Forward 1 Frame"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* Step Forward 5 Frames */}
          <HudTooltip label="Step Forward 5 Frames (Shift+.)" side="top">
            <button
              type="button"
              onClick={() => onStepFrame(5)}
              aria-label="Step Forward 5 Frames"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <ChevronsRight className="h-4 w-4" />
            </button>
          </HudTooltip>

          {/* Jump Next Keyframe */}
          <HudTooltip label="Jump Next Keyframe (])" side="top">
            <button
              type="button"
              onClick={() => onJumpToKeyframe("next")}
              aria-label="Next Keyframe"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <Bookmark className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>
        </div>

        {/* Right: In/Out Loop, Speed & Frame Snapshot */}
        <div className="flex items-center gap-1.5">
          {/* Set In Point */}
          <HudTooltip label="Set Loop In Point (I)" side="top">
            <button
              type="button"
              onClick={onSetLoopIn}
              aria-label="Set In Point"
              className="px-2 py-1 text-[11px] font-mono rounded bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              [ IN
            </button>
          </HudTooltip>

          {/* Set Out Point */}
          <HudTooltip label="Set Loop Out Point (O)" side="top">
            <button
              type="button"
              onClick={onSetLoopOut}
              aria-label="Set Out Point"
              className="px-2 py-1 text-[11px] font-mono rounded bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              OUT ]
            </button>
          </HudTooltip>

          {/* Loop Region Toggle */}
          <HudTooltip label={loopRegion.enabled ? "Loop Active (R)" : "Enable Loop Range (R)"} side="top">
            <button
              type="button"
              onClick={onToggleLoop}
              aria-label="Toggle Loop Region"
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer ${
                loopRegion.enabled
                  ? "bg-amber-500 text-black font-bold shadow-[0_0_10px_rgba(245,158,11,0.35)]"
                  : "bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {/* Speed Selector */}
          <div className="relative flex items-center">
            <select
              value={playRate}
              onChange={(e) => onSetPlayRate(parseFloat(e.target.value))}
              aria-label="Playback Speed"
              className="h-8 rounded-lg bg-black/50 border border-white/10 px-2 text-[11px] font-mono text-[var(--text-primary)] hover:border-white/30 focus:outline-none focus:border-[var(--accent)] cursor-pointer"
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

          <div className="w-[1px] h-5 bg-white/12 mx-0.5" />

          {/* Capture Frame Snapshot */}
          <HudTooltip label="Capture Frame Snapshot (C)" side="top">
            <button
              type="button"
              onClick={onCaptureSnapshot}
              aria-label="Capture Snapshot"
              className="flex h-8 px-2.5 items-center gap-1.5 rounded-lg bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent)] hover:bg-[var(--accent-muted)] hover:border-[var(--accent)] transition cursor-pointer text-xs font-medium"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Snap</span>
            </button>
          </HudTooltip>
        </div>
      </div>
    </div>
  );
}

