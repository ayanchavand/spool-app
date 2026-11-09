import React, { useRef, useEffect, useCallback, forwardRef, useImperativeHandle } from "react";

export interface DrawingPoint {
  nx: number; // Normalized x (0..1)
  ny: number; // Normalized y (0..1)
  pressure: number; // Pressure (0..1)
}

export interface DrawingStroke {
  id: string;
  tool: "pen" | "eraser";
  color: string;
  size: number; // Base pixel width
  points: DrawingPoint[];
}

export interface DrawingCanvasRef {
  clear(): void;
  undo(): void;
  redo(): void;
  getStrokes(): DrawingStroke[];
  setStrokes(strokes: DrawingStroke[]): void;
  canUndo: boolean;
  canRedo: boolean;
}

interface DrawingCanvasProps {
  isDrawMode: boolean;
  tool: "pen" | "eraser";
  color: string;
  size: number;
  isVisible?: boolean;
  initialStrokes?: DrawingStroke[];
  onHistoryChange?: (canUndo: boolean, canRedo: boolean, strokesCount: number) => void;
  onStrokesUpdate?: (strokes: DrawingStroke[]) => void;
  className?: string;
  style?: React.CSSProperties;
}

export const DrawingCanvas = forwardRef<DrawingCanvasRef, DrawingCanvasProps>(
  function DrawingCanvas(
    {
      isDrawMode,
      tool,
      color,
      size,
      isVisible = true,
      initialStrokes = [],
      onHistoryChange,
      onStrokesUpdate,
      className = "",
      style,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const strokesRef = useRef<DrawingStroke[]>(initialStrokes);
    const redoStackRef = useRef<DrawingStroke[]>([]);
    const currentStrokeRef = useRef<DrawingStroke | null>(null);
    const isDrawingRef = useRef(false);

    // Sync initial strokes if changed externally
    useEffect(() => {
      strokesRef.current = initialStrokes || [];
      redoStackRef.current = [];
      redrawCanvas();
      notifyHistory();
    }, [initialStrokes]);

    const notifyHistory = useCallback(() => {
      if (onHistoryChange) {
        onHistoryChange(
          strokesRef.current.length > 0,
          redoStackRef.current.length > 0,
          strokesRef.current.length
        );
      }
      if (onStrokesUpdate) {
        onStrokesUpdate(strokesRef.current);
      }
    }, [onHistoryChange, onStrokesUpdate]);

    // Redraw all strokes onto the canvas
    const redrawCanvas = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;

      if (width === 0 || height === 0) return;

      // Adjust buffer size for DPR
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(dpr, dpr);

      if (!isVisible) {
        ctx.restore();
        return;
      }

      // Draw each completed stroke
      for (const stroke of strokesRef.current) {
        drawStroke(ctx, stroke, width, height);
      }

      // Draw active stroke in progress
      if (currentStrokeRef.current) {
        drawStroke(ctx, currentStrokeRef.current, width, height);
      }

      ctx.restore();
    }, [isVisible]);

    // Helper: Draw a single stroke with pressure sensitivity & curve smoothing
    const drawStroke = (
      ctx: CanvasRenderingContext2D,
      stroke: DrawingStroke,
      width: number,
      height: number
    ) => {
      const pts = stroke.points;
      if (!pts || pts.length === 0) return;

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (stroke.tool === "eraser") {
        ctx.globalCompositeOperation = "destination-out";
        ctx.strokeStyle = "rgba(0,0,0,1)";
        ctx.fillStyle = "rgba(0,0,0,1)";
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = stroke.color;
        ctx.fillStyle = stroke.color;
      }

      if (pts.length === 1) {
        // Single dot
        const p = pts[0];
        if (!p) {
          ctx.restore();
          return;
        }
        const rad = Math.max(1, (stroke.size * (0.35 + 0.65 * p.pressure)) / 2);
        ctx.beginPath();
        ctx.arc(p.nx * width, p.ny * height, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      // Variable width path segments
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        if (!p0 || !p1) continue;

        const x0 = p0.nx * width;
        const y0 = p0.ny * height;
        const x1 = p1.nx * width;
        const y1 = p1.ny * height;

        // Pressure tapering calculation
        const avgPressure = (p0.pressure + p1.pressure) / 2;
        const strokeMultiplier = stroke.tool === "eraser" ? 2.2 : 1;
        const segWidth = Math.max(
          1,
          stroke.size * strokeMultiplier * (0.35 + 0.65 * avgPressure)
        );

        ctx.lineWidth = segWidth;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }

      ctx.restore();
    };

    // Resize observer to keep canvas sharp on window resize or zoom change
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ro = new ResizeObserver(() => {
        redrawCanvas();
      });

      ro.observe(canvas);
      return () => ro.disconnect();
    }, [redrawCanvas]);

    // Multi-touch gesture tracking (2-finger tap = undo, 3-finger tap = redo)
    const touchPointersRef = useRef<Map<number, { time: number; x: number; y: number }>>(new Map());
    const maxTouchCountRef = useRef<number>(0);

    const undo = useCallback(() => {
      if (strokesRef.current.length === 0) return;
      const popped = strokesRef.current.pop();
      if (popped) {
        redoStackRef.current.push(popped);
        redrawCanvas();
        notifyHistory();
      }
    }, [redrawCanvas, notifyHistory]);

    const redo = useCallback(() => {
      if (redoStackRef.current.length === 0) return;
      const popped = redoStackRef.current.pop();
      if (popped) {
        strokesRef.current.push(popped);
        redrawCanvas();
        notifyHistory();
      }
    }, [redrawCanvas, notifyHistory]);

    // Handle Pointer Down
    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === "touch") {
        touchPointersRef.current.set(e.pointerId, { time: Date.now(), x: e.clientX, y: e.clientY });
        const count = touchPointersRef.current.size;
        if (count > maxTouchCountRef.current) {
          maxTouchCountRef.current = count;
        }
        if (count >= 2) {
          // Multi-touch gesture started (2-finger undo / 3-finger redo): abort any active drawing stroke
          isDrawingRef.current = false;
          currentStrokeRef.current = null;
          redrawCanvas();
          return;
        }
      }

      if (!isDrawMode || e.button !== 0) return;
      const canvas = canvasRef.current;
      if (!canvas) return;

      e.currentTarget.setPointerCapture(e.pointerId);
      isDrawingRef.current = true;

      const rect = canvas.getBoundingClientRect();
      const clientX = e.clientX - rect.left;
      const clientY = e.clientY - rect.top;

      const nx = Math.max(0, Math.min(1, clientX / rect.width));
      const ny = Math.max(0, Math.min(1, clientY / rect.height));

      // Stylus pressure detection
      const rawPressure = e.pressure;
      const pressure =
        e.pointerType === "pen" && rawPressure > 0
          ? rawPressure
          : rawPressure > 0 && rawPressure !== 0.5
          ? rawPressure
          : 0.7; // Standard pleasant default for mouse

      const newStroke: DrawingStroke = {
        id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        tool,
        color,
        size,
        points: [{ nx, ny, pressure }],
      };

      currentStrokeRef.current = newStroke;
      redoStackRef.current = []; // Clear redo on new stroke
      redrawCanvas();
    };

    // Handle Pointer Move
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
          : 0.7;

      currentStrokeRef.current.points.push({ nx, ny, pressure });
      redrawCanvas();
    };

    // Handle Pointer Up / Cancel
    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === "touch") {
        const start = touchPointersRef.current.get(e.pointerId);
        const duration = start ? Date.now() - start.time : 1000;
        const dist = start ? Math.hypot(e.clientX - start.x, e.clientY - start.y) : 100;
        touchPointersRef.current.delete(e.pointerId);

        if (touchPointersRef.current.size === 0) {
          const maxCount = maxTouchCountRef.current;
          maxTouchCountRef.current = 0;
          if (duration < 380 && dist < 24) {
            if (maxCount === 2) {
              undo();
              return;
            } else if (maxCount === 3) {
              redo();
              return;
            }
          }
        }
      }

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
          undo();
        },
        redo() {
          redo();
        },
        getStrokes() {
          return strokesRef.current;
        },
        setStrokes(strokes: DrawingStroke[]) {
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
        className={`absolute inset-0 w-full h-full touch-none select-none rounded-lg ${
          isDrawMode ? "pointer-events-auto cursor-crosshair z-30" : "pointer-events-none z-20"
        } ${className}`}
        style={style}
      />
    );
  }
);
