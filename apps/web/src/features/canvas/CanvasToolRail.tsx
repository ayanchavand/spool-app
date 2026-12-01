import { motion } from "framer-motion";
import { Crop, Hand, MousePointer2, Pipette, StickyNote } from "lucide-react";
import { withShortcut } from "./canvasCommands";

export type CanvasTool = "select" | "pan";

export interface CanvasToolRailProps {
  tool: CanvasTool;
  isEyedropperActive: boolean;
  isCropping: boolean;
  canCrop: boolean;
  hidden: boolean;
  onSelectTool: () => void;
  onPanTool: () => void;
  onAddNote: () => void;
  onToggleEyedropper: () => void;
  onToggleCrop: () => void;
}

/**
 * Vertical tool rail on the canvas' left edge. Modal tools (Select, Hand,
 * Eyedropper, Crop) show a pressed state; Note is a one-shot action.
 */
export function CanvasToolRail({
  tool,
  isEyedropperActive,
  isCropping,
  canCrop,
  hidden,
  onSelectTool,
  onPanTool,
  onAddNote,
  onToggleEyedropper,
  onToggleCrop,
}: CanvasToolRailProps) {
  const selectActive = tool === "select" && !isEyedropperActive && !isCropping;
  const panActive = tool === "pan" && !isEyedropperActive;

  return (
    <motion.div
      className="rv-tool-rail"
      role="toolbar"
      aria-orientation="vertical"
      aria-label="Canvas tools"
      initial={false}
      // y handled by motion (it owns `transform`), centering the rail vertically.
      animate={{ opacity: hidden ? 0 : 1, x: hidden ? -16 : 0, y: "-50%" }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      style={{ pointerEvents: hidden ? "none" : "auto" }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <RailButton
        label={withShortcut("Select", "selectTool")}
        active={selectActive}
        onClick={onSelectTool}
      >
        <MousePointer2 size={15} />
      </RailButton>
      <RailButton
        label={`${withShortcut("Hand / Pan", "togglePanTool")} • or hold Space`}
        active={panActive}
        onClick={onPanTool}
      >
        <Hand size={15} />
      </RailButton>

      <div className="rv-tool-rail-sep" />

      <RailButton label={withShortcut("Add Text Note", "addNote")} onClick={onAddNote}>
        <StickyNote size={15} />
      </RailButton>
      <RailButton
        label={withShortcut("Color Eyedropper", "toggleEyedropper")}
        active={isEyedropperActive}
        onClick={onToggleEyedropper}
      >
        <Pipette size={15} />
      </RailButton>
      <RailButton
        label={
          canCrop || isCropping
            ? withShortcut(isCropping ? "Finish Crop" : "Crop Media", "toggleCrop")
            : "Crop — select a single image or video"
        }
        active={isCropping}
        disabled={!canCrop && !isCropping}
        onClick={onToggleCrop}
      >
        <Crop size={15} />
      </RailButton>
    </motion.div>
  );
}

function RailButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={`rv-tool-btn ${active ? "rv-tool-btn-active" : ""}`}
      aria-label={label}
      aria-pressed={active ?? undefined}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
