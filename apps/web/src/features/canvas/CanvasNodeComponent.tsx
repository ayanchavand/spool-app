import { useState, useRef, useEffect, useCallback, memo } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Lock, RotateCw, Palette, Copy, Check } from "lucide-react";
import type { CanvasNode, CanvasCrop } from "@reference-vault/shared";

import { buildMediaUrl, calculateStandardizedDimensions } from "../clip-feed/utils";

export interface CanvasNodeComponentProps {
  node: CanvasNode;
  libraryRoot: string;
  zoom: number;
  isSelected: boolean;
  isCropping?: boolean;
  onToggleCrop?: (cropping: boolean) => void;
  onSelect: (e: React.MouseEvent) => void;
  onUpdate: (updatedNode: CanvasNode) => void;
  onDelete: (nodeId: string) => void;
  onContextMenu: (e: React.MouseEvent, node: CanvasNode) => void;
  onDragDelta?: (deltaX: number, deltaY: number, e?: React.PointerEvent) => void;
  onDragEnd?: () => void;
  onDoubleClickNode?: (e: React.MouseEvent) => void;
}

type CropHandle = "n" | "s" | "e" | "w" | "nw" | "ne" | "se" | "sw" | "pan" | null;

export const CanvasNodeComponent = memo(function CanvasNodeComponent({
  node,
  libraryRoot,
  zoom,
  isSelected,
  isCropping: isCroppingProp,
  onToggleCrop,
  onSelect,
  onUpdate,
  onDelete,
  onContextMenu,
  onDragDelta,
  onDragEnd,
  onDoubleClickNode,
}: CanvasNodeComponentProps) {
  const prefersReducedMotion = useReducedMotion();
  const nodeVariants: { initial: any; animate: any; exit: any } = {
    initial: prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.85 },
    animate: prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 },
    exit: prefersReducedMotion
      ? { opacity: 0 }
      : {
          opacity: 0,
          scale: 0.88,
          transition: { duration: 0.12, ease: "easeOut" as const },
        },
  };
  const nodeTransition = prefersReducedMotion
    ? { duration: 0.15 }
    : {
        scale: { type: "spring" as const, stiffness: 450, damping: 30 },
        opacity: { duration: 0.15 },
        rotate: { duration: 0 },
      };

  const [isEditingText, setIsEditingText] = useState(false);
  const [textValue, setTextValue] = useState(node.text || "");
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);

  // Rotation State & Pointer Drag
  const [isRotating, setIsRotating] = useState(false);
  const [localRotation, setLocalRotation] = useState(node.rotation || 0);

  // Crop Mode State
  const [isCroppingLocal, setIsCroppingLocal] = useState(false);
  const isCropping = isCroppingProp !== undefined ? isCroppingProp : isCroppingLocal;

  const setIsCropping = (val: boolean | ((prev: boolean) => boolean)) => {
    const nextVal = typeof val === "function" ? val(isCropping) : val;
    setIsCroppingLocal(nextVal);
    onToggleCrop?.(nextVal);
  };

  // Crop Trimming State
  const [activeCropHandle, setActiveCropHandle] = useState<CropHandle>(null);
  const cropStartRef = useRef<{
    mouseX: number;
    mouseY: number;
    initialX: number;
    initialY: number;
    initialWidth: number;
    initialHeight: number;
    initialCrop: CanvasCrop;
    origW: number;
    origH: number;
  }>({
    mouseX: 0,
    mouseY: 0,
    initialX: 0,
    initialY: 0,
    initialWidth: 0,
    initialHeight: 0,
    initialCrop: { x: 0, y: 0, width: 1, height: 1 },
    origW: 0,
    origH: 0,
  });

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
  const [localCrop, setLocalCrop] = useState<CanvasCrop | undefined>(node.crop);
  const activeCropRef = useRef<CanvasCrop | undefined>(node.crop);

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

  useEffect(() => {
    setLocalCrop(node.crop);
    activeCropRef.current = node.crop;
  }, [node.crop]);

  useEffect(() => {
    setLocalRotation(node.rotation || 0);
  }, [node.rotation]);

  const localPosRef = useRef(localPos);
  localPosRef.current = localPos;

  // Base uncropped dimensions
  const isMediaNode = node.type === "image" || node.type === "video";
  const crop = node.crop;
  const hasCrop = Boolean(
    crop && (crop.width < 0.999 || crop.height < 0.999 || crop.x > 0.001 || crop.y > 0.001)
  );

  const origW = node.origWidth || (crop ? Math.round(node.width / crop.width) : node.width);
  const origH = node.origHeight || (crop ? Math.round(node.height / crop.height) : node.height);
  const currentCrop: CanvasCrop = localCrop || { x: 0, y: 0, width: 1, height: 1 };

  // Handle Drag Move (Normal Mode)
  const handlePointerDownMove = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (node.locked || isEditingText || isCropping) return;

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
        onDragDelta(deltaX, deltaY, e);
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
      const initialW = resizeStartRef.current.initialWidth;
      const initialH = resizeStartRef.current.initialHeight;
      const newWidth = Math.max(40, Math.round(initialW + deltaX));
      const scaleFactor = newWidth / initialW;
      const newHeight = Math.max(30, Math.round(initialH * scaleFactor));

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
      } catch {}
      if (wasDragging && onDragEnd) {
        onDragEnd();
      }
      if (wasResizing || !onDragEnd) {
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

  // Handle Resize Drag (Scales Node & Content)
  const handleResizePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || node.locked || isCropping) return;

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

  // Direct Crop Trimming Pointer Handlers
  const handleCropPointerDown = (e: React.PointerEvent, handle: CropHandle) => {
    if (e.button !== 0 || node.locked) return;
    e.stopPropagation();
    setActiveCropHandle(handle);
    cropStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      initialX: localPos.x,
      initialY: localPos.y,
      initialWidth: localPos.width,
      initialHeight: localPos.height,
      initialCrop: { ...currentCrop },
      origW,
      origH,
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleCropPointerMove = (e: React.PointerEvent) => {
    if (!activeCropHandle) return;
    e.stopPropagation();

    const handle = activeCropHandle;
    const deltaX = (e.clientX - cropStartRef.current.mouseX) / zoom;
    const deltaY = (e.clientY - cropStartRef.current.mouseY) / zoom;

    const {
      initialX,
      initialY,
      initialWidth,
      initialHeight,
      initialCrop,
      origW: baseW,
      origH: baseH,
    } = cropStartRef.current;

    let newX = initialX;
    let newY = initialY;
    let newWidth = initialWidth;
    let newHeight = initialHeight;
    let newCropX = initialCrop.x;
    let newCropY = initialCrop.y;
    let newCropW = initialCrop.width;
    let newCropH = initialCrop.height;

    const minW = Math.max(30, baseW * 0.05);
    const minH = Math.max(30, baseH * 0.05);

    if (handle === "pan") {
      const panDx = -deltaX / baseW;
      const panDy = -deltaY / baseH;
      newCropX = Math.max(0, Math.min(1 - initialCrop.width, initialCrop.x + panDx));
      newCropY = Math.max(0, Math.min(1 - initialCrop.height, initialCrop.y + panDy));
    } else {
      if (handle.includes("e")) {
        const maxAllowedW = baseW * (1 - initialCrop.x);
        newWidth = Math.max(minW, Math.min(maxAllowedW, initialWidth + deltaX));
        newCropW = newWidth / baseW;
      }
      if (handle.includes("w")) {
        const maxDelta = initialWidth - minW;
        const minDelta = -initialCrop.x * baseW;
        const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaX));
        newX = initialX + clampedDelta;
        newWidth = initialWidth - clampedDelta;
        newCropX = initialCrop.x + clampedDelta / baseW;
        newCropW = newWidth / baseW;
      }
      if (handle.includes("s")) {
        const maxAllowedH = baseH * (1 - initialCrop.y);
        newHeight = Math.max(minH, Math.min(maxAllowedH, initialHeight + deltaY));
        newCropH = newHeight / baseH;
      }
      if (handle.includes("n")) {
        const maxDelta = initialHeight - minH;
        const minDelta = -initialCrop.y * baseH;
        const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaY));
        newY = initialY + clampedDelta;
        newHeight = initialHeight - clampedDelta;
        newCropY = initialCrop.y + clampedDelta / baseH;
        newCropH = newHeight / baseH;
      }
    }

    const isFullUncropped =
      newCropW >= 0.999 && newCropH >= 0.999 && newCropX <= 0.001 && newCropY <= 0.001;

    const updatedCrop: CanvasCrop | undefined = isFullUncropped
      ? undefined
      : {
          x: Number(newCropX.toFixed(4)),
          y: Number(newCropY.toFixed(4)),
          width: Number(newCropW.toFixed(4)),
          height: Number(newCropH.toFixed(4)),
        };

    activeCropRef.current = updatedCrop;
    setLocalCrop(updatedCrop);

    setLocalPos({
      x: Math.round(newX),
      y: Math.round(newY),
      width: Math.round(newWidth),
      height: Math.round(newHeight),
    });
  };

  const handleCropPointerUp = (e: React.PointerEvent) => {
    if (activeCropHandle) {
      e.stopPropagation();
      setActiveCropHandle(null);
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}

      onUpdate({
        ...node,
        x: localPosRef.current.x,
        y: localPosRef.current.y,
        width: localPosRef.current.width,
        height: localPosRef.current.height,
        crop: activeCropRef.current,
      });
    }
  };

  // Image & Video natural aspect ratio synchronizer (Zero Black Space)
  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const naturalW = img.naturalWidth;
    const naturalH = img.naturalHeight;
    if (!naturalW || !naturalH) return;

    if (!node.crop && (!node.origWidth || Math.abs(node.width / node.height - naturalW / naturalH) > 0.02)) {
      const standard = calculateStandardizedDimensions(naturalW, naturalH, 380);
      onUpdate({
        ...node,
        width: standard.width,
        height: standard.height,
        origWidth: standard.width,
        origHeight: standard.height,
      });
    }
  };

  const handleVideoMetadata = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    video.play().catch(() => {});
    const naturalW = video.videoWidth;
    const naturalH = video.videoHeight;
    if (!naturalW || !naturalH) return;

    if (!node.crop && (!node.origWidth || Math.abs(node.width / node.height - naturalW / naturalH) > 0.02)) {
      const standard = calculateStandardizedDimensions(naturalW, naturalH, 380);
      onUpdate({
        ...node,
        width: standard.width,
        height: standard.height,
        origWidth: standard.width,
        origHeight: standard.height,
      });
    }
  };

  // Handle Rotation Drag
  const handleRotationPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || node.locked || isCropping) return;
    e.stopPropagation();
    setIsRotating(true);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleRotationPointerMove = (e: React.PointerEvent) => {
    if (!isRotating || !nodeRef.current) return;
    e.stopPropagation();
    const rect = nodeRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const dx = e.clientX - centerX;
    const dy = e.clientY - centerY;
    const rad = Math.atan2(dy, dx);
    let deg = Math.round(rad * (180 / Math.PI)) + 90;
    while (deg < 0) deg += 360;
    while (deg >= 360) deg -= 360;

    if (e.shiftKey) {
      deg = Math.round(deg / 15) * 15;
      if (deg >= 360) deg = 0;
    }

    setLocalRotation(deg);
  };

  const handleRotationPointerUp = (e: React.PointerEvent) => {
    if (isRotating) {
      e.stopPropagation();
      setIsRotating(false);
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      onUpdate({
        ...node,
        rotation: localRotation,
      });
    }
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

  const hasActiveAdjustments =
    Boolean(node.flipH) ||
    Boolean(node.flipV) ||
    Boolean(node.grayscale) ||
    Boolean(node.invert) ||
    Boolean(node.rotation && node.rotation !== 0) ||
    Boolean(hasCrop) ||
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
      width: origW,
      height: origH,
      origWidth: origW,
      origHeight: origH,
      flipH: false,
      flipV: false,
      grayscale: false,
      contrast: 100,
      invert: false,
      opacity: 1,
      rotation: 0,
      crop: undefined,
    });
  };

  const currentRotation = isRotating ? localRotation : node.rotation || 0;
  const uiScale = Math.min(2.5, Math.max(1, 1 / zoom));

  return (
    <motion.div
      ref={nodeRef}
      className={`rv-canvas-node ${isSelected ? "rv-canvas-node-selected" : ""} ${
        isCropping ? "rv-canvas-node-cropping" : ""
      } ${node.locked ? "rv-canvas-node-locked" : ""}`}
      style={{
        position: "absolute",
        left: `${localPos.x}px`,
        top: `${localPos.y}px`,
        width: `${localPos.width}px`,
        height: `${localPos.height}px`,
        zIndex: isSelected ? 10000 + (node.zIndex || 0) : (node.zIndex || 0),
        rotate: currentRotation,
      }}
      variants={nodeVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={nodeTransition}
      onPointerDown={handlePointerDownMove}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onContextMenu={(e) => onContextMenu(e, node)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClickNode?.(e);
      }}
    >
      {/* Rotation Handle (visible when selected & not locked & not cropping) */}
      {isSelected && !node.locked && !isCropping && (
        <div
          className="rv-canvas-rotation-handle-group"
          style={{
            position: "absolute",
            top: `${-26 * uiScale}px`,
            left: "50%",
            transform: `translateX(-50%) scale(${uiScale})`,
            transformOrigin: "bottom center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            zIndex: 60,
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div
            className={`rv-canvas-rotation-handle ${isRotating ? "rv-rotation-active" : ""}`}
            onPointerDown={handleRotationPointerDown}
            onPointerMove={handleRotationPointerMove}
            onPointerUp={handleRotationPointerUp}
            title="Drag to rotate (Shift to snap 15°)"
          >
            <RotateCw size={11} />
          </div>
          <div className="w-[1px] h-3 bg-[var(--accent-border)]" />
          {isRotating && (
            <div className="absolute -top-7 px-2 py-0.5 rounded-md bg-black/90 border border-[var(--accent-border)] text-[var(--accent)] font-mono text-[10px] font-bold shadow-lg pointer-events-none whitespace-nowrap">
              {localRotation}°
            </div>
          )}
        </div>
      )}

      {/* Locked Badge */}
      {node.locked && (
        <div
          className="rv-canvas-node-locked-badge"
          style={{
            transform: `scale(${uiScale})`,
            transformOrigin: "top right",
          }}
        >
          <Lock size={12} />
        </div>
      )}

      {/* Node Content */}
      {node.loading || (!node.relativePath && node.type !== "text" && node.type !== "palette") ? (
        <div className="rv-canvas-node-loading flex flex-col items-center justify-center h-full w-full bg-[#12141a]/90 border border-[var(--accent-border)] rounded-2xl overflow-hidden shadow-2xl select-none" style={{ position: "relative" }}>
          {/* Shimmer sweep */}
          <motion.div
            style={{
              position: "absolute",
              inset: 0,
              background: "linear-gradient(105deg, transparent 40%, var(--accent-subtle) 50%, transparent 60%)",
              backgroundSize: "200% 100%",
            }}
            animate={{ backgroundPosition: ["200% 0", "-200% 0"] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: "linear" }}
          />
          <div className="flex flex-col items-center gap-2 z-10 p-6">
            <div className="w-8 h-8 rounded-full border-2 border-[var(--accent-border)] border-t-[var(--accent)] animate-spin" />
            <span className="text-xs font-mono font-bold text-[var(--accent)]">Downloading...</span>
            <span className="text-[10px] font-mono text-white/40">Importing from web</span>
          </div>
        </div>
      ) : node.type === "palette" ? (
        <div
          className="rv-canvas-palette-card"
          style={{
            background: "rgba(15, 17, 24, 0.94)",
            backdropFilter: "blur(16px)",
            border: "1px solid var(--accent-border)",
          }}
        >
          <div className="rv-palette-header">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <Palette size={14} className="text-[var(--accent)] shrink-0" />
              {isEditingText ? (
                <input
                  autoFocus
                  type="text"
                  className="rv-palette-title-input"
                  value={textValue}
                  onChange={(e) => setTextValue(e.target.value)}
                  onBlur={handleSaveText}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveText();
                  }}
                />
              ) : (
                <span
                  className="rv-palette-title truncate"
                  title="Double click to rename palette"
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onDoubleClickNode?.(e);
                    if (!node.locked) setIsEditingText(true);
                  }}
                >
                  {textValue || "Color Palette"}
                </span>
              )}
            </div>

            <button
              type="button"
              className="rv-palette-copy-all-btn"
              title="Copy all HEX codes to clipboard"
              onClick={(e) => {
                e.stopPropagation();
                const allHex = (node.colors || []).join(", ");
                navigator.clipboard.writeText(allHex).catch(() => {});
                setCopiedHex("ALL");
                setTimeout(() => setCopiedHex(null), 1500);
              }}
            >
              {copiedHex === "ALL" ? (
                <>
                  <Check size={11} className="text-emerald-400 stroke-[3]" />
                  <span className="text-emerald-300">Copied!</span>
                </>
              ) : (
                <>
                  <Copy size={11} />
                  <span>Copy All</span>
                </>
              )}
            </button>
          </div>

          {/* Color Swatch Bars / Grid */}
          <div className="rv-palette-swatches-grid">
            {(node.colors || []).map((hex, idx) => {
              const isCopied = copiedHex === hex;
              return (
                <div
                  key={`${hex}-${idx}`}
                  className="rv-palette-swatch-cell"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigator.clipboard.writeText(hex).catch(() => {});
                    setCopiedHex(hex);
                    setTimeout(() => setCopiedHex(null), 1200);
                  }}
                  title={`Click to copy ${hex}`}
                >
                  <div
                    className="rv-palette-swatch-fill"
                    style={{ backgroundColor: hex }}
                  >
                    {isCopied && (
                      <div className="rv-swatch-copied-badge">
                        <Check size={12} className="stroke-[3] text-white drop-shadow" />
                      </div>
                    )}
                  </div>
                  <span className="rv-palette-swatch-hex">{hex}</span>
                </div>
              );
            })}
          </div>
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
        <div
          className={`rv-canvas-media-wrapper ${isCropping ? "cursor-grab active:cursor-grabbing" : ""}`}
          onPointerDown={isCropping ? (e) => handleCropPointerDown(e, "pan") : undefined}
          onPointerMove={isCropping ? handleCropPointerMove : undefined}
          onPointerUp={isCropping ? handleCropPointerUp : undefined}
        >
          <video
            src={mediaUrl}
            autoPlay
            muted
            loop
            playsInline
            className="rv-canvas-media-content absolute select-none pointer-events-none"
            style={{
              width: `${(1 / currentCrop.width) * 100}%`,
              height: `${(1 / currentCrop.height) * 100}%`,
              left: `-${(currentCrop.x / currentCrop.width) * 100}%`,
              top: `-${(currentCrop.y / currentCrop.height) * 100}%`,
              maxWidth: "none",
              maxHeight: "none",
              transform: mediaTransform,
              filter: mediaFilter,
              opacity: mediaOpacity,
              transition: "filter 0.15s ease, opacity 0.15s ease",
            }}
            onLoadedMetadata={handleVideoMetadata}
          />
        </div>
      ) : (
        <div
          className={`rv-canvas-media-wrapper ${isCropping ? "cursor-grab active:cursor-grabbing" : ""}`}
          onPointerDown={isCropping ? (e) => handleCropPointerDown(e, "pan") : undefined}
          onPointerMove={isCropping ? handleCropPointerMove : undefined}
          onPointerUp={isCropping ? handleCropPointerUp : undefined}
        >
          <img
            src={mediaUrl}
            alt={node.relativePath || "Reference image"}
            className="rv-canvas-media-content absolute select-none pointer-events-none"
            style={{
              width: `${(1 / currentCrop.width) * 100}%`,
              height: `${(1 / currentCrop.height) * 100}%`,
              left: `-${(currentCrop.x / currentCrop.width) * 100}%`,
              top: `-${(currentCrop.y / currentCrop.height) * 100}%`,
              maxWidth: "none",
              maxHeight: "none",
              transform: mediaTransform,
              filter: mediaFilter,
              opacity: mediaOpacity,
              transition: "filter 0.15s ease, opacity 0.15s ease",
            }}
            draggable={false}
            onLoad={handleImageLoad}
            onError={(e) => {
              (e.target as HTMLImageElement).src =
                "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect width='100' height='100' fill='%23222'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23666' font-size='12'%3EMedia Missing%3C/text%3E%3C/svg%3E";
            }}
          />
        </div>
      )}

      {/* Direct Trimming Handles (visible when isCropping is active) */}
      {isCropping && isMediaNode && (
        <>
          {/* Edge Handles */}
          <div
            className="rv-canvas-crop-handle rv-crop-handle-n"
            style={{ transform: `translateX(-50%) scale(${uiScale})` }}
            onPointerDown={(e) => handleCropPointerDown(e, "n")}
            onPointerMove={handleCropPointerMove}
            onPointerUp={handleCropPointerUp}
            title="Trim Top"
          />
          <div
            className="rv-canvas-crop-handle rv-crop-handle-s"
            style={{ transform: `translateX(-50%) scale(${uiScale})` }}
            onPointerDown={(e) => handleCropPointerDown(e, "s")}
            onPointerMove={handleCropPointerMove}
            onPointerUp={handleCropPointerUp}
            title="Trim Bottom"
          />
          <div
            className="rv-canvas-crop-handle rv-crop-handle-w"
            style={{ transform: `translateY(-50%) scale(${uiScale})` }}
            onPointerDown={(e) => handleCropPointerDown(e, "w")}
            onPointerMove={handleCropPointerMove}
            onPointerUp={handleCropPointerUp}
            title="Trim Left"
          />
          <div
            className="rv-canvas-crop-handle rv-crop-handle-e"
            style={{ transform: `translateY(-50%) scale(${uiScale})` }}
            onPointerDown={(e) => handleCropPointerDown(e, "e")}
            onPointerMove={handleCropPointerMove}
            onPointerUp={handleCropPointerUp}
            title="Trim Right"
          />

          {/* Corner Handles */}
          <div
            className="rv-canvas-crop-handle rv-crop-handle-nw"
            style={{ transform: `scale(${uiScale})` }}
            onPointerDown={(e) => handleCropPointerDown(e, "nw")}
            onPointerMove={handleCropPointerMove}
            onPointerUp={handleCropPointerUp}
            title="Trim Top-Left"
          />
          <div
            className="rv-canvas-crop-handle rv-crop-handle-ne"
            style={{ transform: `scale(${uiScale})` }}
            onPointerDown={(e) => handleCropPointerDown(e, "ne")}
            onPointerMove={handleCropPointerMove}
            onPointerUp={handleCropPointerUp}
            title="Trim Top-Right"
          />
          <div
            className="rv-canvas-crop-handle rv-crop-handle-se"
            style={{ transform: `scale(${uiScale})` }}
            onPointerDown={(e) => handleCropPointerDown(e, "se")}
            onPointerMove={handleCropPointerMove}
            onPointerUp={handleCropPointerUp}
            title="Trim Bottom-Right"
          />
          <div
            className="rv-canvas-crop-handle rv-crop-handle-sw"
            style={{ transform: `scale(${uiScale})` }}
            onPointerDown={(e) => handleCropPointerDown(e, "sw")}
            onPointerMove={handleCropPointerMove}
            onPointerUp={handleCropPointerUp}
            title="Trim Bottom-Left"
          />

          {/* Pan / Crop Hint Badge */}
          <div
            className="rv-crop-pan-hint"
            style={{
              transform: `translateX(-50%) scale(${uiScale})`,
              transformOrigin: "top center",
              bottom: `${-28 * uiScale}px`,
            }}
          >
            Drag edges to trim • Drag image to pan • E to exit
          </div>
        </>
      )}

      {/* Resize Handle (visible when selected & not locked & not cropping) */}
      {isSelected && !node.locked && !isCropping && (
        <div
          className="rv-canvas-resize-handle"
          style={{
            transform: `scale(${uiScale})`,
            transformOrigin: "bottom right",
          }}
          onPointerDown={handleResizePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          title="Drag to resize"
        />
      )}
    </motion.div>
  );
}, (prev, next) => {
  return (
    prev.node.id === next.node.id &&
    prev.node.x === next.node.x &&
    prev.node.y === next.node.y &&
    prev.node.width === next.node.width &&
    prev.node.height === next.node.height &&
    prev.node.rotation === next.node.rotation &&
    prev.node.opacity === next.node.opacity &&
    prev.node.locked === next.node.locked &&
    prev.node.zIndex === next.node.zIndex &&
    prev.node.text === next.node.text &&
    prev.node.fontSize === next.node.fontSize &&
    prev.node.color === next.node.color &&
    prev.node.bold === next.node.bold &&
    prev.node.italic === next.node.italic &&
    prev.node.grayscale === next.node.grayscale &&
    prev.node.contrast === next.node.contrast &&
    prev.node.invert === next.node.invert &&
    prev.node.flipH === next.node.flipH &&
    prev.node.flipV === next.node.flipV &&
    prev.node.crop === next.node.crop &&
    prev.node.colors === next.node.colors &&
    prev.node.relativePath === next.node.relativePath &&
    prev.node.loading === next.node.loading &&
    prev.isSelected === next.isSelected &&
    prev.isCropping === next.isCropping &&
    prev.zoom === next.zoom &&
    prev.libraryRoot === next.libraryRoot &&
    prev.onSelect === next.onSelect &&
    prev.onUpdate === next.onUpdate &&
    prev.onDelete === next.onDelete &&
    prev.onContextMenu === next.onContextMenu &&
    prev.onDragDelta === next.onDragDelta &&
    prev.onDragEnd === next.onDragEnd &&
    prev.onDoubleClickNode === next.onDoubleClickNode &&
    prev.onToggleCrop === next.onToggleCrop
  );
});
