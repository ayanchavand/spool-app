import { useCallback, useState } from "react";
import { LOOP_COLOR_PALETTE, type LoopRegion, type SavedLoopRegion } from "../types";
import type { AnnotationStore } from "./useAnnotationStore";

export const EMPTY_LOOP: LoopRegion = { enabled: false, startTime: null, endTime: null };

interface UseLoopsOptions {
  store: AnnotationStore;
  loopRegion: LoopRegion;
  setLoopRegion: React.Dispatch<React.SetStateAction<LoopRegion>>;
  fps: number;
  duration: number;
  currentTime: number;
  seekToTime: (t: number) => void;
  /** Short transient feedback (status line), not a toast. */
  notify: (message: string) => void;
  /** Warnings/errors worth a toast. */
  warn: (title: string, message: string) => void;
}

/**
 * The working loop range (in/out, toggle, drag) plus saved loops (save, select, rename,
 * delete) and "focus" (timeline zoomed to the loop). Saved loops persist through the store.
 */
export function useLoops({
  store,
  loopRegion,
  setLoopRegion,
  fps,
  duration,
  currentTime,
  seekToTime,
  notify,
  warn,
}: UseLoopsOptions) {
  const [isLoopFocused, setIsLoopFocused] = useState(false);
  const { savedLoops, setSavedLoops, activeLoopId, setActiveLoopId, markDirty, commit, canPersistRef } = store;
  const safeFps = fps > 0 ? fps : 24;
  const hasRange = loopRegion.startTime !== null && loopRegion.endTime !== null;

  /** Applies a new range to the working loop and, if one is active, the saved loop. */
  const applyRange = useCallback(
    (start: number, end: number) => {
      setLoopRegion({ enabled: true, startTime: start, endTime: end });
      if (activeLoopId) {
        setSavedLoops((prev) => prev.map((l) => (l.id === activeLoopId ? { ...l, startTime: start, endTime: end } : l)));
        markDirty();
      }
    },
    [activeLoopId, setLoopRegion, setSavedLoops, markDirty]
  );

  const setIn = useCallback(() => {
    const frame = Math.floor(currentTime * safeFps);
    const inTime = Math.max(0, frame / safeFps);
    const minEnd = inTime + 1 / safeFps;
    const end = loopRegion.endTime !== null ? Math.max(minEnd, loopRegion.endTime) : duration;
    applyRange(inTime, end);
    notify(`Loop in · F${frame}`);
  }, [currentTime, safeFps, loopRegion.endTime, duration, applyRange, notify]);

  const setOut = useCallback(() => {
    // Inclusive end: the current frame is part of the loop.
    const frame = Math.floor(currentTime * safeFps);
    const outTime = Math.min(duration, (frame + 1) / safeFps);
    const maxStart = Math.max(0, outTime - 1 / safeFps);
    const start = loopRegion.startTime !== null ? Math.min(maxStart, loopRegion.startTime) : 0;
    applyRange(start, outTime);
    notify(`Loop out · F${frame}`);
  }, [currentTime, safeFps, loopRegion.startTime, duration, applyRange, notify]);

  /** Frame-snapped range from timeline drags. */
  const setRange = useCallback(
    (a: number, b: number) => {
      const startFrame = Math.floor(Math.min(a, b) * safeFps);
      const endFrame = Math.max(startFrame + 1, Math.round(Math.max(a, b) * safeFps));
      applyRange(Math.max(0, startFrame / safeFps), Math.min(duration, endFrame / safeFps));
    },
    [safeFps, duration, applyRange]
  );

  const toggle = useCallback(() => {
    if (!hasRange) {
      if (duration <= 0) return;
      // No range yet: create a 2s movement loop around the playhead.
      const span = Math.min(2, duration);
      let start = Math.max(0, currentTime - span / 2);
      let end = Math.min(duration, currentTime + span / 2);
      if (end - start < span) {
        if (start === 0) end = Math.min(duration, span);
        else if (end === duration) start = Math.max(0, duration - span);
      }
      setLoopRegion({ enabled: true, startTime: start, endTime: end });
      notify(`Loop ${start.toFixed(2)}s → ${end.toFixed(2)}s`);
      return;
    }
    const nextEnabled = !loopRegion.enabled;
    if (nextEnabled) {
      const s = Math.min(loopRegion.startTime!, loopRegion.endTime!);
      const e = Math.max(loopRegion.startTime!, loopRegion.endTime!);
      if (currentTime < s || currentTime >= e) seekToTime(s);
    }
    setLoopRegion((prev) => ({ ...prev, enabled: nextEnabled }));
    notify(nextEnabled ? "Loop on" : "Loop off");
  }, [hasRange, duration, currentTime, loopRegion, setLoopRegion, seekToTime, notify]);

  const clear = useCallback(() => {
    setActiveLoopId(null);
    setLoopRegion(EMPTY_LOOP);
    setIsLoopFocused(false);
    commit();
  }, [setActiveLoopId, setLoopRegion, commit]);

  const saveCurrent = useCallback(
    (customName?: string) => {
      if (!hasRange) {
        warn("No Loop Range", "Set an in and out point first, then save the loop.");
        return;
      }
      if (!canPersistRef.current) {
        warn("Can't Save Loop", "Saved data for this video didn't load, so saving is paused. Retry loading first.");
        return;
      }
      const start = Math.min(loopRegion.startTime!, loopRegion.endTime!);
      const end = Math.max(loopRegion.startTime!, loopRegion.endTime!);
      const loop: SavedLoopRegion = {
        id: `loop-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        name: customName?.trim() || `Loop ${savedLoops.length + 1}`,
        startTime: start,
        endTime: end,
        color: LOOP_COLOR_PALETTE[savedLoops.length % LOOP_COLOR_PALETTE.length] || "#3b82f6",
        createdAt: new Date().toISOString(),
      };
      setSavedLoops([...savedLoops, loop]);
      // Release the working range so the next action can be marked; the saved loop stays on
      // the timeline and a single click re-activates it.
      setActiveLoopId(null);
      setLoopRegion(EMPTY_LOOP);
      setIsLoopFocused(false);
      commit();
      notify(`Saved "${loop.name}" · click it on the timeline to loop it`);
    },
    [hasRange, canPersistRef, loopRegion, savedLoops, setSavedLoops, setActiveLoopId, setLoopRegion, commit, notify, warn]
  );

  const select = useCallback(
    (loopId: string) => {
      if (activeLoopId === loopId) {
        setActiveLoopId(null);
        setLoopRegion(EMPTY_LOOP);
        setIsLoopFocused(false);
        commit();
        return;
      }
      const found = savedLoops.find((l) => l.id === loopId);
      if (!found) return;
      setActiveLoopId(found.id);
      setLoopRegion({ enabled: true, startTime: found.startTime, endTime: found.endTime });
      seekToTime(found.startTime);
      commit();
    },
    [activeLoopId, savedLoops, setActiveLoopId, setLoopRegion, seekToTime, commit]
  );

  const update = useCallback(
    (updated: SavedLoopRegion) => {
      setSavedLoops((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
      if (activeLoopId === updated.id) {
        setLoopRegion((prev) => ({ ...prev, startTime: updated.startTime, endTime: updated.endTime }));
      }
      commit();
    },
    [activeLoopId, setSavedLoops, setLoopRegion, commit]
  );

  const remove = useCallback(
    (loopId: string) => {
      setSavedLoops((prev) => prev.filter((l) => l.id !== loopId));
      if (activeLoopId === loopId) {
        setActiveLoopId(null);
        setLoopRegion(EMPTY_LOOP);
        setIsLoopFocused(false);
      }
      commit();
    },
    [activeLoopId, setSavedLoops, setActiveLoopId, setLoopRegion, commit]
  );

  const toggleFocus = useCallback(() => {
    if (!hasRange) {
      notify("Set in and out points first");
      return;
    }
    setIsLoopFocused((prev) => !prev);
  }, [hasRange, notify]);

  /** Frame-snapped loop bounds for exports (end exclusive), or null when no loop is on. */
  const frameBounds = useCallback((): { start: number; end: number; startFrame: number; endFrame: number } | null => {
    if (!loopRegion.enabled || loopRegion.startTime === null || loopRegion.endTime === null) return null;
    const rawStart = Math.min(loopRegion.startTime, loopRegion.endTime);
    const rawEnd = Math.max(loopRegion.startTime, loopRegion.endTime);
    const startFrame = Math.floor(rawStart * safeFps);
    const endFrame = Math.max(startFrame + 1, Math.round(rawEnd * safeFps));
    const start = Math.max(0, startFrame / safeFps);
    const end = Math.min(duration > 0 ? duration : rawEnd, endFrame / safeFps);
    return end > start ? { start, end, startFrame, endFrame } : null;
  }, [loopRegion, safeFps, duration]);

  return {
    hasRange,
    isLoopFocused,
    setIsLoopFocused,
    activeLoop: savedLoops.find((l) => l.id === activeLoopId) ?? null,
    setIn,
    setOut,
    setRange,
    toggle,
    clear,
    saveCurrent,
    select,
    update,
    remove,
    toggleFocus,
    frameBounds,
  };
}

export type LoopsController = ReturnType<typeof useLoops>;
