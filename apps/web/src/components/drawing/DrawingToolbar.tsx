import React, { useRef, useState, useEffect } from "react";
import {
  Pencil,
  Eraser,
  Undo2,
  Redo2,
  Trash2,
  Eye,
  EyeOff,
  Check,
  Pipette,
  Layers,
  Settings2,
} from "lucide-react";
import { HudTooltip } from "../ui/HudTooltip";

export const ARTIST_DRAWING_COLORS = [
  { hex: "#ef4444", name: "Key Red" },
  { hex: "#3b82f6", name: "Breakdown Blue" },
  { hex: "#06b6d4", name: "Landmark Cyan" },
  { hex: "#fbbf24", name: "Centerline Amber" },
  { hex: "#22c55e", name: "Gesture Green" },
  { hex: "#ec4899", name: "Silhouette Magenta" },
  { hex: "#ffffff", name: "Pure White" },
  { hex: "#18181b", name: "Dark Charcoal" },
];

export const DRAWING_SIZES = [
  { size: 2, label: "Fine (2px)", dot: 4 },
  { size: 4, label: "Medium (4px)", dot: 6 },
  { size: 8, label: "Bold (8px)", dot: 9 },
  { size: 16, label: "Broad (16px)", dot: 13 },
];

export interface OnionSkinConfig {
  enabled: boolean;
  mode?: "frames" | "keyframes";
  prevFrames: number;
  nextFrames: number;
  prevColor: string;
  nextColor: string;
  opacity: number;
}

export interface DrawingToolbarProps<T extends string = "pen" | "eraser"> {
  tool: T;
  onSelectTool: (tool: T) => void;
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
  onClose: () => void;
  onionSkin?: OnionSkinConfig;
  onUpdateOnionSkin?: (config: OnionSkinConfig) => void;
  className?: string;
}

