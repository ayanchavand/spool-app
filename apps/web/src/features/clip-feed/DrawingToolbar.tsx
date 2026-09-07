import React, { useRef } from "react";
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
} from "lucide-react";
import { HudTooltip } from "../../components/ui/HudTooltip";

export const ARTIST_DRAWING_COLORS = [
  { hex: "#ef4444", name: "Rhythm Red" },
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

interface DrawingToolbarProps {
  tool: "pen" | "eraser";
  onSelectTool: (tool: "pen" | "eraser") => void;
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
  className?: string;
}

export function DrawingToolbar({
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
  className = "",
}: DrawingToolbarProps) {
  const colorInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div
      className={`flex items-center gap-2 rounded-full bg-[rgba(18,18,24,0.94)] border border-[rgba(255,255,255,0.15)] p-2 px-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.85)] backdrop-blur-2xl pointer-events-auto transition-all animate-[rv-fade-up_0.2s_ease-out] ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* ── Tool Select (Pen vs Eraser) ── */}
      <div className="flex items-center gap-1">
        <HudTooltip label="Pen Tool (P / B)" side="top">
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

        <HudTooltip label="Eraser Tool (E)" side="top">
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

      {/* ── Color Palette Swatches (when in pen mode) ── */}
      <div className="flex items-center gap-1.5">
        {ARTIST_DRAWING_COLORS.map((c) => {
          const isSelected = tool === "pen" && color.toLowerCase() === c.hex.toLowerCase();
          return (
            <HudTooltip key={c.hex} label={c.name} side="top">
              <button
                type="button"
                onClick={() => {
                  onSelectTool("pen");
                  onSelectColor(c.hex);
                }}
                aria-label={c.name}
                className={`relative flex items-center justify-center h-6 w-6 rounded-full transition-transform cursor-pointer ${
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
        <HudTooltip label="Custom Color" side="top">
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
                onSelectTool("pen");
                onSelectColor(e.target.value);
              }}
              className="sr-only"
            />
          </button>
        </HudTooltip>
      </div>

      <div className="w-[1px] h-5 bg-white/15" />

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

      {/* ── Undo / Redo / Visibility / Clear / Done ── */}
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

        <HudTooltip label={isVisible ? "Hide Sketch" : "Show Sketch"} side="top">
          <button
            type="button"
            onClick={onToggleVisibility}
            aria-label={isVisible ? "Hide Sketch" : "Show Sketch"}
            className={`flex items-center justify-center h-8 w-8 rounded-full transition cursor-pointer ${
              !isVisible
                ? "bg-[var(--accent-muted)] border border-[var(--accent-border)] text-[var(--accent)]"
                : "bg-white/5 border border-white/8 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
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
            className="flex items-center justify-center h-8 w-8 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20 hover:border-rose-400 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </HudTooltip>

        <HudTooltip label="Exit Draw Mode (D / Esc)" side="top">
          <button
            type="button"
            onClick={onClose}
            aria-label="Exit Draw Mode"
            className="flex items-center justify-center h-8 w-8 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30 hover:border-emerald-400 transition cursor-pointer shadow-sm ml-1"
          >
            <Check className="h-4 w-4 stroke-[2.5]" />
          </button>
        </HudTooltip>
      </div>
    </div>
  );
}
