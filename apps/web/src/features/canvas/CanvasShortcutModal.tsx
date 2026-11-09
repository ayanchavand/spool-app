import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, Keyboard, Navigation, History, LayoutGrid, Sliders } from "lucide-react";

export interface CanvasShortcutModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  keys: string[];
  description: string;
}

interface ShortcutSection {
  title: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  items: ShortcutItem[];
}

const SHORTCUT_SECTIONS: ShortcutSection[] = [
  {
    title: "Navigation & View",
    icon: Navigation,
    items: [
      { keys: ["RMB", "Drag"], description: "Pan canvas camera" },
      { keys: ["Space", "LMB Drag"], description: "Pan canvas camera" },
      { keys: ["H"], description: "Toggle Hand / Pan tool (stylus friendly)" },
      { keys: ["2-Finger Drag"], description: "Pan and pinch-to-zoom canvas" },
      { keys: ["Wheel"], description: "Zoom centered at cursor" },
      { keys: ["F"], description: "Frame selected (or fit all)" },
      { keys: ["Shift", "F"], description: "Fit all nodes to screen" },
      { keys: ["Ctrl", "F"], description: "Toggle App Fullscreen mode" },
      { keys: ["Tab"], description: "Toggle Zen / Canvas mode" },
      { keys: ["M"], description: "Toggle Radar Mini-Map" },
      { keys: ["?"], description: "Open shortcut cheatsheet" },
    ],
  },
  {
    title: "History & Clipboard",
    icon: History,
    items: [
      { keys: ["Ctrl", "Z"], description: "Undo last canvas action" },
      { keys: ["Ctrl", "Y"], description: "Redo action (or Ctrl+Shift+Z)" },
      { keys: ["Ctrl", "V"], description: "Paste image / text from clipboard at cursor" },
      { keys: ["Ctrl", "D"], description: "Duplicate selection (+24px offset)" },
      { keys: ["Alt", "Drag"], description: "Clone & drag duplicate" },
      { keys: ["Del"], description: "Delete selected elements" },
    ],
  },
  {
    title: "Layout & Grouping",
    icon: LayoutGrid,
    items: [
      { keys: ["Ctrl", "P"], description: "Auto-Pack layout neatly" },
      { keys: ["S"], description: "Toggle magnetic alignment snapping" },
      { keys: ["G"], description: "Group selection into labeled frame" },
      { keys: ["Shift", "G"], description: "Ungroup selected elements" },
      { keys: ["Arrow Keys"], description: "Nudge selected 1px (Shift: 10px)" },
    ],
  },
  {
    title: "Transforms & Artist Checks",
    icon: Sliders,
    items: [
      { keys: ["E"], description: "Crop & Trim mode (drag handles/image)" },
      { keys: ["R"], description: "Rotate 90° clockwise" },
      { keys: ["[", "]"], description: "Rotate 15° step (Shift: 90°)" },
      { keys: ["H"], description: "Flip horizontal" },
      { keys: ["V"], description: "Flip vertical" },
      { keys: ["Alt", "G"], description: "Toggle grayscale value check" },
      { keys: ["Alt", "C"], description: "Toggle high contrast value check" },
      { keys: ["Alt", "I"], description: "Toggle invert color check" },
      { keys: ["I"], description: "Color Eyedropper (sample hex)" },
      { keys: ["Ctrl", "Alt", "P"], description: "Extract harmonic color palette card" },
    ],
  },
];

export function CanvasShortcutModal({ open, onClose }: CanvasShortcutModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && open) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="rv-dialog-backdrop"
          onClick={onClose}
          style={{ zIndex: 100000 }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          <motion.div
            ref={modalRef}
            className="rv-canvas-shortcuts-modal rounded-none"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.14 }}
          >
            {/* Header */}
            <div className="rv-shortcuts-header">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-none bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--accent-border)]">
                  <Keyboard size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] tracking-wide">PureRef Keyboard Shortcuts</h3>
                  <p className="text-[11px] text-[var(--text-tertiary)]">Essential controls and rapid shortcuts for reference workflows</p>
                </div>
              </div>
              <button
                type="button"
                className="rv-icon-btn rv-icon-btn-sm rounded-none"
                onClick={onClose}
                title="Close (Esc)"
              >
                <X size={16} />
              </button>
            </div>

            {/* Grid of Sections */}
            <div className="rv-shortcuts-grid">
              {SHORTCUT_SECTIONS.map((sec) => {
                const Icon = sec.icon;
                return (
                  <div key={sec.title} className="rv-shortcuts-section rounded-none">
                    <div className="rv-shortcuts-section-title">
                      <Icon size={14} className="text-[var(--accent)]" />
                      <span>{sec.title}</span>
                    </div>
                    <div className="rv-shortcuts-list">
                      {sec.items.map((item, idx) => (
                        <div key={idx} className="rv-shortcut-row">
                          <span className="rv-shortcut-desc">{item.description}</span>
                          <div className="rv-shortcut-keys">
                            {item.keys.map((k, kIdx) => (
                              <kbd key={kIdx} className="rv-shortcut-kbd rounded-none font-mono">
                                {k}
                              </kbd>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className="rv-shortcuts-footer">
              <span className="text-[11px] text-zinc-400 font-mono">
                Tip: Press <kbd className="rv-shortcut-kbd rounded-none text-[10px] py-0.5 px-1.5">?</kbd> at any time to display this cheatsheet.
              </span>
              <button
                type="button"
                className="rv-btn rv-btn-sm rv-btn-secondary text-xs rounded-none"
                onClick={onClose}
              >
                Got it
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
