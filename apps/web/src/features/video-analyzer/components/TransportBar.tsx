import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Rewind,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { HudTooltip } from "../../../components/ui/HudTooltip";
import { shortcutHint } from "../shortcuts";
import { formatClock } from "../timecode";
import type { LoopRegion, PlaybackCadence, SavedLoopRegion } from "../types";
import { TIMELINE_MAX_ZOOM } from "./TimelineRail";
import { dividerClass, iconBtn, selectClass } from "./ui";

const SPEEDS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

interface TransportBarProps {
  currentTime: number;
  duration: number;
  fps: number;
  isPlaying: boolean;
  playDirection: 1 | -1;
  playRate: number;
  onSetPlayRate: (r: number) => void;
  cadence: PlaybackCadence;
  onSetCadence: (c: PlaybackCadence) => void;
  timecodeMode: "time" | "frames";
  onToggleTimecodeMode: () => void;
  loopRegion: LoopRegion;
  activeLoop: SavedLoopRegion | null;
  isPingPong: boolean;
  isLoopFocused: boolean;
  isMuted: boolean;
  zoomLevel: number;
  showFilmstrip: boolean;
  onTogglePlay: () => void;
  onPlayReverse: () => void;
  onStep: (delta: number) => void;
  onSetIn: () => void;
  onSetOut: () => void;
  onToggleLoop: () => void;
  onTogglePingPong: () => void;
  onToggleFocus: () => void;
  onSnapshot: () => void;
  onToggleMute: () => void;
  onZoomChange: (z: number) => void;
  onToggleFilmstrip: () => void;
}

