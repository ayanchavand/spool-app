/**
 * Shared class recipes for the analyzer chrome. Everything resolves to design tokens
 * (surfaces, borders, text, accent) so the analyzer follows the active theme; the flat
 * design system uses square corners throughout.
 *
 * Text colours and sizes on buttons need `!`: styles.css has an unlayered
 * `button { font: inherit; color: inherit }`, which beats plain Tailwind utilities.
 */

export const panelClass = "bg-[var(--surface-1)] border border-[var(--border-subtle)]";

export const floatingClass =
  "bg-[var(--surface-1)] border border-[var(--border-default)] shadow-[var(--shadow-xl)]";

const iconBtnBase =
  "flex items-center justify-center border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]";

export const iconBtn = (active = false, size: "sm" | "md" = "md") =>
  `${iconBtnBase} ${size === "sm" ? "h-6 w-6" : "h-7 w-7"} ${
    active
      ? "bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-text)]!"
      : "bg-[var(--surface-2)] border-[var(--border-subtle)] text-[var(--text-secondary)]! enabled:hover:text-[var(--text-primary)]! hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)]"
  }`;

export const textBtn = (active = false) =>
  `${iconBtnBase} h-7 px-2.5 gap-1.5 text-xs! font-medium! ${
    active
      ? "bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-text)]!"
      : "bg-[var(--surface-2)] border-[var(--border-subtle)] text-[var(--text-secondary)]! enabled:hover:text-[var(--text-primary)]! hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)]"
  }`;

export const chipClass = (active = false) =>
  `inline-flex items-center gap-1 px-2 h-6 text-[11px] border transition-colors cursor-pointer ${
    active
      ? "bg-[var(--accent-muted)] border-[var(--accent-border)] text-[var(--text-primary)]"
      : "bg-[var(--surface-2)] border-[var(--border-subtle)] text-[var(--text-secondary)]! hover:text-[var(--text-primary)]! hover:border-[var(--border-hover)]"
  }`;

export const sectionLabel =
  "text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]";

export const inputClass =
  "w-full bg-[var(--surface-0)] border border-[var(--border-default)] px-2 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[var(--accent)]";

export const selectClass =
  "h-7 bg-[var(--surface-0)] border border-[var(--border-default)] px-1.5 text-[11px] font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer";

export const kbdClass =
  "px-1.5 py-0.5 bg-[var(--surface-3)] border border-[var(--border-subtle)] font-mono text-[10px] text-[var(--text-primary)] whitespace-nowrap";

export const dividerClass = "w-px h-4 bg-[var(--border-default)] mx-0.5 shrink-0";
