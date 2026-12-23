import { useState } from "react";
import { ChevronUp, Pencil, Trash2 } from "lucide-react";
import type { SavedLoopRegion } from "../types";
import { iconBtn, inputClass } from "../components/ui";
import { Popover } from "./Popover";

interface LoopsMenuProps {
  loops: SavedLoopRegion[];
  activeLoopId: string | null;
  fps: number;
  onSelect: (id: string) => void;
  onUpdate: (loop: SavedLoopRegion) => void;
  onDelete: (id: string) => void;
}

/** The list of saved loops: switch, rename, delete. */
export function LoopsMenu({ loops, activeLoopId, fps, onSelect, onUpdate, onDelete }: LoopsMenuProps) {
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  if (loops.length === 0) return null;

  const commit = () => {
    const loop = loops.find((l) => l.id === editing?.id);
    const name = editing?.name.trim();
    if (loop && name && name !== loop.name) onUpdate({ ...loop, name });
    setEditing(null);
  };

  return (
    <Popover
      className="w-72 max-w-[calc(100vw-32px)]"
      onClose={(cancelled) => (cancelled ? setEditing(null) : commit())}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className={`${iconBtn(false)} w-auto! gap-1 px-2 whitespace-nowrap ${open ? "text-[var(--text-primary)]!" : ""}`}
        >
          {loops.length} saved
          <ChevronUp className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      )}
    >
      {() => (
        <ul className="flex max-h-64 flex-col overflow-y-auto p-1 custom-scrollbar">
          {loops.map((loop) => {
            const first = Math.round(loop.startTime * fps);
            const last = Math.max(first, Math.round(loop.endTime * fps) - 1);
            const isActive = loop.id === activeLoopId;
            return (
              <li
                key={loop.id}
                className={`flex items-center gap-2 p-1.5 ${isActive ? "bg-[var(--accent-muted)]" : "hover:bg-[var(--surface-2)]"}`}
              >
                <span className="h-6 w-1 shrink-0" style={{ backgroundColor: loop.color || "#3b82f6" }} />
                {editing?.id === loop.id ? (
                  <input
                    autoFocus
                    aria-label="Loop name"
                    value={editing.name}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => setEditing({ id: loop.id, name: e.target.value })}
                    onBlur={commit}
                    onKeyDown={(e) => e.key === "Enter" && commit()}
                    className={inputClass}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelect(loop.id)}
                    title={isActive ? "Stop looping" : "Loop this part"}
                    className="flex min-w-0 flex-1 cursor-pointer flex-col text-left"
                  >
                    <span className="truncate text-xs text-[var(--text-primary)]">{loop.name}</span>
                    <span className="font-mono text-[11px] text-[var(--text-tertiary)]">
                      {first === last ? `Frame ${first}` : `${first}–${last} · ${last - first + 1} frames`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditing({ id: loop.id, name: loop.name })}
                  aria-label={`Rename ${loop.name}`}
                  title="Rename"
                  className={iconBtn(false, "sm")}
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(loop.id)}
                  aria-label={`Delete ${loop.name}`}
                  title="Delete"
                  className={`${iconBtn(false, "sm")} hover:text-[var(--accent-rose)]!`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Popover>
  );
}
