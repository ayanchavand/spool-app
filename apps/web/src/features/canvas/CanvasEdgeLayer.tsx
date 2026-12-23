import { memo, useLayoutEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeftRight, ArrowRight, Minus, RemoveFormatting, Spline, Trash2, Type } from "lucide-react";
import type { CanvasEdge, CanvasEdgeHeads, CanvasNode } from "@reference-vault/shared";
import { GROUP_COLORS } from "./CanvasGroupFrame";

/* ── Geometry ──────────────────────────────────────────────────────────── */

type Side = "left" | "right" | "top" | "bottom";
interface Pt {
  x: number;
  y: number;
}
interface Anchor extends Pt {
  /** Outward unit normal of the side the arrow leaves / enters through. */
  nx: number;
  ny: number;
}
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Gap between a node's border and the arrow's end, in world units. */
const ANCHOR_GAP = 6;

const NORMALS: Record<Side, Pt> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

const center = (b: Box): Pt => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** Pick the facing sides of two boxes from the direction between their centers. */
function pickSides(a: Box, b: Box): [Side, Side] {
  const ca = center(a);
  const cb = center(b);
  const dx = cb.x - ca.x;
  const dy = cb.y - ca.y;
  // Normalise by combined extents so wide/tall nodes pick sensible sides.
  const horizontal = Math.abs(dx) / Math.max(1, a.width + b.width) >= Math.abs(dy) / Math.max(1, a.height + b.height);
  if (horizontal) return dx >= 0 ? ["right", "left"] : ["left", "right"];
  return dy >= 0 ? ["bottom", "top"] : ["top", "bottom"];
}

function anchorOn(b: Box, side: Side): Anchor {
  const n = NORMALS[side];
  const c = center(b);
  return {
    x: c.x + n.x * (b.width / 2 + ANCHOR_GAP),
    y: c.y + n.y * (b.height / 2 + ANCHOR_GAP),
    nx: n.x,
    ny: n.y,
  };
}

/** Pick the side of `b` that faces point `p`. */
function sideTowards(b: Box, p: Pt): Side {
  return pickSides(b, { x: p.x, y: p.y, width: 0, height: 0 })[0];
}

export interface EdgeGeometry {
  /** Visible stroke path (shortened under the arrowheads). */
  d: string;
  /** Full-length path for hit-testing. */
  hitD: string;
  mid: Pt;
  heads: { tip: Pt; dir: Pt }[];
}

