import { useEffect, useRef } from "react";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { useEscapeLayer } from "./useEscapeLayer";

export interface CanvasFindBarProps {
  query: string;
  onQueryChange: (q: string) => void;
  matchCount: number;
  /** 0-based index of the match the camera is on, or -1. */
  currentIndex: number;
  onStep: (dir: 1 | -1) => void;
  onClose: () => void;
}

/** Ctrl+F: search the board by filename or tag; matches are highlighted and cycled. */
export function CanvasFindBar({ query, onQueryChange, matchCount, currentIndex, onStep, onClose }: CanvasFindBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);
  useEscapeLayer(true, onClose);

  return (
    <div className="rv-find-bar" role="search" onPointerDown={(e) => e.stopPropagation()}>
      <Search size={13} aria-hidden="true" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        placeholder="Find by filename or tag…"
        aria-label="Find on board"
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          } else if (e.key === "Enter") {
            e.preventDefault();
            onStep(e.shiftKey ? -1 : 1);
          }
        }}
      />
      <span className="rv-find-count font-mono">
        {query.trim() ? (matchCount ? `${currentIndex + 1 > 0 ? currentIndex + 1 : "–"}/${matchCount}` : "0") : ""}
      </span>
      <button type="button" aria-label="Previous match" title="Previous (Shift+Enter)" disabled={!matchCount} onClick={() => onStep(-1)}>
        <ChevronUp size={13} />
      </button>
      <button type="button" aria-label="Next match" title="Next (Enter)" disabled={!matchCount} onClick={() => onStep(1)}>
        <ChevronDown size={13} />
      </button>
      <button type="button" aria-label="Close find" title="Close (Esc)" onClick={onClose}>
        <X size={13} />
      </button>
    </div>
  );
}
