import React from "react";
import { Clock, Film, FolderOpen, Sparkles, ArrowRight } from "lucide-react";
import { useVaultNavigate } from "../../../lib/router";
import type { RecentImportItem } from "./ImportEntrySelector";

interface RecentImportsListProps {
  items: RecentImportItem[];
  onClearHistory: () => void;
}

function formatRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diffSecs = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSecs < 60) return "Just now";
  const diffMins = Math.floor(diffSecs / 60);
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export function RecentImportsList({ items, onClearHistory }: RecentImportsListProps) {
  const navigate = useVaultNavigate();

  if (items.length === 0) return null;

  return (
    <div className="p-4 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] shadow-xs space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs uppercase tracking-wider text-[var(--text-secondary)] font-bold flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-[var(--accent)]" /> Recent Imports
        </span>
        <button
          type="button"
          onClick={onClearHistory}
          className="text-[11px] text-[var(--text-tertiary)] hover:text-rose-400 transition cursor-pointer select-none"
        >
          Clear history
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between p-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] text-xs hover:border-[var(--border-hover)] transition"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="p-1.5 rounded-lg bg-[var(--surface-3)] text-[var(--accent)] shrink-0">
                {item.type === "video" ? (
                  <Film className="w-3.5 h-3.5" />
                ) : item.type === "pinterest" ? (
                  <Sparkles className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <FolderOpen className="w-3.5 h-3.5" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-[var(--text-primary)] truncate text-xs" title={item.title}>
                  {item.title}
                </p>
                <p className="text-[10px] font-mono text-[var(--text-tertiary)] truncate">
                  {formatRelativeTime(item.timestamp)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (item.type === "video") {
                  navigate({ view: "BROWSE_LIBRARY" });
                } else {
                  navigate({ view: "ORGANIZE_MEDIA" });
                }
              }}
              className="p-1 rounded-md text-[var(--accent)] hover:bg-[var(--surface-3)] transition cursor-pointer select-none ml-1 shrink-0"
              title="View in library"
              aria-label="View in library"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
