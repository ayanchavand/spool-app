import { useCallback, useEffect, useRef, useState } from "react";
import { fetchVideoAnnotations, getVideoDetail, saveVideoAnnotations } from "../../../lib/api";
import { onDesktopCloseRequested } from "../../../lib/desktop";
import { parseFramerate, videoFolderForMediaPath } from "../../../lib/video";
import type { MotionTrack, SavedLoopRegion, VideoAnnotationsData, VideoFrameAnnotation } from "../types";

type FramesMap = Record<number, VideoFrameAnnotation>;
type Updater<T> = T | ((prev: T) => T);

interface UseAnnotationStoreOptions {
  rootPath: string;
  mediaPath: string;
  initialFps?: number;
  /** Called once after load when the file had an active saved loop. */
  onRestoreActiveLoop?: (loop: SavedLoopRegion) => void;
  /** Reports user-facing save problems (errors only; routine saves are silent). */
  onError?: (title: string, message: string) => void;
  onSaved?: () => void;
}

/**
 * Loads and persists a video's annotation sidecar (`.vault/annotations/<hash>.json`):
 * per-frame sketches/notes/markers, saved loops, the active loop and motion tracks.
 *
 * Every write goes through the setters so the refs are always current; saves are queued so
 * they reach the server in order and each one snapshots the latest data when it runs.
 * Saving is disabled while loading and after a failed load so a partial state never
 * overwrites the file on disk.
 */
