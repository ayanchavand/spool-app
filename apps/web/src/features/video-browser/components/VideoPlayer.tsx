import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import {
  Play,
  Pause,
  Repeat,
  Camera,
  Keyboard,
  PictureInPicture2,
  StepBack,
  StepForward,
  ChevronsLeft,
  ChevronsRight,
  Rewind,
  FastForward,
  MoreHorizontal,
  Loader2,
  ImagePlay,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AnimatedPlayPause,
  AnimatedVolume,
  AnimatedMaximize,
} from '../../../components/ui/animated-icons';
import { captureFrame, createGif, ApiError } from '../../../lib/api';
import { queryKeys } from '../../../lib/queries';
import { GIF_MAX_SECONDS, GIF_MIN_SECONDS, readGifSeconds, writeGifSeconds } from '../../../lib/gifSettings';
import { KeyboardHelp } from './KeyboardHelp';
import { useToast } from '../../../components/ui/ToastProvider';

const TIME_DISPLAY_STORAGE_KEY = 'rv.player.timeDisplay';

const SPEED_OPTIONS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4];

type TimeDisplayMode = 'timecode' | 'frames';

function readTimeDisplayMode(): TimeDisplayMode {
  try {
    return localStorage.getItem(TIME_DISPLAY_STORAGE_KEY) === 'frames' ? 'frames' : 'timecode';
  } catch {
    return 'timecode';
  }
}

