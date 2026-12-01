import { useEffect, useLayoutEffect, useRef } from "react";
import { useRegisterContextCommands } from "../../lib/contextCommands";
import {
  findCommandForEvent,
  paletteCommands,
  sectionTitle,
  shortcutLabel,
  type CanvasCommandContext,
  type CanvasCommandId,
} from "./canvasCommands";

export type CanvasCommandHandlers = Record<CanvasCommandId, (e?: KeyboardEvent) => void>;

export interface UseCanvasShortcutsOptions {
  /** Implementation of every registry command (latest closure is always used). */
  handlers: CanvasCommandHandlers;
  /** Current state used for each command's `when` check. */
  context: CanvasCommandContext;
  /** True while a canvas-owned dialog is open: shortcuts are suspended. */
  blocked: boolean;
  /** Space held / released (temporary hand tool). */
  onSpaceChange: (pressed: boolean) => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    Boolean(el?.isContentEditable)
  );
}

/**
 * Canvas keyboard layer: one mount-once window listener resolving key presses
 * through the command registry, plus contribution of the applicable commands to
 * the global Ctrl+K palette. Escape is handled separately by the Escape stack.
 */
export function useCanvasShortcuts({ handlers, context, blocked, onSpaceChange }: UseCanvasShortcutsOptions) {
  const handlersRef = useRef(handlers);
  const contextRef = useRef(context);
  const blockedRef = useRef(blocked);
  const onSpaceChangeRef = useRef(onSpaceChange);
  useLayoutEffect(() => {
    handlersRef.current = handlers;
    contextRef.current = context;
    blockedRef.current = blocked;
    onSpaceChangeRef.current = onSpaceChange;
  });

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (isEditableTarget(e.target) || e.defaultPrevented) return;

      if (e.code === "Space") {
        onSpaceChangeRef.current(true);
        return;
      }
      if (blockedRef.current) return;
      // A foreign modal (app command palette, shared Dialog) owns the keyboard.
      if (document.querySelector('[aria-modal="true"]')) return;

      const cmd = findCommandForEvent(e, contextRef.current);
      if (!cmd) return;
      e.preventDefault();
      handlersRef.current[cmd.id](e);
    }
    function handleKeyUp(e: KeyboardEvent) {
      if (e.code === "Space") onSpaceChangeRef.current(false);
    }
    // Releasing Space while the window is unfocused would otherwise leave the hand tool stuck.
    function handleBlur() {
      onSpaceChangeRef.current(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, []);

  useRegisterContextCommands(
    "canvas",
    paletteCommands(context).map((cmd) => ({
      id: `canvas-${cmd.id}`,
      label: cmd.label,
      group: `Canvas · ${sectionTitle(cmd.section)}`,
      shortcut: shortcutLabel(cmd.id) || undefined,
      run: () => handlersRef.current[cmd.id](),
    }))
  );
}
