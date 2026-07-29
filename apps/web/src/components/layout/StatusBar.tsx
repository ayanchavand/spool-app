import { Film, Clapperboard, RefreshCw } from "lucide-react";

export interface StatusBarProps {
  videoCount?: number;
  clipCount?: number;
  lastScan?: string;
}

export function StatusBar({ videoCount, clipCount, lastScan }: StatusBarProps) {
  return (
    <footer className="rv-statusbar hidden sm:flex">
      {videoCount !== undefined && (
        <span className="flex items-center gap-1 text-[var(--accent-amber-hover)]">
          <Film size={12} className="text-[var(--accent-amber)]" />
          <span>{videoCount} video{videoCount !== 1 ? "s" : ""}</span>
        </span>
      )}
      {clipCount !== undefined && (
        <>
          <span>·</span>
          <span className="flex items-center gap-1 text-[var(--accent-violet-hover)]">
            <Clapperboard size={12} className="text-[var(--accent-violet)]" />
            <span>{clipCount} clip{clipCount !== 1 ? "s" : ""}</span>
          </span>
        </>
      )}
      {lastScan && (
        <>
          <span>·</span>
          <span className="flex items-center gap-1 opacity-75">
            <RefreshCw size={11} />
            <span>Last scan {lastScan}</span>
          </span>
        </>
      )}
      <div style={{ flex: 1 }} />
      <span className="text-[var(--accent-amber)] font-bold tracking-wider opacity-90">LUMINA ENGINE</span>
    </footer>
  );
}
