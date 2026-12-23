import { useState, useRef, useEffect, useCallback, memo } from "react";
import { CanvasVideoControls } from "./CanvasVideoControls";
import { CanvasChecklistBody } from "./CanvasChecklistBody";
import { registerVideoElement } from "./canvasVideoRegistry";
import { motion, useReducedMotion } from "framer-motion";
import { Lock, RotateCw, Palette, Copy, Check, Pause } from "lucide-react";
import { PausableGif } from "../../components/media/PausableGif";
import type { CanvasNode, CanvasCrop } from "@reference-vault/shared";

import { buildMediaUrl, buildThumbnailUrl, calculateStandardizedDimensions } from "../clip-feed/utils";

export interface CanvasNodeComponentProps {
  node: CanvasNode;
  libraryRoot: string;
  zoom: number;
  isSelected: boolean;
  isCropping?: boolean;
  onToggleCrop?: (cropping: boolean, nodeId: string) => void;
  /** Receives the node id so the parent can pass one stable callback for every node. */
  onSelect: (e: React.MouseEvent, nodeId: string) => void;
  onUpdate: (updatedNode: CanvasNode) => void;
  onDelete: (nodeId: string) => void;
  onContextMenu: (e: React.MouseEvent, node: CanvasNode) => void;
  onDragDelta?: (deltaX: number, deltaY: number, e?: React.PointerEvent) => void;
  onDragEnd?: () => void;
  onDoubleClickNode?: (e: React.MouseEvent, nodeId: string) => void;
  /** Show per-node resize/rotate handles (false while part of a multi-selection). */
  showTransformHandles?: boolean;
  /**
   * Far outside the viewport: render an empty placeholder (media unloaded). The
   * component stays mounted so no exit/enter animation plays while panning.
   */
  culled?: boolean;
  /** View-only lock: selection still works, but drag/resize/rotate/crop/text edits are off. */
  readOnly?: boolean;
  /** Focus view: everything except the focused node is dimmed and click-through. */
  dimmed?: boolean;
  /** Find on board: this node matches the search (`current` = the one the camera is on). */
  highlight?: "match" | "current";
  /** Frame rate used for frame stepping (video nodes). */
  fps?: number;
  /** Pointer rested on the node for a moment (`null` = left): drives the info tooltip. */
  onHoverInfo?: (node: CanvasNode | null, clientX: number, clientY: number) => void;
  /** "Relink…" on the missing-media placeholder. */
  onRelink?: (node: CanvasNode) => void;
}

type CropHandle = "n" | "s" | "e" | "w" | "nw" | "ne" | "se" | "sw" | "pan" | null;
type ResizeHandle = "n" | "s" | "e" | "w" | "nw" | "ne" | "se" | "sw";

