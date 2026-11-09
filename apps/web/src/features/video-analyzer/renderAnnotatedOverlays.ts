import type { VideoDrawingStroke, VideoFrameAnnotation } from "./types";

export function renderSingleStroke(
  ctx: CanvasRenderingContext2D,
  stroke: VideoDrawingStroke,
  width: number,
  height: number,
  overrideColor?: string,
  overrideOpacity?: number
) {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (overrideOpacity !== undefined) {
    ctx.globalAlpha = overrideOpacity;
  }

  const strokeColor = overrideColor || stroke.color;

  if (stroke.tool === "eraser") {
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,1)";
    ctx.fillStyle = "rgba(0,0,0,1)";
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
  }

  // ── Single Dot ──
  if (pts.length === 1) {
    const p = pts[0];
    if (!p) {
      ctx.restore();
      return;
    }
    const rad = Math.max(1, (stroke.size * (0.35 + 0.65 * (p.pressure || 0.75))) / 2);
    ctx.beginPath();
    ctx.arc(p.nx * width, p.ny * height, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // ── Straight Line ──
  if (stroke.tool === "line") {
    const start = pts[0]!;
    const end = pts[pts.length - 1]!;
    ctx.lineWidth = stroke.size;
    ctx.beginPath();
    ctx.moveTo(start.nx * width, start.ny * height);
    ctx.lineTo(end.nx * width, end.ny * height);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // ── Directional Arrow ──
  if (stroke.tool === "arrow") {
    const start = pts[0]!;
    const end = pts[pts.length - 1]!;
    const x0 = start.nx * width;
    const y0 = start.ny * height;
    const x1 = end.nx * width;
    const y1 = end.ny * height;

    ctx.lineWidth = stroke.size;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    const angle = Math.atan2(y1 - y0, x1 - x0);
    const headLen = Math.max(12, stroke.size * 3.5);
    const arrowAngle = Math.PI / 6;

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(
      x1 - headLen * Math.cos(angle - arrowAngle),
      y1 - headLen * Math.sin(angle - arrowAngle)
    );
    ctx.lineTo(
      x1 - headLen * Math.cos(angle + arrowAngle),
      y1 - headLen * Math.sin(angle + arrowAngle)
    );
    ctx.closePath();
    ctx.fillStyle = strokeColor;
    ctx.fill();
    ctx.restore();
    return;
  }

  // ── Rectangle ──
  if (stroke.tool === "rect") {
    const start = pts[0]!;
    const end = pts[pts.length - 1]!;
    const x0 = start.nx * width;
    const y0 = start.ny * height;
    const x1 = end.nx * width;
    const y1 = end.ny * height;

    ctx.lineWidth = stroke.size;
    ctx.beginPath();
    ctx.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    ctx.restore();
    return;
  }

  // ── Ellipse ──
  if (stroke.tool === "ellipse") {
    const start = pts[0]!;
    const end = pts[pts.length - 1]!;
    const x0 = start.nx * width;
    const y0 = start.ny * height;
    const x1 = end.nx * width;
    const y1 = end.ny * height;

    const centerX = (x0 + x1) / 2;
    const centerY = (y0 + y1) / 2;
    const radiusX = Math.abs(x1 - x0) / 2;
    const radiusY = Math.abs(y1 - y0) / 2;

    ctx.lineWidth = stroke.size;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, Math.max(1, radiusX), Math.max(1, radiusY), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // ── Freehand Pen / Eraser Smooth Continuous Bézier Path ──
  const strokeMultiplier = stroke.tool === "eraser" ? 2.5 : 1;
  const baseSize = stroke.size * strokeMultiplier;

  if (pts.length === 2) {
    const p0 = pts[0]!;
    const p1 = pts[1]!;
    ctx.lineWidth = baseSize;
    ctx.beginPath();
    ctx.moveTo(p0.nx * width, p0.ny * height);
    ctx.lineTo(p1.nx * width, p1.ny * height);
    ctx.stroke();
  } else {
    ctx.lineWidth = baseSize;
    ctx.beginPath();
    ctx.moveTo(pts[0]!.nx * width, pts[0]!.ny * height);

    for (let i = 1; i < pts.length - 1; i++) {
      const p0 = pts[i]!;
      const p1 = pts[i + 1]!;
      const x0 = p0.nx * width;
      const y0 = p0.ny * height;
      const x1 = p1.nx * width;
      const y1 = p1.ny * height;
      const midX = (x0 + x1) / 2;
      const midY = (y0 + y1) / 2;
      ctx.quadraticCurveTo(x0, y0, midX, midY);
    }

    const last = pts[pts.length - 1]!;
    ctx.lineTo(last.nx * width, last.ny * height);
    ctx.stroke();
  }

  ctx.restore();
}

export interface AnnotationOverlayResult {
  overlays: Record<number, string>; // loop-relative frame index -> base64 PNG dataUrl
  annotatedCount: number;
}

export function generateLoopAnnotationOverlays(
  allFramesMap: Record<number, VideoFrameAnnotation>,
  startFrame: number,
  endFrame: number,
  videoWidth: number = 1920,
  videoHeight: number = 1080
): AnnotationOverlayResult {
  const overlays: Record<number, string> = {};
  let count = 0;

  const w = videoWidth > 0 ? videoWidth : 1920;
  const h = videoHeight > 0 ? videoHeight : 1080;

  for (let f = startFrame; f <= endFrame; f++) {
    const ann = allFramesMap[f];
    if (ann && ann.strokes && ann.strokes.length > 0) {
      const offscreen = document.createElement("canvas");
      offscreen.width = w;
      offscreen.height = h;
      const ctx = offscreen.getContext("2d");
      if (ctx) {
        for (const stroke of ann.strokes) {
          renderSingleStroke(ctx, stroke, w, h);
        }
        const loopIdx = f - startFrame;
        overlays[loopIdx] = offscreen.toDataURL("image/png");
        count++;
      }
    }
  }

  return { overlays, annotatedCount: count };
}
