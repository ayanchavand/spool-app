import { useEffect, useRef } from "react";

/**
 * Canvas-scoped Escape stack.
 *
 * Every dismissible canvas layer (context menu, popovers, cheat sheet, eyedropper,
 * crop mode, drawer, selection…) registers itself while it is active. A single
 * window listener dismisses only the most recently activated layer per keypress,
 * so one Escape never closes several things at once.
 *
 * Escape is left alone when:
 *  - another handler already called preventDefault,
 *  - focus is in an editable field (inputs handle their own Escape),
 *  - a foreign modal dialog (`aria-modal="true"`, e.g. the app command palette
 *    or a shared Dialog) is open — it owns Escape.
 */

interface EscapeLayer {
  id: number;
  handlerRef: { current: () => void };
}

const layers: EscapeLayer[] = [];
let nextId = 1;
let listening = false;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  );
}

function handleKeyDown(e: KeyboardEvent) {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  if (isEditableTarget(e.target)) return;
  if (document.querySelector('[aria-modal="true"]')) return;

  const top = layers[layers.length - 1];
  if (!top) return;
  e.preventDefault();
  top.handlerRef.current();
}

function syncListener() {
  if (typeof window === "undefined") return;
  if (layers.length > 0 && !listening) {
    window.addEventListener("keydown", handleKeyDown);
    listening = true;
  } else if (layers.length === 0 && listening) {
    window.removeEventListener("keydown", handleKeyDown);
    listening = false;
  }
}

/**
 * Register `onEscape` as a dismissible layer while `active` is true.
 * The layer that became active most recently is dismissed first.
 */
export function useEscapeLayer(active: boolean, onEscape: () => void): void {
  const handlerRef = useRef(onEscape);
  handlerRef.current = onEscape;

  useEffect(() => {
    if (!active) return;
    const layer: EscapeLayer = { id: nextId++, handlerRef };
    layers.push(layer);
    syncListener();
    return () => {
      const idx = layers.findIndex((l) => l.id === layer.id);
      if (idx !== -1) layers.splice(idx, 1);
      syncListener();
    };
  }, [active]);
}
