import React, { useRef, useState, useEffect } from "react";
import {
  Pencil,
  Eraser,
  Minus,
  MoveRight,
  Square,
  Circle,
  Undo2,
  Redo2,
  Trash2,
  Eye,
  EyeOff,
  Pipette,
  Layers,
  Settings2,
  Check,
  AlertTriangle,
} from "lucide-react";
import { HudTooltip } from "../../components/ui/HudTooltip";
import {
  ANALYZER_DRAWING_COLORS,
  ANALYZER_STROKE_SIZES,
  type VideoDrawingTool,
  type OnionSkinConfig,
} from "./types";

interface AnalyzerDrawingToolbarProps {
  tool: VideoDrawingTool;
  onSelectTool: (tool: VideoDrawingTool) => void;
  color: string;
  onSelectColor: (color: string) => void;
  size: number;
  onSelectSize: (size: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  isVisible: boolean;
  onToggleVisibility: () => void;
  onionSkin: OnionSkinConfig;
  onUpdateOnionSkin: (config: OnionSkinConfig) => void;
  isDrawMode: boolean;
  onToggleDrawMode: () => void;
  className?: string;
}

export function AnalyzerDrawingToolbar({
  tool,
  onSelectTool,
  color,
  onSelectColor,
  size,
  onSelectSize,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClear,
  isVisible,
  onToggleVisibility,
  onionSkin,
  onUpdateOnionSkin,
  isDrawMode,
  onToggleDrawMode,
  className = "",
}: AnalyzerDrawingToolbarProps) {
  const colorInputRef = useRef<HTMLInputElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const clearConfirmRef = useRef<HTMLDivElement | null>(null);
  const [showOnionMenu, setShowOnionMenu] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // Close onion menu and clear confirm on click outside or Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShowOnionMenu(false);
      }
      if (clearConfirmRef.current && !clearConfirmRef.current.contains(e.target as Node)) {
        setShowClearConfirm(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowOnionMenu(false);
        setShowClearConfirm(false);
      }
    };

