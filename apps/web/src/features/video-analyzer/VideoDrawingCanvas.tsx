import React, {
  useRef,
  useEffect,
  useCallback,
  forwardRef,
  useImperativeHandle,
} from "react";
import type {
  VideoDrawingStroke,
  VideoDrawingTool,
  VideoFrameAnnotation,
  OnionSkinConfig,
} from "./types";

export interface VideoDrawingCanvasRef {
  clear(): void;
  undo(): void;
  redo(): void;
  getStrokes(): VideoDrawingStroke[];
  setStrokes(strokes: VideoDrawingStroke[]): void;
  canUndo: boolean;
  canRedo: boolean;
  exportCompositeDataUrl(videoEl: HTMLVideoElement | null): string | null;
}

interface VideoDrawingCanvasProps {
  isDrawMode: boolean;
  tool: VideoDrawingTool;
  color: string;
  size: number;
  currentFrameIndex: number;
  fps: number;
  isPlaying: boolean;
  currentStrokes: VideoDrawingStroke[];
  allFramesMap: Record<number, VideoFrameAnnotation>;
  onionSkin: OnionSkinConfig;
  isVisible?: boolean;
  onStrokesChange?: (strokes: VideoDrawingStroke[]) => void;
  onHistoryChange?: (canUndo: boolean, canRedo: boolean) => void;
  className?: string;
  style?: React.CSSProperties;
}

