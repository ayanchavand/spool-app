import { Film, Clapperboard, RefreshCw, Cpu } from "lucide-react";

export interface StatusBarProps {
  videoCount?: number;
  clipCount?: number;
  lastScan?: string;
}

export function StatusBar({ videoCount, clipCount, lastScan }: StatusBarProps) {
  return (
    <footer className="rv-statusbar hidden sm:flex items-center justify-between px-4 py-1.5 border-t border-[var(--border-subtle)] bg-[var(--surface-1)] backdrop-blur-md">
      <div className="flex items-center gap-3.5 text-xs font-mono">
        {videoCount !== undefined && (
          <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[var(--accent-amber-muted)] border border-[var(--accent-amber-border)] text-[var(--accent-amber)] font-medium">
            <Film size={12} className="text-[var(--accent-amber)]" />
            <span>{videoCount} video{videoCount !== 1 ? "s" : ""}</span>
          </span>
        )}

        {clipCount !== undefined && (
          <>
            <span className="w-px h-3 bg-[var(--border-default)] opacity-60" />
            <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[var(--accent-violet-muted)] border border-[var(--accent-violet-border)] text-[var(--accent-violet)] font-medium">
              <Clapperboard size={12} className="text-[var(--accent-violet)]" />
              <span>{clipCount} clip{clipCount !== 1 ? "s" : ""}</span>
            </span>
          </>
        )}

        {lastScan && (
          <>
            <span className="w-px h-3 bg-[var(--border-default)] opacity-60" />
            <span className="flex items-center gap-1.5 text-[var(--accent-cyan)] opacity-90">
              <RefreshCw size={11} className="animate-spin-slow" />
              <span>Scanned {lastScan}</span>
            </span>
          </>
        )}
      </div>

      {/* Lumina Engine Brand Badge */}
      <div className="flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-[var(--surface-2)] border border-[var(--border-default)]">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--accent-amber)] opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--accent-amber)]"></span>
        </span>
        <Cpu size={11} className="text-[var(--accent-amber)]" />
        <span className="font-mono text-[10px] font-bold tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-[var(--accent-amber)] to-[var(--accent-coral)] uppercase">
          Lumina Engine v2.0
        </span>
      </div>
    </footer>
  );
}

