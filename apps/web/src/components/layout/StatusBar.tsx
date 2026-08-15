import { Film, Clapperboard } from "lucide-react";

export interface StatusBarProps {
  videoCount?: number;
  clipCount?: number;
  lastScan?: string;
}

export function StatusBar({ videoCount, clipCount }: StatusBarProps) {
  return (
    <footer className="rv-statusbar hidden sm:flex" aria-label="Library status">
      {/* Stats */}
      <div className="rv-statusbar-item">
        <Film size={11} aria-hidden="true" />
        <span>
          {videoCount ?? 0} video{videoCount !== 1 ? "s" : ""}
        </span>
      </div>

      <div className="rv-statusbar-divider" aria-hidden="true" />

      <div className="rv-statusbar-item">
        <Clapperboard size={11} aria-hidden="true" />
        <span>
          {clipCount ?? 0} clip{clipCount !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Keyboard shortcut hint */}
      <div className="rv-statusbar-shortcut">
        <kbd
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: "10px",
            padding: "1px 5px",
            borderRadius: "var(--radius-xs)",
            background: "var(--surface-3)",
            border: "1px solid var(--border-default)",
            color: "var(--text-ghost)",
          }}
        >
          ⌘K
        </kbd>
        <span>Command palette</span>
      </div>
    </footer>
  );
}
