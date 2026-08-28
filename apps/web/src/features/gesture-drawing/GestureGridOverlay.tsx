import type { GridOverlayType } from "./types";

interface GestureGridOverlayProps {
  type: GridOverlayType;
  opacity?: number;
}

export function GestureGridOverlay({ type, opacity = 0.45 }: GestureGridOverlayProps) {
  if (type === "none") return null;

  return (
    <div
      className="rv-gesture-grid-overlay"
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        zIndex: 20,
        opacity,
      }}
    >
      {type === "thirds" && (
        <svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
          {/* Vertical lines */}
          <line x1="33.333%" y1="0%" x2="33.333%" y2="100%" stroke="var(--accent-cyan, #38bdf8)" strokeWidth="1.5" strokeDasharray="4 4" />
          <line x1="66.666%" y1="0%" x2="66.666%" y2="100%" stroke="var(--accent-cyan, #38bdf8)" strokeWidth="1.5" strokeDasharray="4 4" />
          {/* Horizontal lines */}
          <line x1="0%" y1="33.333%" x2="100%" y2="33.333%" stroke="var(--accent-cyan, #38bdf8)" strokeWidth="1.5" strokeDasharray="4 4" />
          <line x1="0%" y1="66.666%" x2="100%" y2="66.666%" stroke="var(--accent-cyan, #38bdf8)" strokeWidth="1.5" strokeDasharray="4 4" />
          {/* Power points / intersection dots */}
          <circle cx="33.333%" cy="33.333%" r="4" fill="var(--accent-cyan, #38bdf8)" />
          <circle cx="66.666%" cy="33.333%" r="4" fill="var(--accent-cyan, #38bdf8)" />
          <circle cx="33.333%" cy="66.666%" r="4" fill="var(--accent-cyan, #38bdf8)" />
          <circle cx="66.666%" cy="66.666%" r="4" fill="var(--accent-cyan, #38bdf8)" />
        </svg>
      )}

      {type === "golden" && (
        <svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
          {/* Corner-to-corner main diagonals */}
          <line x1="0%" y1="0%" x2="100%" y2="100%" stroke="var(--accent, #fbbf24)" strokeWidth="1.5" />
          <line x1="100%" y1="0%" x2="0%" y2="100%" stroke="var(--accent, #fbbf24)" strokeWidth="1.5" />
          {/* Reciprocal harmonic diagonals */}
          <line x1="0%" y1="100%" x2="100%" y2="0%" stroke="var(--accent, #fbbf24)" strokeWidth="1" strokeDasharray="3 3" />
          <line x1="0%" y1="50%" x2="100%" y2="50%" stroke="var(--accent, #fbbf24)" strokeWidth="1" strokeDasharray="2 2" />
          <line x1="50%" y1="0%" x2="50%" y2="100%" stroke="var(--accent, #fbbf24)" strokeWidth="1" strokeDasharray="2 2" />
        </svg>
      )}

      {type === "square" && (
        <svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="rv-gesture-square-grid" width="10%" height="10%" patternUnits="userSpaceOnUse">
              <path d="M 100 0 L 0 0 0 100" fill="none" stroke="rgba(255, 255, 255, 0.25)" strokeWidth="1" />
            </pattern>
          </defs>
          {/* 8x8 proportional grid */}
          {[12.5, 25, 37.5, 50, 62.5, 75, 87.5].map((pct) => (
            <g key={pct}>
              <line
                x1={`${pct}%`}
                y1="0%"
                x2={`${pct}%`}
                y2="100%"
                stroke={pct === 50 ? "var(--accent-cyan, #38bdf8)" : "rgba(255, 255, 255, 0.2)"}
                strokeWidth={pct === 50 ? "1.5" : "1"}
              />
              <line
                x1="0%"
                y1={`${pct}%`}
                x2="100%"
                y2={`${pct}%`}
                stroke={pct === 50 ? "var(--accent-cyan, #38bdf8)" : "rgba(255, 255, 255, 0.2)"}
                strokeWidth={pct === 50 ? "1.5" : "1"}
              />
            </g>
          ))}
          {/* Center Crosshair Dot */}
          <circle cx="50%" cy="50%" r="4" fill="var(--accent-cyan, #38bdf8)" />
        </svg>
      )}
    </div>
  );
}
