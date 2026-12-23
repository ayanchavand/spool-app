import { useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Keyboard,
  Navigation,
  History,
  LayoutGrid,
  Sliders,
  MousePointer2,
  PenTool,
  Folder,
  ScanEye,
} from "lucide-react";
import { getShortcutSections, type ShortcutSectionData } from "./canvasCommands";
import { useEscapeLayer } from "./useEscapeLayer";

export interface CanvasShortcutModalProps {
  open: boolean;
  onClose: () => void;
}

const SECTION_ICONS: Record<
  ShortcutSectionData["section"],
  React.ComponentType<{ size?: number; className?: string }>
> = {
  view: Navigation,
  pointer: MousePointer2,
  history: History,
  insert: PenTool,
  layout: LayoutGrid,
  transform: Sliders,
  study: ScanEye,
  board: Folder,
};

export function CanvasShortcutModal({ open, onClose }: CanvasShortcutModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  // Generated from the command registry, so the sheet can't drift from real bindings.
  const sections = useMemo(() => getShortcutSections().filter((s) => s.items.length > 0), []);

  useEscapeLayer(open, onClose);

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
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] tracking-wide">Canvas Keyboard Shortcuts</h3>
                  <p className="text-[11px] text-[var(--text-tertiary)]">Every canvas action is also searchable from the command palette (Ctrl+K)</p>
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
              {sections.map((sec) => {
                const Icon = SECTION_ICONS[sec.section];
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