const RESIZE_HANDLES: ResizeHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const RESIZE_CURSORS: Record<ResizeHandle, string> = {
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
};
/** On-screen long edge (CSS px) above which the full-resolution image is loaded. */
const LOD_FULL_THRESHOLD_PX = 400;
/** Hysteresis: once full-res, stay until the node shrinks below this. */
const LOD_RELEASE_PX = 320;
const MIN_NODE_W = 40;
const MIN_NODE_H = 30;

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
  showTransformHandles = true,
  culled = false,
  readOnly = false,
  dimmed = false,
  highlight,
  fps,
  onHoverInfo,
  onRelink,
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
    onToggleCrop?.(nextVal, node.id);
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
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverPosRef = useRef({ x: 0, y: 0 });
  const clearHover = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    onHoverInfo?.(null, 0, 0);
  };
  useEffect(
    () => () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    },
    []
  );
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; initialX: number; initialY: number }>({
    mouseX: 0,
    mouseY: 0,
    initialX: 0,
    initialY: 0,
  });
  const resizeStartRef = useRef<{
    mouseX: number;
    mouseY: number;
    x: number;
    y: number;
    w: number;
    h: number;
    handle: ResizeHandle;
  }>({
    mouseX: 0,
    mouseY: 0,
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    handle: "se",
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
    onSelect(e, node.id);
    // View-only: the node can be selected (focus, compare, inspect) but never moved.
    if (readOnly) return;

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
      setLocalPos(computeResize(e));
    }
  };

  /**
   * Resize from any of the 8 handles in the node's own (rotated) frame, keeping the
   * opposite edge/corner fixed in world space. Media keeps its aspect ratio by
   * default and notes resize freely; holding Shift inverts that.
   */
  const computeResize = (e: React.PointerEvent) => {
    const s = resizeStartRef.current;
    const dxw = (e.clientX - s.mouseX) / zoom;
    const dyw = (e.clientY - s.mouseY) / zoom;
    const theta = ((node.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    // World delta → node-local delta
    const ldx = dxw * cos + dyw * sin;
    const ldy = -dxw * sin + dyw * cos;

    const hx = s.handle.includes("e") ? 1 : s.handle.includes("w") ? -1 : 0;
    const hy = s.handle.includes("s") ? 1 : s.handle.includes("n") ? -1 : 0;

    let w = s.w + hx * ldx;
    let h = s.h + hy * ldy;

    const lockByDefault = node.type !== "text" && node.type !== "checklist";
    const lockAspect = e.shiftKey ? !lockByDefault : lockByDefault;
    if (lockAspect && s.w > 0 && s.h > 0) {
      const ratio = s.w / s.h;
      if (hx !== 0 && hy !== 0) {
        const scale = Math.max(w / s.w, h / s.h);
        w = s.w * scale;
        h = s.h * scale;
      } else if (hx !== 0) {
        h = w / ratio;
      } else {
        w = h * ratio;
      }
      const k = Math.max(1, MIN_NODE_W / w, MIN_NODE_H / h);
      w *= k;
      h *= k;
    } else {
      w = Math.max(MIN_NODE_W, w);
      h = Math.max(MIN_NODE_H, h);
    }

    // Keep the anchor (opposite side; centre on the free axis) fixed in world space.
    const rot = (vx: number, vy: number) => ({ x: vx * cos - vy * sin, y: vx * sin + vy * cos });
    const a0 = rot((-hx * s.w) / 2, (-hy * s.h) / 2);
    const a1 = rot((-hx * w) / 2, (-hy * h) / 2);
    const cx = s.x + s.w / 2 + a0.x - a1.x;
    const cy = s.y + s.h / 2 + a0.y - a1.y;

    return {
      x: Math.round(cx - w / 2),
      y: Math.round(cy - h / 2),
      width: Math.round(w),
      height: Math.round(h),
    };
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
        const next = localPosRef.current;
        const s = resizeStartRef.current;
        // Keep the uncropped source size in step with the new frame so crops stay valid.
        const scaleW = wasResizing && s.w > 0 ? next.width / s.w : 1;
        const scaleH = wasResizing && s.h > 0 ? next.height / s.h : 1;
        onUpdate({
          ...node,
          x: next.x,
          y: next.y,
          width: next.width,
          height: next.height,
          ...(wasResizing && node.origWidth ? { origWidth: Math.round(node.origWidth * scaleW) } : {}),
          ...(wasResizing && node.origHeight ? { origHeight: Math.round(node.origHeight * scaleH) } : {}),
        });
      }
    }
  };

  // Handle Resize Drag (Scales Node & Content)
  const handleResizePointerDown = (e: React.PointerEvent, handle: ResizeHandle) => {
    if (e.button !== 0 || node.locked || isCropping) return;

    e.stopPropagation();
    setIsResizing(true);
    resizeStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      x: localPos.x,
      y: localPos.y,
      w: localPos.width,
      h: localPos.height,
      handle,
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
    video.playbackRate = node.playbackRate ?? 1;
    if (!node.paused) video.play().catch(() => {});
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

  // Missing media renders a placeholder element instead of swapping the <img>
  // src: a swapped-in placeholder image would fire onLoad with its own size and
  // permanently reshape the node (and autosave that to disk).
  const [mediaFailed, setMediaFailed] = useState(false);
  // Level of detail: small-on-screen images use a cached thumbnail; the full image
  // loads when zoomed in and only replaces the thumbnail once it has decoded.
  const [thumbFailed, setThumbFailed] = useState(false);
  const [fullReady, setFullReady] = useState(false);
  useEffect(() => {
    setMediaFailed(false);
    setThumbFailed(false);
    setFullReady(false);
  }, [mediaUrl]);
  const isGifMedia = /\.gif$/i.test(node.relativePath || "");
  const lodFullRef = useRef(false);
  const lodDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const renderedLongEdge =
    Math.max(localPos.width / Math.max(0.01, currentCrop.width), localPos.height / Math.max(0.01, currentCrop.height)) * zoom;
  const wantFullRes =
    isCropping || isGifMedia || renderedLongEdge > (lodFullRef.current ? LOD_RELEASE_PX : LOD_FULL_THRESHOLD_PX);
  lodFullRef.current = wantFullRes;
  useEffect(() => {
    if (!wantFullRes) setFullReady(false);
  }, [wantFullRes]);
  const thumbSize = Math.min(1200, Math.max(60, Math.round((LOD_FULL_THRESHOLD_PX * lodDpr) / 100) * 100));
  const thumbUrl = node.relativePath
    ? `${buildThumbnailUrl(libraryRoot, node.relativePath)}&size=${thumbSize}`
    : "";
  const showThumbLayer = !isGifMedia && !thumbFailed && Boolean(thumbUrl) && !(wantFullRes && fullReady);
  const showFullLayer = wantFullRes || thumbFailed || isGifMedia;

  const noteColor = node.color || "#fbbf24";
  // Light themes blend the note color toward the text color so it stays readable.
  const noteTextColor = `color-mix(in srgb, ${node.color === "#ffffff" ? "#f3f4f6" : noteColor} var(--note-color-share, 100%), var(--text-primary))`;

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

  const mediaImgStyle: React.CSSProperties = {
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
  };

  // ── Video playback (persisted per node) ─────────────────────────────────
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const [inView, setInView] = useState(true);
  const setVideoRef = useCallback(
    (el: HTMLVideoElement | null) => {
      videoElRef.current = el;
      registerVideoElement(node.id, el);
    },
    [node.id]
  );
  const isVideoNode = node.type === "video";
  const hasLoopPoints = node.loopStart !== undefined || node.loopEnd !== undefined;
  const wantPlay = !node.paused && inView && !culled && !mediaFailed;

  useEffect(() => {
    const v = videoElRef.current;
    if (!v) return;
    if (wantPlay) v.play().catch(() => {});
    else v.pause();
  }, [wantPlay, mediaUrl, culled]);

  useEffect(() => {
    const v = videoElRef.current;
    if (v) v.playbackRate = node.playbackRate ?? 1;
  }, [node.playbackRate, mediaUrl, culled]);

  // Loop in/out points: frame-accurate wrap (the native `loop` flag is off while set).
  useEffect(() => {
    const v = videoElRef.current;
    if (!v || !isVideoNode || !hasLoopPoints) return;
    const start = node.loopStart ?? 0;
    let raf = 0;
    const tick = () => {
      const end = node.loopEnd ?? (Number.isFinite(v.duration) ? v.duration : Infinity);
      if (!v.paused && (v.currentTime >= end || v.currentTime < start - 0.05)) v.currentTime = start;
      raf = requestAnimationFrame(tick);
    };
    const onEnded = () => {
      v.currentTime = start;
      if (wantPlay) v.play().catch(() => {});
    };
    v.addEventListener("ended", onEnded);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      v.removeEventListener("ended", onEnded);
    };
  }, [isVideoNode, hasLoopPoints, node.loopStart, node.loopEnd, wantPlay, culled, mediaUrl]);

  // Videos scrolled out of the visible area stop decoding until they come back.
  useEffect(() => {
    const el = nodeRef.current;
    if (!isVideoNode || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      if (last) setInView(last.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [isVideoNode, culled]);

  const currentRotation = isRotating ? localRotation : node.rotation || 0;
  const uiScale = Math.min(2.5, Math.max(1, 1 / zoom));

  // Once a node has been culled, it re-appears without the spring pop-in.
  const skipEnterAnimationRef = useRef(false);
  if (culled) {
    skipEnterAnimationRef.current = true;
    return <div className="rv-canvas-node-culled" aria-hidden="true" style={{ display: "none" }} />;
  }

  return (
    <motion.div
      ref={nodeRef}
      className={`rv-canvas-node ${isSelected ? "rv-canvas-node-selected" : ""} ${
        isCropping ? "rv-canvas-node-cropping" : ""
      } ${node.locked ? "rv-canvas-node-locked" : ""} ${dimmed ? "rv-canvas-node-dimmed" : ""} ${
        highlight === "current"
          ? "rv-canvas-node-match-current"
          : highlight === "match"
            ? "rv-canvas-node-match"
            : ""
      }`}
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
      initial={skipEnterAnimationRef.current ? false : "initial"}
      animate="animate"
      exit="exit"
      transition={nodeTransition}
      onPointerDown={(e) => {
        clearHover();
        handlePointerDownMove(e);
      }}
      onPointerMove={(e) => {
        handlePointerMove(e);
        hoverPosRef.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerEnter={(e) => {
        if (!onHoverInfo || !isMediaNode || e.buttons) return;
        hoverPosRef.current = { x: e.clientX, y: e.clientY };
        hoverTimerRef.current = setTimeout(() => {
          hoverTimerRef.current = null;
          onHoverInfo(node, hoverPosRef.current.x, hoverPosRef.current.y);
        }, 500);
      }}
      onPointerLeave={clearHover}
      onPointerUp={handlePointerUp}
      onContextMenu={(e) => {
        clearHover();
        onContextMenu(e, node);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClickNode?.(e, node.id);
      }}
    >
      {/* Rotation Handle (visible when selected & not locked & not cropping) */}
      {isSelected && showTransformHandles && !node.locked && !isCropping && !readOnly && (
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
            <div className="rv-on-dark absolute -top-7 px-2 py-0.5 rounded-none bg-black/95 border border-[var(--accent-border)] text-[var(--accent)] font-mono text-[10px] font-bold shadow-lg pointer-events-none whitespace-nowrap">
              {localRotation}°
            </div>
          )}
        </div>
      )}

      {/* Paused GIF: small corner mark, only while selected */}
      {isGifMedia && node.paused && isSelected && (
        <div
          className="rv-canvas-node-paused-badge"
          style={{ transform: `scale(${uiScale})`, transformOrigin: "top left" }}
          title="GIF paused (K)"
        >
          <Pause size={12} />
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
      {node.loading || (!node.relativePath && node.type !== "text" && node.type !== "palette" && node.type !== "checklist") ? (
        <div className="rv-on-dark rv-canvas-node-loading flex flex-col items-center justify-center h-full w-full bg-[#12141a]/95 border border-[var(--accent-border)] rounded-none overflow-hidden shadow-2xl select-none" style={{ position: "relative" }}>
          {/* Loading backdrop pulse */}
          <div
            className="absolute inset-0 bg-[var(--accent-subtle)]/30 animate-pulse"
          />
          <div className="flex flex-col items-center gap-2 z-10 p-6">
            <div className="w-8 h-8 rounded-none border-2 border-[var(--accent-border)] border-t-[var(--accent)] animate-spin" />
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
                    onDoubleClickNode?.(e, node.id);
                    if (!node.locked && !readOnly) setIsEditingText(true);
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
      ) : node.type === "checklist" ? (
        <CanvasChecklistBody node={node} readOnly={readOnly || Boolean(node.locked)} onUpdate={onUpdate} />
      ) : node.type === "text" ? (
        <div
          className="rv-canvas-text-note"
          style={{
            border: `1px solid color-mix(in srgb, ${noteColor} 30%, var(--border-default))`,
            borderTop: `2px solid ${noteColor}`,
            background: "color-mix(in srgb, var(--surface-1) 90%, transparent)",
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
                color: noteTextColor,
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
                color: noteTextColor,
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onDoubleClickNode?.(e, node.id);
                if (!node.locked && !readOnly) setIsEditingText(true);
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
          {mediaFailed ? (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[#222] p-2 text-center text-[#888] select-none"
              title={node.relativePath}
            >
              <span className="text-xs font-medium">Media missing</span>
              <span className="max-w-full truncate text-[10px] opacity-70">{node.relativePath}</span>
              {onRelink && !readOnly && (
                <button
                  type="button"
                  className="rv-canvas-media-missing-btn"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRelink(node);
                  }}
                >
                  Relink…
                </button>
              )}
            </div>
          ) : (
          <video
            ref={setVideoRef}
            src={mediaUrl}
            autoPlay={!node.paused}
            muted={node.muted !== false}
            loop={!hasLoopPoints}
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
            onError={() => setMediaFailed(true)}
          />
          )}
        </div>
      ) : (
        <div
          className={`rv-canvas-media-wrapper ${isCropping ? "cursor-grab active:cursor-grabbing" : ""}`}
          onPointerDown={isCropping ? (e) => handleCropPointerDown(e, "pan") : undefined}
          onPointerMove={isCropping ? handleCropPointerMove : undefined}
          onPointerUp={isCropping ? handleCropPointerUp : undefined}
        >
          {mediaFailed ? (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[#222] p-2 text-center text-[#888] select-none"
              title={node.relativePath}
            >
              <span className="text-xs font-medium">Media missing</span>
              <span className="max-w-full truncate text-[10px] opacity-70">{node.relativePath}</span>
              {onRelink && !readOnly && (
                <button
                  type="button"
                  className="rv-canvas-media-missing-btn"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRelink(node);
                  }}
                >
                  Relink…
                </button>
              )}
            </div>
          ) : (
          <>
            {showThumbLayer && (
              <img
                key="lod-thumb"
                src={thumbUrl}
                alt={node.relativePath || "Reference image"}
                className="rv-canvas-media-content absolute select-none pointer-events-none"
                style={mediaImgStyle}
                draggable={false}
                onLoad={handleImageLoad}
                onError={() => setThumbFailed(true)}
              />
            )}
            {showFullLayer && (
              <PausableGif
                key="lod-full"
                paused={isGifMedia && Boolean(node.paused)}
                src={mediaUrl}
                alt={node.relativePath || "Reference image"}
                className="rv-canvas-media-content absolute select-none pointer-events-none"
                style={{ ...mediaImgStyle, opacity: showThumbLayer && !fullReady ? 0 : mediaOpacity, transition: "filter 0.15s ease" }}
                draggable={false}
                onLoad={(e) => {
                  handleImageLoad(e);
                  const img = e.currentTarget;
                  (img.decode ? img.decode() : Promise.resolve()).catch(() => {}).then(() => setFullReady(true));
                }}
                onError={() => setMediaFailed(true)}
              />
            )}
          </>
          )}
        </div>
      )}

      {isVideoNode && !isCropping && !node.loading && !mediaFailed && (
        <CanvasVideoControls node={node} libraryRoot={libraryRoot} uiScale={uiScale} fps={fps} onUpdate={onUpdate} />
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

      {/* Resize Handles — 8 directions (visible when selected alone, not locked, not cropping) */}
      {isSelected && showTransformHandles && !node.locked && !isCropping && !readOnly && (
        <>
          {RESIZE_HANDLES.map((h) => {
            const size = 9 * uiScale;
            const half = size / 2;
            const left = h.includes("w") ? -half : h.includes("e") ? undefined : `calc(50% - ${half}px)`;
            const right = h.includes("e") ? -half : undefined;
            const top = h.includes("n") ? -half : h.includes("s") ? undefined : `calc(50% - ${half}px)`;
            const bottom = h.includes("s") ? -half : undefined;
            return (
              <div
                key={h}
                className={`rv-canvas-resize-handle ${h.length === 1 ? "rv-canvas-resize-handle-edge" : ""}`}
                style={{ left, right, top, bottom, width: size, height: size, cursor: RESIZE_CURSORS[h] }}
                onPointerDown={(e) => handleResizePointerDown(e, h)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                title={
                  node.type === "text" || node.type === "checklist"
                    ? "Drag to resize • Shift keeps proportions"
                    : "Drag to resize • Shift resizes freely"
                }
              />
            );
          })}
          {isResizing && (
            <div
              className="rv-canvas-resize-readout font-mono"
              style={{ transform: `translateX(-50%) scale(${uiScale})`, bottom: `${-26 * uiScale}px` }}
            >
              {Math.round(localPos.width)} × {Math.round(localPos.height)}
            </div>
          )}
        </>
      )}
    </motion.div>
  );
}, (prev, next) => {
  return (
    prev.node.id === next.node.id &&
    prev.node.groupId === next.node.groupId &&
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
    prev.node.items === next.node.items &&
    prev.node.relativePath === next.node.relativePath &&
    prev.node.loading === next.node.loading &&
    prev.isSelected === next.isSelected &&
    prev.isCropping === next.isCropping &&
    prev.showTransformHandles === next.showTransformHandles &&
    prev.culled === next.culled &&
    prev.readOnly === next.readOnly &&
    prev.dimmed === next.dimmed &&
    prev.highlight === next.highlight &&
    prev.fps === next.fps &&
    prev.onHoverInfo === next.onHoverInfo &&
    prev.onRelink === next.onRelink &&
    prev.node.playbackRate === next.node.playbackRate &&
    prev.node.loopStart === next.node.loopStart &&
    prev.node.loopEnd === next.node.loopEnd &&
    prev.node.paused === next.node.paused &&
    prev.node.muted === next.node.muted &&
    prev.node.origWidth === next.node.origWidth &&
    prev.node.origHeight === next.node.origHeight &&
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
