import type { ReactNode } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Loader2,
  Minus,
  MoveHorizontal,
  Pause,
  Play,
  Plus,
  Repeat,
  Save,
  ScanSearch,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { BlenderIcon } from "../../components/ui/BlenderIcon";
import { HudTooltip } from "../../components/ui/HudTooltip";
import { dividerClass, iconBtn, panelClass, selectClass } from "./components/ui";
import { formatFps, frameAt } from "./frameTime";
import { formatTimecode } from "./timecode";
import { LoopsMenu } from "./timeline/LoopsMenu";
import { Popover } from "./timeline/Popover";
import { PoseGlyph } from "./timeline/PoseGlyph";
import { TimelineNavigator } from "./timeline/TimelineNavigator";
import { TimelineTracks } from "./timeline/TimelineTracks";
import { frameCount, loopWindow, sameWindow, zoomWindow, type TimeWindow } from "./timeline/timelineView";
import {
  COMMON_FPS_PRESETS,
  POSE_ARCHETYPES,
  type LoopRegion,
  type PlaybackCadence,
  type PoseArchetype,
  type SavedLoopRegion,
  type VideoFrameAnnotation,
} from "./types";

const SPEEDS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

interface AnalysisTimelineProps {
  currentTime: number;
  duration: number;
  fps: number;
  onSetFps: (fps: number) => void;
  isPlaying: boolean;
  playRate: number;
  loopRegion: LoopRegion;
  annotatedFrames: Record<number, VideoFrameAnnotation>;
  currentArchetype?: PoseArchetype;
  canEdit: boolean;
  onToggleArchetype: (archetype: PoseArchetype) => void;
  onSeek: (time: number) => void;
  onTogglePlay: () => void;
  onStepFrame: (frameDelta: number) => void;
  onJumpToKeyframe: (direction: "prev" | "next") => void;
  onSetPlayRate: (rate: number) => void;
  onSetLoopIn: () => void;
  onSetLoopOut: () => void;
  onSetLoopRange: (startTime: number, endTime: number) => void;
  onToggleLoop: () => void;
  onClearLoop: () => void;
  onCaptureSnapshot: () => void;
  onExportCompositePng: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  /** Part of the video the timeline shows; null = all of it. */
  view: TimeWindow | null;
  onViewChange: (view: TimeWindow | null) => void;
  onToggleZoomToLoop: () => void;
  onSendLoopToBlender: (options: { includeAnnotations: boolean; holdKeyframes: boolean }) => void;
  isSendingToBlender: boolean;
  isPingPong: boolean;
  onTogglePingPong: () => void;
  cadence: PlaybackCadence;
  onSetCadence: (cadence: PlaybackCadence) => void;
  savedLoops: SavedLoopRegion[];
  activeLoopId: string | null;
  onSelectLoop: (loopId: string) => void;
  onSaveCurrentLoop: () => void;
  onUpdateLoop: (loop: SavedLoopRegion) => void;
  onDeleteLoop: (loopId: string) => void;
}

/**
 * Playback and marking on top, the dope sheet in the middle, loops and zoom below.
 */
