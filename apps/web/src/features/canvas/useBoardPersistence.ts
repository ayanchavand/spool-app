import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasBoard } from "@reference-vault/shared";
import { saveBoard } from "../../lib/api";
import { apiUrl } from "../../lib/api/client";
import { onDesktopCloseRequested } from "../../lib/desktop";

/** Browsers reject keepalive requests whose body exceeds ~64 KB. */
const KEEPALIVE_BODY_LIMIT = 60_000;
/** Delay before retrying a failed autosave. */
const SAVE_RETRY_MS = 5_000;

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
      items: n.items,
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
      playbackRate: n.playbackRate,
      loopStart: n.loopStart,
      loopEnd: n.loopEnd,
      paused: n.paused,
      muted: n.muted,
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
    edges: board.edges || [],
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
  // True while the latest save attempt failed and changes are not on disk.
  const [saveError, setSaveError] = useState(false);

  const pendingBoardRef = useRef<CanvasBoard | null>(null);
  const lastSavedHashRef = useRef("");
  const saveSeqRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failingRef = useRef(false);
  const executeSaveRef = useRef<(board: CanvasBoard) => Promise<boolean>>(async () => true);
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
        failingRef.current = false;
        setSaveError(false);
        setSaveSuccess(true);
        if (successTimerRef.current) clearTimeout(successTimerRef.current);
        successTimerRef.current = setTimeout(() => setSaveSuccess(false), 2000);
        return true;
      } catch {
        if (seq !== saveSeqRef.current) return false;
        setIsSaving(false);
        // Only toast on the first failure of a streak; retries stay quiet.
        // (Tracked in a ref: side effects inside a state updater run twice in StrictMode.)
        if (!failingRef.current) {
          failingRef.current = true;
          onToastRef.current?.("Failed to save board. Your changes are kept and will be retried.", "error");
        }
        setSaveError(true);
        // Keep the board queued and retry, unless a newer edit already scheduled a save.
        pendingBoardRef.current = pendingBoardRef.current ?? board;
        if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          if (!debounceTimerRef.current && pendingBoardRef.current) {
            void executeSaveRef.current(pendingBoardRef.current);
          }
        }, SAVE_RETRY_MS);
        return false;
      }
    },
    [libraryRoot]
  );
  executeSaveRef.current = executeSave;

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

  /** Save any queued changes right now (board switch, unmount). Resolves false if the save failed. */
  const flushPendingSave = useCallback((): Promise<boolean> => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (pendingBoardRef.current) return executeSave(pendingBoardRef.current);
    return Promise.resolve(true);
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
        const body = JSON.stringify({ rootPath: libraryRoot, board });
        void fetch(apiUrl("/api/boards/save"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          // Over the keepalive limit the request would be rejected outright;
          // a normal request at least has a chance to complete.
          keepalive: body.length < KEEPALIVE_BODY_LIMIT,
        }).catch(() => {});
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

  // Desktop: the window close waits for this handler, so save pending edits
  // with a normal request before the app (and its server) shuts down.
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void onDesktopCloseRequested(async () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const board = pendingBoardRef.current;
      if (!board || computeBoardHash(board) === lastSavedHashRef.current) return;
      // Never block closing for long if the server is unreachable.
      await Promise.race([
        executeSaveRef.current(board),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, []);

  return { isSaving, saveSuccess, saveError, scheduleDebouncedSave, flushPendingSave, markBoardSaved, hasPendingSave };
}
