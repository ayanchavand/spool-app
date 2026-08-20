import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  FileText,
  RotateCcw,
  Trash2,
  Lock,
  Unlock,
  ArrowUp,
  ArrowDown,
  Palette,
  Sparkles,
} from "lucide-react";
import type { CanvasNode } from "@reference-vault/shared";

export interface ContextMenuPosition {
  x: number; // Screen X
  y: number; // Screen Y
  canvasX: number; // World Canvas X
  canvasY: number; // World Canvas Y
}

export interface CanvasContextMenuProps {
  position: ContextMenuPosition | null;
  targetNode: CanvasNode | null;
  selectedCount?: number;
  onClose: () => void;
  onAddTextNode: (canvasX: number, canvasY: number) => void;
  onResetView: () => void;
  onClearBoard: () => void;
  onDeleteNode: (nodeId: string) => void;
  onToggleLockNode: (nodeId: string) => void;
  onBringToFront: (nodeId: string) => void;
  onSendToBack: (nodeId: string) => void;
  onChangeColor: (nodeId: string, color: string) => void;
  onGroupSelection?: () => void;
  onUngroupSelection?: () => void;
}

const COLOR_OPTIONS = [
  { name: "Amber Sticky", hex: "#fbbf24" },
  { name: "Emerald Note", hex: "#34d399" },
  { name: "Cyan Spark", hex: "#38bdf8" },
  { name: "Purple Insight", hex: "#c084fc" },
  { name: "Rose Detail", hex: "#f43f5e" },
  { name: "Slate Dark", hex: "#334155" },
];

export function CanvasContextMenu({
  position,
  targetNode,
  selectedCount = 0,
  onClose,
  onAddTextNode,
  onResetView,
  onClearBoard,
  onDeleteNode,
  onToggleLockNode,
  onBringToFront,
  onSendToBack,
  onChangeColor,
  onGroupSelection,
  onUngroupSelection,
}: CanvasContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  if (!position) return null;

  return createPortal(
    <div
      ref={menuRef}
      className="rv-canvas-context-menu"
      style={{
        position: "fixed",
        left: `${position.x}px`,
        top: `${position.y}px`,
        zIndex: 99999,
      }}
    >
      {targetNode ? (
        <>
          <div className="rv-context-menu-header">Node Actions</div>

          {targetNode.type === "text" && (
            <div className="rv-context-menu-section">
              <div className="rv-context-menu-sublabel">
                <Palette size={12} /> Color Style
              </div>
              <div className="rv-context-color-grid">
                {COLOR_OPTIONS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    className="rv-context-color-dot"
                    style={{ backgroundColor: c.hex }}
                    title={c.name}
                    onClick={() => {
                      onChangeColor(targetNode.id, c.hex);
                      onClose();
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            className="rv-context-menu-item"
            onClick={() => {
              onBringToFront(targetNode.id);
              onClose();
            }}
          >
            <ArrowUp size={14} /> Bring to Front
          </button>

          <button
            type="button"
            className="rv-context-menu-item"
            onClick={() => {
              onSendToBack(targetNode.id);
              onClose();
            }}
          >
            <ArrowDown size={14} /> Send to Back
          </button>

          <button
            type="button"
            className="rv-context-menu-item"
            onClick={() => {
              onToggleLockNode(targetNode.id);
              onClose();
            }}
          >
            {targetNode.locked ? <Unlock size={14} /> : <Lock size={14} />}
            {targetNode.locked ? "Unlock Position" : "Lock Position"}
          </button>

          {onGroupSelection && (
            <button
              type="button"
              className="rv-context-menu-item"
              onClick={() => {
                onGroupSelection();
                onClose();
              }}
            >
              <Sparkles size={14} /> Group Items (G)
            </button>
          )}

          {onUngroupSelection && targetNode.groupId && (
            <button
              type="button"
              className="rv-context-menu-item"
              onClick={() => {
                onUngroupSelection();
                onClose();
              }}
            >
              <RotateCcw size={14} /> Ungroup Items (Shift+G)
            </button>
          )}

          <div className="rv-context-menu-divider" />

          <button
            type="button"
            className="rv-context-menu-item rv-context-menu-danger"
            onClick={() => {
              onDeleteNode(targetNode.id);
              onClose();
            }}
          >
            <Trash2 size={14} />{" "}
            {selectedCount > 1 ? `Delete ${selectedCount} Items (Del)` : "Delete Item (Del)"}
          </button>
        </>
      ) : (
        <>
          <div className="rv-context-menu-header">Canvas Tools</div>

          <button
            type="button"
            className="rv-context-menu-item"
            onClick={() => {
              onAddTextNode(position.canvasX, position.canvasY);
              onClose();
            }}
          >
            <FileText size={14} /> Add Sticky Text Note
          </button>

          <button
            type="button"
            className="rv-context-menu-item"
            onClick={() => {
              onResetView();
              onClose();
            }}
          >
            <RotateCcw size={14} /> Reset View (100% Zoom)
          </button>

          <div className="rv-context-menu-divider" />

          <button
            type="button"
            className="rv-context-menu-item rv-context-menu-danger"
            onClick={() => {
              onClearBoard();
              onClose();
            }}
          >
            <Trash2 size={14} /> Clear Canvas
          </button>
        </>
      )}
    </div>,
    document.body
  );
}