export function AnalysisTimeline(p: AnalysisTimelineProps) {
  const fps = p.fps > 0 ? p.fps : 24;
  const total = frameCount(p.duration, fps);
  const frame = Math.min(total - 1, frameAt(p.currentTime, fps));

  const hasRange = p.loopRegion.startTime !== null && p.loopRegion.endTime !== null;
  const loopStart = hasRange ? Math.min(p.loopRegion.startTime!, p.loopRegion.endTime!) : 0;
  const loopEnd = hasRange ? Math.max(p.loopRegion.startTime!, p.loopRegion.endTime!) : 0;
  const loopFirst = Math.round(loopStart * fps);
  const loopFrames = Math.max(1, Math.round((loopEnd - loopStart) * fps));
  const isInLoop = p.loopRegion.enabled && hasRange && frame >= loopFirst && frame < loopFirst + loopFrames;
  const activeLoop = p.savedLoops.find((l) => l.id === p.activeLoopId) ?? null;
  const isZoomedToLoop = hasRange && p.view !== null && sameWindow(p.view, loopWindow(loopStart, loopEnd, p.duration, fps));

  const zoom = (factor: number) => {
    const current = p.view ?? { start: 0, end: p.duration };
    const playhead = (frame + 0.5) / fps;
    const isVisible = playhead >= current.start && playhead <= current.end;
    p.onViewChange(
      zoomWindow(current, factor, isVisible ? playhead : (current.start + current.end) / 2, p.duration, fps)
    );
  };

  const hasMarks = Object.keys(p.annotatedFrames).length > 0;
  const fpsPreset = COMMON_FPS_PRESETS.find((o) => Math.abs(o.value - fps) < 0.001);

  return (
    <div className={`${panelClass} flex flex-col gap-1.5 p-2 text-xs text-[var(--text-secondary)] select-none`}>
      {/* ── Playback and marking ── */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex items-center gap-1">
          <Tool label="Previous mark ([)" align="start" onClick={() => p.onJumpToKeyframe("prev")} disabled={!hasMarks}>
            <ChevronLeft className="h-3.5 w-3.5 -mr-1" />
            <span className="h-1.5 w-1.5 rotate-45 bg-current" />
          </Tool>
          <Tool label="Previous frame (← or ,)" onClick={() => p.onStepFrame(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </Tool>
          <HudTooltip label={p.isPlaying ? "Pause (Space)" : "Play (Space)"}>
            <button
              type="button"
              onClick={p.onTogglePlay}
              aria-label={p.isPlaying ? "Pause" : "Play"}
              className="flex h-8 w-10 items-center justify-center bg-[var(--accent)] text-[var(--accent-text)]! hover:bg-[var(--accent-hover)] cursor-pointer transition-colors"
            >
              {p.isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
            </button>
          </HudTooltip>
          <Tool label="Next frame (→ or .)" onClick={() => p.onStepFrame(1)}>
            <ChevronRight className="h-4 w-4" />
          </Tool>
          <Tool label="Next mark (])" onClick={() => p.onJumpToKeyframe("next")} disabled={!hasMarks}>
            <span className="h-1.5 w-1.5 rotate-45 bg-current" />
            <ChevronRight className="h-3.5 w-3.5 -ml-1" />
          </Tool>
        </div>

        {/* Where you are. Fixed widths, so nothing beside it moves while playing. */}
        <div className="flex items-baseline gap-2 font-mono whitespace-nowrap" data-readout>
          <span
            className="text-right text-lg font-bold leading-none text-[var(--text-primary)]"
            style={{ minWidth: `${String(total).length}ch` }}
          >
            {frame}
          </span>
          <span className="text-[var(--text-tertiary)]">/ {total}</span>
          <span title="Minutes : seconds : frames">{formatTimecode((frame + 0.5) / fps, fps)}</span>
        </div>

        <select
          value={fps}
          onChange={(e) => {
            p.onSetFps(parseFloat(e.target.value));
            e.currentTarget.blur();
          }}
          aria-label="Framerate"
          title="The framerate you animate at. Frame numbers and marks follow it, and Blender gets the video at this rate."
          className={selectClass}
        >
          {!fpsPreset && <option value={fps}>{formatFps(fps)} fps</option>}
          {COMMON_FPS_PRESETS.map((o) => (
            <option key={o.value} value={o.value}>
              {formatFps(o.value)} fps
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1">
          {(["key", "breakdown"] as const).map((type) => {
            const isOn = p.currentArchetype === type;
            return (
              <HudTooltip
                key={type}
                label={`${isOn ? "Remove this mark" : `Mark this frame as a ${type}`} (${type === "key" ? "Shift+K" : "Shift+B"})`}
              >
                <button
                  type="button"
                  onClick={() => p.onToggleArchetype(type)}
                  disabled={!p.canEdit}
                  aria-pressed={isOn}
                  className="flex h-7 items-center gap-2 border px-2.5 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed text-[var(--text-primary)]! hover:brightness-125"
                  style={{
                    borderColor: isOn ? POSE_ARCHETYPES[type].color : "var(--border-default)",
                    backgroundColor: isOn
                      ? `color-mix(in srgb, ${POSE_ARCHETYPES[type].color} 28%, var(--surface-1))`
                      : "var(--surface-2)",
                  }}
                >
                  <PoseGlyph type={type} />
                  {POSE_ARCHETYPES[type].shortLabel}
                </button>
              </HudTooltip>
            );
          })}
        </div>

        <div className="ml-auto flex items-center gap-1">
          <select
            value={p.playRate}
            onChange={(e) => {
              p.onSetPlayRate(parseFloat(e.target.value));
              e.currentTarget.blur();
            }}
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
            onChange={(e) => {
              p.onSetCadence(parseInt(e.target.value, 10) as PlaybackCadence);
              e.currentTarget.blur();
            }}
            aria-label="Hold frames"
            title="Hold every picture for 1, 2 or 3 frames"
            className={selectClass}
          >
            <option value={1}>on 1s</option>
            <option value={2}>on 2s</option>
            <option value={3}>on 3s</option>
          </select>
          <span className={dividerClass} />
          <Tool label="Save this frame to the library (C)" onClick={p.onCaptureSnapshot}>
            <Camera className="h-3.5 w-3.5" />
          </Tool>
          <Tool label="Download this frame with the drawing" align="end" onClick={p.onExportCompositePng}>
            <ImageIcon className="h-3.5 w-3.5" />
          </Tool>
          <Tool label={p.isMuted ? "Sound on (M)" : "Sound off (M)"} align="end" onClick={p.onToggleMute}>
            {p.isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </Tool>
        </div>
      </div>

      {/* ── Frames, marks and loops ── */}
      <TimelineTracks
        currentTime={p.currentTime}
        duration={p.duration}
        fps={fps}
        isPlaying={p.isPlaying}
        frames={p.annotatedFrames}
        loopRegion={p.loopRegion}
        savedLoops={p.savedLoops}
        activeLoopId={p.activeLoopId}
        view={p.view}
        onViewChange={p.onViewChange}
        onSeek={p.onSeek}
        onTogglePlay={p.onTogglePlay}
        onSetLoopRange={p.onSetLoopRange}
        onSelectLoop={p.onSelectLoop}
      />

      {/* ── Loops and zoom ── */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex items-center gap-1">
          <Tool label="Loop starts at this frame (I)" align="start" onClick={p.onSetLoopIn} wide>
            In
          </Tool>
          <Tool label="Loop ends at this frame (O)" onClick={p.onSetLoopOut} wide>
            Out
          </Tool>
          <Tool
            label={p.loopRegion.enabled ? "Stop looping (R)" : hasRange ? "Loop (R)" : "Loop 2 seconds around here (R)"}
            onClick={p.onToggleLoop}
            pressed={p.loopRegion.enabled}
          >
            <Repeat className="h-3.5 w-3.5" />
          </Tool>
          <Tool label="Play the loop back and forth (Shift+R)" onClick={p.onTogglePingPong} pressed={p.isPingPong}>
            <MoveHorizontal className="h-3.5 w-3.5" />
          </Tool>
          <LoopsMenu
            loops={p.savedLoops}
            activeLoopId={p.activeLoopId}
            fps={fps}
            onSelect={p.onSelectLoop}
            onUpdate={p.onUpdateLoop}
            onDelete={p.onDeleteLoop}
          />
        </div>

        {hasRange && (
          <div
            className="flex h-7 items-center gap-1 border-l-2 bg-[var(--surface-2)] pl-2 pr-1"
            style={{ borderColor: activeLoop?.color || "var(--accent)" }}
          >
            <span className="max-w-32 truncate text-[var(--text-primary)]">{activeLoop?.name ?? "New loop"}</span>
            <span
              className="mr-1 text-right font-mono whitespace-nowrap"
              style={{ minWidth: `${String(loopFrames).length * 2 + 3}ch` }}
              title="Frame inside the loop, counted from 0"
              data-loop-readout
            >
              {isInLoop ? <span className="text-[var(--text-primary)]">{frame - loopFirst}</span> : "–"}
              <span className="text-[var(--text-tertiary)]"> / {loopFrames}</span>
            </span>
            {!activeLoop && (
              <button type="button" onClick={() => p.onSaveCurrentLoop()} className={`${iconBtn(false, "sm")} w-auto! gap-1 px-1.5`}>
                <Save className="h-3 w-3" />
                Save
              </button>
            )}
            {p.loopRegion.enabled && (
              <SendLoop
                sketches={countSketches(p.annotatedFrames, loopFirst, loopFirst + loopFrames)}
                isSending={p.isSendingToBlender}
                onSend={p.onSendLoopToBlender}
              />
            )}
            <button
              type="button"
              onClick={p.onClearLoop}
              aria-label={activeLoop ? "Stop using this loop" : "Discard this loop"}
              title={activeLoop ? "Stop using this loop (it stays saved)" : "Discard this loop"}
              className={iconBtn(false, "sm")}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        <div className="flex min-w-48 flex-1 items-center gap-1">
          <TimelineNavigator
            currentTime={p.currentTime}
            duration={p.duration}
            fps={fps}
            frames={p.annotatedFrames}
            savedLoops={p.savedLoops}
            view={p.view}
            onViewChange={p.onViewChange}
          />
          <Tool label="Zoom out (scroll on the timeline)" onClick={() => zoom(2)} disabled={!p.view}>
            <Minus className="h-3.5 w-3.5" />
          </Tool>
          <Tool label="Zoom in (scroll on the timeline)" align="end" onClick={() => zoom(0.5)}>
            <Plus className="h-3.5 w-3.5" />
          </Tool>
          <Tool
            label={hasRange ? "Zoom to the loop (F)" : "Set a loop to zoom to it (F)"}
            align="end"
            onClick={p.onToggleZoomToLoop}
            disabled={!hasRange}
            pressed={isZoomedToLoop}
          >
            <ScanSearch className="h-3.5 w-3.5" />
          </Tool>
          <Tool label="Show the whole video (Esc)" align="end" onClick={() => p.onViewChange(null)} disabled={!p.view} wide>
            All
          </Tool>
        </div>
      </div>
    </div>
  );
}

function countSketches(frames: Record<number, VideoFrameAnnotation>, from: number, to: number) {
  return Object.entries(frames).filter(([f, a]) => Number(f) >= from && Number(f) < to && a.strokes.length > 0).length;
}

function Tool({
  label,
  align,
  onClick,
  disabled,
  pressed,
  wide,
  children,
}: {
  label: string;
  align?: "start" | "end";
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <HudTooltip label={label} align={align}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={pressed}
        className={`${iconBtn(pressed)} ${wide ? "w-auto! px-2" : ""}`}
      >
        {children}
      </button>
    </HudTooltip>
  );
}

/** Sends the loop straight away, or asks what to do with its sketches first. */
function SendLoop({
  sketches,
  isSending,
  onSend,
}: {
  sketches: number;
  isSending: boolean;
  onSend: AnalysisTimelineProps["onSendLoopToBlender"];
}) {
  const option =
    "flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left cursor-pointer hover:bg-[var(--surface-3)] text-[var(--text-primary)]!";
  const hint = "text-[11px] text-[var(--text-secondary)]";
  return (
    <Popover
      className="w-64"
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={() => (sketches > 0 ? toggle() : onSend({ includeAnnotations: false, holdKeyframes: false }))}
          disabled={isSending}
          aria-expanded={sketches > 0 ? open : undefined}
          title="Send this loop to Blender with its marks"
          className={`${iconBtn(false, "sm")} w-auto! gap-1 px-1.5 whitespace-nowrap`}
        >
          {isSending ? <Loader2 className="h-3 w-3 animate-spin" /> : <BlenderIcon size={12} />}
          Send loop
        </button>
      )}
    >
      {(close) => {
        const send = (includeAnnotations: boolean, holdKeyframes: boolean) => {
          close();
          onSend({ includeAnnotations, holdKeyframes });
        };
        return (
          <div className="py-1">
            <button type="button" className={option} onClick={() => send(true, true)}>
              With sketches, held
              <span className={hint}>Each sketch stays until the next one</span>
            </button>
            <button type="button" className={option} onClick={() => send(true, false)}>
              With sketches, one frame each
              <span className={hint}>Shown only on the frame you drew it on</span>
            </button>
            <button type="button" className={option} onClick={() => send(false, false)}>
              Without sketches
              <span className={hint}>Marks still go along</span>
            </button>
          </div>
        );
      }}
    </Popover>
  );
}
