import type { CanvasNode } from "@reference-vault/shared";
import { buildMediaUrl } from "../clip-feed/utils";
import { getVideoElement } from "./canvasVideoRegistry";

export interface CanvasExportOptions {
  /** Output scale relative to board units. */
  scale: 1 | 2;
  /** Fill the canvas surface colour behind the nodes (otherwise transparent). */
  includeBackground: boolean;
  backgroundColor: string;
}

export interface CanvasExportResult {
  blob: Blob;
  width: number;
  height: number;
  /** Scale actually used (reduced when the board exceeds the browser's canvas limits). */
  scale: number;
}

const MAX_SIDE = 16384;
const MAX_AREA = 150_000_000;
const PADDING = 16;

function resolveColor(color: string | undefined, fallback: string): string {
  if (!color) return fallback;
  const m = /^var\((--[\w-]+)\)$/.exec(color.trim());
  if (!m) return color;
  const v = getComputedStyle(document.documentElement).getPropertyValue(m[1]!).trim();
  return v || fallback;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${url}`));
    img.src = url;
  });
}

/** A same-time frame of a video, read through a CORS-enabled element so the canvas stays exportable. */
async function loadVideoFrame(url: string, nodeId: string): Promise<HTMLVideoElement> {
  const time = getVideoElement(nodeId)?.currentTime ?? 0;
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.preload = "auto";
  video.src = url;
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error(`Could not load ${url}`));
  });
  if (time > 0) {
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
      video.currentTime = time;
    });
  }
  return video;
}

const supportsCtxFilter = (): boolean =>
  typeof CanvasRenderingContext2D !== "undefined" && "filter" in CanvasRenderingContext2D.prototype;

/** Grayscale / contrast / invert, with a pixel fallback for WebKit (no ctx.filter). */
function applyNodeFilters(canvas: HTMLCanvasElement, node: CanvasNode) {
  const gray = Boolean(node.grayscale);
  const contrast = node.contrast && node.contrast !== 100 ? node.contrast / 100 : 1;
  const invert = Boolean(node.invert);
  if (!gray && contrast === 1 && !invert) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    let r = px[i]!;
    let g = px[i + 1]!;
    let b = px[i + 2]!;
    if (gray) r = g = b = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (contrast !== 1) {
      r = (r - 128) * contrast + 128;
      g = (g - 128) * contrast + 128;
      b = (b - 128) * contrast + 128;
    }
    if (invert) {
      r = 255 - r;
      g = 255 - g;
      b = 255 - b;
    }
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = b;
  }
  ctx.putImageData(data, 0, 0);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(test).width > maxWidth) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

async function renderNode(node: CanvasNode, libraryRoot: string, scale: number): Promise<HTMLCanvasElement> {
  const w = Math.max(1, Math.round(node.width * scale));
  const h = Math.max(1, Math.round(node.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  if (node.type === "image" || node.type === "video") {
    if (!node.relativePath) return canvas;
    const url = buildMediaUrl(libraryRoot, node.relativePath);
    const source: CanvasImageSource = node.type === "video" ? await loadVideoFrame(url, node.id) : await loadImage(url);
    const natW = source instanceof HTMLVideoElement ? source.videoWidth : (source as HTMLImageElement).naturalWidth;
    const natH = source instanceof HTMLVideoElement ? source.videoHeight : (source as HTMLImageElement).naturalHeight;
    const crop = node.crop ?? { x: 0, y: 0, width: 1, height: 1 };
    if (supportsCtxFilter()) {
      const f = [
        node.grayscale ? "grayscale(100%)" : "",
        node.contrast && node.contrast !== 100 ? `contrast(${node.contrast}%)` : "",
        node.invert ? "invert(100%)" : "",
      ]
        .filter(Boolean)
        .join(" ");
      if (f) ctx.filter = f;
    }
    ctx.drawImage(source, crop.x * natW, crop.y * natH, crop.width * natW, crop.height * natH, 0, 0, w, h);
    ctx.filter = "none";
    if (!supportsCtxFilter()) applyNodeFilters(canvas, node);
  } else if (node.type === "text") {
    const accent = resolveColor(node.color, "#fbbf24");
    ctx.fillStyle = "rgba(24,26,33,0.92)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, Math.max(2, 2 * scale));
    const fontSize = (node.fontSize || 16) * scale;
    ctx.font = `${node.italic ? "italic " : ""}${node.bold ? "bold " : ""}${fontSize}px sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillStyle = node.color === "#ffffff" ? "#f3f4f6" : accent;
    const pad = 12 * scale;
    wrapText(ctx, node.text || "", w - pad * 2).forEach((line, i) => {
      const y = pad + i * fontSize * 1.35;
      if (y < h) ctx.fillText(line, pad, y);
    });
  } else if (node.type === "checklist") {
    const accent = resolveColor(node.color, "#fbbf24");
    const items = node.items || [];
    ctx.fillStyle = "rgba(24,26,33,0.92)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, Math.max(2, 2 * scale));
    const fontSize = (node.fontSize || 15) * scale;
    const pad = 12 * scale;
    ctx.textBaseline = "top";
    ctx.font = `bold ${fontSize * 1.05}px sans-serif`;
    ctx.fillStyle = "#f3f4f6";
    ctx.fillText(node.text || "Checklist", pad, pad);
    const done = items.filter((i) => i.done).length;
    ctx.font = `${11 * scale}px monospace`;
    ctx.fillStyle = "#9ca3af";
    const progress = `${done}/${items.length}`;
    ctx.fillText(progress, w - pad - ctx.measureText(progress).width, pad + 2 * scale);
    const rowH = fontSize * 1.45 + 10 * scale;
    const box = fontSize;
    let y = pad + fontSize * 1.3 + 14 * scale;
    for (const item of items) {
      if (y + box > h) break;
      ctx.lineWidth = Math.max(1, 1.5 * scale);
      ctx.strokeStyle = item.done ? accent : "#9ca3af";
      ctx.fillStyle = accent;
      if (item.done) ctx.fillRect(pad, y, box, box);
      else ctx.strokeRect(pad, y, box, box);
      ctx.font = `${node.italic ? "italic " : ""}${node.bold ? "bold " : ""}${fontSize}px sans-serif`;
      ctx.fillStyle = item.done ? "#9ca3af" : "#f3f4f6";
      const tx = pad + box + 8 * scale;
      const label = item.text || "";
      ctx.fillText(label, tx, y);
      if (item.done && label) {
        const lw = ctx.measureText(label).width;
        ctx.fillRect(tx, y + fontSize * 0.55, lw, Math.max(1, scale));
      }
      y += rowH;
    }
  } else {
    ctx.fillStyle = "rgba(15,17,24,0.96)";
    ctx.fillRect(0, 0, w, h);
    const colors = node.colors || [];
    const pad = 8 * scale;
    ctx.font = `${10 * scale}px monospace`;
    ctx.textBaseline = "top";
    ctx.fillStyle = "#e5e7eb";
    ctx.fillText(node.text || "Color Palette", pad, pad);
    const top = pad * 2 + 10 * scale;
    const cell = (w - pad * 2) / Math.max(1, colors.length);
    colors.forEach((hex, i) => {
      ctx.fillStyle = hex;
      ctx.fillRect(pad + i * cell, top, cell, Math.max(4, h - top - pad - 12 * scale));
      ctx.fillStyle = "#e5e7eb";
      ctx.fillText(hex, pad + i * cell, h - pad - 10 * scale);
    });
  }
  return canvas;
}

