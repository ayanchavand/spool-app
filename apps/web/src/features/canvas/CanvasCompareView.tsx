import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CanvasNode } from "@reference-vault/shared";
import { buildMediaUrl } from "../clip-feed/utils";
import { useEscapeLayer } from "./useEscapeLayer";

export type CompareMode = "side" | "overlay";

export interface CanvasCompareViewProps {
  nodes: [CanvasNode, CanvasNode];
  libraryRoot: string;
  mode: CompareMode;
  onModeChange: (mode: CompareMode) => void;
  onExit: () => void;
}

/** Media of one node (crop, flip, value filters) inside a frame of the given pixel size. */
function CompareMedia({ node, libraryRoot, width, height, opacity }: { node: CanvasNode; libraryRoot: string; width: number; height: number; opacity?: number }) {
  const crop = node.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const style: React.CSSProperties = {
    position: "absolute",
    width: `${(1 / crop.width) * 100}%`,
    height: `${(1 / crop.height) * 100}%`,
    left: `-${(crop.x / crop.width) * 100}%`,
    top: `-${(crop.y / crop.height) * 100}%`,
    maxWidth: "none",
    maxHeight: "none",
    transform: [node.flipH ? "scaleX(-1)" : "", node.flipV ? "scaleY(-1)" : ""].filter(Boolean).join(" ") || undefined,
    filter:
      [
        node.grayscale ? "grayscale(100%)" : "",
        node.contrast && node.contrast !== 100 ? `contrast(${node.contrast}%)` : "",
        node.invert ? "invert(100%)" : "",
      ]
        .filter(Boolean)
        .join(" ") || undefined,
    opacity: opacity ?? node.opacity ?? 1,
    pointerEvents: "none",
    userSelect: "none",
  };
  const src = node.relativePath ? buildMediaUrl(libraryRoot, node.relativePath) : "";
  return (
    <div className="rv-compare-frame" style={{ width, height }}>
      {node.type === "video" ? (
        <video src={src} autoPlay muted loop playsInline style={style} />
      ) : (
        <img src={src} alt="" draggable={false} style={style} />
      )}
    </div>
  );
}

/**
 * Temporary compare view: two references side by side (matched height) or
 * stacked with a wipe slider. Never touches the board; Esc exits.
 */
export function CanvasCompareView({ nodes, libraryRoot, mode, onModeChange, onExit }: CanvasCompareViewProps) {
  useEscapeLayer(true, onExit);
  const stageRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [wipe, setWipe] = useState(50);
  const dragRef = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => ({ ...v, scale: Math.min(16, Math.max(0.2, v.scale * Math.exp(-e.deltaY * 0.0015))) }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const [a, b] = nodes;
  const ra = a.width / Math.max(1, a.height);
  const rb = b.width / Math.max(1, b.height);
  const pad = 32;
  const gap = 16;
  const sideH = Math.max(40, Math.min(size.h - pad * 2, (size.w - pad * 2 - gap) / (ra + rb)));
  const overlayH = Math.max(40, Math.min(size.h - pad * 2, (size.w - pad * 2) / Math.max(ra, rb)));

  return (
    <div className="rv-compare-view" role="dialog" aria-label="Compare references" onPointerDown={(e) => e.stopPropagation()}>
      <div
        ref={stageRef}
        className="rv-compare-stage"
        onPointerDown={(e) => {
          dragRef.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (d) setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
        }}
        onPointerUp={() => (dragRef.current = null)}
        onDoubleClick={() => setView({ scale: 1, x: 0, y: 0 })}
      >
        <div className="rv-compare-layer" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          {mode === "side" ? (
            <>
              <CompareMedia node={a} libraryRoot={libraryRoot} width={sideH * ra} height={sideH} />
              <CompareMedia node={b} libraryRoot={libraryRoot} width={sideH * rb} height={sideH} />
            </>
          ) : (
            <div style={{ position: "relative", width: overlayH * ra, height: overlayH }}>
              <CompareMedia node={a} libraryRoot={libraryRoot} width={overlayH * ra} height={overlayH} />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  clipPath: `inset(0 ${100 - wipe}% 0 0)`,
                }}
              >
                <CompareMedia node={b} libraryRoot={libraryRoot} width={overlayH * rb} height={overlayH} opacity={0.5} />
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="rv-compare-bar" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" className={mode === "side" ? "rv-active" : ""} onClick={() => onModeChange("side")}>
          Side by side
        </button>
        <button type="button" className={mode === "overlay" ? "rv-active" : ""} onClick={() => onModeChange("overlay")}>
          Overlay 50%
        </button>
        {mode === "overlay" && (
          <>
            <span>Wipe</span>
            <input type="range" min={0} max={100} value={wipe} aria-label="Wipe" onChange={(e) => setWipe(Number(e.target.value))} />
          </>
        )}
        <span className="font-mono">Wheel zoom · drag pan · double-click reset · Esc exit</span>
        <button type="button" onClick={onExit} style={{ marginLeft: "auto" }}>
          Exit
        </button>
      </div>
    </div>
  );
}