export const VideoDrawingCanvas = forwardRef<VideoDrawingCanvasRef, VideoDrawingCanvasProps>(
  function VideoDrawingCanvas(
    {
      isDrawMode,
      tool,
      color,
      size,
      currentFrameIndex,
      fps: _fps,
      isPlaying,
      currentStrokes = [],
      allFramesMap,
      onionSkin,
      isVisible = true,
      onStrokesChange,
      onHistoryChange,
      className = "",
      style,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const strokesRef = useRef<VideoDrawingStroke[]>(currentStrokes);
    const redoStackRef = useRef<VideoDrawingStroke[]>([]);
    const currentStrokeRef = useRef<VideoDrawingStroke | null>(null);
    const isDrawingRef = useRef(false);
    const prevFrameIndexRef = useRef(currentFrameIndex);

    const notifyHistory = useCallback(() => {
      if (onHistoryChange) {
        onHistoryChange(strokesRef.current.length > 0, redoStackRef.current.length > 0);
      }
      if (onStrokesChange) {
        onStrokesChange(strokesRef.current);
      }
    }, [onHistoryChange, onStrokesChange]);

    // Draw a single stroke onto target 2D context
    const renderSingleStroke = (
      ctx: CanvasRenderingContext2D,
      stroke: VideoDrawingStroke,
      width: number,
      height: number,
      overrideColor?: string,
      overrideOpacity?: number
    ) => {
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
        // Draw stem
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        // Calculate arrowhead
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
    };

    // Redraw entire canvas (Onion skinning + Active frame strokes + Active drawing stroke)
    const redrawCanvas = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;

      if (width === 0 || height === 0) return;

      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      // Prepare offscreen scratch canvas for active frame stroke isolation (protects onion skins from eraser)
      if (!scratchCanvasRef.current) {
        scratchCanvasRef.current = document.createElement("canvas");
      }
      const scratch = scratchCanvasRef.current;
      if (scratch.width !== canvas.width || scratch.height !== canvas.height) {
        scratch.width = canvas.width;
        scratch.height = canvas.height;
      }
      const scratchCtx = scratch.getContext("2d");
      if (scratchCtx) {
        scratchCtx.setTransform(1, 0, 0, 1, 0, 0);
        scratchCtx.clearRect(0, 0, scratch.width, scratch.height);
        scratchCtx.scale(dpr, dpr);
      }

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(dpr, dpr);

      if (!isVisible) {
        ctx.restore();
        return;
      }

      // ── 1. Render Onion Skins (Only when paused and enabled) ──
      if (!isPlaying && onionSkin.enabled) {
        if (onionSkin.mode === "keyframes") {
          // Keyframe-to-Keyframe Onion Skinning Mode
          const sortedKeyframeIndices = Object.keys(allFramesMap)
            .map(Number)
            .sort((a, b) => a - b);

          // Find previous keyframes
          const prevKeyframes = sortedKeyframeIndices
            .filter((idx) => idx < currentFrameIndex)
            .slice(-onionSkin.prevFrames);

          // Find next keyframes
          const nextKeyframes = sortedKeyframeIndices
            .filter((idx) => idx > currentFrameIndex)
            .slice(0, onionSkin.nextFrames);

          // Render previous keyframes
          prevKeyframes.forEach((targetF, i) => {
            const distanceRank = prevKeyframes.length - i;
            const prevAnn = allFramesMap[targetF];
            if (prevAnn && prevAnn.strokes) {
              const alpha = onionSkin.opacity / distanceRank;
              for (const stroke of prevAnn.strokes) {
                if (stroke.tool !== "eraser") {
                  renderSingleStroke(ctx, stroke, width, height, onionSkin.prevColor, alpha);
                }
              }
            }
          });

          // Render next keyframes
          nextKeyframes.forEach((targetF, i) => {
            const distanceRank = i + 1;
            const nextAnn = allFramesMap[targetF];
            if (nextAnn && nextAnn.strokes) {
              const alpha = onionSkin.opacity / distanceRank;
              for (const stroke of nextAnn.strokes) {
                if (stroke.tool !== "eraser") {
                  renderSingleStroke(ctx, stroke, width, height, onionSkin.nextColor, alpha);
                }
              }
            }
          });
        } else {
          // Standard Chronological Frame-by-Frame Ghosting
          // Previous Frame(s) Ghosting
          for (let offset = 1; offset <= onionSkin.prevFrames; offset++) {
            const targetF = currentFrameIndex - offset;
            const prevAnn = allFramesMap[targetF];
            if (prevAnn && prevAnn.strokes) {
              const alpha = onionSkin.opacity / offset;
              for (const stroke of prevAnn.strokes) {
                if (stroke.tool !== "eraser") {
                  renderSingleStroke(ctx, stroke, width, height, onionSkin.prevColor, alpha);
                }
              }
            }
          }

          // Next Frame(s) Ghosting
          for (let offset = 1; offset <= onionSkin.nextFrames; offset++) {
            const targetF = currentFrameIndex + offset;
            const nextAnn = allFramesMap[targetF];
            if (nextAnn && nextAnn.strokes) {
              const alpha = onionSkin.opacity / offset;
              for (const stroke of nextAnn.strokes) {
                if (stroke.tool !== "eraser") {
                  renderSingleStroke(ctx, stroke, width, height, onionSkin.nextColor, alpha);
                }
              }
            }
          }
        }
      }

      // ── 2. Render Active Frame Strokes on Scratch Canvas (Layer Isolation) ──
      const targetRenderCtx = scratchCtx || ctx;
      for (const stroke of strokesRef.current) {
        renderSingleStroke(targetRenderCtx, stroke, width, height);
      }

      // ── 3. Render In-Progress Active Stroke ──
      if (currentStrokeRef.current) {
        renderSingleStroke(targetRenderCtx, currentStrokeRef.current, width, height);
      }

      // ── 4. Composite Active Strokes Over Onion Skins ──
      if (scratchCtx) {
        ctx.drawImage(scratch, 0, 0, width, height);
      }

      ctx.restore();
    }, [isVisible, isPlaying, onionSkin, currentFrameIndex, allFramesMap]);

    // Synchronize strokes from parent when currentFrameIndex changes
    useEffect(() => {
      if (prevFrameIndexRef.current !== currentFrameIndex) {
        // Genuine frame change: sync strokes and reset redo stack
        prevFrameIndexRef.current = currentFrameIndex;
        strokesRef.current = currentStrokes || [];
        redoStackRef.current = [];
        redrawCanvas();
        notifyHistory();
      } else {
        // Same frame update (e.g. initial load or parent sync)
        if (currentStrokes !== strokesRef.current) {
          strokesRef.current = currentStrokes || [];
          redrawCanvas();
        }
      }
    }, [currentStrokes, currentFrameIndex, redrawCanvas, notifyHistory]);

    // Auto-redraw on resize
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ro = new ResizeObserver(() => redrawCanvas());
      ro.observe(canvas);
      return () => ro.disconnect();
    }, [redrawCanvas]);

    // Redraw whenever onion skin settings or frame changes
    useEffect(() => {
      redrawCanvas();
    }, [redrawCanvas]);

    // Pointer Interaction Handlers
    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isDrawMode || e.button !== 0 || isPlaying) return;
      const canvas = canvasRef.current;
      if (!canvas) return;

      e.currentTarget.setPointerCapture(e.pointerId);
      isDrawingRef.current = true;

      const rect = canvas.getBoundingClientRect();
      const clientX = e.clientX - rect.left;
      const clientY = e.clientY - rect.top;

      const nx = Math.max(0, Math.min(1, clientX / rect.width));
      const ny = Math.max(0, Math.min(1, clientY / rect.height));

      const rawPressure = e.pressure;
      const pressure =
        e.pointerType === "pen" && rawPressure > 0
          ? rawPressure
          : rawPressure > 0 && rawPressure !== 0.5
          ? rawPressure
          : 0.75;

      const newStroke: VideoDrawingStroke = {
        id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        tool,
        color,
        size,
        points: [{ nx, ny, pressure }],
      };

      currentStrokeRef.current = newStroke;
      // Clear redo stack on NEW stroke drawing
      redoStackRef.current = [];
      redrawCanvas();
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isDrawingRef.current || !currentStrokeRef.current) return;
      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const clientX = e.clientX - rect.left;
      const clientY = e.clientY - rect.top;

      const nx = Math.max(0, Math.min(1, clientX / rect.width));
      const ny = Math.max(0, Math.min(1, clientY / rect.height));

      const rawPressure = e.pressure;
      const pressure =
        e.pointerType === "pen" && rawPressure > 0
          ? rawPressure
          : rawPressure > 0 && rawPressure !== 0.5
          ? rawPressure
          : 0.75;

      if (tool === "pen" || tool === "eraser") {
        currentStrokeRef.current.points.push({ nx, ny, pressure });
      } else {
        // Shapes (line, arrow, rect, ellipse): keep start point, update terminal point
        const startPoint = currentStrokeRef.current.points[0]!;
        currentStrokeRef.current.points = [startPoint, { nx, ny, pressure }];
      }

      redrawCanvas();
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isDrawingRef.current) return;
      isDrawingRef.current = false;

      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }

      if (currentStrokeRef.current && currentStrokeRef.current.points.length > 0) {
        strokesRef.current.push(currentStrokeRef.current);
        currentStrokeRef.current = null;
        redrawCanvas();
        notifyHistory();
      }
    };

    // Imperative ref API
    useImperativeHandle(
      ref,
      () => ({
        clear() {
          if (strokesRef.current.length === 0) return;
          strokesRef.current = [];
          redoStackRef.current = [];
          currentStrokeRef.current = null;
          redrawCanvas();
          notifyHistory();
        },
        undo() {
          if (strokesRef.current.length === 0) return;
          const popped = strokesRef.current.pop();
          if (popped) {
            redoStackRef.current.push(popped);
            redrawCanvas();
            notifyHistory();
          }
        },
        redo() {
          if (redoStackRef.current.length === 0) return;
          const popped = redoStackRef.current.pop();
          if (popped) {
            strokesRef.current.push(popped);
            redrawCanvas();
            notifyHistory();
          }
        },
        getStrokes() {
          return strokesRef.current;
        },
        setStrokes(strokes: VideoDrawingStroke[]) {
          strokesRef.current = strokes || [];
          redoStackRef.current = [];
          currentStrokeRef.current = null;
          redrawCanvas();
          notifyHistory();
        },
        get canUndo() {
          return strokesRef.current.length > 0;
        },
        get canRedo() {
          return redoStackRef.current.length > 0;
        },
        exportCompositeDataUrl(videoEl: HTMLVideoElement | null) {
          if (!videoEl) return null;
          const width = videoEl.videoWidth || 1920;
          const height = videoEl.videoHeight || 1080;

          const offscreen = document.createElement("canvas");
          offscreen.width = width;
          offscreen.height = height;
          const offCtx = offscreen.getContext("2d");
          if (!offCtx) return null;

          try {
            // 1. Draw video frame snapshot
            offCtx.drawImage(videoEl, 0, 0, width, height);

            // 2. Burn in active frame drawings
            for (const stroke of strokesRef.current) {
              renderSingleStroke(offCtx, stroke, width, height);
            }

            return offscreen.toDataURL("image/png");
          } catch (err) {
            console.error("Failed to generate composite frame export:", err);
            return null;
          }
        },
      }),
      [redrawCanvas, notifyHistory]
    );

    return (
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`absolute inset-0 w-full h-full touch-none select-none ${
          isDrawMode && !isPlaying
            ? "pointer-events-auto cursor-crosshair z-30"
            : "pointer-events-none z-20"
        } ${className}`}
        style={style}
      />
    );
  }
);
