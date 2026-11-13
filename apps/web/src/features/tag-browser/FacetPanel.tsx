import type { ReactNode } from "react";
import { ChevronDown, ChevronRight, X } from "lucide-react";
import type { FilterState } from "./matching";

const CHIP_BASE = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition cursor-pointer select-none";

export const CHIP_STYLES = {
  in: "border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)] font-semibold",
  out: "border-[var(--accent-rose-border)] bg-[var(--accent-rose-muted)] text-[var(--accent-rose)] font-semibold line-through",
  neutral:
    "border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]",
  dim: "border-dashed border-[var(--border-subtle)] text-[var(--text-ghost)] opacity-50 hover:opacity-80",
};

export function FilterChip({
  label,
  state,
  count,
  dim,
  onClick,
}: {
  label: ReactNode;
  state?: FilterState;
  count?: number;
  dim?: boolean;
  onClick(exclude: boolean): void;
}) {
  const style = state ? CHIP_STYLES[state] : dim ? CHIP_STYLES.dim : CHIP_STYLES.neutral;
  return (
    <button
      type="button"
      className={`${CHIP_BASE} ${style}`}
      onClick={(e) => onClick(e.altKey)}
      onContextMenu={(e) => {
        e.preventDefault();
        onClick(true);
      }}
      title="Click: include → exclude → off · Alt+click or right-click: exclude"
    >
      <span>{label}</span>
      {count !== undefined && <span className="font-mono text-[10px] opacity-60">{count}</span>}
    </button>
  );
}

/** Removable chip for the active-filter bar. */
export function ActiveChip({ label, state, onRemove }: { label: ReactNode; state: FilterState; onRemove(): void }) {
  return (
    <span className={`${CHIP_BASE} ${CHIP_STYLES[state]} cursor-default pr-1`}>
      <span>
        {state === "in" ? "+" : "−"}
        {label}
      </span>
      <button
        type="button"
        onClick={onRemove}
        className="rounded-full p-0.5 hover:bg-[var(--surface-4)] cursor-pointer"
        aria-label="Remove filter"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

export function FacetPanel({
  label,
  values,
  counts,
  selection,
  collapsed,
  filterActive,
  onToggleCollapsed,
  onChipClick,
}: {
  label: string;
  /** Already filtered by the search query and sorted. */
  values: string[];
  counts: Record<string, number>;
  selection: Record<string, FilterState> | undefined;
  collapsed: boolean;
  filterActive: boolean;
  onToggleCollapsed(): void;
  onChipClick(value: string, exclude: boolean): void;
}) {
  const selected = selection ? Object.keys(selection).length : 0;
  return (
    <div className="border-b border-[var(--border-subtle)] last:border-b-0">
      <button
        type="button"
        onClick={onToggleCollapsed}
        aria-expanded={!collapsed}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-[var(--surface-3)] transition cursor-pointer select-none"
      >
        {collapsed ? (
          <ChevronRight className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
        )}
        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">{label}</span>
        <span className="font-mono text-[10px] text-[var(--text-tertiary)]">{values.length}</span>
        {selected > 0 && (
          <span className="ml-auto rounded-full bg-[var(--accent-muted)] px-1.5 font-mono text-[10px] font-bold text-[var(--accent)]">
            {selected}
          </span>
        )}
      </button>
      {!collapsed && (
        <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto px-3 pb-3">
          {values.length === 0 ? (
            <span className="text-xs italic text-[var(--text-tertiary)]">No values</span>
          ) : (
            values.map((value) => {
              const state = selection?.[value];
              const count = counts[value] ?? 0;
              return (
                <FilterChip
                  key={value}
                  label={value}
                  state={state}
                  count={count}
                  dim={filterActive && !state && count === 0}
                  onClick={(exclude) => onChipClick(value, exclude)}
                />
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