export function DrawingToolbar<T extends string = "pen" | "eraser">({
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
  onClose,
  onionSkin,
  onUpdateOnionSkin,
  className = "",
}: DrawingToolbarProps<T>) {
  const colorInputRef = useRef<HTMLInputElement | null>(null);
  const onionPopoverRef = useRef<HTMLDivElement | null>(null);
  const [showOnionMenu, setShowOnionMenu] = useState(false);

  // Close onion popover on click outside or Esc
  useEffect(() => {
    if (!showOnionMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (onionPopoverRef.current && !onionPopoverRef.current.contains(e.target as Node)) {
        setShowOnionMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowOnionMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showOnionMenu]);

  const onionMode = onionSkin?.mode || "frames";

  return (
    <div
      className={`rv-on-dark relative flex items-center gap-1.5 rounded-none bg-[rgba(12,13,18,0.96)] border border-[rgba(255,255,255,0.15)] p-1.5 px-3 shadow-[0_20px_50px_rgba(0,0,0,0.9)] backdrop-blur-2xl pointer-events-auto transition-all animate-[rv-fade-up_0.2s_ease-out] ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* ── Tool Select (Pen vs Eraser) ── */}
      <div className="flex items-center gap-1">
        <HudTooltip label="Pen Tool (P / B)" side="top">
          <button
            type="button"
            onClick={() => onSelectTool("pen" as T)}
            aria-label="Pen Tool"
            className={`flex items-center justify-center h-7 w-7 rounded-none transition cursor-pointer ${
              tool === "pen"
                ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold"
                : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12"
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>

        <HudTooltip label="Eraser Tool (E)" side="top">
          <button
            type="button"
            onClick={() => onSelectTool("eraser" as T)}
            aria-label="Eraser Tool"
            className={`flex items-center justify-center h-7 w-7 rounded-none transition cursor-pointer ${
              tool === "eraser"
                ? "bg-rose-500 text-white font-bold shadow-[0_0_12px_rgba(244,63,94,0.35)]"
                : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12"
            }`}
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>
      </div>

      <div className="w-[1px] h-4 bg-white/15 mx-0.5" />

      {/* ── Color Palette Swatches (when in pen mode) ── */}
      <div className="flex items-center gap-1">
        {ARTIST_DRAWING_COLORS.map((c) => {
          const isSelected = tool === "pen" && color.toLowerCase() === c.hex.toLowerCase();
          return (
            <HudTooltip key={c.hex} label={c.name} side="top">
              <button
                type="button"
                onClick={() => {
                  onSelectTool("pen" as T);
                  onSelectColor(c.hex);
                }}
                aria-label={c.name}
                className={`relative flex items-center justify-center h-5 w-5 rounded-none transition-transform cursor-pointer ${
                  isSelected
                    ? "scale-115 ring-1 ring-white ring-offset-1 ring-offset-[#121218] shadow-md"
                    : "hover:scale-105 opacity-85 hover:opacity-100 border border-white/20"
                }`}
                style={{ backgroundColor: c.hex }}
              />
            </HudTooltip>
          );
        })}

        {/* Custom Color Input */}
        <HudTooltip label="Custom Color" side="top">
          <button
            type="button"
            onClick={() => colorInputRef.current?.click()}
            aria-label="Custom Color Picker"
            className="flex items-center justify-center h-5 w-5 rounded-none bg-white/5 border border-white/15 text-[var(--text-secondary)] hover:text-white hover:bg-white/15 transition cursor-pointer"
          >
            <Pipette className="h-3 w-3" />
            <input
              ref={colorInputRef}
              type="color"
              value={color}
              onChange={(e) => {
                onSelectTool("pen" as T);
                onSelectColor(e.target.value);
              }}
              className="sr-only"
            />
          </button>
        </HudTooltip>
      </div>

      <div className="w-[1px] h-4 bg-white/15 mx-0.5" />

      {/* ── Stroke Size Selector ── */}
      <div className="flex items-center gap-1">
        {DRAWING_SIZES.map((s) => {
          const isSelected = size === s.size;
          return (
            <HudTooltip key={s.size} label={s.label} side="top">
              <button
                type="button"
                onClick={() => onSelectSize(s.size)}
                aria-label={s.label}
                className={`flex items-center justify-center h-7 w-7 rounded-none transition cursor-pointer ${
                  isSelected
                    ? "bg-white/20 border border-white/40 text-white shadow-sm"
                    : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12"
                }`}
              >
                <span
                  className="rounded-none"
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

      {/* ── Optional Ghosting / Onion Skinning (for Video Animation Analysis) ── */}
      {onionSkin && onUpdateOnionSkin && (
        <>
          <div className="w-[1px] h-4 bg-white/15 mx-0.5" />
          <div className="relative flex items-center" ref={onionPopoverRef}>
            <HudTooltip
              label={
                onionSkin.enabled
                  ? `Ghost Active (${onionMode === "keyframes" ? "Keyframes" : "Frames"}) (S)`
                  : "Enable Ghosting / Onion Skin (S)"
              }
              side="top"
            >
              <button
                type="button"
                onClick={() => onUpdateOnionSkin({ ...onionSkin, enabled: !onionSkin.enabled })}
                aria-label="Toggle Ghosting"
                className={`flex items-center gap-1 h-7 px-2 rounded-none transition cursor-pointer text-xs font-mono font-medium ${
                  onionSkin.enabled
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold border border-[var(--accent)]"
                    : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Ghost</span>
              </button>
            </HudTooltip>

            <button
              type="button"
              onClick={() => setShowOnionMenu((prev) => !prev)}
              aria-label="Ghosting Settings"
              className="ml-0.5 flex items-center justify-center h-7 w-5 rounded-none bg-white/5 border border-white/8 text-white/50 hover:text-white hover:bg-white/12 transition cursor-pointer"
            >
              <Settings2 className="h-3 w-3" />
            </button>

            {showOnionMenu && (
              <div className="rv-on-dark absolute bottom-9 left-0 w-64 rounded-none bg-[rgba(12,13,18,0.98)] border border-white/20 p-3 shadow-2xl backdrop-blur-2xl z-50 flex flex-col gap-2.5 text-xs animate-[rv-fade-up_0.15s_ease-out]">
                <div className="flex items-center justify-between border-b border-white/10 pb-1.5 font-bold text-white">
                  <span>Ghosting / Light Table</span>
                  <button
                    type="button"
                    onClick={() => setShowOnionMenu(false)}
                    className="text-white/40 hover:text-white cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-none bg-black/40 border border-white/10 font-mono text-[10px]">
                  <button
                    type="button"
                    onClick={() => onUpdateOnionSkin({ ...onionSkin, mode: "frames" })}
                    className={`py-1 text-center rounded-none transition cursor-pointer ${
                      onionMode === "frames"
                        ? "bg-white/20 text-white font-bold"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    Frames
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateOnionSkin({ ...onionSkin, mode: "keyframes" })}
                    className={`py-1 text-center rounded-none transition cursor-pointer ${
                      onionMode === "keyframes"
                        ? "bg-white/20 text-white font-bold"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    Keyframes
                  </button>
                </div>

                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-white/60">Prev / Next</span>
                  <div className="flex items-center gap-1 font-mono">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateOnionSkin({
                          ...onionSkin,
                          prevFrames: Math.max(1, onionSkin.prevFrames - 1),
                        })
                      }
                      className="px-1.5 py-0.5 rounded-none bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                    >
                      -
                    </button>
                    <span className="text-white px-1">
                      -{onionSkin.prevFrames} / +{onionSkin.nextFrames}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateOnionSkin({
                          ...onionSkin,
                          prevFrames: Math.min(4, onionSkin.prevFrames + 1),
                          nextFrames: Math.min(4, onionSkin.nextFrames + 1),
                        })
                      }
                      className="px-1.5 py-0.5 rounded-none bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1 pt-1 border-t border-white/10">
                  <div className="flex justify-between text-[10px] text-white/50">
                    <span>Opacity</span>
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
                    className="w-full accent-[var(--accent)] cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>
        </>
      )}

      <div className="w-[1px] h-4 bg-white/15 mx-0.5" />

      {/* ── Undo / Redo / Visibility / Clear / Done ── */}
      <div className="flex items-center gap-1">
        <HudTooltip label="Undo (Ctrl+Z)" side="top">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Undo"
            className="flex items-center justify-center h-7 w-7 rounded-none bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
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
            className="flex items-center justify-center h-7 w-7 rounded-none bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>

        <HudTooltip label={isVisible ? "Hide Sketch" : "Show Sketch"} side="top">
          <button
            type="button"
            onClick={onToggleVisibility}
            aria-label={isVisible ? "Hide Sketch" : "Show Sketch"}
            className={`flex items-center justify-center h-7 w-7 rounded-none transition cursor-pointer ${
              !isVisible
                ? "bg-[var(--accent-muted)] border border-[var(--accent-border)] text-[var(--accent)]"
                : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/12"
            }`}
          >
            {isVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>
        </HudTooltip>

        <HudTooltip label="Clear All Breakdown Lines" side="top">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onClear}
            aria-label="Clear All Strokes"
            className="flex items-center justify-center h-7 w-7 rounded-none bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20 hover:border-rose-400 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>

        <HudTooltip label="Exit Draw Mode (D / Esc)" side="top">
          <button
            type="button"
            onClick={onClose}
            aria-label="Exit Draw Mode"
            className="flex items-center justify-center h-7 w-7 rounded-none bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30 hover:border-emerald-400 transition cursor-pointer shadow-sm ml-1"
          >
            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
          </button>
        </HudTooltip>
      </div>
    </div>
  );
}