export function useAnnotationStore({
  rootPath,
  mediaPath,
  initialFps,
  onRestoreActiveLoop,
  onError,
  onSaved,
}: UseAnnotationStoreOptions) {
  const [frames, setFramesState] = useState<FramesMap>({});
  const [savedLoops, setSavedLoopsState] = useState<SavedLoopRegion[]>([]);
  const [activeLoopId, setActiveLoopIdState] = useState<string | null>(null);
  const [tracks, setTracksState] = useState<MotionTrack[]>([]);
  const [fps, setFpsState] = useState<number>(initialFps && initialFps > 0 ? initialFps : 24);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);

  const framesRef = useRef<FramesMap>({});
  const savedLoopsRef = useRef<SavedLoopRegion[]>([]);
  const activeLoopIdRef = useRef<string | null>(null);
  const tracksRef = useRef<MotionTrack[]>([]);
  const fpsRef = useRef(fps);
  const durationRef = useRef(0);

  const canPersistRef = useRef(false);
  const editRevisionRef = useRef(0);
  const isDirtyRef = useRef(false);
  const saveChainRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const leaveArmedRef = useRef(false);

  const callbacksRef = useRef({ onRestoreActiveLoop, onError, onSaved });
  callbacksRef.current = { onRestoreActiveLoop, onError, onSaved };

  const setFrames = useCallback((next: Updater<FramesMap>) => {
    const resolved = typeof next === "function" ? next(framesRef.current) : next;
    framesRef.current = resolved;
    setFramesState(resolved);
  }, []);

  const setSavedLoops = useCallback((next: Updater<SavedLoopRegion[]>) => {
    const resolved = typeof next === "function" ? next(savedLoopsRef.current) : next;
    savedLoopsRef.current = resolved;
    setSavedLoopsState(resolved);
  }, []);

  const setActiveLoopId = useCallback((id: string | null) => {
    activeLoopIdRef.current = id;
    setActiveLoopIdState(id);
  }, []);

  const setTracks = useCallback((next: Updater<MotionTrack[]>) => {
    const resolved = typeof next === "function" ? next(tracksRef.current) : next;
    tracksRef.current = resolved;
    setTracksState(resolved);
  }, []);

  const setFps = useCallback((value: number) => {
    fpsRef.current = value;
    setFpsState(value);
  }, []);

  const setDuration = useCallback((value: number) => {
    durationRef.current = value;
  }, []);

  const markDirty = useCallback(() => {
    editRevisionRef.current += 1;
    isDirtyRef.current = true;
    leaveArmedRef.current = false;
    setIsDirty(true);
  }, []);

  // ── Load ──
  useEffect(() => {
    let isMounted = true;
    async function load() {
      canPersistRef.current = false;
      setIsLoading(true);
      setLoadError(null);
      try {
        const videoFolder = videoFolderForMediaPath(mediaPath);
        const [annotResult, detailResult] = await Promise.allSettled([
          fetchVideoAnnotations(rootPath, mediaPath),
          // Library videos and their clips can look up the probed native framerate.
          videoFolder ? getVideoDetail({ rootPath, videoRelativePath: videoFolder }) : Promise.resolve(null),
        ]);
        if (!isMounted) return;

        let detectedFps: number | null = null;
        if (annotResult.status === "rejected") {
          // The server returns an empty document for never-annotated videos, so a rejection
          // is a real failure. Keep saving disabled so we never overwrite the file.
          const reason = annotResult.reason;
          setLoadError(reason instanceof Error && reason.message ? reason.message : "Unknown error");
        } else if (annotResult.value) {
          const data = annotResult.value;
          if (data.framerate && data.framerate > 0) detectedFps = data.framerate;
          setFrames(data.frames ?? {});
          setSavedLoops(data.loops ?? []);
          setTracks(data.tracks ?? []);
          if (data.activeLoopId) {
            const target = (data.loops ?? []).find((l) => l.id === data.activeLoopId);
            if (target) {
              setActiveLoopId(target.id);
              callbacksRef.current.onRestoreActiveLoop?.(target);
            }
          }
          if (data.updatedAt) setLastSavedTime(data.updatedAt);
          canPersistRef.current = true;
        }

        if (!detectedFps && detailResult.status === "fulfilled") {
          detectedFps = parseFramerate(detailResult.value?.video?.framerate);
        }
        if (detectedFps && detectedFps > 0) setFps(detectedFps);
        else if (initialFps && initialFps > 0) setFps(initialFps);
      } catch (err) {
        if (isMounted) setLoadError(err instanceof Error && err.message ? err.message : "Unknown error");
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    load();
    return () => {
      isMounted = false;
    };
  }, [rootPath, mediaPath, initialFps, loadAttempt, setFrames, setSavedLoops, setTracks, setActiveLoopId, setFps]);

  // ── Save (queued, snapshotting refs) ──
  const save = useCallback(
    (options?: { silent?: boolean }): Promise<boolean> => {
      const silent = options?.silent ?? false;
      const run = async (): Promise<boolean> => {
        if (!canPersistRef.current) {
          if (!silent) {
            callbacksRef.current.onError?.(
              "Saving Disabled",
              "Saved sketches for this video couldn't be loaded, so saving is paused to protect them."
            );
          }
          return false;
        }
        const revision = editRevisionRef.current;
        setIsSaving(true);
        try {
          const payload: VideoAnnotationsData = {
            mediaPath,
            framerate: fpsRef.current,
            duration: durationRef.current,
            updatedAt: new Date().toISOString(),
            frames: framesRef.current,
            loops: savedLoopsRef.current,
            activeLoopId: activeLoopIdRef.current ?? undefined,
            tracks: tracksRef.current.length > 0 ? tracksRef.current : undefined,
          };
          const res = await saveVideoAnnotations(rootPath, mediaPath, payload);
          setLastSavedTime(res.updatedAt);
          setSaveFailed(false);
          if (editRevisionRef.current === revision) {
            isDirtyRef.current = false;
            setIsDirty(false);
          }
          if (!silent) callbacksRef.current.onSaved?.();
          return true;
        } catch {
          setSaveFailed(true);
          if (!silent) callbacksRef.current.onError?.("Save Failed", "Could not save annotations.");
          return false;
        } finally {
          setIsSaving(false);
        }
      };
      const next = saveChainRef.current.then(run, run);
      saveChainRef.current = next;
      return next;
    },
    [rootPath, mediaPath]
  );

  /** Records an edit and persists it right away (markers, loops). */
  const commit = useCallback(() => {
    markDirty();
    save({ silent: true });
  }, [markDirty, save]);

  const flushPendingSave = useCallback(async (): Promise<boolean> => {
    if (!isDirtyRef.current) {
      await saveChainRef.current;
      return !isDirtyRef.current;
    }
    await save({ silent: true });
    return !isDirtyRef.current;
  }, [save]);
  const flushRef = useRef(flushPendingSave);
  flushRef.current = flushPendingSave;

  const canEdit = !isLoading && !loadError;

  // ── Debounced auto-save ──
  useEffect(() => {
    if (!isDirty || !canEdit) return;
    const timer = window.setTimeout(() => save({ silent: true }), 1200);
    return () => window.clearTimeout(timer);
  }, [isDirty, frames, savedLoops, activeLoopId, tracks, save, canEdit]);

  // ── Save before the desktop window closes ──
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    onDesktopCloseRequested(async () => {
      if (!isDirtyRef.current) return;
      await Promise.race([flushRef.current(), new Promise((resolve) => setTimeout(resolve, 3000))]);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // ── Browser tab close guard ──
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirtyRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  /**
   * Saves before leaving. Resolves true when it's safe to leave; on a failed save the first
   * call resolves false (so the caller can warn) and a second call leaves anyway.
   */
  const prepareLeave = useCallback(async (): Promise<boolean> => {
    if (!canPersistRef.current || leaveArmedRef.current) return true;
    const saved = await flushPendingSave();
    if (saved) return true;
    leaveArmedRef.current = true;
    return false;
  }, [flushPendingSave]);

  return {
    // data
    frames,
    framesRef,
    setFrames,
    savedLoops,
    setSavedLoops,
    activeLoopId,
    setActiveLoopId,
    tracks,
    setTracks,
    fps,
    setFps,
    setDuration,
    // status
    isLoading,
    loadError,
    retryLoad: () => setLoadAttempt((n) => n + 1),
    isSaving,
    isDirty,
    saveFailed,
    lastSavedTime,
    canEdit,
    canPersistRef,
    // actions
    markDirty,
    save,
    commit,
    prepareLeave,
  };
}

export type AnnotationStore = ReturnType<typeof useAnnotationStore>;