function unit(dx: number, dy: number): Pt {
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/**
 * Route an arrow between two endpoints. `end` without a normal is a free point
 * (the drag preview following the pointer).
 */
function routeEdge(
  start: Anchor,
  end: Anchor | Pt,
  style: CanvasEdge["style"],
  heads: CanvasEdgeHeads,
  headLen: number
): EdgeGeometry {
  const endNormal = "nx" in end ? { x: end.nx, y: end.ny } : null;
  const dist = Math.hypot(end.x - start.x, end.y - start.y);
  const wantStart = heads === "both";
  const wantEnd = heads !== "none";
  const pull = headLen * 0.7;

  if (style === "straight") {
    const dir = unit(end.x - start.x, end.y - start.y);
    const s = wantStart ? { x: start.x + dir.x * pull, y: start.y + dir.y * pull } : start;
    const e = wantEnd ? { x: end.x - dir.x * pull, y: end.y - dir.y * pull } : end;
    return {
      d: `M ${s.x} ${s.y} L ${e.x} ${e.y}`,
      hitD: `M ${start.x} ${start.y} L ${end.x} ${end.y}`,
      mid: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
      heads: [
        ...(wantEnd ? [{ tip: { x: end.x, y: end.y }, dir }] : []),
        ...(wantStart ? [{ tip: { x: start.x, y: start.y }, dir: { x: -dir.x, y: -dir.y } }] : []),
      ],
    };
  }

  // Cubic bezier leaving/entering along the side normals.
  const k = Math.min(240, Math.max(30, dist * 0.4));
  const c1 = { x: start.x + start.nx * k, y: start.y + start.ny * k };
  const c2 = endNormal ? { x: end.x + endNormal.x * k, y: end.y + endNormal.y * k } : { x: end.x, y: end.y };
  const endDir = unit(end.x - c2.x, end.y - c2.y);
  // A free end has c2 === end; fall back to the chord direction.
  const safeEndDir = endNormal ? endDir : unit(end.x - c1.x, end.y - c1.y);
  const startDir = unit(start.x - c1.x, start.y - c1.y);
  const s = wantStart ? { x: start.x - startDir.x * pull, y: start.y - startDir.y * pull } : start;
  const e = wantEnd ? { x: end.x - safeEndDir.x * pull, y: end.y - safeEndDir.y * pull } : end;
  const mid = {
    x: 0.125 * start.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * end.x,
    y: 0.125 * start.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * end.y,
  };
  return {
    d: `M ${s.x} ${s.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${e.x} ${e.y}`,
    hitD: `M ${start.x} ${start.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${end.x} ${end.y}`,
    mid,
    heads: [
      ...(wantEnd ? [{ tip: { x: end.x, y: end.y }, dir: safeEndDir }] : []),
      ...(wantStart ? [{ tip: { x: start.x, y: start.y }, dir: startDir }] : []),
    ],
  };
}

export function computeEdgeGeometry(edge: CanvasEdge, from: Box, to: Box, headLen: number): EdgeGeometry {
  const [sa, sb] = pickSides(from, to);
  return routeEdge(anchorOn(from, sa), anchorOn(to, sb), edge.style ?? "curved", edge.heads ?? "end", headLen);
}

/** Stroke width in world units: grows when zoomed out so arrows stay visible. */
export const edgeStrokeWidth = (zoom: number) => Math.max(2, 1.6 / Math.max(zoom, 0.05));
const headLength = (stroke: number) => stroke * 4 + 6;

function headPoints(tip: Pt, dir: Pt, len: number): string {
  const half = len * 0.5;
  const bx = tip.x - dir.x * len;
  const by = tip.y - dir.y * len;
  // Perpendicular
  const px = -dir.y * half;
  const py = dir.x * half;
  return `${tip.x},${tip.y} ${bx + px},${by + py} ${bx - px},${by - py}`;
}

export const DEFAULT_EDGE_COLOR = "var(--accent)";
export const EDGE_COLORS = [...GROUP_COLORS.map((c) => c.value), "#e5e7eb"];

/* ── Edge layer ────────────────────────────────────────────────────────── */

export interface ConnectPreview {
  fromId: string;
  /** Pointer position in world units. */
  x: number;
  y: number;
  /** Node currently under the pointer (a valid drop target). */
  targetId: string | null;
}

export interface CanvasEdgeLayerProps {
  edges: CanvasEdge[];
  nodesById: Map<string, CanvasNode>;
  zoom: number;
  selectedEdgeId: string | null;
  readOnly: boolean;
  preview: ConnectPreview | null;
  onSelectEdge: (id: string) => void;
  onEditLabel: (id: string) => void;
}

/**
 * Arrows between nodes, drawn in world space beneath the nodes. Each arrow is
 * re-routed from its nodes' boxes on every render, so it follows moves/resizes.
 */
export const CanvasEdgeLayer = memo(function CanvasEdgeLayer({
  edges,
  nodesById,
  zoom,
  selectedEdgeId,
  readOnly,
  preview,
  onSelectEdge,
  onEditLabel,
}: CanvasEdgeLayerProps) {
  const stroke = edgeStrokeWidth(zoom);
  const headLen = headLength(stroke);
  const hitWidth = Math.max(12, 14 / Math.max(zoom, 0.05));

  const drawn = edges.flatMap((edge) => {
    const from = nodesById.get(edge.from);
    const to = nodesById.get(edge.to);
    if (!from || !to) return [];
    return [{ edge, geo: computeEdgeGeometry(edge, from, to, headLen) }];
  });

  let previewGeo: EdgeGeometry | null = null;
  const previewFrom = preview ? nodesById.get(preview.fromId) : undefined;
  if (preview && previewFrom) {
    const target = preview.targetId ? nodesById.get(preview.targetId) : undefined;
    previewGeo = target
      ? computeEdgeGeometry({ id: "preview", from: preview.fromId, to: target.id }, previewFrom, target, headLen)
      : routeEdge(
          anchorOn(previewFrom, sideTowards(previewFrom, preview)),
          { x: preview.x, y: preview.y },
          "curved",
          "end",
          headLen
        );
  }

  return (
    <>
      <svg
        className="rv-canvas-edge-layer"
        width={1}
        height={1}
        style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none", zIndex: 0 }}
        aria-hidden
      >
        {drawn.map(({ edge, geo }) => {
          const color = edge.color || DEFAULT_EDGE_COLOR;
          const selected = edge.id === selectedEdgeId;
          return (
            <g key={edge.id} className={`rv-canvas-edge ${selected ? "rv-canvas-edge-selected" : ""}`}>
              {selected && (
                <path
                  d={geo.hitD}
                  fill="none"
                  strokeLinecap="round"
                  style={{ stroke: color, strokeWidth: stroke * 4, opacity: 0.22 }}
                />
              )}
              <path
                d={geo.d}
                fill="none"
                strokeLinecap="round"
                style={{ stroke: color, strokeWidth: selected ? stroke * 1.4 : stroke }}
              />
              {geo.heads.map((h, i) => (
                <polygon
                  key={i}
                  points={headPoints(h.tip, h.dir, headLen)}
                  strokeLinejoin="round"
                  style={{ fill: color, stroke: color, strokeWidth: stroke * 0.5 }}
                />
              ))}
              {/* Wide transparent stroke = comfortable click target. */}
              <path
                d={geo.hitD}
                fill="none"
                style={{
                  stroke: "transparent",
                  strokeWidth: hitWidth,
                  pointerEvents: "stroke",
                  cursor: "pointer",
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  onSelectEdge(edge.id);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!readOnly) onEditLabel(edge.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectEdge(edge.id);
                }}
              />
            </g>
          );
        })}

        {previewGeo && (
          <g className="rv-canvas-edge-preview">
            <path
              d={previewGeo.d}
              fill="none"
              strokeLinecap="round"
              style={{
                stroke: DEFAULT_EDGE_COLOR,
                strokeWidth: stroke,
                strokeDasharray: `${stroke * 3} ${stroke * 2.5}`,
                opacity: preview?.targetId ? 1 : 0.7,
              }}
            />
            {previewGeo.heads.map((h, i) => (
              <polygon key={i} points={headPoints(h.tip, h.dir, headLen)} style={{ fill: DEFAULT_EDGE_COLOR }} />
            ))}
          </g>
        )}
      </svg>

      {/* Drop-target highlight while connecting */}
      {preview?.targetId &&
        (() => {
          const t = nodesById.get(preview.targetId);
          if (!t) return null;
          const pad = 4 / Math.max(zoom, 0.05);
          return (
            <div
              className="rv-canvas-connect-target"
              style={{
                left: t.x - pad,
                top: t.y - pad,
                width: t.width + pad * 2,
                height: t.height + pad * 2,
                borderWidth: Math.max(1.5, 2 / Math.max(zoom, 0.05)),
              }}
            />
          );
        })()}

      {/* Labels: HTML chips at each arrow's midpoint, above the nodes. */}
      {drawn.map(({ edge, geo }) =>
        edge.label ? (
          <div
            key={edge.id}
            className={`rv-canvas-edge-label ${edge.id === selectedEdgeId ? "rv-canvas-edge-label-selected" : ""}`}
            style={{
              left: geo.mid.x,
              top: geo.mid.y,
              borderColor: edge.color || DEFAULT_EDGE_COLOR,
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              onSelectEdge(edge.id);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (!readOnly) onEditLabel(edge.id);
            }}
          >
            {edge.label}
          </div>
        ) : null
      )}
    </>
  );
});

/* ── Connect handles ───────────────────────────────────────────────────── */

export interface CanvasConnectHandlesProps {
  node: CanvasNode;
  zoom: number;
  onStart: (nodeId: string, e: React.PointerEvent) => void;
}

/** Four drag handles just outside a selected node's sides; drag one onto another node to connect. */
export function CanvasConnectHandles({ node, zoom, onStart }: CanvasConnectHandlesProps) {
  const inv = 1 / Math.max(zoom, 0.05);
  const size = 12 * inv;
  const offset = 22 * inv;
  const c = center(node);
  return (
    <>
      {(Object.keys(NORMALS) as Side[]).map((side) => {
        const n = NORMALS[side];
        const x = c.x + n.x * (node.width / 2 + offset);
        const y = c.y + n.y * (node.height / 2 + offset);
        return (
          <button
            key={side}
            type="button"
            className="rv-canvas-connect-handle"
            title="Drag to another item to connect with an arrow"
            aria-label={`Connect from ${side} side`}
            style={{
              left: x - size / 2,
              top: y - size / 2,
              width: size,
              height: size,
              borderWidth: Math.max(1, 1.5 * inv),
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              onStart(node.id, e);
            }}
          />
        );
      })}
    </>
  );
}

/* ── Edge toolbar ──────────────────────────────────────────────────────── */

export interface CanvasEdgeToolbarProps {
  edge: CanvasEdge;
  /** Arrow midpoint in viewport-container pixels. */
  anchor: Pt;
  containerWidth: number;
  onPatch: (patch: Partial<CanvasEdge>, label: string) => void;
  onEditLabel: () => void;
  onDelete: () => void;
}

const HEAD_CYCLE: CanvasEdgeHeads[] = ["end", "both", "none"];
const HEAD_LABEL: Record<CanvasEdgeHeads, string> = {
  end: "Arrowhead: end",
  both: "Arrowheads: both ends",
  none: "No arrowheads",
};

export function CanvasEdgeToolbar({ edge, anchor, containerWidth, onPatch, onEditLabel, onDelete }: CanvasEdgeToolbarProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    setSize({ w: el.offsetWidth, h: el.offsetHeight });
  }, []);

  const style = edge.style ?? "curved";
  const heads = edge.heads ?? "end";
  const color = edge.color || DEFAULT_EDGE_COLOR;
  const nextHeads = HEAD_CYCLE[(HEAD_CYCLE.indexOf(heads) + 1) % HEAD_CYCLE.length]!;

  const left = Math.min(Math.max(60, anchor.x - size.w / 2), Math.max(60, containerWidth - size.w - 8));
  let top = anchor.y - size.h - 18;
  if (top < 56) top = anchor.y + 18;

  return (
    <motion.div
      ref={rootRef}
      className="rv-sel-toolbar"
      role="toolbar"
      aria-label="Arrow actions"
      style={{ left, top, visibility: size.w === 0 ? "hidden" : "visible" }}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <div className="rv-bar-mode-row">
        <div className="rv-bar-segment">
          <div className="rv-bar-label">
            <ArrowRight size={13} className="text-[var(--accent)]" />
            <span>Arrow</span>
          </div>
        </div>
        <div className="rv-bar-divider" />
        <div className="rv-bar-segment">
          <EdgeBtn
            label="Straight line"
            active={style === "straight"}
            onClick={() => onPatch({ style: "straight" }, "Arrow Style")}
          >
            <Minus size={13} />
          </EdgeBtn>
          <EdgeBtn
            label="Curved line"
            active={style === "curved"}
            onClick={() => onPatch({ style: "curved" }, "Arrow Style")}
          >
            <Spline size={13} />
          </EdgeBtn>
          <EdgeBtn
            label={`${HEAD_LABEL[heads]} — click for ${HEAD_LABEL[nextHeads].toLowerCase()}`}
            onClick={() => onPatch({ heads: nextHeads }, "Arrowheads")}
          >
            {heads === "both" ? <ArrowLeftRight size={13} /> : heads === "none" ? <Minus size={13} /> : <ArrowRight size={13} />}
          </EdgeBtn>
          <EdgeBtn label={edge.label ? "Edit label (double-click arrow)" : "Add label (double-click arrow)"} onClick={onEditLabel}>
            <Type size={13} />
          </EdgeBtn>
          {edge.label && (
            <EdgeBtn label="Remove label" onClick={() => onPatch({ label: undefined }, "Remove Arrow Label")}>
              <RemoveFormatting size={13} />
            </EdgeBtn>
          )}
        </div>
        <div className="rv-bar-divider" />
        <div className="rv-bar-colors" role="group" aria-label="Arrow color">
          {EDGE_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`rv-bar-color-dot ${color === c ? "rv-color-dot-active" : ""}`}
              style={{ backgroundColor: c }}
              aria-pressed={color === c}
              aria-label={`Arrow color ${c}`}
              title={c === DEFAULT_EDGE_COLOR ? "Accent" : c}
              onClick={() => onPatch({ color: c === DEFAULT_EDGE_COLOR ? undefined : c }, "Arrow Color")}
            />
          ))}
        </div>
        <div className="rv-bar-divider" />
        <div className="rv-bar-segment">
          <EdgeBtn label="Delete arrow (Del)" danger onClick={onDelete}>
            <Trash2 size={13} />
          </EdgeBtn>
        </div>
      </div>
    </motion.div>
  );
}

function EdgeBtn({
  label,
  active,
  danger,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  danger?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={`rv-bar-btn rv-bar-btn-icon ${active ? "rv-bar-btn-active" : ""} ${danger ? "rv-bar-btn-danger" : ""}`}
      aria-label={label}
      aria-pressed={active ?? undefined}
      title={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
