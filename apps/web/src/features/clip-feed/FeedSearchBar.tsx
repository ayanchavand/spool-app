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
    <div className="relative flex-1 max-w-md">
      <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40 pointer-events-none" aria-hidden="true" />
      <input
        ref={inputRef}
        id="feed-search"
        type="search"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder="Search title, path, or tags…"
        aria-label="Search media items"
        autoComplete="off"
        className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] pl-9 pr-8 py-2 font-mono text-[0.75rem] text-white placeholder-white/30 focus:border-amber-400/50 focus:outline-none focus:ring-1 focus:ring-amber-400/50 transition-all"
      />
      {searchQuery ? (
        <button
          onClick={() => setSearchQuery("")}
          aria-label="Clear search"
          className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white transition"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : (
        <kbd
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded border border-white/20 px-1.5 py-0.5 font-mono text-[0.58rem] text-white/40 pointer-events-none"
          aria-label="Press / to focus search"
        >
          /
        </kbd>
      )}
    </div>
  );
}
