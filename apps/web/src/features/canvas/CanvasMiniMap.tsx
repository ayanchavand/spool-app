import { useRef, useCallback, useState, useMemo, memo, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MapPin, ChevronDown } from "lucide-react";
import type { CanvasNode, CanvasViewport } from "@reference-vault/shared";

export interface CanvasMiniMapProps {
  nodes: CanvasNode[];
  viewport: CanvasViewport;
  containerWidth: number;
  containerHeight: number;
  onNavigate: (newViewport: CanvasViewport) => void;
  isOpen: boolean;
  onToggle: () => void;
}

const MAP_WIDTH = 200;
const MAP_MAX_HEIGHT = 150;

export const CanvasMiniMap = memo(function CanvasMiniMap({
  nodes,
  viewport,
  containerWidth,
  containerHeight,
  onNavigate,
  isOpen,
  onToggle,
}: CanvasMiniMapProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const mapSvgRef = useRef<SVGSVGElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isDraggingFrustum, setIsDraggingFrustum] = useState(false);
  const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isVisible = isOpen || isHovered || isDraggingFrustum;

  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current);
      }
    };
  }, []);

  const handleMouseEnter = () => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (isDraggingFrustum) return;
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }
    hoverTimeoutRef.current = setTimeout(() => {
      setIsHovered(false);
    }, 120);
  };

  const dragStartRef = useRef<{ clientX: number; clientY: number; initialVx: number; initialVy: number }>({
    clientX: 0,
    clientY: 0,
    initialVx: 0,
    initialVy: 0,
  });

  // Calculate World Bounds covering both all nodes and the current camera viewport
  const worldBounds = useMemo(() => {
    const camW = containerWidth > 0 ? containerWidth / viewport.zoom : 1920;
    const camH = containerHeight > 0 ? containerHeight / viewport.zoom : 1080;
    const camX = -viewport.x / viewport.zoom;
    const camY = -viewport.y / viewport.zoom;

    if (!nodes || nodes.length === 0) {
      return {
        minX: camX - 500,
        maxX: camX + camW + 500,
        minY: camY - 500,
        maxY: camY + camH + 500,
        width: camW + 1000,
        height: camH + 1000,
        camX,
        camY,
        camW,
        camH,
      };
    }

    const nodeMinX = Math.min(...nodes.map((n) => n.x));
    const nodeMaxX = Math.max(...nodes.map((n) => n.x + n.width));
    const nodeMinY = Math.min(...nodes.map((n) => n.y));
    const nodeMaxY = Math.max(...nodes.map((n) => n.y + n.height));

    const padding = 240;
    const minX = Math.min(nodeMinX, camX) - padding;
    const maxX = Math.max(nodeMaxX, camX + camW) + padding;
    const minY = Math.min(nodeMinY, camY) - padding;
    const maxY = Math.max(nodeMaxY, camY + camH) + padding;

    return {
      minX,
      maxX,
      minY,
      maxY,
      width: Math.max(200, maxX - minX),
      height: Math.max(150, maxY - minY),
      camX,
      camY,
      camW,
      camH,
    };
  }, [nodes, viewport, containerWidth, containerHeight]);

  // Mini-map scale and display height
  const scale = Math.min(MAP_WIDTH / worldBounds.width, MAP_MAX_HEIGHT / worldBounds.height);
  const mapHeight = Math.max(90, Math.min(MAP_MAX_HEIGHT, Math.round(worldBounds.height * scale)));

  // Coordinate transforms
  const worldToMapX = useCallback(
    (wx: number) => (wx - worldBounds.minX) * scale,
    [worldBounds.minX, scale]
  );
  const worldToMapY = useCallback(
    (wy: number) => (wy - worldBounds.minY) * scale,
    [worldBounds.minY, scale]
  );
  const mapToWorldX = useCallback(
    (mx: number) => mx / scale + worldBounds.minX,
    [worldBounds.minX, scale]
  );
  const mapToWorldY = useCallback(
    (my: number) => my / scale + worldBounds.minY,
    [worldBounds.minY, scale]
  );

  // Click on radar to center camera
  const handleMapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (isDraggingFrustum || !mapSvgRef.current) return;
    const rect = mapSvgRef.current.getBoundingClientRect();
    const clickMx = e.clientX - rect.left;
    const clickMy = e.clientY - rect.top;

    const targetWorldX = mapToWorldX(clickMx);
    const targetWorldY = mapToWorldY(clickMy);

    const newVx = Math.round(containerWidth / 2 - targetWorldX * viewport.zoom);
    const newVy = Math.round(containerHeight / 2 - targetWorldY * viewport.zoom);

    onNavigate({
      ...viewport,
      x: newVx,
      y: newVy,
    });
  };

  // Frustum drag handlers
  const handleFrustumPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setIsDraggingFrustum(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      initialVx: viewport.x,
      initialVy: viewport.y,
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleFrustumPointerMove = (e: React.PointerEvent) => {
    if (!isDraggingFrustum) return;
    e.stopPropagation();
    const screenDeltaX = e.clientX - dragStartRef.current.clientX;
    const screenDeltaY = e.clientY - dragStartRef.current.clientY;

    // Convert map delta to world delta, then to viewport delta
    const worldDeltaX = screenDeltaX / scale;
    const worldDeltaY = screenDeltaY / scale;

    const newVx = Math.round(dragStartRef.current.initialVx - worldDeltaX * viewport.zoom);
    const newVy = Math.round(dragStartRef.current.initialVy - worldDeltaY * viewport.zoom);

    onNavigate({
      ...viewport,
      x: newVx,
      y: newVy,
    });
  };

  const handleFrustumPointerUp = (e: React.PointerEvent) => {
    if (isDraggingFrustum) {
      e.stopPropagation();
      setIsDraggingFrustum(false);
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}

      if (rootRef.current) {
        const rect = rootRef.current.getBoundingClientRect();
        const isInside =
          e.clientX >= rect.left &&
          e.clientX <= rect.right &&
          e.clientY >= rect.top &&
          e.clientY <= rect.bottom;
        if (!isInside) {
          setIsHovered(false);
        }
      }
    }
  };

  const frustumX = Math.round(worldToMapX(worldBounds.camX));
  const frustumY = Math.round(worldToMapY(worldBounds.camY));
  const frustumW = Math.max(12, Math.round(worldBounds.camW * scale));
  const frustumH = Math.max(10, Math.round(worldBounds.camH * scale));

  return (
    <div
      ref={rootRef}
      className="rv-canvas-minimap-root"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <AnimatePresence>
        {isVisible && (
          <motion.div
            key="minimap-container"
            className="rv-canvas-minimap-container rounded-none"
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.14 }}
            style={{ width: MAP_WIDTH, height: mapHeight + 28, transformOrigin: "bottom right" }}
          >
            {/* Header */}
            <div className="rv-minimap-header">
              <div className="flex items-center gap-1.5">
                <MapPin size={11} className="text-[var(--accent)]" />
                <span className="text-[10px] font-mono font-medium text-zinc-300">Radar • {nodes.length} items</span>
              </div>
              <button
                type="button"
                className="rv-icon-btn rv-icon-btn-xs text-zinc-400 hover:text-white rounded-none"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsHovered(false);
                  if (isOpen) {
                    onToggle();
                  }
                }}
                title="Hide Radar (M)"
              >
                <ChevronDown size={12} />
              </button>
            </div>

            {/* Radar SVG */}
            <svg
              ref={mapSvgRef}
              className="rv-minimap-svg"
              width={MAP_WIDTH}
              height={mapHeight}
              onClick={handleMapClick}
            >
              {/* World Origin Marker */}
              <rect
                x={worldToMapX(0) - 2}
                y={worldToMapY(0) - 2}
                width={4}
                height={4}
                fill="var(--accent-muted)"
                stroke="var(--accent)"
                strokeWidth={0.5}
              />

              {/* Render Nodes as Miniature Blocks */}
              {nodes.map((node) => {
                const nx = Math.round(worldToMapX(node.x));
                const ny = Math.round(worldToMapY(node.y));
                const nw = Math.max(3, Math.round(node.width * scale));
                const nh = Math.max(2, Math.round(node.height * scale));

                let fill = "rgba(148, 163, 184, 0.5)"; // slate
                if (node.type === "text" || node.type === "checklist") fill = "rgba(251, 191, 36, 0.6)"; // amber note
                else if (node.type === "palette") fill = "rgba(127, 176, 191, 0.6)"; // slate teal
                else if (node.type === "video") fill = "rgba(56, 189, 248, 0.6)"; // cyan

                return (
                  <rect
                    key={node.id}
                    x={nx}
                    y={ny}
                    width={nw}
                    height={nh}
                    fill={fill}
                  />
                );
              })}

              {/* Viewport Frustum Box (Draggable) */}
              <rect
                x={frustumX}
                y={frustumY}
                width={frustumW}
                height={frustumH}
                className="rv-minimap-frustum"
                onPointerDown={handleFrustumPointerDown}
                onPointerMove={handleFrustumPointerMove}
                onPointerUp={handleFrustumPointerUp}
              />
            </svg>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toggle Pill Button */}
      {!isVisible && (
        <motion.button
          key="minimap-toggle"
          type="button"
          className="rv-minimap-toggle-btn rounded-none"
          onClick={onToggle}
          title="Show Canvas Radar (Hover to view, M to pin)"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.12 }}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
        >
          <MapPin size={12} className="text-[var(--accent)]" />
          <span className="text-[11px] font-mono text-zinc-300">Radar</span>
        </motion.button>
      )}
    </div>
  );
});
