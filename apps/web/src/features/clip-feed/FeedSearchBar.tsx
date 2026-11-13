import { useRef } from "react";
import { Search, X } from "lucide-react";

interface FeedSearchBarProps {
  searchQuery: string;
  setSearchQuery: (q: string) => void;
}

export function FeedSearchBar({ searchQuery, setSearchQuery }: FeedSearchBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Expose focus to parent via global '/' shortcut — handled in ClipFeed.tsx
  // We export the ref for parent to use
  return (
    <div className="relative flex-1 basis-56 min-w-0 max-w-xl">
      <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-tertiary)] pointer-events-none" aria-hidden="true" />
      <input
        ref={inputRef}
        id="feed-search"
        type="search"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder="Search title, path, or tags…"
        aria-label="Search media items"
        autoComplete="off"
        className="h-9 w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] pl-9 pr-8 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] transition-all"
      />
      {searchQuery ? (
        <button
          onClick={() => setSearchQuery("")}
          aria-label="Clear search"
          className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : (
        <kbd
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded border border-[var(--border-default)] px-1.5 py-0.5 font-mono text-[0.58rem] text-[var(--text-ghost)] pointer-events-none"
          aria-label="Press / to focus search"
        >
          /
        </kbd>
      )}
    </div>
  );
}
