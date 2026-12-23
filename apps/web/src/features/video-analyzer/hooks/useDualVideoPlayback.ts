import React, { useCallback, useEffect, useRef, useState } from "react";
import type { LoopRegion, PlaybackCadence } from "../types";

interface UseDualVideoPlaybackOptions {
  mediaUrl: string;
  fps: number;
  loopRegion: LoopRegion;
  isMuted: boolean;
  playRate: number;
  setPlayRate: (rate: number) => void;
  cadence: PlaybackCadence;
  isPingPong: boolean;
  initialTime: number;
}

type RVFCVideo = HTMLVideoElement & {
  requestVideoFrameCallback(cb: (now: number, meta: { mediaTime: number }) => void): number;
  cancelVideoFrameCallback(id: number): void;
};

const SHUTTLE_RATES = [1, 2, 4];

function normalizedLoop(region: LoopRegion): { start: number; end: number } | null {
  if (!region.enabled || region.startTime === null || region.endTime === null) return null;
  const start = Math.min(region.startTime, region.endTime);
  const end = Math.max(region.startTime, region.endTime);
  return end > start + 0.02 ? { start, end } : null;
}

/**
 * Frame-accurate playback over two `<video>` elements. When a loop wraps, the standby
 * element (already seeked and decoded at the loop start) is swapped in, so loops repeat
 * without a visible seek stall. `requestVideoFrameCallback` drives time sync when present.
 *
 * Reverse playback (J shuttle and the ping-pong return leg) is emulated by seeking backwards
 * on animation frames, since browsers don't play video in reverse.
 */