/** Transport row under the timeline: play/step, readout, speed, loop controls, misc. */
export function TransportBar(p: TransportBarProps) {
  const safeFps = p.fps > 0 ? p.fps : 24;
  const hasRange = p.loopRegion.startTime !== null && p.loopRegion.endTime !== null;
  const loopStart = hasRange ? Math.min(p.loopRegion.startTime!, p.loopRegion.endTime!) : 0;
  const loopEnd = hasRange ? Math.max(p.loopRegion.startTime!, p.loopRegion.endTime!) : 0;
  const isLoopMode = p.loopRegion.enabled && hasRange;
  const frame = Math.floor(p.currentTime * safeFps);
  const totalFrames = Math.max(1, Math.floor(p.duration * safeFps));
  const reversing = p.isPlaying && p.playDirection === -1;

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      {/* Left: transport + readout */}
      <div className="flex items-center gap-1">
        <HudTooltip label={`Play reverse (${shortcutHint("shuttleReverse")})`}>
          <button type="button" onClick={p.onPlayReverse} aria-label="Play reverse" className={iconBtn(reversing)}>
            <Rewind className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>
        <HudTooltip label={`Previous frame (${shortcutHint("stepBack")})`}>
          <button type="button" onClick={() => p.onStep(-1)} aria-label="Previous frame" className={iconBtn()}>
            <ChevronLeft className="h-4 w-4" />
          </button>
        </HudTooltip>
        <HudTooltip label={`${p.isPlaying ? "Pause" : "Play"} (${shortcutHint("playPause")})`}>
          <button
            type="button"
            onClick={p.onTogglePlay}
            aria-label={p.isPlaying ? "Pause" : "Play"}
            className="flex h-8 w-9 items-center justify-center bg-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] cursor-pointer transition-colors"
          >
            {p.isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
          </button>
        </HudTooltip>
        <HudTooltip label={`Next frame (${shortcutHint("stepForward")})`}>
          <button type="button" onClick={() => p.onStep(1)} aria-label="Next frame" className={iconBtn()}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </HudTooltip>

        <HudTooltip label={isLoopMode ? "Frame within the loop" : "Switch time / frame readout"}>
          <button
            type="button"
            onClick={p.onToggleTimecodeMode}
            className="ml-1 h-7 px-2 flex items-center gap-1 bg-[var(--surface-0)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-primary)] cursor-pointer hover:border-[var(--border-hover)] tabular-nums"
          >
            {isLoopMode ? (
              <>
                <span className="text-[var(--accent)] font-semibold">L+{Math.max(0, Math.floor((p.currentTime - loopStart) * safeFps))}</span>
                <span className="text-[var(--text-ghost)]">/</span>
                <span className="text-[var(--text-secondary)]">{Math.max(1, Math.round((loopEnd - loopStart) * safeFps))}f</span>
                <span className="text-[var(--text-ghost)] ml-1">F{frame}</span>
              </>
            ) : p.timecodeMode === "frames" ? (
              <>
                <span className="font-semibold">F{frame}</span>
                <span className="text-[var(--text-ghost)]">/</span>
                <span className="text-[var(--text-secondary)]">{totalFrames}</span>
              </>
            ) : (
              <>
                <span className="font-semibold">{formatClock(p.currentTime)}</span>
                <span className="text-[var(--text-ghost)]">/</span>
                <span className="text-[var(--text-secondary)]">{formatClock(p.duration)}</span>
                <span className="text-[var(--text-ghost)] ml-1">F{frame}</span>
              </>
            )}
          </button>
        </HudTooltip>
      </div>

      {/* Right: speed, cadence, loop controls, misc */}
      <div className="flex items-center gap-1">
        <select
          value={p.playRate}
          onChange={(e) => p.onSetPlayRate(parseFloat(e.target.value))}
          aria-label="Playback speed"
          title="Playback speed"
          className={selectClass}
        >
          {!SPEEDS.includes(p.playRate) && <option value={p.playRate}>{p.playRate}x</option>}
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>
        <select
          value={p.cadence}
          onChange={(e) => p.onSetCadence(parseInt(e.target.value, 10) as PlaybackCadence)}
          aria-label="Playback cadence"
          title="Preview on 1s, 2s or 3s (holds each drawing)"
          className={selectClass}
        >
          <option value={1}>on 1s</option>
          <option value={2}>on 2s</option>
          <option value={3}>on 3s</option>
        </select>

        <div className={dividerClass} />

        <HudTooltip label={`Loop in (${shortcutHint("loopIn")})`}>
          <button type="button" onClick={p.onSetIn} aria-label="Set loop in" className={`${iconBtn()} font-mono text-xs font-bold`}>
            [
          </button>
        </HudTooltip>
        <HudTooltip label={`Loop out (${shortcutHint("loopOut")})`}>
          <button type="button" onClick={p.onSetOut} aria-label="Set loop out" className={`${iconBtn()} font-mono text-xs font-bold`}>
            ]
          </button>
        </HudTooltip>
        <HudTooltip label={`${p.loopRegion.enabled ? "Loop on" : "Loop off"} (${shortcutHint("toggleLoop")})`}>
          <button type="button" onClick={p.onToggleLoop} aria-label="Toggle loop" aria-pressed={p.loopRegion.enabled} className={iconBtn(p.loopRegion.enabled)}>
            <Repeat className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>
        <HudTooltip label={`Ping-pong loop (${shortcutHint("pingPong")})`}>
          <button
            type="button"
            onClick={p.onTogglePingPong}
            aria-label="Ping-pong loop"
            aria-pressed={p.isPingPong}
            className={`${iconBtn(p.isPingPong)} font-mono text-xs`}
          >
            ⇄
          </button>
        </HudTooltip>
        <HudTooltip label={!hasRange ? "Set a loop to zoom to it" : `Zoom timeline to loop (${shortcutHint("focusLoop")})`}>
          <button
            type="button"
            onClick={p.onToggleFocus}
            disabled={!hasRange}
            aria-label="Zoom timeline to loop"
            aria-pressed={p.isLoopFocused}
            className={iconBtn(p.isLoopFocused)}
          >
            {p.isLoopFocused ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </HudTooltip>
        {p.activeLoop && (
          <span
            className="hidden md:inline-flex items-center h-7 px-2 text-[11px] font-mono text-white max-w-[140px] truncate"
            style={{ backgroundColor: p.activeLoop.color || "var(--accent)" }}
            title={p.activeLoop.name}
          >
            {p.activeLoop.name}
          </span>
        )}

        <div className={dividerClass} />

        <HudTooltip label="Zoom timeline out (Ctrl+Wheel)">
          <button
            type="button"
            onClick={() => p.onZoomChange(Math.max(1, p.zoomLevel / 2))}
            disabled={p.zoomLevel <= 1 || p.isLoopFocused}
            aria-label="Zoom timeline out"
            className={iconBtn()}
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>
        <HudTooltip label="Zoom timeline in (Ctrl+Wheel)">
          <button
            type="button"
            onClick={() => p.onZoomChange(Math.min(TIMELINE_MAX_ZOOM, p.zoomLevel * 2))}
            disabled={p.zoomLevel >= TIMELINE_MAX_ZOOM || p.isLoopFocused}
            aria-label="Zoom timeline in"
            className={iconBtn()}
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>
        <HudTooltip label={p.showFilmstrip ? "Hide filmstrip" : "Show filmstrip"}>
          <button type="button" onClick={p.onToggleFilmstrip} aria-label="Toggle filmstrip" aria-pressed={p.showFilmstrip} className={iconBtn(p.showFilmstrip)}>
            <Film className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>
        <HudTooltip label={`Capture frame to library (${shortcutHint("snapshot")})`}>
          <button type="button" onClick={p.onSnapshot} aria-label="Capture frame" className={iconBtn()}>
            <Camera className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>
        <HudTooltip label={`${p.isMuted ? "Unmute" : "Mute"} (${shortcutHint("mute")})`}>
          <button type="button" onClick={p.onToggleMute} aria-label={p.isMuted ? "Unmute" : "Mute"} className={iconBtn()}>
            {p.isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
        </HudTooltip>
      </div>
    </div>
  );
}
