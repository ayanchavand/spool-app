import type { CanvasNode } from "@reference-vault/shared";

export type AlignmentType =
  | "left"
  | "centerX"
  | "right"
  | "top"
  | "centerY"
  | "bottom";

export type DistributionType = "horizontal" | "vertical";

export type NormalizeDimensionType = "matchWidth" | "matchHeight" | "normalizeScale";

export interface AutoPackOptions {
  gap?: number;
  targetAspectRatio?: number; // width / height, default ~ 1.6
}

/**
 * PureRef-style shelf bin-packing algorithm that tightly packs nodes into an
 * aesthetically balanced rectangular cluster preserving their aspect ratios.
 *
 * If selectedIds are provided, only packs selected nodes around their existing centroid.
 * If selectedIds are not provided or empty, packs all nodes centered at the canvas origin or centroid.
 */
export function autoPackNodes(
  nodes: CanvasNode[],
  selectedIds?: string[],
  options?: AutoPackOptions
): CanvasNode[] {
  if (!nodes || nodes.length === 0) return nodes;

  const gap = options?.gap ?? 20;
  const targetRatio = options?.targetAspectRatio ?? 1.6; // standard widescreen canvas ratio

  const isSelective = Array.isArray(selectedIds) && selectedIds.length > 0;
  const targetNodes = isSelective
    ? nodes.filter((n) => selectedIds.includes(n.id))
    : [...nodes];

  if (targetNodes.length <= 1) return nodes;

  // Calculate existing centroid to keep the cluster anchored where it was
  const origMinX = Math.min(...targetNodes.map((n) => n.x));
  const origMaxX = Math.max(...targetNodes.map((n) => n.x + n.width));
  const origMinY = Math.min(...targetNodes.map((n) => n.y));
  const origMaxY = Math.max(...targetNodes.map((n) => n.y + n.height));
  const centroidX = (origMinX + origMaxX) / 2;
  const centroidY = (origMinY + origMaxY) / 2;

  // Sort nodes by height descending (traditional high-quality shelf packing)
  const sorted = [...targetNodes].sort((a, b) => {
    if (b.height !== a.height) return b.height - a.height;
    return b.width - a.width;
  });

  // Estimate ideal bounding width based on total area and target aspect ratio
  const totalArea = sorted.reduce((sum, n) => sum + (n.width + gap) * (n.height + gap), 0);
  const idealWidth = Math.max(
    Math.max(...sorted.map((n) => n.width)),
    Math.sqrt(totalArea * targetRatio)
  );

  // Shelf packing layout
  interface Shelf {
    y: number;
    height: number;
    currentX: number;
    items: { node: CanvasNode; x: number; y: number }[];
  }

  const shelves: Shelf[] = [];
  let currentShelfY = 0;

  for (const node of sorted) {
    let placed = false;

    // Try placing on an existing shelf that fits height well
    for (const shelf of shelves) {
      if (shelf.currentX + node.width <= idealWidth && node.height <= shelf.height * 1.35) {
        shelf.items.push({
          node,
          x: shelf.currentX,
          y: shelf.y,
        });
        shelf.currentX += node.width + gap;
        shelf.height = Math.max(shelf.height, node.height);
        placed = true;
        break;
      }
    }

    // Open a new shelf if it didn't fit
    if (!placed) {
      const newShelf: Shelf = {
        y: currentShelfY,
        height: node.height,
        currentX: node.width + gap,
        items: [{ node, x: 0, y: currentShelfY }],
      };
      shelves.push(newShelf);
      currentShelfY += node.height + gap;
    }
  }

  // Calculate packed bounds to center the cluster at centroid
  const packedWidth = Math.max(
    ...shelves.map((s) => (s.items.length > 0 ? s.currentX - gap : 0))
  );
  const packedHeight = currentShelfY > 0 ? currentShelfY - gap : 0;

  const startOffsetX = centroidX - packedWidth / 2;
  const startOffsetY = centroidY - packedHeight / 2;

  // Build map of new positions
  const newPosMap = new Map<string, { x: number; y: number }>();
  for (const shelf of shelves) {
    for (const item of shelf.items) {
      newPosMap.set(item.node.id, {
        x: Math.round(startOffsetX + item.x),
        y: Math.round(startOffsetY + item.y),
      });
    }
  }

  // Return updated nodes list
  return nodes.map((n) => {
    const newPos = newPosMap.get(n.id);
    if (newPos) {
      return {
        ...n,
        x: newPos.x,
        y: newPos.y,
      };
    }
    return n;
  });
}

/**
 * Aligns selected nodes to their shared bounding edges or center axes.
 */