/**
 * Renders `nodes` (stacked by zIndex) to a PNG, honouring crop, rotation, flips,
 * filters and opacity. Videos contribute their current frame.
 */
export async function exportNodesToPng(
  nodes: CanvasNode[],
  libraryRoot: string,
  options: CanvasExportOptions
): Promise<CanvasExportResult> {
  if (nodes.length === 0) throw new Error("Nothing to export");

  // World bounds of the rotated nodes.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    const rad = ((n.rotation || 0) * Math.PI) / 180;
    const cx = n.x + n.width / 2;
    const cy = n.y + n.height / 2;
    const hw = (Math.abs(Math.cos(rad)) * n.width + Math.abs(Math.sin(rad)) * n.height) / 2;
    const hh = (Math.abs(Math.sin(rad)) * n.width + Math.abs(Math.cos(rad)) * n.height) / 2;
    minX = Math.min(minX, cx - hw);
    maxX = Math.max(maxX, cx + hw);
    minY = Math.min(minY, cy - hh);
    maxY = Math.max(maxY, cy + hh);
  }
  minX -= PADDING;
  minY -= PADDING;
  const worldW = maxX - minX + PADDING;
  const worldH = maxY - minY + PADDING;

  let scale: number = options.scale;
  scale = Math.min(scale, MAX_SIDE / worldW, MAX_SIDE / worldH, Math.sqrt(MAX_AREA / (worldW * worldH)));
  const outW = Math.max(1, Math.floor(worldW * scale));
  const outH = Math.max(1, Math.floor(worldH * scale));

  const out = document.createElement("canvas");
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  if (options.includeBackground) {
    ctx.fillStyle = options.backgroundColor;
    ctx.fillRect(0, 0, outW, outH);
  }

  const ordered = [...nodes].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
  for (const node of ordered) {
    let layer: HTMLCanvasElement;
    try {
      layer = await renderNode(node, libraryRoot, scale);
    } catch {
      continue; // missing media: skip it rather than failing the whole export
    }
    ctx.save();
    ctx.translate((node.x + node.width / 2 - minX) * scale, (node.y + node.height / 2 - minY) * scale);
    ctx.rotate(((node.rotation || 0) * Math.PI) / 180);
    ctx.scale(node.flipH ? -1 : 1, node.flipV ? -1 : 1);
    ctx.globalAlpha = node.opacity ?? 1;
    ctx.drawImage(layer, -layer.width / 2, -layer.height / 2);
    ctx.restore();
  }

  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The image could not be encoded (too large?)");
  return { blob, width: outW, height: outH, scale };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function copyPngToClipboard(blob: Blob): Promise<void> {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
    throw new Error("Image clipboard is not available here (needs a secure context)");
  }
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

export function exportFileName(boardName: string): string {
  const safe = boardName.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "board";
  return `${safe}-${new Date().toISOString().slice(0, 10)}.png`;
}
