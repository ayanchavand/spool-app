import React, { useRef, useState, useCallback, useEffect } from "react";
import type { CompositionGuidesConfig } from "./types";

interface VideoAnalysisGuidesOverlayProps {
  config: CompositionGuidesConfig;
  onUpdateHorizonY?: (newY: number) => void;
  className?: string;
}

export function VideoAnalysisGuidesOverlay({
  config,
  onUpdateHorizonY,
  className = "",
}: VideoAnalysisGuidesOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isDraggingHorizon, setIsDraggingHorizon] = useState(false);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      setIsDraggingHorizon(true);
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    },
    []
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!isDraggingHorizon || !containerRef.current || !onUpdateHorizonY) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.height <= 0) return;
      const relY = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));
      onUpdateHorizonY(relY);
    },
    [isDraggingHorizon, onUpdateHorizonY]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (isDraggingHorizon) {
        setIsDraggingHorizon(false);
        try {
          (e.target as HTMLElement).releasePointerCapture(e.pointerId);
        } catch {}
      }
    },
    [isDraggingHorizon]
  );

  if (!config.centerCrosshair && !config.ruleOfThirds && !config.horizonLine) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      className={`absolute inset-0 pointer-events-none select-none z-20 overflow-hidden ${className}`}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      {/* ── Rule of Thirds Grid ── */}
      {config.ruleOfThirds && (
        <svg className="w-full h-full absolute inset-0 pointer-events-none opacity-40">
          {/* Vertical 33.3% and 66.6% */}
          <line x1="33.333%" y1="0" x2="33.333%" y2="100%" stroke="rgba(255,255,255,0.7)" strokeWidth="1" strokeDasharray="3 3" />
          <line x1="66.666%" y1="0" x2="66.666%" y2="100%" stroke="rgba(255,255,255,0.7)" strokeWidth="1" strokeDasharray="3 3" />
          {/* Horizontal 33.3% and 66.6% */}
          <line x1="0" y1="33.333%" x2="100%" y2="33.333%" stroke="rgba(255,255,255,0.7)" strokeWidth="1" strokeDasharray="3 3" />
          <line x1="0" y1="66.666%" x2="100%" y2="66.666%" stroke="rgba(255,255,255,0.7)" strokeWidth="1" strokeDasharray="3 3" />
        </svg>
      )}

      {/* ── Center of Gravity Crosshair ── */}
      {config.centerCrosshair && (
        <div className="absolute inset-0 pointer-events-none">
          {/* Center Vertical Axis */}
          <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px bg-cyan-400/40 border-r border-dotted border-cyan-300/60" />
          {/* Center Horizontal Axis */}
          <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px bg-cyan-400/40 border-b border-dotted border-cyan-300/60" />
          {/* Center Reticle */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full border border-cyan-400/70 pointer-events-none flex items-center justify-center shadow-xs">
            <div className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
          </div>
        </div>
      )}

      {/* ── Draggable Ground Truth / Horizon Line ── */}
      {config.horizonLine && (
        <div
          className="absolute left-0 right-0 pointer-events-auto group cursor-ns-resize transition-opacity"
          style={{
            top: `${(config.horizonY ?? 0.5) * 100}%`,
            transform: "translateY(-50%)",
          }}
          onPointerDown={handlePointerDown}
        >
          {/* Active visual bar */}
          <div className="w-full h-0.5 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.5)] group-hover:h-1 transition-all" />
          <div className="absolute right-3 -top-5 bg-amber-500/90 text-black px-1.5 py-0.5 text-[9px] font-mono font-bold tracking-wider rounded-none opacity-0 group-hover:opacity-100 transition-opacity">
            HORIZON: {Math.round((config.horizonY ?? 0.5) * 100)}%
          </div>
        </div>
      )}
    </div>
  );
}
