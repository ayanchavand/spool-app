import { motion } from "framer-motion";
import { Sparkles } from "lucide-react";

interface FeedToolbarProps {
  totalVisible: number;
  totalFiltered: number;
}

export function FeedToolbar({
  totalVisible,
  totalFiltered,
}: FeedToolbarProps) {
  return (
    <div className="flex flex-col gap-1 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-center sm:justify-between">
      {/* Title + count */}
      <div>
        <div className="flex items-center gap-2">
          <motion.div
            animate={{ rotate: [0, 8, -8, 0], scale: [1, 1.08, 0.95, 1] }}
            transition={{ duration: 3.5, repeat: Infinity, ease: "easeInOut" }}
          >
            <Sparkles className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
          </motion.div>
          <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            Media Wall
          </h2>
          <motion.span
            layout
            className="font-mono text-[0.65rem] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)]"
            aria-live="polite"
            aria-atomic="true"
          >
            {totalVisible} of {totalFiltered} {totalFiltered === 1 ? "item" : "items"}
          </motion.span>
        </div>
        <p className="mt-1 text-xs text-[var(--text-tertiary)] font-mono">
          Browse, filter, and discover all your visual references in one place
        </p>
      </div>
    </div>
  );
}