export function useDualVideoPlayback({
  mediaUrl,
  fps,
  loopRegion,
  isMuted,
  playRate,
  setPlayRate,
  cadence,
  isPingPong,
  initialTime,
}: UseDualVideoPlaybackOptions) {
  const video1Ref = useRef<HTMLVideoElement | null>(null);
  const video2Ref = useRef<HTMLVideoElement | null>(null);
  const activeSlotRef = useRef<1 | 2>(1);
  const [activeSlot, setActiveSlot] = useState<1 | 2>(1);

  const [currentTime, setCurrentTime] = useState(initialTime);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playDirection, setPlayDirection] = useState<1 | -1>(1);
  const [videoDimensions, setVideoDimensions] = useState({ width: 1920, height: 1080 });
  const [videoError, setVideoError] = useState<string | null>(null);

  // Live mirrors for the per-frame callbacks (never stale, no engine re-creation).
  const isPlayingRef = useRef(false);
  const loopRegionRef = useRef(loopRegion);
  const fpsRef = useRef(fps);
  const cadenceRef = useRef(cadence);
  const isPingPongRef = useRef(isPingPong);
  const isMutedRef = useRef(isMuted);
  const playRateRef = useRef(playRate);
  const durationRef = useRef(0);
  isPlayingRef.current = isPlaying;
  loopRegionRef.current = loopRegion;
  fpsRef.current = fps;
  cadenceRef.current = cadence;
  isPingPongRef.current = isPingPong;
  isMutedRef.current = isMuted;
  playRateRef.current = playRate;
  durationRef.current = duration;

  /** Reverse playback state: "pingpong" = return leg of a yo-yo loop, "shuttle" = J key. */
  const reverseRef = useRef<null | "pingpong" | "shuttle">(null);
  const lastReverseTickRef = useRef(0);

  const getActiveVid = useCallback(
    () => (activeSlotRef.current === 1 ? video1Ref.current : video2Ref.current),
    []
  );
  const getStandbyVid = useCallback(
    () => (activeSlotRef.current === 1 ? video2Ref.current : video1Ref.current),
    []
  );

  const setReverse = useCallback((kind: null | "pingpong" | "shuttle") => {
    reverseRef.current = kind;
    lastReverseTickRef.current = 0;
    setPlayDirection(kind ? -1 : 1);
  }, []);

  /** Quantizes a media time to the playback cadence (play on 2s / 3s). */
  const publishTime = useCallback((t: number) => {
    const holdFrames = cadenceRef.current;
    if (holdFrames > 1) {
      const f = fpsRef.current || 24;
      const heldFrame = Math.floor(Math.floor(t * f) / holdFrames) * holdFrames;
      setCurrentTime(heldFrame / f);
    } else {
      setCurrentTime(t);
    }
  }, []);

  // Keep DOM properties synced across both elements.
  useEffect(() => {
    if (video1Ref.current) video1Ref.current.muted = isMuted;
    if (video2Ref.current) video2Ref.current.muted = isMuted;
  }, [isMuted]);

  useEffect(() => {
    if (video1Ref.current) video1Ref.current.playbackRate = playRate;
    if (video2Ref.current) video2Ref.current.playbackRate = playRate;
  }, [playRate]);

  // Pre-prime the standby element at the loop start whenever the loop changes.
  useEffect(() => {
    const loop = normalizedLoop(loopRegion);
    if (!loop) return;
    const standby = getStandbyVid();
    if (standby) standby.currentTime = loop.start;
  }, [loopRegion, getStandbyVid]);

  // ── Frame engine ──
  useEffect(() => {
    const v1 = video1Ref.current as RVFCVideo | null;
    const v2 = video2Ref.current as RVFCVideo | null;
    if (!v1) return;

    let rvfc1: number | null = null;
    let rvfc2: number | null = null;
    let rafId: number | null = null;
    let reverseRafId: number | null = null;
    let alive = true;

    const swapToStandby = (activeVid: HTMLVideoElement, standbyVid: HTMLVideoElement, start: number) => {
      standbyVid.currentTime = start;
      standbyVid.playbackRate = playRateRef.current;
      standbyVid.muted = isMutedRef.current;
      standbyVid.play().catch(() => {});
      const nextSlot = activeSlotRef.current === 1 ? 2 : 1;
      activeSlotRef.current = nextSlot;
      setActiveSlot(nextSlot);
      setCurrentTime(start);
      activeVid.pause();
      activeVid.currentTime = start;
    };

    const onPresentedFrame = (mediaTime: number, fromSlot: 1 | 2) => {
      if (activeSlotRef.current !== fromSlot || reverseRef.current) return;
      const activeVid = fromSlot === 1 ? v1 : v2;
      const standbyVid = fromSlot === 1 ? v2 : v1;
      const loop = normalizedLoop(loopRegionRef.current);
      const frameDuration = 1 / (fpsRef.current || 24);

      if (loop && isPlayingRef.current && activeVid) {
        // Flip half a frame early so the compositor never draws past the boundary.
        const endThreshold = loop.end - frameDuration * 0.45 * Math.abs(activeVid.playbackRate || 1);
        if (mediaTime >= endThreshold) {
          if (isPingPongRef.current) {
            activeVid.pause();
            reverseRef.current = "pingpong";
            lastReverseTickRef.current = 0;
            setPlayDirection(-1);
            return;
          }
          if (standbyVid) {
            swapToStandby(activeVid, standbyVid, loop.start);
          } else {
            activeVid.currentTime = loop.start;
            setCurrentTime(loop.start);
            activeVid.play().catch(() => {});
          }
          return;
        }
      }
      publishTime(mediaTime);
    };

    const reverseTick = (now: number) => {
      if (!alive) return;
      const kind = reverseRef.current;
      if (kind && isPlayingRef.current) {
        const activeVid = activeSlotRef.current === 1 ? v1 : v2;
        const loop = normalizedLoop(loopRegionRef.current);
        const start = loop ? loop.start : 0;
        const halfFrame = (1 / (fpsRef.current || 24)) * 0.45;
        if (activeVid && lastReverseTickRef.current > 0) {
          const elapsed = (now - lastReverseTickRef.current) / 1000;
          const nextTime = activeVid.currentTime - elapsed * Math.abs(playRateRef.current || 1);
          if (nextTime <= start + halfFrame) {
            if (kind === "pingpong") {
              // Turn around and play forward again.
              activeVid.currentTime = start;
              activeVid.play().catch(() => {});
              setCurrentTime(start);
              reverseRef.current = null;
              setPlayDirection(1);
            } else if (loop) {
              // Reverse shuttle inside a loop wraps to the loop end.
              const wrap = Math.max(loop.start, loop.end - 2 * halfFrame);
              activeVid.currentTime = wrap;
              publishTime(wrap);
            } else {
              activeVid.currentTime = 0;
              setCurrentTime(0);
              reverseRef.current = null;
              setPlayDirection(1);
              setIsPlaying(false);
            }
          } else {
            activeVid.currentTime = nextTime;
            publishTime(nextTime);
          }
        }
        lastReverseTickRef.current = now;
      } else {
        lastReverseTickRef.current = 0;
      }
      reverseRafId = requestAnimationFrame(reverseTick);
    };
    reverseRafId = requestAnimationFrame(reverseTick);

    if ("requestVideoFrameCallback" in HTMLVideoElement.prototype) {
      const onFrame1 = (_now: number, meta: { mediaTime: number }) => {
        if (!alive) return;
        onPresentedFrame(meta.mediaTime, 1);
        rvfc1 = v1.requestVideoFrameCallback(onFrame1);
      };
      rvfc1 = v1.requestVideoFrameCallback(onFrame1);
      if (v2) {
        const onFrame2 = (_now: number, meta: { mediaTime: number }) => {
          if (!alive) return;
          onPresentedFrame(meta.mediaTime, 2);
          rvfc2 = v2.requestVideoFrameCallback(onFrame2);
        };
        rvfc2 = v2.requestVideoFrameCallback(onFrame2);
      }
    } else {
      const onRaf = () => {
        if (!alive) return;
        const slot = activeSlotRef.current;
        const active = slot === 1 ? v1 : v2;
        if (active && !active.paused) onPresentedFrame(active.currentTime, slot);
        rafId = requestAnimationFrame(onRaf);
      };
      rafId = requestAnimationFrame(onRaf);
    }

    return () => {
      alive = false;
      if (rvfc1 !== null && "cancelVideoFrameCallback" in HTMLVideoElement.prototype) v1.cancelVideoFrameCallback(rvfc1);
      if (v2 && rvfc2 !== null && "cancelVideoFrameCallback" in HTMLVideoElement.prototype) v2.cancelVideoFrameCallback(rvfc2);
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (reverseRafId !== null) cancelAnimationFrame(reverseRafId);
    };
  }, [mediaUrl, publishTime]);

  // ── Transport ──
  const pause = useCallback(() => {
    video1Ref.current?.pause();
    video2Ref.current?.pause();
    setReverse(null);
    setIsPlaying(false);
  }, [setReverse]);

  const seekToTime = useCallback(
    (t: number) => {
      const active = getActiveVid();
      if (!active) return;
      const clamped = Math.max(0, Math.min(durationRef.current || 0, t));
      // A seek ends the ping-pong return leg; resume forward if still playing.
      if (reverseRef.current === "pingpong") {
        setReverse(null);
        if (isPlayingRef.current) active.play().catch(() => {});
      }
      active.currentTime = clamped;
      setCurrentTime(clamped);
      const loop = normalizedLoop(loopRegionRef.current);
      const standby = getStandbyVid();
      if (standby && loop) standby.currentTime = loop.start;
    },
    [getActiveVid, getStandbyVid, setReverse]
  );

  const stepFrame = useCallback(
    (delta: number) => {
      const active = getActiveVid();
      if (!active) return;
      if (isPlayingRef.current) pause();
      seekToTime(active.currentTime + (1 / (fpsRef.current || 24)) * delta);
    },
    [getActiveVid, pause, seekToTime]
  );

  const play = useCallback(
    (direction: 1 | -1 = 1) => {
      const active = getActiveVid();
      if (!active) return;
      const loop = normalizedLoop(loopRegionRef.current);
      const t = active.currentTime;
      if (loop && (t < loop.start || t >= loop.end)) {
        const target = direction === 1 ? loop.start : Math.max(loop.start, loop.end - 1 / (fpsRef.current || 24));
        active.currentTime = target;
        setCurrentTime(target);
        const standby = getStandbyVid();
        if (standby) {
          standby.currentTime = loop.start;
          standby.pause();
        }
      }
      if (direction === 1) {
        setReverse(null);
        active.play().catch(() => {});
      } else {
        active.pause();
        setReverse("shuttle");
      }
      setIsPlaying(true);
    },
    [getActiveVid, getStandbyVid, setReverse]
  );

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) pause();
    else play(1);
  }, [pause, play]);

  /** NLE shuttle: J = reverse (repeat to speed up), K = stop, L = forward (repeat to speed up). */
  const shuttle = useCallback(
    (dir: -1 | 0 | 1) => {
      if (dir === 0) {
        pause();
        setPlayRate(1);
        return;
      }
      const currentDir: 1 | -1 = reverseRef.current ? -1 : 1;
      if (isPlayingRef.current && currentDir === dir) {
        const idx = SHUTTLE_RATES.indexOf(playRateRef.current);
        setPlayRate(SHUTTLE_RATES[Math.min(SHUTTLE_RATES.length - 1, idx + 1)] ?? 1);
        return;
      }
      if (playRateRef.current > 1) setPlayRate(1);
      play(dir);
    },
    [pause, play, setPlayRate]
  );

  // ── <video> event handlers ──
  const handleTimeUpdate = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      if (e.currentTarget === getActiveVid() && !reverseRef.current) setCurrentTime(e.currentTarget.currentTime);
    },
    [getActiveVid]
  );

  const handleLoadedMetadata = useCallback(() => {
    const vid = video1Ref.current;
    if (!vid) return;
    setDuration(vid.duration || 0);
    setVideoDimensions({ width: vid.videoWidth || 1920, height: vid.videoHeight || 1080 });
    setVideoError(null);
    if (initialTime > 0 && initialTime < vid.duration) {
      vid.currentTime = initialTime;
      setCurrentTime(initialTime);
      if (video2Ref.current) video2Ref.current.currentTime = initialTime;
    }
  }, [initialTime]);

  const handleEnded = useCallback(() => {
    const loop = normalizedLoop(loopRegionRef.current);
    if (!loop) {
      setIsPlaying(false);
      return;
    }
    const standby = getStandbyVid();
    const active = getActiveVid();
    if (standby && active && isPlayingRef.current) {
      standby.currentTime = loop.start;
      standby.playbackRate = playRateRef.current;
      standby.muted = isMutedRef.current;
      standby.play().catch(() => {});
      const nextSlot = activeSlotRef.current === 1 ? 2 : 1;
      activeSlotRef.current = nextSlot;
      setActiveSlot(nextSlot);
      setCurrentTime(loop.start);
      active.pause();
      active.currentTime = loop.start;
    } else {
      seekToTime(loop.start);
      if (active && isPlayingRef.current) active.play().catch(() => {});
    }
  }, [getActiveVid, getStandbyVid, seekToTime]);

  const handleError = useCallback(() => setVideoError("Failed to load or decode video format."), []);

  return {
    video1Ref,
    video2Ref,
    activeSlot,
    getActiveVid,
    getStandbyVid,
    currentTime,
    duration,
    isPlaying,
    playDirection,
    videoDimensions,
    videoError,
    seekToTime,
    stepFrame,
    play,
    pause,
    togglePlay,
    shuttle,
    videoHandlers: {
      onTimeUpdate: handleTimeUpdate,
      onLoadedMetadata: handleLoadedMetadata,
      onEnded: handleEnded,
      onError: handleError,
    },
  };
}

export type DualVideoPlayback = ReturnType<typeof useDualVideoPlayback>;
