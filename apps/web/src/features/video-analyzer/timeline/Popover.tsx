import { useEffect, useRef, useState, type ReactNode } from "react";

/** A button with a panel that opens above it; closes on Escape or a click elsewhere. */
export function Popover({
  trigger,
  children,
  onClose,
  className = "",
}: {
  trigger: (state: { open: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  /** Told whether the user backed out with Escape, so half-finished edits can be kept or dropped. */
  onClose?: (cancelled: boolean) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const close = (cancelled = false) => {
    onCloseRef.current?.(cancelled);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    // Capture phase, so Escape closes the panel without also leaving draw mode or the zoom.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close(true);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => (open ? close() : setOpen(true)) })}
      {open && (
        <div
          className={`absolute bottom-full left-0 mb-2 z-50 bg-[var(--surface-1)] border border-[var(--border-default)] shadow-[var(--shadow-xl)] ${className}`}
        >
          {children(() => close())}
        </div>
      )}
    </div>
  );
}
