import type { CanvasNode } from "@reference-vault/shared";
import { extractRepresentativePalette, rgbToHex } from "../../lib/colorUtils";
import { buildMediaUrl, buildThumbnailUrl } from "../clip-feed/utils";

export interface SpawnPaletteResult {
  paletteNode: CanvasNode;
}

/**
 * Extracts a harmonic 6-8 color dominant palette from an image or video node
 * and generates a dedicated Color Palette card node on the canvas.
 */
export async function extractAndSpawnPalette(
  node: CanvasNode,
  libraryRoot: string
): Promise<SpawnPaletteResult | null> {
  if (!node.relativePath) return null;

  const isVideo = node.type === "video";
  const mediaUrl = isVideo
    ? buildThumbnailUrl(libraryRoot, node.relativePath)
    : buildMediaUrl(libraryRoot, node.relativePath);

  try {
    const palette = await extractRepresentativePalette(mediaUrl, 6, 8);
    if (!palette || palette.length === 0) return null;

    const sourceTitle =
      node.text ||
      node.relativePath.split("/").pop()?.replace(/\.[^/.]+$/, "") ||
      "Reference";

    const colorHexes = palette.slice(0, 8).map((c) => c.hex.toUpperCase());
    const swatchCount = colorHexes.length;
    const cardWidth = Math.max(300, Math.min(520, swatchCount * 58 + 36));
    const cardHeight = 145;

    const paletteNode: CanvasNode = {
      id: `palette-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      type: "palette",
      text: `Palette • ${sourceTitle}`,
      colors: colorHexes,
      x: Math.round(node.x),
      y: Math.round(node.y + node.height + 24),
      width: cardWidth,
      height: cardHeight,
      zIndex: (node.zIndex || 1) + 1,
    };

    return {
      paletteNode,
    };
  } catch (err) {
    console.error("Failed to extract palette from media node:", err);
    return null;
  }
}

/**
 * Samples the exact RGB color under a canvas point from an image element.
 */
export function samplePixelFromImageElement(
  img: HTMLImageElement,
  normX: number,
  normY: number
): string | null {
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    canvas.width = img.naturalWidth || img.width || 300;
    canvas.height = img.naturalHeight || img.height || 300;

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const pixelX = Math.max(0, Math.min(canvas.width - 1, Math.floor(normX * canvas.width)));
    const pixelY = Math.max(0, Math.min(canvas.height - 1, Math.floor(normY * canvas.height)));

    const pixel = ctx.getImageData(pixelX, pixelY, 1, 1).data;
    const r = pixel[0] ?? 0;
    const g = pixel[1] ?? 0;
    const b = pixel[2] ?? 0;
    const a = pixel[3] ?? 255;

    if (a < 10) return null; // Transparent area

    return rgbToHex(r, g, b).toUpperCase();
  } catch (err) {
    console.warn("Could not sample image pixel (likely CORS or unmounted image):", err);
    return null;
  }
}