/** Borderless 36px icon button used across the control row (large enough for a pen). */
function ControlButton({
  label,
  onClick,
  active,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
        active
          ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]'
      }`}
    >
      {children}
    </button>
  );
}

/** Row inside the ⋯ menu: icon + label on the left, shortcut hint on the right. */
function MenuItem({
  icon,
  label,
  shortcut,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--surface-3)] focus-visible:outline-none focus-visible:bg-[var(--surface-3)] cursor-pointer"
    >
      <span className="text-[var(--text-secondary)]">{icon}</span>
      <span className="flex-1">{label}</span>
      {shortcut && (
        <kbd className="font-mono text-[11px] text-[var(--text-tertiary)]">{shortcut}</kbd>
      )}
    </button>
  );
}

interface VideoPlayerProps {
  rootPath: string;
  selectedMediaPath: string;
  posterUrl: string;
  mediaUrl: string;
  videoWidth?: number;
  videoHeight?: number;
  framerate?: string;
  onTimeUpdate?: (currentTime: number) => void;
  onDurationChange?: (duration: number) => void;
  onBufferedUpdate?: (ranges: Array<{ start: number; end: number }>) => void;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  children?: React.ReactNode;
}

export function VideoPlayer({
  rootPath,
  selectedMediaPath,
  posterUrl,
  mediaUrl,
  videoWidth,
  videoHeight,
  framerate,
  onTimeUpdate,
  onDurationChange,
  onBufferedUpdate,
  videoRef: externalVideoRef,
  children,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const internalVideoRef = useRef<HTMLVideoElement>(null);
  const videoRef = externalVideoRef || internalVideoRef;

  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [isPaused, setIsPaused] = useState(true);
  const [playRate, setPlayRate] = useState(1);
  const [isLooping, setIsLooping] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  const [isCapturing, setIsCapturing] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [isCreatingGif, setIsCreatingGif] = useState(false);
  const [gifSeconds, setGifSeconds] = useState<number>(readGifSeconds);
  const [gifSecondsDraft, setGifSecondsDraft] = useState<string>(() => String(readGifSeconds()));
  const [showKeyboardHelp, setShowKeyboardHelp] = useState(false);

  // One time readout that toggles between timecode and frame count (remembered).
  const [timeDisplay, setTimeDisplay] = useState<TimeDisplayMode>(readTimeDisplayMode);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  // Brief on-video message for state changes (speed, frame step, loop) instead of
  // permanent overlay badges.
  const [osd, setOsd] = useState<{ text: string; key: number } | null>(null);
  const osdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashOsd = useCallback((text: string) => {
    if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
    setOsd((prev) => ({ text, key: (prev?.key ?? 0) + 1 }));
    osdTimerRef.current = setTimeout(() => setOsd(null), 900);
  }, []);

  const [isPiPActive, setIsPiPActive] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [bufferedRanges, setBufferedRanges] = useState<Array<{ start: number; end: number }>>([]);
  const [centerBadge, setCenterBadge] = useState<'play' | 'pause' | null>(null);
  const [badgeKey, setBadgeKey] = useState(0);
  const badgeTimerRef = useRef<NodeJS.Timeout | null>(null);

  const scrubberTrackRef = useRef<HTMLDivElement>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const isScrubbingRef = useRef(false);
  const rafSeekIdRef = useRef<number | null>(null);
  const [scrubHoverTime, setScrubHoverTime] = useState<number | null>(null);
  const [scrubHoverPos, setScrubHoverPos] = useState<number | null>(null);
  const wasPlayingBeforeScrubRef = useRef(false);

  const [intrinsicWidth, setIntrinsicWidth] = useState<number | undefined>(videoWidth);
  const [intrinsicHeight, setIntrinsicHeight] = useState<number | undefined>(videoHeight);

  useEffect(() => {
    setIntrinsicWidth(videoWidth);
    setIntrinsicHeight(videoHeight);
  }, [videoWidth, videoHeight, selectedMediaPath]);

  const dynamicAspectRatio = useMemo(() => {
    const w = intrinsicWidth || videoWidth;
    const h = intrinsicHeight || videoHeight;
    if (w && h && w > 0 && h > 0) {
      return `${w} / ${h}`;
    }
    return '16 / 9';
  }, [intrinsicWidth, intrinsicHeight, videoWidth, videoHeight]);

  // Parse numeric FPS for frame & SMPTE timecode calculations
  const parsedFps = useMemo(() => {
    if (!framerate) return 24;
    const num = parseFloat(framerate);
    return isNaN(num) || num <= 0 ? 24 : num;
  }, [framerate]);

  // Total & Current Frame Numbers
  // Small epsilon: video timestamps like 0.0333… * 30 land just under the integer.
  const timeToFrame = useCallback(
    (sec: number) => Math.floor(Math.max(0, sec) * parsedFps + 1e-3),
    [parsedFps]
  );

  const currentFrameNumber = useMemo(() => timeToFrame(currentTime), [currentTime, timeToFrame]);

  const effectiveDuration = duration > 0 ? duration : (videoRef.current?.duration || 0);

  const totalFramesCount = useMemo(() => {
    return Math.floor((effectiveDuration || 0) * parsedFps);
  }, [effectiveDuration, parsedFps]);

  // Clock time (MM:SS, or H:MM:SS for videos an hour or longer), computed from
  // real seconds. Frame-level position lives in the frame-count mode; a trailing
  // frames field here read as HH:MM:SS and drifted on fractional frame rates.
  const formatCompactTimecode = useCallback(
    (sec: number) => {
      const total = Math.floor(Math.max(0, Number.isFinite(sec) ? sec : 0) + 1e-3);
      const hrs = Math.floor(total / 3600);
      const mins = Math.floor((total % 3600) / 60);
      const secs = total % 60;
      const pad = (n: number) => n.toString().padStart(2, '0');
      const base = `${pad(mins)}:${pad(secs)}`;
      return effectiveDuration >= 3600 || hrs > 0 ? `${hrs}:${base}` : base;
    },
    [effectiveDuration]
  );

  function toggleTimeDisplay() {
    setTimeDisplay((prev) => {
      const next: TimeDisplayMode = prev === 'timecode' ? 'frames' : 'timecode';
      try {
        localStorage.setItem(TIME_DISPLAY_STORAGE_KEY, next);
      } catch {}
      return next;
    });
  }

  // Close the ⋯ menu on outside click or Escape
  useEffect(() => {
    if (!showMoreMenu) return;
    const handleClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMoreMenu(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showMoreMenu]);

  useEffect(() => {
    return () => {
      if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
    };
  }, []);

  // Playback rate, volume, looping setup
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playRate;
      videoRef.current.loop = isLooping;
      videoRef.current.volume = volume;
      videoRef.current.muted = isMuted;
    }
  }, [mediaUrl, playRate, isLooping, volume, isMuted]);

  // Event listeners for PiP and Fullscreen tracking
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;

    function handleEnterPiP() {
      setIsPiPActive(true);
    }
    function handleLeavePiP() {
      setIsPiPActive(false);
    }
    function handleFullscreenChange() {
      setIsFullscreen(!!document.fullscreenElement);
    }

    vid.addEventListener('enterpictureinpicture', handleEnterPiP);
    vid.addEventListener('leavepictureinpicture', handleLeavePiP);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      vid.removeEventListener('enterpictureinpicture', handleEnterPiP);
      vid.removeEventListener('leavepictureinpicture', handleLeavePiP);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [videoRef]);

  useEffect(() => {
    return () => {
      if (rafSeekIdRef.current !== null) {
        cancelAnimationFrame(rafSeekIdRef.current);
        rafSeekIdRef.current = null;
      }
    };
  }, []);

  const pendingSeekTimeRef = useRef<number | null>(null);

  const queueVideoSeek = useCallback((time: number) => {
    pendingSeekTimeRef.current = time;
    if (rafSeekIdRef.current !== null) return;
    rafSeekIdRef.current = requestAnimationFrame(() => {
      rafSeekIdRef.current = null;
      const vid = videoRef.current;
      if (!vid || pendingSeekTimeRef.current === null) return;
      const t = pendingSeekTimeRef.current;
      try {
        vid.currentTime = t;
      } catch {}
    });
  }, [videoRef]);

  function seekToTime(targetTime: number) {
    const vid = videoRef.current;
    if (!vid) return;
    const maxDuration = vid.duration || duration || 0;
    const newTime = Math.max(0, Math.min(maxDuration, targetTime));

    try {
      vid.currentTime = newTime;
    } catch {}
    setCurrentTime(newTime);
    onTimeUpdate?.(newTime);
  }

  function updateBuffered(vid: HTMLVideoElement) {
    if (!vid.buffered) return;
    const ranges: Array<{ start: number; end: number }> = [];
    for (let i = 0; i < vid.buffered.length; i++) {
      ranges.push({
        start: vid.buffered.start(i),
        end: vid.buffered.end(i),
      });
    }
    setBufferedRanges(ranges);
    onBufferedUpdate?.(ranges);
  }

  function triggerCenterBadge(type: 'play' | 'pause') {
    if (badgeTimerRef.current) clearTimeout(badgeTimerRef.current);
    setCenterBadge(type);
    setBadgeKey((k) => k + 1);
    badgeTimerRef.current = setTimeout(() => {
      setCenterBadge(null);
    }, 500);
  }

  function togglePlayPause() {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play().catch(() => {});
      setIsPaused(false);
      triggerCenterBadge('play');
    } else {
      videoRef.current.pause();
      setIsPaused(true);
      triggerCenterBadge('pause');
    }
  }


  const handleScrubberPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !scrubberTrackRef.current) return;
    const effDur = duration > 0 ? duration : (videoRef.current?.duration || 0);
    if (effDur <= 0) return;

    e.preventDefault();
    isScrubbingRef.current = true;
    setIsScrubbing(true);

    if (videoRef.current && !videoRef.current.paused) {
      wasPlayingBeforeScrubRef.current = true;
      videoRef.current.pause();
      setIsPaused(true);
    } else {
      wasPlayingBeforeScrubRef.current = false;
    }

    const rect = scrubberTrackRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const pct = rect.width > 0 ? x / rect.width : 0;
    const target = pct * effDur;

    setCurrentTime(target);
    setScrubHoverTime(target);
    setScrubHoverPos(x);
    onTimeUpdate?.(target);
    if (videoRef.current) {
      try {
        videoRef.current.currentTime = target;
      } catch {}
    }

    const onGlobalPointerMove = (moveEvt: PointerEvent) => {
      if (!isScrubbingRef.current || !scrubberTrackRef.current) return;
      const trackRect = scrubberTrackRef.current.getBoundingClientRect();
      if (trackRect.width <= 0) return;
      const currentX = Math.max(0, Math.min(trackRect.width, moveEvt.clientX - trackRect.left));
      const currentPct = currentX / trackRect.width;
      const currentTarget = currentPct * effDur;

      setCurrentTime(currentTarget);
      setScrubHoverTime(currentTarget);
      setScrubHoverPos(currentX);
      onTimeUpdate?.(currentTarget);
      queueVideoSeek(currentTarget);
    };

    const onGlobalPointerUp = (upEvt: PointerEvent) => {
      window.removeEventListener('pointermove', onGlobalPointerMove);
      window.removeEventListener('pointerup', onGlobalPointerUp);
      window.removeEventListener('pointercancel', onGlobalPointerUp);

      if (rafSeekIdRef.current !== null) {
        cancelAnimationFrame(rafSeekIdRef.current);
        rafSeekIdRef.current = null;
      }

      if (scrubberTrackRef.current) {
        const trackRect = scrubberTrackRef.current.getBoundingClientRect();
        if (trackRect.width > 0) {
          const finalX = Math.max(0, Math.min(trackRect.width, upEvt.clientX - trackRect.left));
          const finalTarget = (finalX / trackRect.width) * effDur;
          setCurrentTime(finalTarget);
          if (videoRef.current) {
            try {
              videoRef.current.currentTime = finalTarget;
            } catch {}
          }
        }
      }

      isScrubbingRef.current = false;
      setIsScrubbing(false);

      if (wasPlayingBeforeScrubRef.current && videoRef.current) {
        videoRef.current.play().catch(() => {});
        setIsPaused(false);
      }
    };

    window.addEventListener('pointermove', onGlobalPointerMove);
    window.addEventListener('pointerup', onGlobalPointerUp);
    window.addEventListener('pointercancel', onGlobalPointerUp);
  };

  const handleScrubberPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isScrubbingRef.current || !scrubberTrackRef.current) return;
    const effDur = duration > 0 ? duration : (videoRef.current?.duration || 0);
    if (effDur <= 0) return;
    const rect = scrubberTrackRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const pct = rect.width > 0 ? x / rect.width : 0;
    const targetTime = pct * effDur;

    setScrubHoverTime(targetTime);
    setScrubHoverPos(x);
  };

  const handleScrubberPointerLeave = () => {
    if (!isScrubbingRef.current) {
      setScrubHoverTime(null);
      setScrubHoverPos(null);
    }
  };

  // Navigation & Frame Stepping
  function skipForward(seconds = 10) {
    if (videoRef.current) {
      seekToTime(videoRef.current.currentTime + seconds);
    }
  }

  function skipBackward(seconds = 10) {
    if (videoRef.current) {
      seekToTime(videoRef.current.currentTime - seconds);
    }
  }

  function stepFrames(frames: number) {
    const vid = videoRef.current;
    if (!vid) return;
    const target = vid.currentTime + (1 / parsedFps) * frames;
    seekToTime(target);
    const maxDuration = vid.duration || duration || 0;
    const clamped = Math.max(0, Math.min(maxDuration, target));
    flashOsd(`Frame ${timeToFrame(clamped).toLocaleString()}`);
  }

  function stepFrameForward(frames = 1) {
    stepFrames(frames);
  }

  function stepFrameBackward(frames = 1) {
    stepFrames(-frames);
  }

  function changePlayRate(rate: number) {
    setPlayRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
    flashOsd(`${rate}x`);
  }

  function toggleLoop() {
    const next = !isLooping;
    setIsLooping(next);
    flashOsd(next ? 'Loop on' : 'Loop off');
  }

  // ─── NLE Shuttle Control (J/K/L) ──────────────────────────────────────────
  // Standard non-linear editor shuttle control:
  // - Forward (L): Cycles playback speed (1x -> 2x -> 4x -> 1x). Unpauses if stopped.
  // - Reverse (J): Decreases playback speed into slow-motion (1x -> 0.5x -> 0.25x -> 0.1x).
  // - Pause (K): Stops playback and resets rate to standard 1x.

  function handleShuttleForward() {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play().catch(() => {});
      changePlayRate(1);
    } else if (playRate < 1) {
      changePlayRate(1);
    } else if (playRate === 1) {
      changePlayRate(2);
    } else if (playRate === 2) {
      changePlayRate(4);
    } else {
      changePlayRate(1);
    }
  }

  function handleShuttleReverse() {
    if (!videoRef.current) return;
    if (playRate > 1) {
      changePlayRate(1);
    } else if (playRate === 1) {
      changePlayRate(0.5);
    } else if (playRate === 0.5) {
      changePlayRate(0.25);
    } else {
      changePlayRate(0.1);
    }
  }

  function handleShuttlePause() {
    if (videoRef.current) {
      videoRef.current.pause();
      changePlayRate(1);
    }
  }

  // Picture in Picture Toggle
  async function handleTogglePiP() {
    if (!videoRef.current) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        showToast({ type: 'info', title: 'PiP Exited', message: 'Picture-in-Picture window closed.' });
      } else {
        await videoRef.current.requestPictureInPicture();
        showToast({ type: 'info', title: 'PiP Activated', message: 'Video detached into floating picture-in-picture.' });
      }
    } catch (err) {
      showToast({ type: 'error', title: 'PiP Unavailable', message: 'Browser does not support Picture-in-Picture.' });
    }
  }

  // Fullscreen Toggle
  async function handleToggleFullscreen() {
    const target = containerRef.current || videoRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await target.requestFullscreen();
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Fullscreen Failed', message: 'Could not toggle fullscreen mode.' });
    }
  }

  // Volume Toggle & Change
  function handleToggleMute() {
    const next = !isMuted;
    setIsMuted(next);
    if (videoRef.current) {
      videoRef.current.muted = next;
    }
  }

  function handleVolumeChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (val > 0 && isMuted) {
      setIsMuted(false);
    }
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
    }
  }

  // Frame Capture Snapshot with Camera Shutter Flash Effect
  async function handleCaptureFrame() {
    if (!videoRef.current) return;
    setIsCapturing(true);
    setShutterFlash(true);
    setTimeout(() => setShutterFlash(false), 150);

    try {
      const response = await captureFrame({
        rootPath,
        mediaPath: selectedMediaPath,
        timestamp: videoRef.current.currentTime,
      });
      const filename = response.savedPath.split('/').pop() || 'captured_frame.png';
      showToast({
        type: 'success',
        title: 'Frame Captured',
        message: `Saved snapshot as "${filename}".`,
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to capture frame.';
      showToast({
        type: 'error',
        title: 'Capture Failed',
        message: msg,
      });
    } finally {
      setIsCapturing(false);
    }
  }

  function commitGifSeconds(raw: string) {
    const next = writeGifSeconds(parseFloat(raw));
    setGifSeconds(next);
    setGifSecondsDraft(String(next));
  }

  // One-click GIF: export `gifSeconds` from the current playhead into the media library.
  async function handleCreateGif() {
    const video = videoRef.current;
    if (!video || isCreatingGif) return;
    const start = video.currentTime;
    setIsCreatingGif(true);
    try {
      const response = await createGif({
        rootPath,
        mediaPath: selectedMediaPath,
        start,
        duration: gifSeconds,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.media(rootPath) });
      const filename = response.savedPath.split('/').pop() || 'clip.gif';
      showToast({
        type: 'success',
        title: 'GIF Created',
        message: `Saved ${gifSeconds}s GIF as "${filename}".`,
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to create GIF.';
      showToast({ type: 'error', title: 'GIF Failed', message: msg });
    } finally {
      setIsCreatingGif(false);
    }
  }

  // The shortcut listener below is not re-bound on every render; read the latest handler.
  const createGifRef = useRef(handleCreateGif);
  createGifRef.current = handleCreateGif;

  // Global Keyboard listener for Pro Shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // A nested editor (Clip Studio) already handled this key.
      if (e.defaultPrevented) return;
      const activeEl = document.activeElement;
      const isTyping = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
      if (isTyping) return;

      const hasModifier = e.ctrlKey || e.metaKey || e.altKey;
      if (hasModifier) return;

      const keyLower = e.key.toLowerCase();

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (videoRef.current) {
          if (videoRef.current.paused) {
            videoRef.current.play().catch(() => {});
          } else {
            videoRef.current.pause();
          }
        }
      } else if (keyLower === 'j') {
        e.preventDefault();
        handleShuttleReverse();
      } else if (keyLower === 'k') {
        e.preventDefault();
        handleShuttlePause();
      } else if (keyLower === 'l') {
        e.preventDefault();
        handleShuttleForward();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        skipBackward(10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        skipForward(10);
      } else if (e.key === ',') {
        e.preventDefault();
        if (e.shiftKey) {
          stepFrameBackward(5);
        } else {
          stepFrameBackward(1);
        }
      } else if (e.key === '.') {
        e.preventDefault();
        if (e.shiftKey) {
          stepFrameForward(5);
        } else {
          stepFrameForward(1);
        }
      } else if (keyLower === 'c') {
        e.preventDefault();
        if (videoRef.current && videoRef.current.paused) {
          handleCaptureFrame();
        }
      } else if (keyLower === 'g') {
        e.preventDefault();
        void createGifRef.current();
      } else if (keyLower === 'p') {
        e.preventDefault();
        handleTogglePiP();
      } else if (keyLower === 'f') {
        e.preventDefault();
        handleToggleFullscreen();
      } else if (keyLower === 'm') {
        e.preventDefault();
        handleToggleMute();
      } else if (e.key === '?') {
        e.preventDefault();
        setShowKeyboardHelp((prev) => !prev);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [playRate, isMuted, parsedFps, duration, flashOsd]);

  const progressPct =
    effectiveDuration > 0 ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100)) : 0;

  function runMenuAction(action: () => void) {
    setShowMoreMenu(false);
    action();
  }

  return (
    <div ref={containerRef} className="flex flex-col w-full">
      {/* One player block: video, scrubber and controls joined together */}
      {/* No overflow-hidden here so the ⋯ menu can extend past the block; the video rounds its own corners. */}
      <div className="@container flex flex-col w-full rounded-2xl border border-[var(--border-default)] bg-[var(--surface-2)] shadow-xl">
      {/* Video Viewport */}
      <div
        className="rv-on-dark relative w-full overflow-hidden rounded-t-[15px] bg-black group mx-auto flex items-center justify-center"
        style={{
          aspectRatio: dynamicAspectRatio,
          maxHeight: 'calc(100vh - 12rem)',
        }}
      >
        {/* Shutter Flash Animation Effect */}
        <div
          className={`pointer-events-none absolute inset-0 z-50 bg-white transition-opacity duration-150 ${
            shutterFlash ? 'opacity-90' : 'opacity-0'
          }`}
        />

        {/* Momentary on-screen message (speed / frame step / loop) */}
        {osd && (
          <div
            key={osd.key}
            role="status"
            className="rv-on-dark pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 rounded-lg bg-black/70 px-2.5 py-1 font-mono text-xs text-white backdrop-blur-md animate-[rv-fade-in_0.12s_ease-out]"
          >
            {osd.text}
          </div>
        )}

        {/* HTML5 Video Element & Stylus Tap Viewport */}
        <div
          className="rv-on-dark relative z-10 h-full w-full bg-black flex items-center justify-center cursor-pointer select-none touch-manipulation"
          onClick={togglePlayPause}
        >
          <video
            ref={videoRef}
            className="rv-on-dark w-full h-full object-contain bg-black pointer-events-none"
            style={{
              aspectRatio: dynamicAspectRatio,
            }}
            src={mediaUrl}
            poster={posterUrl}
            preload="auto"
            playsInline
            crossOrigin="anonymous"
            onPlay={(e) => {
              setIsPaused(false);
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              onTimeUpdate?.(t);
            }}
            onPause={(e) => {
              setIsPaused(true);
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              onTimeUpdate?.(t);
            }}
            onSeeking={(e) => {
              if (isScrubbingRef.current) return;
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              onTimeUpdate?.(t);
            }}
            onSeeked={(e) => {
              setIsPaused(e.currentTarget.paused);
              if (!isScrubbingRef.current) {
                const t = e.currentTarget.currentTime;
                setCurrentTime(t);
                onTimeUpdate?.(t);
              }
              updateBuffered(e.currentTarget);
            }}
            onTimeUpdate={(e) => {
              if (isScrubbingRef.current) return;
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              onTimeUpdate?.(t);
              updateBuffered(e.currentTarget);
            }}
            onProgress={(e) => {
              updateBuffered(e.currentTarget);
            }}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              setDuration(d);
              onDurationChange?.(d);
              updateBuffered(e.currentTarget);
              const w = e.currentTarget.videoWidth;
              const h = e.currentTarget.videoHeight;
              if (w && h) {
                setIntrinsicWidth(w);
                setIntrinsicHeight(h);
              }
            }}
          >
            Your browser does not support the video element.
          </video>

          {/* Central momentary animated feedback badge on tap / toggle */}
          {centerBadge && (
            <div
              key={badgeKey}
              className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center"
            >
              <div className="rv-on-dark flex h-16 w-16 items-center justify-center rounded-full bg-black/60 border border-white/20 backdrop-blur-md shadow-2xl animate-center-tap">
                {centerBadge === 'play' ? (
                  <Play className="h-8 w-8 text-white fill-white ml-1" />
                ) : (
                  <Pause className="h-8 w-8 text-white fill-white" />
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Scrubber (attached directly under the video) ── */}
      <div className="flex flex-col w-full px-3 pt-1.5 select-none touch-none">
        {/* Scrubber Hit Target & Track (32px touch target) */}
        <div
          ref={scrubberTrackRef}
          onPointerDown={handleScrubberPointerDown}
          onPointerMove={handleScrubberPointerMove}
          onPointerLeave={handleScrubberPointerLeave}
          className="group/scrub relative h-8 w-full flex items-center cursor-pointer touch-none"
          role="slider"
          aria-label="Stylus video timeline scrubber"
          aria-valuemin={0}
          aria-valuemax={effectiveDuration || 100}
          aria-valuenow={currentTime}
          aria-valuetext={`${formatCompactTimecode(currentTime)}, frame ${currentFrameNumber}`}
        >
          {/* Base Background Track */}
          <div className="relative h-2 w-full rounded-full bg-[var(--surface-4)] group-hover/scrub:h-2.5 transition-all duration-150 overflow-hidden">
            {/* Buffered Ranges Visualizer */}
            {effectiveDuration > 0 &&
              bufferedRanges.map((range, idx) => {
                const leftPct = (range.start / effectiveDuration) * 100;
                const widthPct = Math.max(0, ((range.end - range.start) / effectiveDuration) * 100);
                return (
                  <div
                    key={idx}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className="absolute top-0 bottom-0 bg-white/20 rounded-full"
                  />
                );
              })}

            {/* Elapsed Playback Progress Bar */}
            <div
              style={{ width: `${effectiveDuration > 0 ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100)) : 0}%` }}
              className={`absolute top-0 bottom-0 left-0 bg-[var(--accent)] rounded-full ${
                isScrubbing ? 'transition-none' : 'transition-[width] duration-75'
              }`}
            />
          </div>

          {/* Hover Stylus Needle Indicator */}
          {scrubHoverPos !== null && scrubHoverTime !== null && (
            <div
              style={{ left: `${scrubHoverPos}px` }}
              className="absolute top-0 bottom-0 w-0.5 bg-white/80 pointer-events-none z-20 -translate-x-1/2 shadow-xs"
            />
          )}

          {/* Draggable Stylus Thumb Handle */}
          <div
            style={{ left: `${effectiveDuration > 0 ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100)) : 0}%` }}
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-30 pointer-events-none ${
              isScrubbing ? 'scale-125 transition-none' : 'transition-transform duration-100 group-hover/scrub:scale-110'
            }`}
          >
            <div className="h-4 w-4 rounded-full bg-white border-2 border-[var(--accent)] shadow-[0_0_8px_var(--accent-glow)] flex items-center justify-center">
              <div className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            </div>
          </div>

          {/* Floating Tooltip Following Stylus Pen */}
          {scrubHoverTime !== null && scrubHoverPos !== null && (
            <div
              style={{
                left: `${scrubHoverPos}px`,
              }}
              className="rv-on-dark absolute -top-9 -translate-x-1/2 z-40 pointer-events-none flex items-center gap-1.5 rounded-lg bg-black/90 px-2.5 py-1 border border-white/20 text-[10px] font-mono text-white shadow-2xl backdrop-blur-md whitespace-nowrap"
            >
              <span className="text-white font-bold">{formatCompactTimecode(scrubHoverTime)}</span>
              <span className="text-white/30">·</span>
              <span className="text-white/70">Frame {timeToFrame(scrubHoverTime).toLocaleString()}</span>
            </div>
          )}
        </div>

      </div>

      {/* ── Single control row ── */}
      <div className="flex items-center gap-1 px-2 pb-2 pt-0.5 text-xs">
        {/* Play / Pause: the only filled button */}
        <button
          type="button"
          onClick={togglePlayPause}
          title={isPaused ? 'Play (Space)' : 'Pause (Space)'}
          aria-label={isPaused ? 'Play' : 'Pause'}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:brightness-110 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-2)]"
        >
          <AnimatedPlayPause size={16} isPlaying={!isPaused} />
        </button>

        <ControlButton label="Previous frame (,)" onClick={() => stepFrameBackward(1)}>
          <StepBack className="h-4 w-4" />
        </ControlButton>
        <ControlButton label="Next frame (.)" onClick={() => stepFrameForward(1)}>
          <StepForward className="h-4 w-4" />
        </ControlButton>

        {/* One time readout: click to switch between timecode and frame count */}
        <button
          type="button"
          onClick={toggleTimeDisplay}
          title={timeDisplay === 'timecode' ? 'Show frame count' : 'Show timecode'}
          aria-label={
            timeDisplay === 'timecode'
              ? `Timecode ${formatCompactTimecode(currentTime)}. Click to show frame count`
              : `Frame ${currentFrameNumber} of ${totalFramesCount}. Click to show timecode`
          }
          className="ml-1 flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 font-mono text-xs tabular-nums hover:bg-[var(--surface-3)] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          {timeDisplay === 'timecode' ? (
            <>
              <span className="font-semibold text-[var(--text-primary)]">{formatCompactTimecode(currentTime)}</span>
              <span className="hidden @md:inline text-[var(--text-tertiary)]">/ {formatCompactTimecode(effectiveDuration)}</span>
            </>
          ) : (
            <>
              <span className="font-semibold text-[var(--text-primary)]">F {currentFrameNumber.toLocaleString()}</span>
              <span className="hidden @md:inline text-[var(--text-tertiary)]">/ {totalFramesCount.toLocaleString()}</span>
            </>
          )}
        </button>

        <div className="flex-1 min-w-0" />

        {/* Speed */}
        <select
          value={playRate}
          onChange={(e) => changePlayRate(parseFloat(e.target.value))}
          aria-label="Playback speed"
          title="Playback speed (J / L)"
          className="h-9 shrink-0 rounded-lg bg-transparent px-2 font-mono text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          {SPEED_OPTIONS.map((rate) => (
            <option key={rate} value={rate} className="bg-[var(--surface-2)] text-[var(--text-primary)]">
              {rate}x
            </option>
          ))}
        </select>

        <ControlButton label={isLooping ? 'Loop on' : 'Loop off'} onClick={toggleLoop} active={isLooping}>
          <Repeat className="h-4 w-4" />
        </ControlButton>

        <ControlButton
          label={isPaused ? 'Capture frame to library (C)' : 'Pause to capture a frame (C)'}
          onClick={handleCaptureFrame}
          disabled={isCapturing || !isPaused}
        >
          {isCapturing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
        </ControlButton>

        {/* One-click GIF from the playhead, with an editable length (seconds, remembered) */}
        <div className="flex shrink-0 items-center rounded-lg hover:bg-[var(--surface-3)]">
          <ControlButton
            label={isCreatingGif ? 'Creating GIF…' : `Create ${gifSeconds}s GIF from current time (G)`}
            onClick={handleCreateGif}
            disabled={isCreatingGif}
          >
            {isCreatingGif ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlay className="h-4 w-4" />}
          </ControlButton>
          <label className="flex items-center pr-2 font-mono text-xs text-[var(--text-secondary)]" title="GIF length in seconds">
            <input
              type="number"
              inputMode="decimal"
              min={GIF_MIN_SECONDS}
              max={GIF_MAX_SECONDS}
              step={0.5}
              value={gifSecondsDraft}
              onChange={(e) => setGifSecondsDraft(e.target.value)}
              onBlur={(e) => commitGifSeconds(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              aria-label="GIF length in seconds"
              className="w-8 bg-transparent text-right tabular-nums [appearance:textfield] focus:outline-none focus-visible:text-[var(--text-primary)] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            s
          </label>
        </div>

        {/* Mute, with the volume slider revealed on hover / focus */}
        <div className="group/vol flex shrink-0 items-center">
          <ControlButton label={isMuted ? 'Unmute (M)' : 'Mute (M)'} onClick={handleToggleMute}>
            <AnimatedVolume size={16} isMuted={isMuted || volume === 0} />
          </ControlButton>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={isMuted ? 0 : volume}
            onChange={handleVolumeChange}
            aria-label="Volume"
            title={`Volume: ${Math.round((isMuted ? 0 : volume) * 100)}%`}
            className="h-1 w-0 cursor-pointer opacity-0 transition-all duration-150 group-hover/vol:mr-1 group-hover/vol:w-16 group-hover/vol:opacity-100 focus:mr-1 focus:w-16 focus:opacity-100"
            style={{ accentColor: 'var(--accent)' }}
          />
        </div>

        {/* ⋯ Everything else */}
        <div className="relative shrink-0" ref={moreMenuRef}>
          <ControlButton
            label="More playback options"
            onClick={() => setShowMoreMenu((prev) => !prev)}
            active={showMoreMenu}
          >
            <MoreHorizontal className="h-4 w-4" />
          </ControlButton>

          {showMoreMenu && (
            <div
              role="menu"
              aria-label="More playback options"
              className="absolute bottom-full right-0 z-50 mb-2 flex w-60 flex-col gap-0.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-1.5 shadow-2xl animate-[rv-fade-up_0.12s_ease-out]"
            >
              <MenuItem
                icon={<ChevronsLeft className="h-4 w-4" />}
                label="Back 5 frames"
                shortcut="Shift+,"
                onClick={() => runMenuAction(() => stepFrameBackward(5))}
              />
              <MenuItem
                icon={<ChevronsRight className="h-4 w-4" />}
                label="Forward 5 frames"
                shortcut="Shift+."
                onClick={() => runMenuAction(() => stepFrameForward(5))}
              />
              <MenuItem
                icon={<Rewind className="h-4 w-4" />}
                label="Back 10 seconds"
                shortcut="←"
                onClick={() => runMenuAction(() => skipBackward(10))}
              />
              <MenuItem
                icon={<FastForward className="h-4 w-4" />}
                label="Forward 10 seconds"
                shortcut="→"
                onClick={() => runMenuAction(() => skipForward(10))}
              />
              <div className="my-1 h-px bg-[var(--border-subtle)]" />
              <MenuItem
                icon={<PictureInPicture2 className="h-4 w-4" />}
                label={isPiPActive ? 'Exit picture-in-picture' : 'Picture-in-picture'}
                shortcut="P"
                onClick={() => runMenuAction(handleTogglePiP)}
              />
              <MenuItem
                icon={<AnimatedMaximize size={16} isFullscreen={isFullscreen} />}
                label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                shortcut="F"
                onClick={() => runMenuAction(handleToggleFullscreen)}
              />
              <MenuItem
                icon={<Keyboard className="h-4 w-4" />}
                label="Keyboard shortcuts"
                shortcut="?"
                onClick={() => runMenuAction(() => setShowKeyboardHelp(true))}
              />
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Clip studio slot: lives outside the player block so a closed editor leaves no gap */}
      {children}

      <KeyboardHelp isOpen={showKeyboardHelp} onClose={() => setShowKeyboardHelp(false)} />
    </div>
  );
}