    if (showOnionMenu || showClearConfirm) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showOnionMenu, showClearConfirm]);

  const onionMode = onionSkin.mode || "frames";

  return (
    <div
      className={`relative flex flex-wrap items-center gap-2 rounded-full bg-[rgba(18,18,24,0.94)] border border-[rgba(255,255,255,0.15)] p-2 px-3 shadow-[0_20px_50px_rgba(0,0,0,0.85)] backdrop-blur-2xl pointer-events-auto transition-all ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* ── 1. Tool Selection (Pen, Line, Arrow, Rect, Ellipse, Eraser) ── */}
      <div className="flex items-center gap-1">
        <HudTooltip label="Brush / Freehand Pen (P / B)" side="top">
          <button
            type="button"
            onClick={() => onSelectTool("pen")}
            aria-label="Pen Tool"
            className={`flex items-center justify-center h-8 w-8 rounded-full transition cursor-pointer ${
              tool === "pen"
                ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-[var(--shadow-glow-sm)]"
                : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>

        <HudTooltip label="Straight Line (L)" side="top">
          <button
            type="button"
            onClick={() => onSelectTool("line")}
            aria-label="Line Tool"
            className={`flex items-center justify-center h-8 w-8 rounded-full transition cursor-pointer ${
              tool === "line"
                ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-[var(--shadow-glow-sm)]"
                : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
            }`}
          >
            <Minus className="h-4 w-4" />
          </button>
        </HudTooltip>

        <HudTooltip label="Motion Vector Arrow (A)" side="top">
          <button
            type="button"
            onClick={() => onSelectTool("arrow")}
            aria-label="Arrow Tool"
            className={`flex items-center justify-center h-8 w-8 rounded-full transition cursor-pointer ${
              tool === "arrow"
                ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-[var(--shadow-glow-sm)]"
                : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
            }`}
          >
            <MoveRight className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>

        <HudTooltip label="Rectangle / Box (R)" side="top">
          <button
            type="button"
            onClick={() => onSelectTool("rect")}
            aria-label="Rectangle Tool"
            className={`flex items-center justify-center h-8 w-8 rounded-full transition cursor-pointer ${
              tool === "rect"
                ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-[var(--shadow-glow-sm)]"
                : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
            }`}
          >
            <Square className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>

        <HudTooltip label="Ellipse / Arc (O)" side="top">
          <button
            type="button"
            onClick={() => onSelectTool("ellipse")}
            aria-label="Ellipse Tool"
            className={`flex items-center justify-center h-8 w-8 rounded-full transition cursor-pointer ${
              tool === "ellipse"
                ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-[var(--shadow-glow-sm)]"
                : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
            }`}
          >
            <Circle className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>

        <HudTooltip label="Eraser (E)" side="top">
          <button
            type="button"
            onClick={() => onSelectTool("eraser")}
            aria-label="Eraser Tool"
            className={`flex items-center justify-center h-8 w-8 rounded-full transition cursor-pointer ${
              tool === "eraser"
                ? "bg-rose-500 text-white font-bold shadow-[0_0_12px_rgba(244,63,94,0.35)]"
                : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
            }`}
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>
      </div>

      <div className="w-[1px] h-5 bg-white/15" />

      {/* ── 2. Color Palette Swatches ── */}
      <div className="flex items-center gap-1.5">
        {ANALYZER_DRAWING_COLORS.map((c) => {
          const isSelected = tool !== "eraser" && color.toLowerCase() === c.hex.toLowerCase();
          return (
            <HudTooltip key={c.hex} label={c.name} side="top">
              <button
                type="button"
                onClick={() => {
                  if (tool === "eraser") onSelectTool("pen");
                  onSelectColor(c.hex);
                }}
                aria-label={c.name}
                className={`relative flex items-center justify-center h-5.5 w-5.5 rounded-full transition-transform cursor-pointer ${
                  isSelected
                    ? "scale-125 ring-2 ring-white ring-offset-2 ring-offset-[#121218] shadow-md"
                    : "hover:scale-110 opacity-85 hover:opacity-100 border border-white/20"
                }`}
                style={{ backgroundColor: c.hex }}
              />
            </HudTooltip>
          );
        })}

        {/* Custom Color Input */}
        <HudTooltip label="Custom Color Picker" side="top">
          <button
            type="button"
            onClick={() => colorInputRef.current?.click()}
            aria-label="Custom Color Picker"
            className="flex items-center justify-center h-6 w-6 rounded-full bg-white/5 border border-white/15 text-[var(--text-secondary)] hover:text-white hover:bg-white/15 transition cursor-pointer"
          >
            <Pipette className="h-3 w-3" />
            <input
              ref={colorInputRef}
              type="color"
              value={color}
              onChange={(e) => {
                if (tool === "eraser") onSelectTool("pen");
                onSelectColor(e.target.value);
              }}
              className="sr-only"
            />
          </button>
        </HudTooltip>
      </div>

      <div className="w-[1px] h-5 bg-white/15" />

      {/* ── 3. Stroke Size Selector ── */}
      <div className="flex items-center gap-1">
        {ANALYZER_STROKE_SIZES.map((s) => {
          const isSelected = size === s.size;
          return (
            <HudTooltip key={s.size} label={s.label} side="top">
              <button
                type="button"
                onClick={() => onSelectSize(s.size)}
                aria-label={s.label}
                className={`flex items-center justify-center h-7 w-7 rounded-full transition cursor-pointer ${
                  isSelected
                    ? "bg-white/20 border border-white/40 text-white shadow-sm"
                    : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
                }`}
              >
                <span
                  className="rounded-full"
                  style={{
                    width: s.dot,
                    height: s.dot,
                    backgroundColor: tool === "eraser" ? "#f43f5e" : color,
                  }}
                />
              </button>
            </HudTooltip>
          );
        })}
      </div>

      <div className="w-[1px] h-5 bg-white/15" />

      {/* ── 4. Onion Skinning Controls ── */}
      <div className="relative flex items-center">
        <HudTooltip
          label={
            onionSkin.enabled
              ? `Onion Skin Active (${onionMode === "keyframes" ? "Keyframes" : "Frames"}) (S)`
              : "Enable Onion Skinning (S)"
          }
          side="top"
        >
          <button
            type="button"
            onClick={() => onUpdateOnionSkin({ ...onionSkin, enabled: !onionSkin.enabled })}
            aria-label="Toggle Onion Skinning"
            className={`flex items-center gap-1 h-8 px-2.5 rounded-full transition cursor-pointer text-xs font-mono font-medium ${
              onionSkin.enabled
                ? "bg-amber-500/20 border border-amber-500/50 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.25)]"
                : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Ghost</span>
          </button>
        </HudTooltip>

        {/* Onion skin mini config toggle */}
        <button
          type="button"
          onClick={() => setShowOnionMenu((prev) => !prev)}
          aria-label="Onion skinning settings"
          className="ml-1 p-1 rounded-full text-white/40 hover:text-white transition cursor-pointer"
        >
          <Settings2 className="h-3 w-3" />
        </button>

        {/* Onion Skin Popover Menu */}
        {showOnionMenu && (
          <div
            ref={popoverRef}
            className="absolute bottom-12 left-0 w-72 rounded-2xl bg-[rgba(18,18,24,0.98)] border border-white/20 p-3.5 shadow-2xl backdrop-blur-2xl z-50 flex flex-col gap-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2 font-bold text-white">
              <span>Light Table / Ghosting</span>
              <button
                type="button"
                onClick={() => setShowOnionMenu(false)}
                className="text-white/40 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Ghosting Mode: Frames vs Keyframes */}
            <div className="flex flex-col gap-1">
              <span className="text-white/70 text-[11px]">Ghosting Mode:</span>
              <div className="grid grid-cols-2 gap-1.5 p-0.5 rounded-lg bg-black/40 border border-white/10 font-mono">
                <button
                  type="button"
                  onClick={() => onUpdateOnionSkin({ ...onionSkin, mode: "frames" })}
                  className={`py-1 text-center rounded text-[11px] transition cursor-pointer ${
                    onionMode === "frames"
                      ? "bg-amber-500/30 text-amber-300 font-bold border border-amber-500/50"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  Adjacent Frames
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateOnionSkin({ ...onionSkin, mode: "keyframes" })}
                  className={`py-1 text-center rounded text-[11px] transition cursor-pointer ${
                    onionMode === "keyframes"
                      ? "bg-amber-500/30 text-amber-300 font-bold border border-amber-500/50"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  Keyframe Poses
                </button>
              </div>
            </div>

            {/* Previous count */}
            <div className="flex items-center justify-between">
              <span className="text-white/70">Previous:</span>
              <div className="flex gap-1">
                {[1, 2, 3, 4].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => onUpdateOnionSkin({ ...onionSkin, prevFrames: num })}
                    className={`px-2 py-0.5 rounded font-mono text-[11px] transition cursor-pointer ${
                      onionSkin.prevFrames === num
                        ? "bg-rose-500 text-white font-bold shadow-sm"
                        : "bg-white/10 text-white/60 hover:bg-white/20"
                    }`}
                  >
                    -{num}{onionMode === "keyframes" ? "k" : "f"}
                  </button>
                ))}
              </div>
            </div>

            {/* Next count */}
            <div className="flex items-center justify-between">
              <span className="text-white/70">Next:</span>
              <div className="flex gap-1">
                {[1, 2, 3, 4].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => onUpdateOnionSkin({ ...onionSkin, nextFrames: num })}
                    className={`px-2 py-0.5 rounded font-mono text-[11px] transition cursor-pointer ${
                      onionSkin.nextFrames === num
                        ? "bg-cyan-500 text-black font-bold shadow-sm"
                        : "bg-white/10 text-white/60 hover:bg-white/20"
                    }`}
                  >
                    +{num}{onionMode === "keyframes" ? "k" : "f"}
                  </button>
                ))}
              </div>
            </div>

            {/* Opacity slider */}
            <div className="flex flex-col gap-1 pt-1 border-t border-white/10">
              <div className="flex justify-between text-[11px] text-white/60">
                <span>Ghost Opacity</span>
                <span>{Math.round(onionSkin.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.1"
                max="0.8"
                step="0.05"
                value={onionSkin.opacity}
                onChange={(e) =>
                  onUpdateOnionSkin({ ...onionSkin, opacity: parseFloat(e.target.value) })
                }
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>
          </div>
        )}
      </div>

      <div className="w-[1px] h-5 bg-white/15" />

      {/* ── 5. Undo / Redo / Visibility / Clear / Done ── */}
      <div className="flex items-center gap-1">
        <HudTooltip label="Undo (Ctrl+Z)" side="top">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Undo"
            className="flex items-center justify-center h-8 w-8 rounded-full bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>

        <HudTooltip label="Redo (Ctrl+Y)" side="top">
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label="Redo"
            className="flex items-center justify-center h-8 w-8 rounded-full bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>

        <HudTooltip label={isVisible ? "Hide Sketches (V)" : "Show Sketches (V)"} side="top">
          <button
            type="button"
            onClick={onToggleVisibility}
            aria-label={isVisible ? "Hide Sketches" : "Show Sketches"}
            className={`flex items-center justify-center h-8 w-8 rounded-full transition cursor-pointer ${
              !isVisible
                ? "bg-[var(--accent-muted)] border border-[var(--accent-border)] text-[var(--accent)]"
                : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
            }`}
          >
            {isVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>
        </HudTooltip>

        {/* Clear Frame Drawing with Safety Confirmation */}
        <div className="relative">
          <HudTooltip label="Clear Frame Drawing" side="top">
            <button
              type="button"
              disabled={!canUndo}
              onClick={() => setShowClearConfirm(true)}
              aria-label="Clear Frame Strokes"
              className="flex items-center justify-center h-8 w-8 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20 hover:border-rose-400 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {showClearConfirm && (
            <div
              ref={clearConfirmRef}
              className="absolute bottom-11 left-1/2 -translate-x-1/2 w-48 rounded-xl bg-[rgba(18,18,24,0.98)] border border-rose-500/40 p-2.5 shadow-2xl backdrop-blur-2xl z-50 flex flex-col gap-2 text-xs"
            >
              <div className="flex items-center gap-1.5 text-rose-400 font-semibold text-[11px]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>Clear frame drawing?</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClear();
                    setShowClearConfirm(false);
                  }}
                  className="flex-1 py-1 rounded-lg bg-rose-500 text-white font-bold hover:bg-rose-600 transition cursor-pointer text-[11px]"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setShowClearConfirm(false)}
                  className="flex-1 py-1 rounded-lg bg-white/10 text-white hover:bg-white/20 transition cursor-pointer text-[11px]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        <HudTooltip label={isDrawMode ? "Exit Draw Mode (D / Esc)" : "Enter Draw Mode (D)"} side="top">
          <button
            type="button"
            onClick={onToggleDrawMode}
            aria-label="Toggle Draw Mode"
            className={`flex items-center justify-center h-8 w-8 rounded-full transition cursor-pointer shadow-sm ml-1 ${
              isDrawMode
                ? "bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/30"
                : "bg-[var(--accent)] text-[var(--accent-text)] font-bold shadow-[var(--shadow-glow-sm)]"
            }`}
          >
            {isDrawMode ? <Check className="h-4 w-4 stroke-[2.5]" /> : <Pencil className="h-3.5 w-3.5" />}
          </button>
        </HudTooltip>
      </div>
    </div>
  );
}

