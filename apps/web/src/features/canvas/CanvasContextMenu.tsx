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
  FlipHorizontal,
  FlipVertical,
  Contrast,
  SunMedium,
  Eclipse,
  Sliders,
} from "lucide-react";
import type { CanvasNode } from "@reference-vault/shared";
import { BlenderIcon } from "../../components/ui/BlenderIcon";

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
  onDeleteBoard?: () => void;
  onDeleteNode: (nodeId: string) => void;
  onToggleLockNode: (nodeId: string) => void;
  onBringToFront: (nodeId: string) => void;
  onSendToBack: (nodeId: string) => void;
  onChangeColor: (nodeId: string, color: string) => void;
  onSendToBlender?: (node: CanvasNode) => void;
  onGroupSelection?: () => void;
  onUngroupSelection?: () => void;
  onFlipHorizontal?: (nodeId: string) => void;
  onFlipVertical?: (nodeId: string) => void;
  onToggleGrayscale?: (nodeId: string) => void;
  onToggleHighContrast?: (nodeId: string) => void;
  onToggleInvert?: (nodeId: string) => void;
  onResetAdjustments?: (nodeId: string) => void;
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
  onDeleteBoard,
  onDeleteNode,
  onToggleLockNode,
  onBringToFront,
  onSendToBack,
  onChangeColor,
  onSendToBlender,
  onGroupSelection,
  onUngroupSelection,
  onFlipHorizontal,
  onFlipVertical,
  onToggleGrayscale,
  onToggleHighContrast,
  onToggleInvert,
  onResetAdjustments,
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

  const isMediaNode = targetNode?.type === "image" || targetNode?.type === "video";
  const hasAdjustments =
    Boolean(targetNode?.flipH) ||
    Boolean(targetNode?.flipV) ||
    Boolean(targetNode?.grayscale) ||
    Boolean(targetNode?.invert) ||
    (targetNode?.contrast !== undefined && targetNode.contrast !== 100) ||
    (targetNode?.opacity !== undefined && targetNode.opacity < 1);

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

          {/* Send to Blender */}
          {isMediaNode && onSendToBlender && (
            <button
              type="button"
              className="rv-context-menu-item text-amber-400 hover:text-amber-300"
              onClick={() => {
                onSendToBlender(targetNode);
                onClose();
              }}
            >
              <BlenderIcon size={14} /> Send to Blender
            </button>
          )}

          {/* Artist Inspection & Checks */}
          {isMediaNode && (
            <div className="rv-context-menu-section">
              <div className="rv-context-menu-sublabel">
                <Sliders size={12} /> Artist Checks
              </div>

              <button
                type="button"
                className={`rv-context-menu-item ${targetNode.flipH ? "rv-context-item-active" : ""}`}
                onClick={() => {
                  onFlipHorizontal?.(targetNode.id);
                  onClose();
                }}
              >
                <FlipHorizontal size={14} /> Flip Horizontal (H)
              </button>

              <button
                type="button"
                className={`rv-context-menu-item ${targetNode.flipV ? "rv-context-item-active" : ""}`}
                onClick={() => {
                  onFlipVertical?.(targetNode.id);
                  onClose();
                }}
              >
                <FlipVertical size={14} /> Flip Vertical (V)
              </button>

              <button
                type="button"
                className={`rv-context-menu-item ${targetNode.grayscale ? "rv-context-item-active" : ""}`}
                onClick={() => {
                  onToggleGrayscale?.(targetNode.id);
                  onClose();
                }}
              >
                <Contrast size={14} /> Toggle Grayscale (Alt+G)
              </button>

              <button
                type="button"
                className={`rv-context-menu-item ${(targetNode.contrast || 100) > 120 ? "rv-context-item-active" : ""}`}
                onClick={() => {
                  onToggleHighContrast?.(targetNode.id);
                  onClose();
                }}
              >
                <SunMedium size={14} /> High Contrast Check (Alt+C)
              </button>

              <button
                type="button"
                className={`rv-context-menu-item ${targetNode.invert ? "rv-context-item-active" : ""}`}
                onClick={() => {
                  onToggleInvert?.(targetNode.id);
                  onClose();
                }}
              >
                <Eclipse size={14} /> Invert Colors (Alt+I)
              </button>

              {hasAdjustments && (
                <button
                  type="button"
                  className="rv-context-menu-item"
                  onClick={() => {
                    onResetAdjustments?.(targetNode.id);
                    onClose();
                  }}
                >
                  <RotateCcw size={14} /> Reset Adjustments
                </button>
              )}
            </div>
          )}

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

          {onDeleteBoard && (
            <button
              type="button"
              className="rv-context-menu-item rv-context-menu-danger"
              onClick={() => {
                onDeleteBoard();
                onClose();
              }}
            >
              <Trash2 size={14} /> Delete Moodboard
            </button>
          )}
        </>
      )}
    </div>,
    document.body
  );
}
