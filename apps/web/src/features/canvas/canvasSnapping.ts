import type { CanvasNode } from "@reference-vault/shared";

export interface SnapGuideLine {
  id: string;
  type: "vertical" | "horizontal"; // 'vertical' = fixed X line across Y span, 'horizontal' = fixed Y line across X span
  position: number; // The snapped coordinate (X for vertical line, Y for horizontal line)
  start: number; // Span start (Y for vertical line, X for horizontal line)
  end: number; // Span end (Y for vertical line, X for horizontal line)
}

export interface SnapResult {
  deltaX: number;
  deltaY: number;
  guideLines: SnapGuideLine[];
}

/**
 * Calculates magnetic snapping offsets and active alignment guide lines
 * when dragging a single node or a cluster of multi-selected nodes.
 */
export function calculateSnapping(
  draggedNodes: CanvasNode[],
  staticNodes: CanvasNode[],
  rawDeltaX: number,
  rawDeltaY: number,
  zoom: number,
  thresholdScreenPx = 8
): SnapResult {
  if (!draggedNodes || draggedNodes.length === 0 || !staticNodes || staticNodes.length === 0) {
    return { deltaX: rawDeltaX, deltaY: rawDeltaY, guideLines: [] };
  }

  const threshold = Math.max(2, thresholdScreenPx / zoom);

  // Compute bounding box of dragged nodes with raw delta applied
  const minX = Math.min(...draggedNodes.map((n) => n.x)) + rawDeltaX;
  const maxX = Math.max(...draggedNodes.map((n) => n.x + n.width)) + rawDeltaX;
  const minY = Math.min(...draggedNodes.map((n) => n.y)) + rawDeltaY;
  const maxY = Math.max(...draggedNodes.map((n) => n.y + n.height)) + rawDeltaY;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  // Points of interest on the dragged group
  const draggedPointsX = [
    { pos: minX, offsetFromMin: 0, label: "left" },
    { pos: centerX, offsetFromMin: centerX - minX, label: "center" },
    { pos: maxX, offsetFromMin: maxX - minX, label: "right" },
  ];

  const draggedPointsY = [
    { pos: minY, offsetFromMin: 0, label: "top" },
    { pos: centerY, offsetFromMin: centerY - minY, label: "center" },
    { pos: maxY, offsetFromMin: maxY - minY, label: "bottom" },
  ];

  let bestSnapDiffX = threshold + 1;
  let snappedAdjustmentX = 0;
  let activeGuideX: SnapGuideLine | null = null;

  let bestSnapDiffY = threshold + 1;
  let snappedAdjustmentY = 0;
  let activeGuideY: SnapGuideLine | null = null;

  // Compare against static nodes
  for (const staticNode of staticNodes) {
    const sMinX = staticNode.x;
    const sMaxX = staticNode.x + staticNode.width;
    const sCenterX = (sMinX + sMaxX) / 2;

    const sMinY = staticNode.y;
    const sMaxY = staticNode.y + staticNode.height;
    const sCenterY = (sMinY + sMaxY) / 2;

    const staticPointsX = [sMinX, sCenterX, sMaxX];
    const staticPointsY = [sMinY, sCenterY, sMaxY];

    // Check X snap (vertical lines)
    for (const dPoint of draggedPointsX) {
      for (const sPoint of staticPointsX) {
        const diff = sPoint - dPoint.pos;
        if (Math.abs(diff) < Math.abs(bestSnapDiffX)) {
          bestSnapDiffX = diff;
          snappedAdjustmentX = diff;

          const spanStart = Math.min(minY, sMinY) - 16;
          const spanEnd = Math.max(maxY, sMaxY) + 16;
          activeGuideX = {
            id: `guide-x-${sPoint}`,
            type: "vertical",
            position: sPoint,
            start: spanStart,
            end: spanEnd,
          };
        }
      }
    }

    // Check Y snap (horizontal lines)
    for (const dPoint of draggedPointsY) {
      for (const sPoint of staticPointsY) {
        const diff = sPoint - dPoint.pos;
        if (Math.abs(diff) < Math.abs(bestSnapDiffY)) {
          bestSnapDiffY = diff;
          snappedAdjustmentY = diff;

          const spanStart = Math.min(minX, sMinX) - 16;
          const spanEnd = Math.max(maxX, sMaxX) + 16;
          activeGuideY = {
            id: `guide-y-${sPoint}`,
            type: "horizontal",
            position: sPoint,
            start: spanStart,
            end: spanEnd,
          };
        }
      }
    }
  }

  const guideLines: SnapGuideLine[] = [];
  let finalDeltaX = rawDeltaX;
  let finalDeltaY = rawDeltaY;

  if (Math.abs(bestSnapDiffX) <= threshold && activeGuideX) {
    finalDeltaX = rawDeltaX + snappedAdjustmentX;
    guideLines.push(activeGuideX);
  }

  if (Math.abs(bestSnapDiffY) <= threshold && activeGuideY) {
    finalDeltaY = rawDeltaY + snappedAdjustmentY;
    guideLines.push(activeGuideY);
  }

  return {
    deltaX: Math.round(finalDeltaX),
    deltaY: Math.round(finalDeltaY),
    guideLines,
  };
}
