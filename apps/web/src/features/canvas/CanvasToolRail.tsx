import { motion } from "framer-motion";
import { Crop, Hand, ListChecks, MousePointer2, MoveUpRight, Pipette, StickyNote } from "lucide-react";
import { withShortcut } from "./canvasCommands";

export type CanvasTool = "select" | "pan" | "connect";

export interface CanvasToolRailProps {
  tool: CanvasTool;
  isEyedropperActive: boolean;
  isCropping: boolean;
  canCrop: boolean;
  hidden: boolean;
  /** View-only lock: editing tools are disabled. */
  viewOnly?: boolean;
  onSelectTool: () => void;
  onPanTool: () => void;
  onAddNote: () => void;
  onAddChecklist: () => void;
  onToggleArrowTool: () => void;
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
  viewOnly = false,
  onSelectTool,
  onPanTool,
  onAddNote,
  onAddChecklist,
  onToggleArrowTool,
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

      <RailButton
        label={withShortcut("Add Text Note", "addNote")}
        disabled={viewOnly}
        onClick={onAddNote}
      >
        <StickyNote size={15} />
      </RailButton>
      <RailButton
        label={withShortcut("Add Checklist", "addChecklist")}
        disabled={viewOnly}
        onClick={onAddChecklist}
      >
        <ListChecks size={15} />
      </RailButton>
      <RailButton
        label={withShortcut("Arrow — drag between items to connect", "toggleArrowTool")}
        active={tool === "connect" && !isEyedropperActive}
        disabled={viewOnly}
        onClick={onToggleArrowTool}
      >
        <MoveUpRight size={15} />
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
        disabled={viewOnly || (!canCrop && !isCropping)}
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
