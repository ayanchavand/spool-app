import { useState, useRef, useEffect, useCallback } from "react";
import {
  Lock,
  FileText,
  Image as ImageIcon,
  Video as VideoIcon,
  Trash2,
  Bold,
  Italic,
  Type,
  FlipHorizontal,
  FlipVertical,
  Contrast,
  SunMedium,
  Eclipse,
  RotateCcw,
  Eye,
  Loader2,
} from "lucide-react";
import type { CanvasNode } from "@reference-vault/shared";

import { buildMediaUrl, calculateStandardizedDimensions } from "../clip-feed/utils";

export interface CanvasNodeComponentProps {
  node: CanvasNode;
  libraryRoot: string;
  zoom: number;
  isSelected: boolean;
  onSelect: (e: React.MouseEvent) => void;
  onUpdate: (updatedNode: CanvasNode) => void;
  onDelete: (nodeId: string) => void;
  onContextMenu: (e: React.MouseEvent, node: CanvasNode) => void;
  onDragDelta?: (deltaX: number, deltaY: number) => void;
  onDragEnd?: () => void;
  onDoubleClickNode?: (e: React.MouseEvent) => void;
}

export function CanvasNodeComponent({
  node,
  libraryRoot,
  zoom,
  isSelected,
  onSelect,
  onUpdate,
  onDelete,
  onContextMenu,
  onDragDelta,
  onDragEnd,
  onDoubleClickNode,
}: CanvasNodeComponentProps) {
  const [isEditingText, setIsEditingText] = useState(false);
  const [textValue, setTextValue] = useState(node.text || "");
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);

  const nodeRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; initialX: number; initialY: number }>({
    mouseX: 0,
    mouseY: 0,
    initialX: 0,
    initialY: 0,
  });
  const resizeStartRef = useRef<{ mouseX: number; mouseY: number; initialWidth: number; initialHeight: number }>({
    mouseX: 0,
    mouseY: 0,
    initialWidth: 0,
    initialHeight: 0,
  });
  const [localPos, setLocalPos] = useState({
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
  });

  useEffect(() => {
    setTextValue(node.text || "");
  }, [node.text]);

  useEffect(() => {
    setLocalPos({
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
    });
  }, [node.x, node.y, node.width, node.height]);

  const localPosRef = useRef(localPos);
  localPosRef.current = localPos;

  // Handle Drag Move
  const handlePointerDownMove = (e: React.PointerEvent) => {
    if (e.button !== 0) return; // Only left click drag
    if (node.locked || isEditingText) return;

    e.stopPropagation();
    onSelect(e);

    setIsDragging(true);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      initialX: localPos.x,
      initialY: localPos.y,
    };

    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isDragging) {
      e.stopPropagation();
      const deltaX = Math.round((e.clientX - dragStartRef.current.mouseX) / zoom);
      const deltaY = Math.round((e.clientY - dragStartRef.current.mouseY) / zoom);

      if (onDragDelta) {
        onDragDelta(deltaX, deltaY);
      } else {
        setLocalPos((prev) => ({
          ...prev,
          x: Math.round(dragStartRef.current.initialX + deltaX),
          y: Math.round(dragStartRef.current.initialY + deltaY),
        }));
      }
    } else if (isResizing) {
      e.stopPropagation();
      const deltaX = (e.clientX - resizeStartRef.current.mouseX) / zoom;
      const deltaY = (e.clientY - resizeStartRef.current.mouseY) / zoom;
      const newWidth = Math.max(100, Math.round(resizeStartRef.current.initialWidth + deltaX));
      const newHeight = Math.max(60, Math.round(resizeStartRef.current.initialHeight + deltaY));
      setLocalPos((prev) => ({
        ...prev,
        width: newWidth,
        height: newHeight,
      }));
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (isDragging || isResizing) {
      e.stopPropagation();
      const wasDragging = isDragging;
      const wasResizing = isResizing;
      setIsDragging(false);
      setIsResizing(false);
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture release error
      }
      if (wasDragging && onDragEnd) {
        onDragEnd();
      }
      if (wasResizing || !onDragEnd) {
        // Commit final position & size to parent board state
        onUpdate({
          ...node,
          x: localPosRef.current.x,
          y: localPosRef.current.y,
          width: localPosRef.current.width,
          height: localPosRef.current.height,
        });
      }
    }
  };

  // Handle Resize Drag
  const handleResizePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (node.locked) return;

    e.stopPropagation();
    setIsResizing(true);
    resizeStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      initialWidth: localPos.width,
      initialHeight: localPos.height,
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleSaveText = () => {
    setIsEditingText(false);
    if (textValue !== node.text) {
      onUpdate({
        ...node,
        text: textValue,
      });
    }
  };

  const mediaUrl = node.relativePath
    ? buildMediaUrl(libraryRoot, node.relativePath)
    : "";

  const noteColor = node.color || "#fbbf24";

  const isMediaNode = node.type === "image" || node.type === "video";
  const hasActiveAdjustments =
    Boolean(node.flipH) ||
    Boolean(node.flipV) ||
    Boolean(node.grayscale) ||
    Boolean(node.invert) ||
    (node.contrast !== undefined && node.contrast !== 100) ||
    (node.opacity !== undefined && node.opacity < 1);

  const mediaTransform = [
    node.flipH ? "scaleX(-1)" : "",
    node.flipV ? "scaleY(-1)" : "",
  ]
    .filter(Boolean)
    .join(" ") || undefined;

  const mediaFilter = [
    node.grayscale ? "grayscale(100%)" : "",
    node.contrast && node.contrast !== 100 ? `contrast(${node.contrast}%)` : "",
    node.invert ? "invert(100%)" : "",
  ]
    .filter(Boolean)
    .join(" ") || undefined;

  const mediaOpacity = node.opacity !== undefined ? node.opacity : 1;

  const handleCycleOpacity = (e: React.MouseEvent) => {
    e.stopPropagation();
    const cur = node.opacity !== undefined ? node.opacity : 1;
    let next = 1;
    if (cur > 0.8) next = 0.75;
    else if (cur > 0.6) next = 0.5;
    else if (cur > 0.3) next = 0.25;
    else next = 1;
    onUpdate({ ...node, opacity: next });
  };

  const handleResetAdjustments = (e: React.MouseEvent) => {
    e.stopPropagation();
    onUpdate({
      ...node,
      flipH: false,
      flipV: false,
      grayscale: false,
      contrast: 100,
      invert: false,
      opacity: 1,
    });
  };

  return (
    <div
      ref={nodeRef}
      className={`rv-canvas-node ${isSelected ? "rv-canvas-node-selected" : ""} ${
        node.locked ? "rv-canvas-node-locked" : ""
      }`}
      style={{
        position: "absolute",
        left: `${localPos.x}px`,
        top: `${localPos.y}px`,
        width: `${localPos.width}px`,
        height: `${localPos.height}px`,
        zIndex: isSelected ? 10000 + (node.zIndex || 0) : (node.zIndex || 0),
        transform: node.rotation ? `rotate(${node.rotation}deg)` : undefined,
      }}
      onPointerDown={handlePointerDownMove}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onContextMenu={(e) => onContextMenu(e, node)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClickNode?.(e);
      }}
    >
      {/* Locked Badge or Floating Action Toolbar when selected */}
      {isSelected ? (
        <div className="rv-node-action-toolbar" onPointerDown={(e) => e.stopPropagation()}>
          {node.type === "text" ? (
            <>
              {/* Bold Toggle */}
              <button
                type="button"
                className={`rv-node-action-btn ${node.bold ? "rv-action-active" : ""}`}
                title="Toggle Bold"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdate({ ...node, bold: !node.bold });
                }}
              >
                <Bold size={12} />
              </button>

              {/* Italic Toggle */}
              <button
                type="button"
                className={`rv-node-action-btn ${node.italic ? "rv-action-active" : ""}`}
                title="Toggle Italic"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdate({ ...node, italic: !node.italic });
                }}
              >
                <Italic size={12} />
              </button>

              <div className="rv-node-toolbar-divider" />

              {/* Font Size Selector */}
              <div className="rv-node-size-group">
                {[14, 16, 20, 24].map((size) => (
                  <button
                    key={size}
                    type="button"
                    className={`rv-node-size-btn ${
                      (node.fontSize || 16) === size ? "rv-size-active" : ""
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdate({ ...node, fontSize: size });
                    }}
                    title={`Text Size: ${size}px`}
                  >
                    {size === 14 ? "14" : size === 16 ? "16" : size === 20 ? "20" : "24"}
                  </button>
                ))}
              </div>

              <div className="rv-node-toolbar-divider" />

              {/* Sticky Note Color Swatches */}
              <div className="rv-node-color-palette">
                {["#fbbf24", "#38bdf8", "#34d399", "#c084fc", "#f43f5e", "#ffffff"].map(
                  (hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`rv-node-color-swatch ${
                        node.color === hex ? "rv-swatch-active" : ""
                      }`}
                      style={{ backgroundColor: hex }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdate({ ...node, color: hex });
                      }}
                      title="Change Note Color"
                    />
                  )
                )}
              </div>
            </>
          ) : isMediaNode ? (
            <>
              {/* Flip Horizontal */}
              <button
                type="button"
                className={`rv-node-action-btn ${node.flipH ? "rv-action-active" : ""}`}
                title="Flip Horizontal (H) — Check proportions & silhouette"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdate({ ...node, flipH: !node.flipH });
                }}
              >
                <FlipHorizontal size={13} />
              </button>

              {/* Flip Vertical */}
              <button
                type="button"
                className={`rv-node-action-btn ${node.flipV ? "rv-action-active" : ""}`}
                title="Flip Vertical (V) — Check upside-down values"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdate({ ...node, flipV: !node.flipV });
                }}
              >
                <FlipVertical size={13} />
              </button>

              <div className="rv-node-toolbar-divider" />

              {/* Grayscale Toggle */}
              <button
                type="button"
                className={`rv-node-action-btn ${node.grayscale ? "rv-action-active" : ""}`}
                title="Toggle Grayscale (Alt+G) — Check tonal values"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdate({ ...node, grayscale: !node.grayscale });
                }}
              >
                <Contrast size={13} />
              </button>

              {/* High Contrast / Value Check */}
              <button
                type="button"
                className={`rv-node-action-btn ${(node.contrast || 100) > 120 ? "rv-action-active" : ""}`}
                title="Toggle High Contrast (Alt+C) — Isolate shadow shapes"
                onClick={(e) => {
                  e.stopPropagation();
                  const isHigh = (node.contrast || 100) > 120;
                  onUpdate({ ...node, contrast: isHigh ? 100 : 160 });
                }}
              >
                <SunMedium size={13} />
              </button>

              {/* Invert Colors */}
              <button
                type="button"
                className={`rv-node-action-btn ${node.invert ? "rv-action-active" : ""}`}
                title="Invert Colors (Alt+I) — Negative space check"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdate({ ...node, invert: !node.invert });
                }}
              >
                <Eclipse size={13} />
              </button>

              {/* Opacity Cycle (100% -> 75% -> 50% -> 25%) */}
              <button
                type="button"
                className={`rv-node-action-btn ${(node.opacity !== undefined && node.opacity < 1) ? "rv-action-active" : ""}`}
                title={`Opacity: ${Math.round(mediaOpacity * 100)}% (Click to cycle)`}
                onClick={handleCycleOpacity}
              >
                <Eye size={13} />
                {(node.opacity !== undefined && node.opacity < 1) && (
                  <span className="rv-node-opacity-badge">{Math.round(mediaOpacity * 100)}%</span>
                )}
              </button>

              {/* Reset adjustments if any active */}
              {hasActiveAdjustments && (
                <button
                  type="button"
                  className="rv-node-action-btn rv-node-action-reset"
                  title="Reset All Adjustments"
                  onClick={handleResetAdjustments}
                >
                  <RotateCcw size={12} />
                </button>
              )}
            </>
          ) : null}

          <div className="rv-node-toolbar-divider" />

          {/* Delete Node Button */}
          <button
            type="button"
            className="rv-node-action-btn rv-node-action-delete"
            title="Remove element (Delete / Backspace)"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(node.id);
            }}
          >
            <Trash2 size={12} />
          </button>
        </div>
      ) : node.locked ? (
        <div className="rv-canvas-node-locked-badge">
          <Lock size={12} />
        </div>
      ) : null}

      {/* Node Content */}
      {node.loading || (!node.relativePath && node.type !== "text") ? (
        <div className="rv-canvas-node-loading flex flex-col items-center justify-center h-full w-full bg-[#12141a]/90 border border-amber-500/40 rounded-2xl p-6 text-center shadow-2xl backdrop-blur-xl animate-pulse select-none">
          <Loader2 className="w-8 h-8 text-amber-400 animate-spin mb-2.5" />
          <span className="text-xs font-mono font-bold text-amber-300">Downloading Image...</span>
          <span className="text-[10px] font-mono text-white/50 mt-1">Importing from web URL</span>
        </div>
      ) : node.type === "text" ? (
        <div
          className="rv-canvas-text-note"
          style={{
            borderLeft: `3px solid ${noteColor}`,
            background: "rgba(18, 18, 24, 0.82)",
            backdropFilter: "blur(12px)",
          }}
        >
          {isEditingText ? (
            <textarea
              autoFocus
              className="rv-canvas-text-editor"
              style={{
                fontSize: `${node.fontSize || 16}px`,
                fontWeight: node.bold ? "bold" : "normal",
                fontStyle: node.italic ? "italic" : "normal",
                color: node.color === "#ffffff" ? "#f3f4f6" : noteColor,
              }}
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              onBlur={handleSaveText}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  handleSaveText();
                }
              }}
              placeholder="Type note..."
            />
          ) : (
            <div
              className="rv-canvas-text-body"
              style={{
                fontSize: `${node.fontSize || 16}px`,
                fontWeight: node.bold ? "bold" : "normal",
                fontStyle: node.italic ? "italic" : "normal",
                color: node.color === "#ffffff" ? "#f3f4f6" : noteColor,
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onDoubleClickNode?.(e);
                if (!node.locked) setIsEditingText(true);
              }}
            >
              {textValue ? (
                textValue
              ) : (
                <span className="rv-canvas-text-placeholder">Double click to add text...</span>
              )}
            </div>
          )}
        </div>
      ) : node.type === "video" ? (
        <div className="rv-canvas-media-wrapper">
          <video
            src={mediaUrl}
            autoPlay
            muted
            loop
            playsInline
            className="rv-canvas-media-content"
            style={{
              transform: mediaTransform,
              filter: mediaFilter,
              opacity: mediaOpacity,
              transition: "transform 0.15s ease, filter 0.15s ease, opacity 0.15s ease",
            }}
            onLoadedMetadata={(e) => {
              const video = e.currentTarget;
              video.play().catch(() => {});
            }}
          />
        </div>
      ) : (
        <div className="rv-canvas-media-wrapper">
          <img
            src={mediaUrl}
            alt={node.relativePath || "Reference image"}
            className="rv-canvas-media-content"
            style={{
              transform: mediaTransform,
              filter: mediaFilter,
              opacity: mediaOpacity,
              transition: "transform 0.15s ease, filter 0.15s ease, opacity 0.15s ease",
            }}
            draggable={false}
            onError={(e) => {
              // Fallback placeholder if image stream fails
              (e.target as HTMLImageElement).src =
                "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect width='100' height='100' fill='%23222'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23666' font-size='12'%3EMedia Missing%3C/text%3E%3C/svg%3E";
            }}
          />
        </div>
      )}

      {/* Resize Handle (visible when selected & not locked) */}
      {isSelected && !node.locked && (
        <div
          className="rv-canvas-resize-handle"
          onPointerDown={handleResizePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          title="Drag to resize"
        />
      )}
    </div>
  );
}
