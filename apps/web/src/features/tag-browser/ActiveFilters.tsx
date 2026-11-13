import { useEffect, useRef, useState } from "react";
import { Bookmark, ChevronDown, Save, X } from "lucide-react";
import { ActiveChip } from "./FacetPanel";
import { CLIP_TAGS, VIDEO_TAGS, type Facet } from "./matching";
import type { TagFilters } from "./useTagFilters";

/** Short prefix so "walk" as a video tag and "walk" as a clip tag can be told apart. */
function facetPrefix(facet: Facet | undefined, facetId: string) {
  if (facetId === VIDEO_TAGS) return "video: ";
  if (facetId === CLIP_TAGS) return "";
  return `${facet?.label ?? facetId.replace(/^field:/, "")}: `;
}

export function ActiveFilters({ facets, f }: { facets: Facet[]; f: TagFilters }) {
  if (!f.isActive && f.presets.length === 0) return null;
  const facetById = new Map(facets.map((facet) => [facet.id, facet]));

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {Object.entries(f.filters).flatMap(([facetId, values]) =>
        Object.entries(values).map(([value, state]) => (
          <ActiveChip
            key={`${facetId}:${value}`}
            state={state}
            label={
              <>
                <span className="opacity-60">{facetPrefix(facetById.get(facetId), facetId)}</span>
                {value}
              </>
            }
            onRemove={() => f.remove(facetId, value)}
          />
        ))
      )}
      <div className="ml-auto flex items-center gap-1.5">
        <PresetMenu f={f} />
        {f.isActive && (
          <button
            type="button"
            onClick={f.clear}
            className="rounded-lg px-2 py-1 text-xs font-semibold text-[var(--text-tertiary)] hover:text-[var(--accent-rose)] transition cursor-pointer select-none"
          >
            Clear all
          </button>
        )}
      </div>
    </div>
  );
}

function PresetMenu({ f }: { f: TagFilters }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    f.savePreset(trimmed);
    setName("");
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer select-none"
      >
        <Bookmark className="h-3 w-3" />
        Presets{f.presets.length > 0 && ` (${f.presets.length})`}
        <ChevronDown className="h-3 w-3" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-3)] p-1.5 shadow-[var(--shadow-xl)]">
          {f.presets.length === 0 && (
            <p className="px-2 py-1.5 text-xs italic text-[var(--text-tertiary)]">No saved presets yet.</p>
          )}
          {f.presets.map((preset) => (
            <div key={preset.id} className="group flex items-center rounded-lg hover:bg-[var(--surface-4)]">
              <button
                type="button"
                onClick={() => {
                  f.applyPreset(preset);
                  setOpen(false);
                }}
                className="flex-1 truncate px-2 py-1.5 text-left text-xs text-[var(--text-primary)] cursor-pointer"
              >
                {preset.name}
              </button>
              <button
                type="button"
                onClick={() => f.deletePreset(preset.id)}
                aria-label={`Delete preset ${preset.name}`}
                className="p-1.5 text-[var(--text-tertiary)] opacity-0 group-hover:opacity-100 hover:text-[var(--accent-rose)] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          {f.isActive && (
            <div className="mt-1 flex items-center gap-1 border-t border-[var(--border-subtle)] pt-1.5">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && save()}
                placeholder="Save current filters as…"
                className="min-w-0 flex-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] px-2 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-border)] focus:outline-none"
              />
              <button
                type="button"
                onClick={save}
                disabled={!name.trim()}
                aria-label="Save preset"
                className="rounded-lg p-1.5 text-[var(--accent)] hover:bg-[var(--accent-muted)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
