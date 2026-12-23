import React, { useCallback, useMemo, useRef, useState } from "react";
import type { CompositionGuidesConfig } from "./types";

interface VideoAnalysisGuidesOverlayProps {
  config: CompositionGuidesConfig;
  /** Video width / height, used to size letterbox masks. */
  videoAspect: number;
  onUpdateHorizonY?: (newY: number) => void;
  className?: string;
}

const PHI = (1 + Math.sqrt(5)) / 2;

/** Golden spiral as quarter arcs through successive golden-rectangle squares (viewBox φ×1). */
function goldenSpiralPath(iterations = 12): string {
  let x = 0;
  let y = 0;
  let w = PHI;
  let h = 1;
  let d = `M 0 1`;
  for (let i = 0; i < iterations; i++) {
    switch (i % 4) {
      case 0: {
        const s = h;
        d += ` A ${s} ${s} 0 0 1 ${x + s} ${y}`;
        x += s;
        w -= s;
        break;
      }
      case 1: {
        const s = w;
        d += ` A ${s} ${s} 0 0 1 ${x + s} ${y + s}`;
        y += s;
        h -= s;
        break;
      }
      case 2: {
        const s = h;
        d += ` A ${s} ${s} 0 0 1 ${x + w - s} ${y + s}`;
        w -= s;
        break;
      }
      default: {
        const s = w;
        d += ` A ${s} ${s} 0 0 1 ${x} ${y + h - s}`;
        h -= s;
        break;
      }
    }
  }
  return d;
}

const SPIRAL_TRANSFORMS = ["", `translate(${PHI} 0) scale(-1 1)`, `translate(${PHI} 1) scale(-1 -1)`, `translate(0 1) scale(1 -1)`];

const hasAnyGuide = (c: CompositionGuidesConfig) =>
  c.centerCrosshair ||
  c.ruleOfThirds ||
  c.horizonLine ||
  c.goldenRatio ||
  c.goldenSpiral ||
  c.diagonals ||
  (c.letterbox && c.letterbox !== "off");

export function VideoAnalysisGuidesOverlay({
  config,
  videoAspect,
  onUpdateHorizonY,
  className = "",
}: VideoAnalysisGuidesOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isDraggingHorizon, setIsDraggingHorizon] = useState(false);
  const spiralPath = useMemo(() => goldenSpiralPath(), []);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setIsDraggingHorizon(true);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!isDraggingHorizon || !containerRef.current || !onUpdateHorizonY) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.height <= 0) return;
      onUpdateHorizonY(Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height)));
    },
    [isDraggingHorizon, onUpdateHorizonY]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!isDraggingHorizon) return;
      setIsDraggingHorizon(false);
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // already released
      }
    },
    [isDraggingHorizon]
  );

  // Letterbox bars, as a percentage of the frame on each side.
  const letterbox = useMemo(() => {
    const ratio = config.letterbox && config.letterbox !== "off" ? parseFloat(config.letterbox) : 0;
    if (!ratio || !(videoAspect > 0)) return null;
    if (ratio > videoAspect) return { axis: "y" as const, pct: ((1 - videoAspect / ratio) / 2) * 100 };
    if (ratio < videoAspect) return { axis: "x" as const, pct: ((1 - ratio / videoAspect) / 2) * 100 };
    return null;
  }, [config.letterbox, videoAspect]);

  if (!hasAnyGuide(config)) return null;

  const line = "rgba(255,255,255,0.65)";
  const gold = "rgba(251,191,36,0.85)";

  return (
    <div
      ref={containerRef}
      className={`absolute inset-0 pointer-events-none select-none z-20 overflow-hidden ${className}`}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      {letterbox && (
        <>
          <div
            className="rv-on-dark absolute bg-black/85"
            style={letterbox.axis === "y" ? { left: 0, right: 0, top: 0, height: `${letterbox.pct}%` } : { top: 0, bottom: 0, left: 0, width: `${letterbox.pct}%` }}
          />
          <div
            className="rv-on-dark absolute bg-black/85"
            style={letterbox.axis === "y" ? { left: 0, right: 0, bottom: 0, height: `${letterbox.pct}%` } : { top: 0, bottom: 0, right: 0, width: `${letterbox.pct}%` }}
          />
        </>
      )}

      {(config.ruleOfThirds || config.goldenRatio || config.diagonals) && (
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          {config.ruleOfThirds &&
            [33.333, 66.666].map((v) => (
              <g key={`t${v}`}>
                <line x1={v} y1={0} x2={v} y2={100} stroke={line} strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
                <line x1={0} y1={v} x2={100} y2={v} stroke={line} strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          {config.goldenRatio &&
            [38.197, 61.803].map((v) => (
              <g key={`g${v}`}>
                <line x1={v} y1={0} x2={v} y2={100} stroke={gold} strokeWidth={1} vectorEffect="non-scaling-stroke" />
                <line x1={0} y1={v} x2={100} y2={v} stroke={gold} strokeWidth={1} vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          {config.diagonals && (
            <g stroke="rgba(244,114,182,0.75)" strokeWidth={1} vectorEffect="non-scaling-stroke">
              <line x1={0} y1={0} x2={100} y2={100} vectorEffect="non-scaling-stroke" />
              <line x1={100} y1={0} x2={0} y2={100} vectorEffect="non-scaling-stroke" />
            </g>
          )}
        </svg>
      )}

      {config.goldenSpiral && (
        <svg className="absolute inset-0 w-full h-full" viewBox={`0 0 ${PHI} 1`} preserveAspectRatio="none">
          <path
            d={spiralPath}
            transform={SPIRAL_TRANSFORMS[(config.spiralRotation ?? 0) % 4]}
            fill="none"
            stroke={gold}
            strokeWidth={1.25}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}

      {config.centerCrosshair && (
        <div className="absolute inset-0">
          <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px bg-cyan-400/50" />
          <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px bg-cyan-400/50" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full border border-cyan-400/70 flex items-center justify-center">
            <div className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
          </div>
        </div>
      )}

      {config.horizonLine && (
        <div
          className="absolute left-0 right-0 pointer-events-auto group cursor-ns-resize py-1.5"
          style={{ top: `${(config.horizonY ?? 0.5) * 100}%`, transform: "translateY(-50%)" }}
          onPointerDown={handlePointerDown}
          role="slider"
          aria-label="Horizon line"
          aria-valuenow={Math.round((config.horizonY ?? 0.5) * 100)}
        >
          <div className="w-full h-0.5 bg-amber-400 group-hover:h-1 transition-all" />
          <div className="absolute right-3 -top-4 bg-amber-400 text-black px-1.5 py-0.5 text-[9px] font-mono font-bold opacity-0 group-hover:opacity-100 transition-opacity">
            HORIZON {Math.round((config.horizonY ?? 0.5) * 100)}%
          </div>
        </div>
      )}
    </div>
  );
}
