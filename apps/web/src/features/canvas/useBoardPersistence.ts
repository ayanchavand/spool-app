import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasBoard } from "@reference-vault/shared";
import { saveBoard } from "../../lib/api";
import { apiUrl } from "../../lib/api/client";

/**
 * Lightweight fingerprint of everything that should be persisted, so unchanged
 * boards (e.g. pure camera moves) never hit the server. Viewport is excluded on
 * purpose: camera changes alone don't trigger a save.
 */
export function computeBoardHash(board: CanvasBoard | null): string {
  if (!board) return "";
  return JSON.stringify({
    id: board.id,
    name: board.name,
    nodes: (board.nodes || []).map((n) => ({
      id: n.id,
      type: n.type,
      relativePath: n.relativePath,
      colors: n.colors,
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
      origWidth: n.origWidth,
      origHeight: n.origHeight,
      rotation: n.rotation,
      crop: n.crop,
      flipH: n.flipH,
      flipV: n.flipV,
      grayscale: n.grayscale,
      contrast: n.contrast,
      invert: n.invert,
      opacity: n.opacity,
      locked: n.locked,
      zIndex: n.zIndex,
      text: n.text,
      fontSize: n.fontSize,
      bold: n.bold,
      italic: n.italic,
      color: n.color,
      groupId: n.groupId,
    })),
    groups: board.groups || [],
  });
}

export interface UseBoardPersistenceOptions {
  libraryRoot: string;
  onToast?: (message: string, type?: "success" | "error" | "info") => void;
}

/**
 * Debounced, dirty-checked autosave for the current board, with a flush on
 * board switch / unmount and a keepalive request on page unload.
 */
export function useBoardPersistence({ libraryRoot, onToast }: UseBoardPersistenceOptions) {
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const pendingBoardRef = useRef<CanvasBoard | null>(null);
  const lastSavedHashRef = useRef("");
  const saveSeqRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const executeSave = useCallback(
    async (board: CanvasBoard): Promise<boolean> => {
      const hash = computeBoardHash(board);
      if (hash === lastSavedHashRef.current) {
        setIsSaving(false);
        return true;
      }
      // Sequence guard: only the latest save may update state (older responses are ignored).
      const seq = ++saveSeqRef.current;
      setIsSaving(true);
      setSaveSuccess(false);
      try {
        await saveBoard(libraryRoot, board);
        if (seq !== saveSeqRef.current) return false;
        lastSavedHashRef.current = hash;
        if (pendingBoardRef.current === board) pendingBoardRef.current = null;
        setIsSaving(false);
        setSaveSuccess(true);
        if (successTimerRef.current) clearTimeout(successTimerRef.current);
        successTimerRef.current = setTimeout(() => setSaveSuccess(false), 2000);
        return true;
      } catch {
        if (seq !== saveSeqRef.current) return false;
        setIsSaving(false);
        onToastRef.current?.("Failed to auto-save board layout.", "error");
        return false;
      }
    },
    [libraryRoot]
  );

  /** Queue `board` for saving after `delayMs` of inactivity (no-op if unchanged). */
  const scheduleDebouncedSave = useCallback(
    (board: CanvasBoard, delayMs = 1000) => {
      pendingBoardRef.current = board;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (computeBoardHash(board) === lastSavedHashRef.current) return;
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        if (pendingBoardRef.current) void executeSave(pendingBoardRef.current);
      }, delayMs);
    },
    [executeSave]
  );

  /** Save any queued changes right now (board switch, unmount). */
  const flushPendingSave = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (pendingBoardRef.current) void executeSave(pendingBoardRef.current);
  }, [executeSave]);

  /** Record `board` as the persisted baseline (after loading it from the server). */
  const markBoardSaved = useCallback((board: CanvasBoard) => {
    lastSavedHashRef.current = computeBoardHash(board);
    pendingBoardRef.current = null;
  }, []);

  const hasPendingSave = useCallback(() => pendingBoardRef.current !== null, []);

  // Flush on unload (keepalive so the request survives the page) and on unmount.
  useEffect(() => {
    const handleBeforeUnload = () => {
      // Cancel the debounce so the timer cannot fire a second, duplicate save.
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const board = pendingBoardRef.current;
      if (!board || computeBoardHash(board) === lastSavedHashRef.current) return;
      try {
        void fetch(apiUrl("/api/boards/save"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rootPath: libraryRoot, board }),
          keepalive: true,
        });
      } catch {
        // Best effort during unload.
      }
    };
    // Desktop webviews and mobile browsers often skip beforeunload on close, so
    // also flush when the page is hidden (minimise, tab switch, window close).
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") handleBeforeUnload();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handleBeforeUnload);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handleBeforeUnload);
      document.removeEventListener("visibilitychange", handleVisibility);
      flushPendingSave();
    };
  }, [libraryRoot, flushPendingSave]);

  useEffect(() => {
    return () => {
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    };
  }, []);

  return { isSaving, saveSuccess, scheduleDebouncedSave, flushPendingSave, markBoardSaved, hasPendingSave };
}
