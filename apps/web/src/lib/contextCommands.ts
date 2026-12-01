import { useEffect, useRef, useSyncExternalStore } from "react";

/**
 * View-contributed commands for the global command palette (Ctrl+K).
 *
 * A mounted view (e.g. the canvas) registers its commands under a source key;
 * the palette lists them in their own group while that view is mounted.
 */
export interface ContextCommand {
  id: string;
  label: string;
  group: string;
  shortcut?: string;
  /** Hidden from the palette when false. */
  enabled?: boolean;
  run: () => void;
}

const sources = new Map<string, ContextCommand[]>();
const listeners = new Set<() => void>();
let snapshot: ContextCommand[] = [];

function emit() {
  snapshot = Array.from(sources.values()).flat();
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return snapshot;
}

/** All commands contributed by currently mounted views. */
export function useContextCommands(): ContextCommand[] {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Contribute `commands` to the palette while the calling component is mounted.
 * `commands` may change every render; `run` callbacks always see the latest closure.
 */
export function useRegisterContextCommands(source: string, commands: ContextCommand[]): void {
  const latestRef = useRef(commands);
  latestRef.current = commands;

  // Re-publish only when the visible shape changes, not on every render.
  const signature = commands
    .map((c) => `${c.id}|${c.label}|${c.group}|${c.shortcut ?? ""}|${c.enabled === false ? 0 : 1}`)
    .join(";");

  useEffect(() => {
    const stable = latestRef.current.map((c) => ({
      ...c,
      run: () => latestRef.current.find((x) => x.id === c.id)?.run(),
    }));
    sources.set(source, stable);
    emit();
  }, [source, signature]);

  useEffect(() => {
    return () => {
      sources.delete(source);
      emit();
    };
  }, [source]);
}
