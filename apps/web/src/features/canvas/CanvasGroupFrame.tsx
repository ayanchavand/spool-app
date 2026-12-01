import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Folder } from "lucide-react";
import type { CanvasGroup, CanvasNode } from "@reference-vault/shared";

export const GROUP_COLORS = [
  { name: "Accent", value: "var(--accent)" },
  { name: "Amber", value: "#fbbf24" },
  { name: "Emerald", value: "#34d399" },
  { name: "Sky", value: "#38bdf8" },
  { name: "Rose", value: "#f43f5e" },
  { name: "Violet", value: "#a78bfa" },
];

export interface CanvasGroupFrameProps {
  group: CanvasGroup;
  members: CanvasNode[];
  zoom: number;
  isSelected: boolean;
  /** Pointer-down on the frame header: select the group and start dragging it. */
  onHeaderPointerDown: (e: React.PointerEvent) => void;
  onRename: (title: string) => void;
  onSetColor: (color: string) => void;
  onToggleCollapsed: () => void;
}

const FRAME_PAD_X = 16;
const FRAME_PAD_TOP = 32;
const FRAME_PAD_BOTTOM = 16;

/**
 * A labelled frame around grouped references. Drag the header to move the group,
 * double-click the title to rename, click the swatch to cycle its colour, and use
 * the chevron to collapse it to just its header.
 */
export function CanvasGroupFrame({
  group,
  members,
  zoom,
  isSelected,
  onHeaderPointerDown,
  onRename,
  onSetColor,
  onToggleCollapsed,
}: CanvasGroupFrameProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(group.title);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setDraft(group.title);
  }, [group.title, editing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  if (members.length === 0) return null;

  const minX = Math.min(...members.map((n) => n.x)) - FRAME_PAD_X;
  const minY = Math.min(...members.map((n) => n.y)) - FRAME_PAD_TOP;
  const maxX = Math.max(...members.map((n) => n.x + n.width)) + FRAME_PAD_X;
  const maxY = Math.max(...members.map((n) => n.y + n.height)) + FRAME_PAD_BOTTOM;

  const color = group.color || "var(--accent)";
  const collapsed = Boolean(group.collapsed);
  // Keep the header legible when zoomed far out.
  const headerScale = Math.min(3, Math.max(1, 1 / Math.max(zoom, 0.05)));

  const commit = () => {
    const title = draft.trim();
    if (title && title !== group.title) onRename(title);
    setEditing(false);
  };

  const cycleColor = () => {
    const idx = GROUP_COLORS.findIndex((c) => c.value === color);
    const next = GROUP_COLORS[(idx + 1) % GROUP_COLORS.length]!;
    onSetColor(next.value);
  };

  return (
    <div
      className={`rv-canvas-group-container ${collapsed ? "rv-group-collapsed" : ""} ${
        isSelected ? "rv-group-selected" : ""
      }`}
      style={
        {
          position: "absolute",
          left: minX,
          top: minY,
          width: maxX - minX,
          height: collapsed ? 0 : maxY - minY,
          zIndex: 0,
          "--group-color": color,
        } as React.CSSProperties
      }
    >
      <div
        className="rv-canvas-group-header"
        style={{ transform: `scale(${headerScale})`, transformOrigin: "bottom left" }}
        onPointerDown={(e) => {
          if (e.button !== 0 || editing) return;
          e.stopPropagation();
          onHeaderPointerDown(e);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setEditing(true);
        }}
        title="Drag to move group • Double-click to rename"
      >
        <button
          type="button"
          className="rv-group-icon-btn"
          aria-label={collapsed ? "Expand group" : "Collapse group"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand group" : "Collapse group"}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={onToggleCollapsed}
        >
          {collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
        </button>
        <Folder size={12} className="rv-group-icon" aria-hidden="true" />
        {editing ? (
          <input
            ref={inputRef}
            type="text"
            value={draft}
            aria-label="Group name"
            className="rv-group-title-input font-mono"
            onChange={(e) => setDraft(e.target.value)}
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setDraft(group.title);
                setEditing(false);
              }
            }}
          />
        ) : (
          <span className="rv-group-title font-mono">{group.title}</span>
        )}
        <span className="rv-group-count font-mono">
          {collapsed ? `${members.length} hidden` : `${members.length} items`}
        </span>
        <button
          type="button"
          className="rv-group-swatch-btn"
          aria-label="Change group color"
          title="Change color"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={cycleColor}
        >
          <span style={{ backgroundColor: color }} />
        </button>
      </div>
    </div>
  );
}
