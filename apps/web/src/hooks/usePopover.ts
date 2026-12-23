import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Open/close state for a small popover anchored inside `ref`: closes on outside pointer
 * down and on Escape. Replaces hand-rolled copies of the same effect.
 */
export function usePopover<T extends HTMLElement = HTMLDivElement>(onClose?: () => void) {
  const ref = useRef<T | null>(null);
  const [open, setOpen] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const close = useCallback(() => {
    setOpen(false);
    onCloseRef.current?.();
  }, []);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, close]);

  return { ref, open, setOpen, toggle: () => setOpen((o) => !o), close };
}
