import { useState, useEffect, useRef } from "react";
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  X,
  Star,
  FlipHorizontal,
  FlipVertical,
  Contrast,
  SunMedium,
  Grid,
  LayoutGrid,
  Eye,
  Info,
} from "lucide-react";
import type { GesturePracticeState, GridOverlayType } from "./types";
import { HudTooltip } from "../../components/ui/HudTooltip";

interface GestureHUDProps {
  state: GesturePracticeState;
  onTogglePause: () => void;
  onNextPose: () => void;
  onPrevPose: () => void;
  onAddSeconds: (seconds: number) => void;
  onToggleFlipH: () => void;
  onToggleFlipV: () => void;
  onToggleGrayscale: () => void;
  onToggleHighContrast: () => void;
  onCycleGridOverlay: () => void;
  onToggleFavorite: () => void;
  isFavorite: boolean;
  onAddToBoard: () => void;
  onEndSession: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  currentTitle?: string;
  currentTags?: string[];
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

export function GestureHUD({
  state,
  onTogglePause,
  onNextPose,
  onPrevPose,
  onAddSeconds,
  onToggleFlipH,
  onToggleFlipV,
  onToggleGrayscale,
  onToggleHighContrast,
  onCycleGridOverlay,
  onToggleFavorite,
  isFavorite,
  onAddToBoard,
  onEndSession,
  soundEnabled,
  onToggleSound,
  currentTitle,
  currentTags,
  isFullscreen,
  onToggleFullscreen,
}: GestureHUDProps) {
  const [isHovered, setIsHovered] = useState(true);
  const hideTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Auto-hide HUD on mouse idle (3.5 seconds)
  useEffect(() => {
    const handleMouseMove = () => {
      setIsHovered(true);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      hideTimerRef.current = setTimeout(() => {
        if (!state.isPaused) {
          setIsHovered(false);
        }
      }, 3500);
    };

    window.addEventListener("mousemove", handleMouseMove);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [state.isPaused]);

  // Format mm:ss
  const formatTime = (totalSec: number) => {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const progressPercent = state.currentIntervalDurationSec > 0
    ? Math.max(0, Math.min(100, ((state.currentIntervalDurationSec - state.timeRemainingSec) / state.currentIntervalDurationSec) * 100))
    : 0;

  const isWarningTime = state.timeRemainingSec <= 5 && state.timeRemainingSec > 0 && !state.isResting;

  // SVG Circular Gauge parameters
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progressPercent / 100) * circumference;

  return (
    <div className={`rv-gesture-hud-container ${isHovered || state.isPaused ? "rv-hud-visible" : "rv-hud-hidden"}`}>
      {/* Top Floating Info Bar */}
      <div className="rv-gesture-top-bar">
        <div className="rv-gesture-top-left">
          <button
            type="button"
            className="rv-gesture-btn rv-gesture-btn-exit"
            onClick={onEndSession}
            title="End Session & View Summary (Esc)"
          >
            <X size={16} />
            <span>Finish</span>
          </button>

          <div className="rv-gesture-pose-pill">
            <span className="rv-pose-index">
              Pose {state.currentPoseIndex + 1}
              {state.totalPoses > 0 ? ` of ${state.totalPoses}` : ""}
            </span>
            {state.currentStageLabel && (
              <span className="rv-pose-stage">{state.currentStageLabel}</span>
            )}
          </div>
        </div>

        {/* Center Circular Timer Gauge */}
        <div className={`rv-gesture-timer-gauge ${isWarningTime ? "rv-timer-warning" : ""} ${state.isPaused ? "rv-timer-paused" : ""}`}>
          <svg width="60" height="60" className="rv-timer-svg">
            <circle
              cx="30"
              cy="30"
              r={radius}
              className="rv-timer-bg-circle"
            />
            <circle
              cx="30"
              cy="30"
              r={radius}
              className="rv-timer-progress-circle"
              style={{
                strokeDasharray: circumference,
                strokeDashoffset: isNaN(strokeDashoffset) ? 0 : strokeDashoffset,
                transition: "stroke-dashoffset 0.25s linear",
              }}
            />
          </svg>
          <div className="rv-timer-text">
            {state.isResting ? (
              <span className="rv-timer-rest">Rest {state.timeRemainingSec}s</span>
            ) : (
              <span>{formatTime(state.timeRemainingSec)}</span>
            )}
          </div>
        </div>

        {/* Top Right Controls */}
        <div className="rv-gesture-top-right">
          <div className="rv-gesture-session-time">
            <span>Elapsed: {formatTime(state.totalElapsedSec)}</span>
          </div>

          <HudTooltip label={soundEnabled ? "Mute Sound" : "Enable Sound"} side="bottom">
            <button
              type="button"
              className={`rv-gesture-icon-btn ${soundEnabled ? "rv-btn-active" : ""}`}
              onClick={onToggleSound}
              aria-label="Toggle Sound"
            >
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
          </HudTooltip>

          <HudTooltip label={isFullscreen ? "Exit Fullscreen" : "Fullscreen"} side="bottom">
            <button
              type="button"
              className="rv-gesture-icon-btn"
              onClick={onToggleFullscreen}
              aria-label="Toggle Fullscreen"
            >
              {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          </HudTooltip>
        </div>
      </div>

      {/* Media Details Tag Bar (when available) */}
      {(currentTitle || (currentTags && currentTags.length > 0)) && (
        <div className="rv-gesture-meta-pill">
          {currentTitle && <span className="rv-meta-title">{currentTitle}</span>}
          {currentTags && currentTags.slice(0, 3).map((tag) => (
            <span key={tag} className="rv-meta-tag">#{tag}</span>
          ))}
        </div>
      )}

      {/* Bottom Floating Control Deck */}
      <div className="rv-gesture-bottom-deck">
        <div className="rv-gesture-controls-group">
          {/* Previous Pose */}
          <HudTooltip label="Previous">
            <button
              type="button"
              className="rv-gesture-control-btn"
              onClick={onPrevPose}
              disabled={state.currentPoseIndex === 0}
              aria-label="Previous Pose"
            >
              <SkipBack size={18} />
            </button>
          </HudTooltip>

          {/* Play / Pause */}
          <HudTooltip label={state.isPaused ? "Resume" : "Pause"}>
            <button
              type="button"
              className="rv-gesture-play-btn"
              onClick={onTogglePause}
              aria-label="Play or Pause"
            >
              {state.isPaused ? <Play size={20} className="ml-0.5" /> : <Pause size={20} />}
            </button>
          </HudTooltip>

          {/* Next / Skip Pose */}
          <HudTooltip label="Next">
            <button
              type="button"
              className="rv-gesture-control-btn"
              onClick={onNextPose}
              aria-label="Next Pose"
            >
              <SkipForward size={18} />
            </button>
          </HudTooltip>

          {/* +30s Time Extender */}
          <HudTooltip label="Add 30s">
            <button
              type="button"
              className="rv-gesture-control-btn rv-gesture-btn-extender"
              onClick={() => onAddSeconds(30)}
              aria-label="Add 30 seconds"
            >
              <Plus size={14} /> 30s
            </button>
          </HudTooltip>
        </div>

        <div className="rv-gesture-deck-divider" />

        {/* Artist Checking Tools */}
        <div className="rv-gesture-tools-group">
          {/* Flip Horizontal */}
          <HudTooltip label="Flip Horizontal">
            <button
              type="button"
              className={`rv-gesture-tool-btn ${state.isFlippedH ? "rv-tool-active" : ""}`}
              onClick={onToggleFlipH}
              aria-label="Flip Horizontal"
            >
              <FlipHorizontal size={16} />
              <span className="rv-tool-key">H</span>
            </button>
          </HudTooltip>

          {/* Flip Vertical */}
          <HudTooltip label="Flip Vertical">
            <button
              type="button"
              className={`rv-gesture-tool-btn ${state.isFlippedV ? "rv-tool-active" : ""}`}
              onClick={onToggleFlipV}
              aria-label="Flip Vertical"
            >
              <FlipVertical size={16} />
              <span className="rv-tool-key">V</span>
            </button>
          </HudTooltip>

          {/* Grayscale Toggle */}
          <HudTooltip label="Grayscale">
            <button
              type="button"
              className={`rv-gesture-tool-btn ${state.isGrayscale ? "rv-tool-active" : ""}`}
              onClick={onToggleGrayscale}
              aria-label="Toggle Grayscale"
            >
              <Contrast size={16} />
              <span className="rv-tool-key">G</span>
            </button>
          </HudTooltip>

          {/* High Contrast / Posterize Toggle */}
          <HudTooltip label="High Contrast">
            <button
              type="button"
              className={`rv-gesture-tool-btn ${state.isHighContrast ? "rv-tool-active" : ""}`}
              onClick={onToggleHighContrast}
              aria-label="Toggle High Contrast"
            >
              <SunMedium size={16} />
              <span className="rv-tool-key">C</span>
            </button>
          </HudTooltip>

          {/* Proportion Grid Overlay */}
          <HudTooltip label={`Grid: ${state.gridOverlay.toUpperCase()}`}>
            <button
              type="button"
              className={`rv-gesture-tool-btn ${state.gridOverlay !== "none" ? "rv-tool-active" : ""}`}
              onClick={onCycleGridOverlay}
              aria-label="Cycle Proportion Grid"
            >
              <Grid size={16} />
              <span className="rv-tool-key">{state.gridOverlay === "none" ? "O" : state.gridOverlay[0]?.toUpperCase()}</span>
            </button>
          </HudTooltip>
        </div>

        <div className="rv-gesture-deck-divider" />

        {/* Quick Save / Moodboard Tools */}
        <div className="rv-gesture-actions-group">
          {/* Star Favorite */}
          <HudTooltip label={isFavorite ? "Unfavorite" : "Favorite"}>
            <button
              type="button"
              className={`rv-gesture-tool-btn ${isFavorite ? "rv-tool-active rv-star-active" : ""}`}
              onClick={onToggleFavorite}
              aria-label="Favorite"
            >
              <Star size={16} fill={isFavorite ? "currentColor" : "none"} />
            </button>
          </HudTooltip>

          {/* Add to Moodboard Canvas */}
          <HudTooltip label="Add to Canvas">
            <button
              type="button"
              className="rv-gesture-tool-btn"
              onClick={onAddToBoard}
              aria-label="Drop into Moodboard Canvas"
            >
              <LayoutGrid size={16} />
            </button>
          </HudTooltip>
        </div>
      </div>
    </div>
  );
}
