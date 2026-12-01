import { useRef, useState } from "react";

/** World-space bounds of the current selection. */
export interface WorldRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

type Corner = "nw" | "ne" | "se" | "sw";

const CORNERS: Corner[] = ["nw", "ne", "se", "sw"];
const CURSORS: Record<Corner, string> = {
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
};
/** Never let the whole selection shrink below this fraction of its starting size. */
const MIN_SCALE = 0.05;

export interface CanvasSelectionBoundsProps {
  bounds: WorldRect;
  zoom: number;
  /** Locked members: show the frame but no handles. */
  locked: boolean;
  onScaleStart: () => void;
  /** Uniform scale `factor` about world point (`anchorX`, `anchorY`). */
  onScale: (factor: number, anchorX: number, anchorY: number) => void;
  onScaleEnd: () => void;
}

/**
 * Bounding box drawn around a multi-selection (inside the transformed world
 * layer). Corner handles scale every member uniformly from the opposite corner,
 * or from the centre while Alt is held.
 */
export function CanvasSelectionBounds({
  bounds,
  zoom,
  locked,
  onScaleStart,
  onScale,
  onScaleEnd,
}: CanvasSelectionBoundsProps) {
  const startRef = useRef<{ corner: Corner; mouseX: number; mouseY: number; rect: WorldRect } | null>(null);
  const [scaling, setScaling] = useState<{ w: number; h: number } | null>(null);

  const uiScale = 1 / Math.max(zoom, 0.05);
  const width = bounds.right - bounds.left;
  const height = bounds.bottom - bounds.top;
  const pad = 6 * uiScale;

  const handlePointerDown = (e: React.PointerEvent, corner: Corner) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    startRef.current = { corner, mouseX: e.clientX, mouseY: e.clientY, rect: { ...bounds } };
    onScaleStart();
    setScaling({ w: width, h: height });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const s = startRef.current;
    if (!s) return;
    e.stopPropagation();
    const r = s.rect;
    const w0 = Math.max(1, r.right - r.left);
    const h0 = Math.max(1, r.bottom - r.top);
    const dx = (e.clientX - s.mouseX) / zoom;
    const dy = (e.clientY - s.mouseY) / zoom;

    const fromCenter = e.altKey;
    const cx = (r.left + r.right) / 2;
    const cy = (r.top + r.bottom) / 2;
    const signX = s.corner.includes("e") ? 1 : -1;
    const signY = s.corner.includes("s") ? 1 : -1;

    // Anchor: opposite corner, or centre with Alt.
    const anchorX = fromCenter ? cx : signX > 0 ? r.left : r.right;
    const anchorY = fromCenter ? cy : signY > 0 ? r.top : r.bottom;
    const spanX = fromCenter ? w0 / 2 : w0;
    const spanY = fromCenter ? h0 / 2 : h0;

    const sx = (spanX + signX * dx) / spanX;
    const sy = (spanY + signY * dy) / spanY;
    const factor = Math.max(MIN_SCALE, Math.max(sx, sy));

    onScale(factor, anchorX, anchorY);
    setScaling({ w: w0 * factor, h: h0 * factor });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!startRef.current) return;
    e.stopPropagation();
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Pointer capture may already be released
    }
    startRef.current = null;
    setScaling(null);
    onScaleEnd();
  };

  const handleSize = 9 * uiScale;
  const half = handleSize / 2;

  return (
    <div
      className="rv-selection-bounds"
      style={{
        left: bounds.left - pad,
        top: bounds.top - pad,
        width: width + pad * 2,
        height: height + pad * 2,
        borderWidth: Math.max(1, 1.5 * uiScale),
      }}
    >
      {!locked &&
        CORNERS.map((c) => (
          <div
            key={c}
            className="rv-selection-bounds-handle"
            style={{
              width: handleSize,
              height: handleSize,
              left: c.includes("w") ? -half : undefined,
              right: c.includes("e") ? -half : undefined,
              top: c.includes("n") ? -half : undefined,
              bottom: c.includes("s") ? -half : undefined,
              cursor: CURSORS[c],
              borderWidth: Math.max(1, 1.5 * uiScale),
            }}
            title="Drag to scale selection • Alt scales from the centre"
            onPointerDown={(e) => handlePointerDown(e, c)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
        ))}
      {scaling && (
        <div
          className="rv-canvas-resize-readout font-mono"
          style={{ transform: `translateX(-50%) scale(${uiScale})`, bottom: -26 * uiScale }}
        >
          {Math.round(scaling.w)} × {Math.round(scaling.h)}
        </div>
      )}
    </div>
  );
}