export function alignNodes(
  nodes: CanvasNode[],
  selectedIds: string[],
  alignment: AlignmentType
): CanvasNode[] {
  if (!selectedIds || selectedIds.length < 2) return nodes;

  const targetNodes = nodes.filter((n) => selectedIds.includes(n.id) && !n.locked);
  if (targetNodes.length < 2) return nodes;

  const minX = Math.min(...targetNodes.map((n) => n.x));
  const maxX = Math.max(...targetNodes.map((n) => n.x + n.width));
  const minY = Math.min(...targetNodes.map((n) => n.y));
  const maxY = Math.max(...targetNodes.map((n) => n.y + n.height));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const idSet = new Set(targetNodes.map((n) => n.id));

  return nodes.map((n) => {
    if (!idSet.has(n.id)) return n;

    let newX = n.x;
    let newY = n.y;

    switch (alignment) {
      case "left":
        newX = minX;
        break;
      case "centerX":
        newX = Math.round(centerX - n.width / 2);
        break;
      case "right":
        newX = maxX - n.width;
        break;
      case "top":
        newY = minY;
        break;
      case "centerY":
        newY = Math.round(centerY - n.height / 2);
        break;
      case "bottom":
        newY = maxY - n.height;
        break;
    }

    return { ...n, x: newX, y: newY };
  });
}

/**
 * Distributes selected nodes with equal spacing between their outermost items.
 */
export function distributeNodes(
  nodes: CanvasNode[],
  selectedIds: string[],
  direction: DistributionType
): CanvasNode[] {
  if (!selectedIds || selectedIds.length < 3) return nodes;

  const targetNodes = nodes.filter((n) => selectedIds.includes(n.id) && !n.locked);
  if (targetNodes.length < 3) return nodes;

  if (direction === "horizontal") {
    // Sort nodes left-to-right by X
    const sorted = [...targetNodes].sort((a, b) => a.x - b.x);
    const first = sorted[0]!;
    const last = sorted[sorted.length - 1]!;

    const totalSpan = last.x + last.width - first.x;
    const totalWidths = sorted.reduce((sum, n) => sum + n.width, 0);
    const availableGapSpace = totalSpan - totalWidths;
    const gap = Math.max(0, availableGapSpace / (sorted.length - 1));

    let currentX = first.x;
    const posMap = new Map<string, number>();

    for (const item of sorted) {
      posMap.set(item.id, Math.round(currentX));
      currentX += item.width + gap;
    }

    return nodes.map((n) => {
      const newX = posMap.get(n.id);
      return newX !== undefined ? { ...n, x: newX } : n;
    });
  } else {
    // Sort nodes top-to-bottom by Y
    const sorted = [...targetNodes].sort((a, b) => a.y - b.y);
    const first = sorted[0]!;
    const last = sorted[sorted.length - 1]!;

    const totalSpan = last.y + last.height - first.y;
    const totalHeights = sorted.reduce((sum, n) => sum + n.height, 0);
    const availableGapSpace = totalSpan - totalHeights;
    const gap = Math.max(0, availableGapSpace / (sorted.length - 1));

    let currentY = first.y;
    const posMap = new Map<string, number>();

    for (const item of sorted) {
      posMap.set(item.id, Math.round(currentY));
      currentY += item.height + gap;
    }

    return nodes.map((n) => {
      const newY = posMap.get(n.id);
      return newY !== undefined ? { ...n, y: newY } : n;
    });
  }
}

/**
 * Normalizes or matches dimensions across all selected nodes.
 * For media nodes, preserves the aspect ratio so images/videos are never distorted.
 */
export function normalizeNodeDimensions(
  nodes: CanvasNode[],
  selectedIds: string[],
  mode: NormalizeDimensionType
): CanvasNode[] {
  if (!selectedIds || selectedIds.length < 2) return nodes;

  const targetNodes = nodes.filter((n) => selectedIds.includes(n.id) && !n.locked);
  if (targetNodes.length < 2) return nodes;

  const idSet = new Set(targetNodes.map((n) => n.id));

  // Determine target reference dimension
  const first = targetNodes[0]!;
  const targetWidth = first.width;
  const targetHeight = first.height;

  return nodes.map((n) => {
    if (!idSet.has(n.id)) return n;

    const currentAspect = n.width / Math.max(1, n.height);

    if (mode === "matchWidth") {
      const newW = targetWidth;
      const newH = n.type === "text" || n.type === "checklist" ? n.height : Math.round(newW / currentAspect);
      return { ...n, width: newW, height: newH };
    } else if (mode === "matchHeight") {
      const newH = targetHeight;
      const newW = n.type === "text" || n.type === "checklist" ? n.width : Math.round(newH * currentAspect);
      return { ...n, width: newW, height: newH };
    } else if (mode === "normalizeScale") {
      // Scale to standard 360px base width while keeping aspect ratio
      const baseW = 360;
      const baseH = n.type === "text" || n.type === "checklist" ? n.height : Math.round(baseW / currentAspect);
      return { ...n, width: baseW, height: baseH };
    }

    return n;
  });
}
