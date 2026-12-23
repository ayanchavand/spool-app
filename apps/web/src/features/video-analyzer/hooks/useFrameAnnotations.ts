import { useCallback, useMemo, useState } from "react";
import {
  TRACK_COLOR_PALETTE,
  type MotionTrack,
  type PoseArchetype,
  type VideoDrawingStroke,
  type VideoFrameAnnotation,
} from "../types";
import type { AnnotationStore } from "./useAnnotationStore";

type FramesMap = Record<number, VideoFrameAnnotation>;

const isEmpty = (a: Pick<VideoFrameAnnotation, "strokes" | "note" | "archetype">) =>
  a.strokes.length === 0 && !a.note?.trim() && !a.archetype;

const newStrokeId = () => `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/** Copies strokes with fresh ids so the copy can be edited independently. */
const cloneStrokes = (strokes: VideoDrawingStroke[]) =>
  strokes.map((s) => ({ ...s, id: newStrokeId(), points: s.points.map((p) => ({ ...p })) }));

/** Writes (or removes, when empty) one frame's annotation in an immutable map update. */
function writeFrame(
  prev: FramesMap,
  frameIndex: number,
  fps: number,
  patch: (existing: VideoFrameAnnotation) => VideoFrameAnnotation
): FramesMap {
  const existing: VideoFrameAnnotation = prev[frameIndex] ?? {
    frameIndex,
    time: frameIndex / (fps || 24),
    note: "",
    strokes: [],
  };
  const updated = { ...patch(existing), updatedAt: new Date().toISOString() };
  const next = { ...prev };
  if (isEmpty(updated)) delete next[frameIndex];
  else next[frameIndex] = updated;
  return next;
}

/**
 * All per-frame edits (sketches, notes, pose markers, copy/hold drawings) and motion tracks.
 * Edits are ignored until the store has loaded successfully.
 */
export function useFrameAnnotations(store: AnnotationStore, fps: number) {
  const { frames, framesRef, setFrames, tracks, setTracks, markDirty, commit, canPersistRef } = store;
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);

  const markedFrames = useMemo(
    () =>
      Object.keys(frames)
        .map(Number)
        .sort((a, b) => a - b),
    [frames]
  );

  const setStrokes = useCallback(
    (frameIndex: number, strokes: VideoDrawingStroke[]) => {
      if (!canPersistRef.current) return;
      if (strokes.length === 0 && !framesRef.current[frameIndex]) return;
      // A frame with a drawing and no explicit marker counts as a key.
      setFrames((prev) =>
        writeFrame(prev, frameIndex, fps, (e) => ({ ...e, strokes, archetype: e.archetype ?? (strokes.length ? "key" : undefined) }))
      );
      markDirty();
    },
    [canPersistRef, framesRef, setFrames, fps, markDirty]
  );

  const setNote = useCallback(
    (frameIndex: number, note: string) => {
      if (!canPersistRef.current) return;
      setFrames((prev) => writeFrame(prev, frameIndex, fps, (e) => ({ ...e, note })));
      markDirty();
    },
    [canPersistRef, setFrames, fps, markDirty]
  );

  const setArchetype = useCallback(
    (frameIndex: number, archetype?: PoseArchetype) => {
      if (!canPersistRef.current) return;
      setFrames((prev) =>
        writeFrame(prev, frameIndex, fps, (e) => {
          const next = { ...e };
          if (archetype) next.archetype = archetype;
          else delete next.archetype;
          return next;
        })
      );
      commit();
    },
    [canPersistRef, setFrames, fps, commit]
  );

  /** Toggles a marker on a frame; returns the marker now set (undefined when cleared). */
  const toggleArchetype = useCallback(
    (frameIndex: number, archetype: PoseArchetype): PoseArchetype | undefined => {
      const existing = framesRef.current[frameIndex];
      const current = existing?.archetype || (existing?.strokes?.length ? "key" : undefined);
      const next = current === archetype ? undefined : archetype;
      setArchetype(frameIndex, next);
      return next;
    },
    [framesRef, setArchetype]
  );

  const deleteFrame = useCallback(
    (frameIndex: number) => {
      if (!canPersistRef.current) return;
      setFrames((prev) => {
        const next = { ...prev };
        delete next[frameIndex];
        return next;
      });
      commit();
    },
    [canPersistRef, setFrames, commit]
  );

  /** Copies a frame's drawing onto another frame (replacing that frame's strokes). */
  const copyDrawing = useCallback(
    (fromFrame: number, toFrame: number): boolean => {
      if (!canPersistRef.current) return false;
      const source = framesRef.current[fromFrame]?.strokes ?? [];
      if (source.length === 0) return false;
      setFrames((prev) => writeFrame(prev, toFrame, fps, (e) => ({ ...e, strokes: cloneStrokes(source) })));
      markDirty();
      return true;
    },
    [canPersistRef, framesRef, setFrames, fps, markDirty]
  );

  /**
   * Holds a drawing across the next `count` frames, skipping frames that already have their
   * own strokes. Returns how many frames received the drawing.
   */
  const holdDrawing = useCallback(
    (fromFrame: number, count: number): number => {
      if (!canPersistRef.current) return 0;
      const source = framesRef.current[fromFrame]?.strokes ?? [];
      if (source.length === 0 || count <= 0) return 0;
      let filled = 0;
      setFrames((prev) => {
        let next = prev;
        for (let f = fromFrame + 1; f <= fromFrame + count; f++) {
          if ((next[f]?.strokes.length ?? 0) > 0) continue;
          next = writeFrame(next, f, fps, (e) => ({ ...e, strokes: cloneStrokes(source), archetype: e.archetype ?? "breakdown" }));
          filled++;
        }
        return next;
      });
      if (filled > 0) markDirty();
      return filled;
    },
    [canPersistRef, framesRef, setFrames, fps, markDirty]
  );

  // ── Motion tracks ──
  const addTrack = useCallback(
    (name?: string): string | null => {
      if (!canPersistRef.current) return null;
      const id = `track-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setTracks((prev) => [
        ...prev,
        {
          id,
          name: name?.trim() || `Track ${prev.length + 1}`,
          color: TRACK_COLOR_PALETTE[prev.length % TRACK_COLOR_PALETTE.length] ?? "#fbbf24",
          points: [],
          createdAt: new Date().toISOString(),
        },
      ]);
      setActiveTrackId(id);
      markDirty();
      return id;
    },
    [canPersistRef, setTracks, markDirty]
  );

  const updateTrack = useCallback(
    (id: string, patch: Partial<Pick<MotionTrack, "name" | "color">>) => {
      if (!canPersistRef.current) return;
      setTracks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
      markDirty();
    },
    [canPersistRef, setTracks, markDirty]
  );

  const deleteTrack = useCallback(
    (id: string) => {
      if (!canPersistRef.current) return;
      setTracks((prev) => prev.filter((t) => t.id !== id));
      setActiveTrackId((cur) => (cur === id ? null : cur));
      commit();
    },
    [canPersistRef, setTracks, commit]
  );

  /** Places (or moves) the track's point on a frame. Creates a track if none is active. */
  const setTrackPoint = useCallback(
    (frameIndex: number, nx: number, ny: number) => {
      if (!canPersistRef.current) return;
      let trackId = activeTrackId && tracks.some((t) => t.id === activeTrackId) ? activeTrackId : null;
      if (!trackId) trackId = addTrack();
      if (!trackId) return;
      const target = trackId;
      setTracks((prev) =>
        prev.map((t) => {
          if (t.id !== target) return t;
          const points = t.points.filter((p) => p.frameIndex !== frameIndex);
          points.push({ frameIndex, nx, ny });
          points.sort((a, b) => a.frameIndex - b.frameIndex);
          return { ...t, points };
        })
      );
      markDirty();
    },
    [canPersistRef, activeTrackId, tracks, addTrack, setTracks, markDirty]
  );

  const removeTrackPoint = useCallback(
    (trackId: string, frameIndex: number) => {
      if (!canPersistRef.current) return;
      setTracks((prev) =>
        prev.map((t) => (t.id === trackId ? { ...t, points: t.points.filter((p) => p.frameIndex !== frameIndex) } : t))
      );
      markDirty();
    },
    [canPersistRef, setTracks, markDirty]
  );

  return {
    frames,
    markedFrames,
    setStrokes,
    setNote,
    setArchetype,
    toggleArchetype,
    deleteFrame,
    copyDrawing,
    holdDrawing,
    tracks,
    activeTrackId,
    setActiveTrackId,
    addTrack,
    updateTrack,
    deleteTrack,
    setTrackPoint,
    removeTrackPoint,
  };
}

export type FrameAnnotations = ReturnType<typeof useFrameAnnotations>;
