import { Eye, MousePointerClick, Pin, PinOff, SunDim } from "lucide-react";
import { withShortcut } from "./canvasCommands";
import { CanvasDropdown, MenuLabel } from "./CanvasMenu";

export interface CanvasWindowControlsProps {
  /** Tauri desktop shell: pin, opacity and click-through are only shown there. */
  isDesktop: boolean;
  isPinned: boolean;
  onTogglePin: () => void;
  /** 0.3 – 1. */
  windowOpacity: number;
  onChangeWindowOpacity: (opacity: number) => void;
  isClickThrough: boolean;
  onToggleClickThrough: () => void;
  viewOnly: boolean;
  onToggleViewOnly: () => void;
}

/**
 * "Working alongside" controls for the header pill: pin on top, window opacity,
 * click-through (desktop only) and the board-level view-only lock (everywhere).
 */
export function CanvasWindowControls({
  isDesktop,
  isPinned,
  onTogglePin,
  windowOpacity,
  onChangeWindowOpacity,
  isClickThrough,
  onToggleClickThrough,
  viewOnly,
  onToggleViewOnly,
}: CanvasWindowControlsProps) {
  const pct = Math.round(windowOpacity * 100);
  return (
    <div className="rv-bar-segment" role="group" aria-label="Working alongside">
      {isDesktop && (
        <>
          <button
            type="button"
            className={`rv-bar-btn rv-bar-btn-icon ${isPinned ? "rv-bar-btn-open" : ""}`}
            onClick={onTogglePin}
            aria-pressed={isPinned}
            aria-label={isPinned ? "Unpin window" : "Pin window on top"}
            title={withShortcut(isPinned ? "Pinned on top — click to unpin" : "Pin window on top", "pinOnTop")}
          >
            {isPinned ? <Pin size={13} /> : <PinOff size={13} />}
          </button>
          <CanvasDropdown
            label="Window opacity"
            align="end"
            width={208}
            trigger={({ open, triggerProps }) => (
              <button
                type="button"
                {...triggerProps}
                className={`rv-bar-btn ${open || pct < 100 ? "rv-bar-btn-open" : ""}`}
                title="Window opacity"
              >
                <SunDim size={13} />
                <span className="font-mono">{pct}%</span>
              </button>
            )}
          >
            {() => (
              <>
                <MenuLabel aside={<span className="font-mono">{pct}%</span>}>Window opacity</MenuLabel>
                <div className="rv-window-opacity-row">
                  <input
                    type="range"
                    min={30}
                    max={100}
                    step={5}
                    value={pct}
                    aria-label="Window opacity"
                    onChange={(e) => onChangeWindowOpacity(Number(e.target.value) / 100)}
                  />
                </div>
              </>
            )}
          </CanvasDropdown>
          <button
            type="button"
            className={`rv-bar-btn rv-bar-btn-icon ${isClickThrough ? "rv-bar-btn-open" : ""}`}
            onClick={onToggleClickThrough}
            aria-pressed={isClickThrough}
            aria-label="Click-through"
            title={withShortcut("Click-through (mouse passes through the window)", "toggleClickThrough")}
          >
            <MousePointerClick size={13} />
          </button>
        </>
      )}
      <button
        type="button"
        className={`rv-bar-btn rv-bar-btn-icon ${viewOnly ? "rv-bar-btn-open" : ""}`}
        onClick={onToggleViewOnly}
        aria-pressed={viewOnly}
        aria-label="View-only lock"
        title={withShortcut(
          viewOnly ? "View-only lock is on — edits are blocked" : "View-only lock (block edits)",
          "toggleViewOnly"
        )}
      >
        <Eye size={13} />
      </button>
    </div>
  );
}

/** Persistent reminder shown while click-through is on (the window ignores the mouse). */
export function CanvasClickThroughHint({ shortcut }: { shortcut: string }) {
  return (
    <div className="rv-clickthrough-hint font-mono" role="status">
      <MousePointerClick size={13} aria-hidden="true" />
      <span>
        Click-through is ON — press <kbd>{shortcut}</kbd> to turn it off
      </span>
    </div>
  );
}
