import { useEffect, useState } from "react";
import { Film, Clapperboard } from "lucide-react";
import { BlenderIcon } from "../ui/BlenderIcon";
import { fetchBlenderStatus } from "../../lib/api";
import { getModKey } from "../../lib/utils";

export interface StatusBarProps {
  videoCount?: number;
  clipCount?: number;
  lastScan?: string;
}

export function StatusBar({ videoCount, clipCount }: StatusBarProps) {
  const [blenderConnected, setBlenderConnected] = useState(false);
  const modKey = getModKey();

  useEffect(() => {
    let mounted = true;
    const checkStatus = async () => {
      try {
        const res = await fetchBlenderStatus();
        if (mounted) {
          setBlenderConnected(res.connected);
        }
      } catch {
        if (mounted) {
          setBlenderConnected(false);
        }
      }
    };

    checkStatus();
    const timer = setInterval(checkStatus, 10000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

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

      <div className="rv-statusbar-divider" aria-hidden="true" />

      {/* Blender Bridge Status */}
      <div
        className="rv-statusbar-item flex items-center gap-1.5"
        title={blenderConnected ? "Blender Addon Connected & Ready" : "Blender Bridge Active (Waiting for Addon)"}
      >
        <BlenderIcon size={11} className={blenderConnected ? "text-[var(--accent)]" : "text-[var(--text-ghost)]"} />
        <span className={blenderConnected ? "text-[var(--accent)] font-medium" : "text-[var(--text-ghost)]"}>
          Blender {blenderConnected ? "Connected" : "Idle"}
        </span>
        {blenderConnected && (
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse inline-block" />
        )}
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
          {modKey}K
        </kbd>
        <span>Command palette</span>
      </div>
    </footer>
  );
}

