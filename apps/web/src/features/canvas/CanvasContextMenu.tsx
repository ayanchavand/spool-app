import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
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
  Crop,
  RotateCw,
  LayoutGrid,
  Pipette,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Maximize2,
} from "lucide-react";
import type { CanvasNode } from "@reference-vault/shared";
import { BlenderIcon } from "../../components/ui/BlenderIcon";
import type { AlignmentType, DistributionType, NormalizeDimensionType } from "./canvasLayout";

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
  onStartCrop?: (nodeId: string) => void;
  onRotateClockwise?: (nodeId: string) => void;
  onRotateCounterClockwise?: (nodeId: string) => void;
  onAutoPack?: () => void;
  onAlign?: (alignment: AlignmentType) => void;
  onDistribute?: (direction: DistributionType) => void;
  onNormalize?: (mode: NormalizeDimensionType) => void;
  onExtractPalette?: (node: CanvasNode) => void;
  onToggleEyedropper?: () => void;
}

const COLOR_OPTIONS = [
  { name: "Amber Sticky", hex: "#fbbf24" },
  { name: "Emerald Note", hex: "#34d399" },
  { name: "Cyan Spark", hex: "#38bdf8" },
  { name: "Slate Teal", hex: "#7fb0bf" },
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
  onStartCrop,
  onRotateClockwise,
  onRotateCounterClockwise,
  onAutoPack,
  onAlign,
  onDistribute,
  onNormalize,
  onExtractPalette,
  onToggleEyedropper,
}: CanvasContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handlePointerDownOutside(e: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    }
    window.addEventListener("pointerdown", handlePointerDownOutside);
    return () => window.removeEventListener("pointerdown", handlePointerDownOutside);
  }, [onClose]);

  const isMediaNode = position && targetNode && (targetNode.type === "image" || targetNode.type === "video");
  const hasAdjustments =
    position && targetNode &&
    (targetNode.flipH ||
      targetNode.flipV ||
      targetNode.grayscale ||
      targetNode.invert ||
      (targetNode.rotation && targetNode.rotation !== 0) ||
      targetNode.crop ||
      (targetNode.contrast && targetNode.contrast !== 100));

  return createPortal(
    <AnimatePresence>
      {position && (
        <motion.div
          ref={menuRef}
          className="rv-canvas-context-menu rounded-none"
          style={{
            position: "fixed",
            left: `${Math.max(10, Math.min(position.x, window.innerWidth - 260))}px`,
            top: `${Math.max(10, Math.min(position.y, window.innerHeight - 520))}px`,
            zIndex: 99999,
          }}
          initial={{ opacity: 0, scale: 0.96, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: -4 }}
          transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {targetNode ? (
            <>
              <div className="rv-context-menu-header">
                <span className="rv-context-menu-title">
                  {selectedCount > 1
                    ? `${selectedCount} Items Selected`
                    : targetNode.type === "text"
                    ? "Note Element"
                    : targetNode.type === "video"
                    ? "Video Media"
                    : "Image Media"}
                </span>
              </div>

              {/* Extract Palette & Send to Blender workspace */}
              {isMediaNode && onExtractPalette && (
                <button
                  type="button"
                  className="rv-context-menu-item rounded-none"
                  onClick={() => {
                    onExtractPalette(targetNode);
                    onClose();
                  }}
                >
                  <Palette size={14} className="text-[var(--accent)]" /> Extract Palette (Ctrl+Alt+P)
                </button>
              )}

              {onSendToBlender && isMediaNode && (
                <button
                  type="button"
                  className="rv-context-menu-item rounded-none"
                  onClick={() => {
                    onSendToBlender(targetNode);
                    onClose();
                  }}
                >
                  <BlenderIcon size={14} /> Send to Blender
                </button>
              )}

              {/* Layout & Alignment Tools */}
              {selectedCount >= 2 && (
                <div className="rv-context-menu-section rounded-none">
                  <div className="rv-context-menu-sublabel">
                    <LayoutGrid size={12} /> Align & Layout
                  </div>

                  {onAutoPack && (
                    <button
                      type="button"
                      className="rv-context-menu-item rounded-none"
                      onClick={() => {
                        onAutoPack();
                        onClose();
                      }}
                    >
                      <LayoutGrid size={14} className="text-[var(--accent)]" /> Auto-Pack Selected (Ctrl+P)
                    </button>
                  )}

                  <div className="rv-context-menu-btn-row">
                    <button
                      type="button"
                      className="rv-context-mini-btn rounded-none"
                      title="Align Left"
                      onClick={() => {
                        onAlign?.("left");
                        onClose();
                      }}
                    >
                      <AlignLeft size={13} />
                    </button>
                    <button
                      type="button"
                      className="rv-context-mini-btn rounded-none"
                      title="Align Center X"
                      onClick={() => {
                        onAlign?.("centerX");
                        onClose();
                      }}
                    >
                      <AlignCenter size={13} />
                    </button>
                    <button
                      type="button"
                      className="rv-context-mini-btn rounded-none"
                      title="Align Right"
                      onClick={() => {
                        onAlign?.("right");
                        onClose();
                      }}
                    >
                      <AlignRight size={13} />
                    </button>
                    <button
                      type="button"
                      className="rv-context-mini-btn rounded-none"
                      title="Align Top"
                      onClick={() => {
                        onAlign?.("top");
                        onClose();
                      }}
                    >
                      <span className="text-[11px] font-bold">Top</span>
                    </button>
                    <button
                      type="button"
                      className="rv-context-mini-btn rounded-none"
                      title="Align Center Y"
                      onClick={() => {
                        onAlign?.("centerY");
                        onClose();
                      }}
                    >
                      <span className="text-[11px] font-bold">Mid</span>
                    </button>
                    <button
                      type="button"
                      className="rv-context-mini-btn rounded-none"
                      title="Align Bottom"
                      onClick={() => {
                        onAlign?.("bottom");
                        onClose();
                      }}
                    >
                      <span className="text-[11px] font-bold">Btm</span>
                    </button>
                  </div>

                  <div className="rv-context-menu-btn-row" style={{ marginTop: 4 }}>
                    <button
                      type="button"
                      className="rv-context-mini-btn flex-1 rounded-none"
                      title="Distribute Horizontally (Shift+H)"
                      onClick={() => {
                        onDistribute?.("horizontal");
                        onClose();
                      }}
                    >
                      <AlignJustify size={12} className="rotate-90" /> Distribute H
                    </button>
                    <button
                      type="button"
                      className="rv-context-mini-btn flex-1 rounded-none"
                      title="Distribute Vertically (Shift+V)"
                      onClick={() => {
                        onDistribute?.("vertical");
                        onClose();
                      }}
                    >
                      <AlignJustify size={12} /> Distribute V
                    </button>
                  </div>

                  <div className="rv-context-menu-btn-row" style={{ marginTop: 4 }}>
                    <button
                      type="button"
                      className="rv-context-mini-btn flex-1 rounded-none"
                      title="Match Width"
                      onClick={() => {
                        onNormalize?.("matchWidth");
                        onClose();
                      }}
                    >
                      <Maximize2 size={12} /> Match Width
                    </button>
                    <button
                      type="button"
                      className="rv-context-mini-btn flex-1 rounded-none"
                      title="Match Height"
                      onClick={() => {
                        onNormalize?.("matchHeight");
                        onClose();
                      }}
                    >
                      <Maximize2 size={12} /> Match Height
                    </button>
                  </div>
                </div>
              )}

              {/* Transform & Crop Tools */}
              {isMediaNode && (
                <div className="rv-context-menu-section rounded-none">
                  <div className="rv-context-menu-sublabel">
                    <Sliders size={12} /> Transform & Crop
                  </div>

                  <button
                    type="button"
                    className={`rv-context-menu-item rounded-none ${targetNode.crop ? "rv-context-item-active" : ""}`}
                    onClick={() => {
                      onStartCrop?.(targetNode.id);
                      onClose();
                    }}
                  >
                    <Crop size={14} /> Crop Media (E)
                  </button>

                  <button
                    type="button"
                    className="rv-context-menu-item rounded-none"
                    onClick={() => {
                      onRotateClockwise?.(targetNode.id);
                      onClose();
                    }}
                  >
                    <RotateCw size={14} /> Rotate 90° Clockwise
                  </button>

                  <button
                    type="button"
                    className="rv-context-menu-item rounded-none"
                    onClick={() => {
                      onRotateCounterClockwise?.(targetNode.id);
                      onClose();
                    }}
                  >
                    <RotateCcw size={14} /> Rotate 90° Counter-CW
                  </button>
                </div>
              )}

              {/* Artist Inspection & Checks */}
              {isMediaNode && (
                <div className="rv-context-menu-section rounded-none">
                  <div className="rv-context-menu-sublabel">
                    <Sliders size={12} /> Artist Checks
                  </div>

                  <button
                    type="button"
                    className={`rv-context-menu-item rounded-none ${targetNode.flipH ? "rv-context-item-active" : ""}`}
                    onClick={() => {
                      onFlipHorizontal?.(targetNode.id);
                      onClose();
                    }}
                  >
                    <FlipHorizontal size={14} /> Flip Horizontal (H)
                  </button>

                  <button
                    type="button"
                    className={`rv-context-menu-item rounded-none ${targetNode.flipV ? "rv-context-item-active" : ""}`}
                    onClick={() => {
                      onFlipVertical?.(targetNode.id);
                      onClose();
                    }}
                  >
                    <FlipVertical size={14} /> Flip Vertical (V)
                  </button>

                  <button
                    type="button"
                    className={`rv-context-menu-item rounded-none ${targetNode.grayscale ? "rv-context-item-active" : ""}`}
                    onClick={() => {
                      onToggleGrayscale?.(targetNode.id);
                      onClose();
                    }}
                  >
                    <Contrast size={14} /> Toggle Grayscale (Alt+G)
                  </button>

                  <button
                    type="button"
                    className={`rv-context-menu-item rounded-none ${(targetNode.contrast || 100) > 120 ? "rv-context-item-active" : ""}`}
                    onClick={() => {
                      onToggleHighContrast?.(targetNode.id);
                      onClose();
                    }}
                  >
                    <SunMedium size={14} /> High Contrast Check (Alt+C)
                  </button>

                  <button
                    type="button"
                    className={`rv-context-menu-item rounded-none ${targetNode.invert ? "rv-context-item-active" : ""}`}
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
                      className="rv-context-menu-item rounded-none"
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
                <div className="rv-context-menu-section rounded-none">
                  <div className="rv-context-menu-sublabel">
                    <Palette size={12} /> Color Style
                  </div>
                  <div className="rv-context-color-grid">
                    {COLOR_OPTIONS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        className="rv-context-color-dot rounded-none"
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
                className="rv-context-menu-item rounded-none"
                onClick={() => {
                  onBringToFront(targetNode.id);
                  onClose();
                }}
              >
                <ArrowUp size={14} /> Bring to Front
              </button>

              <button
                type="button"
                className="rv-context-menu-item rounded-none"
                onClick={() => {
                  onSendToBack(targetNode.id);
                  onClose();
                }}
              >
                <ArrowDown size={14} /> Send to Back
              </button>

              <button
                type="button"
                className="rv-context-menu-item rounded-none"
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
                  className="rv-context-menu-item rounded-none"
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
                  className="rv-context-menu-item rounded-none"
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
                className="rv-context-menu-item rv-context-menu-danger rounded-none"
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
                className="rv-context-menu-item rounded-none"
                onClick={() => {
                  onAddTextNode(position.canvasX, position.canvasY);
                  onClose();
                }}
              >
                <FileText size={14} /> Add Sticky Text Note
              </button>

              {onAutoPack && (
                <button
                  type="button"
                  className="rv-context-menu-item rounded-none"
                  onClick={() => {
                    onAutoPack();
                    onClose();
                  }}
                >
                  <LayoutGrid size={14} className="text-[var(--accent)]" /> Auto-Pack All Items (Ctrl+P)
                </button>
              )}

              {onToggleEyedropper && (
                <button
                  type="button"
                  className="rv-context-menu-item rounded-none"
                  onClick={() => {
                    onToggleEyedropper();
                    onClose();
                  }}
                >
                  <Pipette size={14} className="text-[var(--accent)]" /> Color Eyedropper (I)
                </button>
              )}

              <button
                type="button"
                className="rv-context-menu-item rounded-none"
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
                className="rv-context-menu-item rv-context-menu-danger rounded-none"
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
                  className="rv-context-menu-item rv-context-menu-danger rounded-none"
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
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
