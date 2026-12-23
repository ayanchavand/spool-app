import { Keyboard, X } from "lucide-react";
import { ANALYZER_SHORTCUTS, SHORTCUT_GROUP_ORDER } from "../shortcuts";
import { floatingClass, iconBtn, kbdClass, sectionLabel } from "./ui";

/** Cheat sheet generated from the shortcut registry, so it always matches the dispatcher. */
export function ShortcutModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Analyzer keyboard shortcuts"
    >
      <div
        className={`${floatingClass} w-full max-w-3xl max-h-[85vh] flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Keyboard shortcuts</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={iconBtn(false, "sm")}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-5 p-4 overflow-y-auto text-xs">
          {SHORTCUT_GROUP_ORDER.map((group) => (
            <section key={group} className="flex flex-col gap-1.5">
              <h3 className={sectionLabel}>{group}</h3>
              {ANALYZER_SHORTCUTS.filter((s) => s.group === group).map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 text-[var(--text-secondary)]">
                  <span>
                    {s.label}
                    {s.mode === "draw" && <span className="text-[var(--text-ghost)]"> · drawing</span>}
                  </span>
                  <kbd className={kbdClass}>{s.keys}</kbd>
                </div>
              ))}
            </section>
          ))}
          <section className="flex flex-col gap-1.5">
            <h3 className={sectionLabel}>Mouse</h3>
            <div className="flex items-center justify-between gap-3 text-[var(--text-secondary)]">
              <span>Zoom viewport</span>
              <kbd className={kbdClass}>Wheel</kbd>
            </div>
            <div className="flex items-center justify-between gap-3 text-[var(--text-secondary)]">
              <span>Pan viewport</span>
              <kbd className={kbdClass}>Space+Drag / MMB</kbd>
            </div>
            <div className="flex items-center justify-between gap-3 text-[var(--text-secondary)]">
              <span>Zoom timeline</span>
              <kbd className={kbdClass}>Ctrl+Wheel</kbd>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
