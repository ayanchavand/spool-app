import { useRef, useState, useCallback, useEffect } from "react";

interface BeforeAfterSliderProps {
  /** URL of the original / "before" image */
  beforeSrc: string;
  /** URL of the censored / "after" image */
  afterSrc: string;
  /** Label shown on the left (before) side */
  beforeLabel?: string;
  /** Label shown on the right (after) side */
  afterLabel?: string;
  /** Initial slider position as 0–1 fraction (default 0.5) */
  initialPosition?: number;
  /** Max height CSS value */
  maxHeight?: string;
  /** Extra className on the outer container */
  className?: string;
}

/**
 * NVIDIA-style before/after comparison slider.
 * Overlays two images and lets the user drag a vertical divider
 * to reveal each side. Supports mouse, touch, and keyboard.
 */
export function BeforeAfterSlider({
  beforeSrc,
  afterSrc,
  beforeLabel = "Original",
  afterLabel = "Censored",
  initialPosition = 0.5,
  maxHeight = "380px",
  className = "",
}: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(initialPosition);
  const isDragging = useRef(false);

  const updatePosition = useCallback((clientX: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const x = clientX - rect.left;
    setPosition(Math.max(0, Math.min(1, x / rect.width)));
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      isDragging.current = true;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      updatePosition(e.clientX);
    },
    [updatePosition]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!isDragging.current) return;
      updatePosition(e.clientX);
    },
    [updatePosition]
  );

  const handlePointerUp = useCallback(() => {
    isDragging.current = false;
  }, []);

  // Keyboard: left/right arrows move the slider
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setPosition((p) => Math.max(0, p - 0.02));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setPosition((p) => Math.min(1, p + 0.02));
    }
  }, []);

  const pct = `${(position * 100).toFixed(2)}%`;

  return (
    <div
      ref={containerRef}
      className={`rv-ba-slider ${className}`}
      style={{ maxHeight, position: "relative", overflow: "hidden", userSelect: "none" }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      role="slider"
      aria-label="Before/after comparison"
      aria-valuenow={Math.round(position * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      {/* After (censored) — full-width background layer */}
      <img
        src={afterSrc}
        alt={afterLabel}
        draggable={false}
        className="rv-ba-img"
        style={{ maxHeight }}
      />

      {/* Before (original) — clipped to the left side */}
      <div
        className="rv-ba-before-clip"
        style={{ clipPath: `inset(0 ${100 - position * 100}% 0 0)` }}
      >
        <img
          src={beforeSrc}
          alt={beforeLabel}
          draggable={false}
          className="rv-ba-img"
          style={{ maxHeight }}
        />
      </div>

      {/* Divider line */}
      <div className="rv-ba-divider" style={{ left: pct }}>
        <div className="rv-ba-line" />
        <div className="rv-ba-handle">
          {/* Grip arrows */}
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M7 10L3 6.5V13.5L7 10Z" fill="currentColor" />
            <path d="M13 10L17 6.5V13.5L13 10Z" fill="currentColor" />
          </svg>
        </div>
      </div>

      {/* Labels */}
      <span
        className="rv-ba-label rv-ba-label--before"
        style={{ opacity: position > 0.12 ? 1 : 0 }}
      >
        {beforeLabel}
      </span>
      <span
        className="rv-ba-label rv-ba-label--after"
        style={{ opacity: position < 0.88 ? 1 : 0 }}
      >
        {afterLabel}
      </span>
    </div>
  );
}
