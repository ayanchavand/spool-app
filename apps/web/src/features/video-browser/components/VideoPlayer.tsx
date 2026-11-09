import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import {
  Play,
  Pause,
  PlayCircle,
  Gauge,
  Repeat,
  Camera,
  Keyboard,
  PictureInPicture2,
  FastForward,
  Rewind,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  AnimatedPlayPause,
  AnimatedVolume,
  AnimatedMaximize,
} from '../../../components/ui/animated-icons';
import { captureFrame, ApiError } from '../../../lib/api';
import { KeyboardHelp } from './KeyboardHelp';
import { useToast } from '../../../components/ui/ToastProvider';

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

  const [isPaused, setIsPaused] = useState(true);
  const [playRate, setPlayRate] = useState(1);
  const [isLooping, setIsLooping] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [resolutionText, setResolutionText] = useState('1080p · 24fps');
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  const [isCapturing, setIsCapturing] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [captureResult, setCaptureResult] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [showKeyboardHelp, setShowKeyboardHelp] = useState(false);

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

  // Format SMPTE Timecode (HH:MM:SS:FF)
  const smpteTimecode = useMemo(() => {
    const totalFrames = Math.floor(currentTime * parsedFps);
    const fpsInt = Math.round(parsedFps);
    const hrs = Math.floor(totalFrames / (3600 * fpsInt));
    const mins = Math.floor((totalFrames % (3600 * fpsInt)) / (60 * fpsInt));
    const secs = Math.floor((totalFrames % (60 * fpsInt)) / fpsInt);
    const frames = totalFrames % fpsInt;

    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
  }, [currentTime, parsedFps]);

  // Total & Current Frame Numbers
  const currentFrameNumber = useMemo(() => {
    return Math.floor(currentTime * parsedFps);
  }, [currentTime, parsedFps]);

  const totalFramesCount = useMemo(() => {
    return Math.floor(duration * parsedFps);
  }, [duration, parsedFps]);

  const effectiveDuration = duration > 0 ? duration : (videoRef.current?.duration || 0);

  // Sync resolution label
  useEffect(() => {
    if (videoWidth && videoHeight) {
      let label = '';
      if (videoWidth === 3840 && videoHeight === 2160) label = '4K';
      else if (videoHeight === 2160) label = '2160p';
      else if (videoHeight === 1440) label = '1440p';
      else if (videoHeight === 1080) label = '1080p';
      else if (videoHeight === 720) label = '720p';
      else if (videoHeight === 480) label = '480p';
      else label = `${videoWidth}x${videoHeight}`;

      if (framerate) {
        label += ` · ${framerate}`;
      }
      setResolutionText(label);
    } else {
      setResolutionText('1080p · 24fps');
    }
  }, [videoWidth, videoHeight, framerate]);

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

  function formatTime(sec: number): string {
    if (isNaN(sec) || sec < 0) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  function formatTimecodeForSeconds(sec: number, fpsVal: number): string {
    const totalFrames = Math.floor(sec * fpsVal);
    const fpsInt = Math.max(1, Math.round(fpsVal));
    const hrs = Math.floor(totalFrames / (3600 * fpsInt));
    const mins = Math.floor((totalFrames % (3600 * fpsInt)) / (60 * fpsInt));
    const secs = Math.floor((totalFrames % (60 * fpsInt)) / fpsInt);
    const frames = totalFrames % fpsInt;
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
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

  function stepFrameForward(frames = 1) {
    if (videoRef.current) {
      const frameDelta = (1 / parsedFps) * frames;
      seekToTime(videoRef.current.currentTime + frameDelta);
    }
  }

  function stepFrameBackward(frames = 1) {
    if (videoRef.current) {
      const frameDelta = (1 / parsedFps) * frames;
      seekToTime(videoRef.current.currentTime - frameDelta);
    }
  }

  function changePlayRate(rate: number) {
    setPlayRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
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

    setCaptureError(null);
    setCaptureResult(null);

    try {
      const response = await captureFrame({
        rootPath,
        mediaPath: selectedMediaPath,
        timestamp: videoRef.current.currentTime,
      });
      setCaptureResult(response.savedPath);
      const filename = response.savedPath.split('/').pop() || 'captured_frame.png';
      showToast({
        type: 'success',
        title: 'Frame Captured',
        message: `Saved snapshot as "${filename}".`,
      });
      setTimeout(() => setCaptureResult(null), 5000);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to capture frame.';
      setCaptureError(msg);
      showToast({
        type: 'error',
        title: 'Capture Failed',
        message: msg,
      });
      setTimeout(() => setCaptureError(null), 5000);
    } finally {
      setIsCapturing(false);
    }
  }

  // Global Keyboard listener for Pro Shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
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
      } else if (keyLower === 'p') {
        e.preventDefault();
        handleTogglePiP();
      } else if (keyLower === 'f') {
        e.preventDefault();
        handleToggleFullscreen();
      } else if (keyLower === 'm') {
        e.preventDefault();
        handleToggleMute();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [playRate, isMuted, parsedFps]);

  const speedOptions = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

  return (
    <div ref={containerRef} className="flex flex-col gap-3 group/player w-full">
      {/* Video Viewport with HUD overlays */}
      <div
        className="relative w-full overflow-hidden rounded-xl bg-black shadow-2xl group mx-auto flex items-center justify-center"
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

        {/* Top Viewfinder HUD Overlays: Status Pill, Timecode, Resolution */}
        <div className="absolute top-3.5 left-3.5 right-3.5 z-20 pointer-events-none flex items-center justify-between gap-2">
          {/* Status Indicator Pill */}
          <div className="flex items-center gap-2 rounded-xl bg-black/75 px-3 py-1.5 backdrop-blur-md border border-white/10 text-[11px] font-mono tracking-wider">
            <span
              className={`h-2 w-2 rounded-full ${
                isPaused ? 'bg-[var(--accent)]' : 'bg-emerald-400 animate-pulse'
              }`}
            />
            <span className="font-bold text-white uppercase">
              {isPaused ? 'PAUSED' : `PLAYING ${playRate !== 1 ? `(${playRate}x)` : ''}`}
            </span>
          </div>

          {/* Timecode & Resolution HUD */}
          <div className="flex items-center gap-2 font-mono text-[11px] tracking-wider text-white/80">
            <div className="hidden sm:flex items-center gap-2 rounded-xl bg-black/75 px-3 py-1.5 backdrop-blur-md border border-white/10 text-[var(--accent)] font-bold">
              <span>TC {smpteTimecode}</span>
              <span className="text-white/30">|</span>
              <span className="text-white/60 font-medium">
                F#{currentFrameNumber.toLocaleString()} / {totalFramesCount.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl bg-black/75 px-3 py-1.5 backdrop-blur-md border border-white/10 text-white/80">
              <span>{resolutionText}</span>
            </div>
          </div>
        </div>



        {/* HTML5 Video Element & Stylus Tap Viewport */}
        <div
          className="relative z-10 h-full w-full bg-black flex items-center justify-center cursor-pointer select-none touch-manipulation"
          onClick={togglePlayPause}
        >
          <video
            ref={videoRef}
            className="w-full h-full object-contain bg-black pointer-events-none"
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
                let label = '';
                if (w === 3840 && h === 2160) label = '4K';
                else if (h === 2160) label = '2160p';
                else if (h === 1440) label = '1440p';
                else if (h === 1080) label = '1080p';
                else if (h === 720) label = '720p';
                else if (h === 480) label = '480p';
                else label = `${w}x${h}`;
                setResolutionText(label);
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
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/60 border border-white/20 backdrop-blur-md shadow-2xl animate-center-tap">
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

      {/* ── Dedicated Stylus Pen Precision Scrubber Deck ────────────────────────── */}
      <div className="flex flex-col gap-1.5 w-full rounded-2xl bg-[var(--surface-2)] border border-[var(--border-default)] p-3 shadow-md select-none touch-none">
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
              className="absolute -top-9 -translate-x-1/2 z-40 pointer-events-none flex items-center gap-1.5 rounded-lg bg-black/90 px-2.5 py-1 border border-white/20 text-[10px] font-mono text-white shadow-2xl backdrop-blur-md whitespace-nowrap"
            >
              <span className="text-[var(--accent)] font-bold">{formatTimecodeForSeconds(scrubHoverTime, parsedFps)}</span>
              <span className="text-white/30">|</span>
              <span className="text-white/70">F#{Math.floor(scrubHoverTime * parsedFps)}</span>
              <span className="text-white/30">|</span>
              <span>{formatTime(scrubHoverTime)}</span>
            </div>
          )}
        </div>

        {/* Timecode & Frame Stats Row Underneath Scrubber */}
        <div className="flex items-center justify-between px-1 text-[11px] font-mono text-[var(--text-secondary)]">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[var(--text-primary)]">{formatTime(currentTime)}</span>
            <span className="text-white/20">/</span>
            <span className="text-[var(--text-tertiary)]">{formatTime(duration)}</span>
            <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-[var(--surface-3)] text-[10px] text-[var(--accent)] font-semibold border border-[var(--border-subtle)]">
              TC {smpteTimecode}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[var(--text-tertiary)] text-[10px]">
              Frame {currentFrameNumber.toLocaleString()} / {totalFramesCount.toLocaleString()}
            </span>
            <span className="hidden sm:inline text-white/20">|</span>
            <span className="hidden sm:inline text-[10px] text-[var(--text-secondary)]">
              -{formatTime(Math.max(0, duration - currentTime))}
            </span>
          </div>
        </div>
      </div>

      {/* Frame Capture Feedback Banner */}
      {(captureResult || captureError) && (
        <div
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-[11px] font-mono uppercase tracking-wider shadow-lg animate-[rv-fade-up_0.2s_ease-out] ${
            captureResult
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${captureResult ? 'bg-emerald-400 animate-ping' : 'bg-rose-400'}`} />
          <span>
            {captureResult ? `Captured frame saved: ${captureResult.split('/').pop()}` : `Error: ${captureError}`}
          </span>
        </div>
      )}

      {/* Expandable Trimmer / Children Slot (Right above playback & frame-stepping controls) */}
      {children}

      {/* Pro Control Toolbar Panel */}
      <div className="flex flex-col gap-3 p-3.5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-2)] shadow-[var(--shadow-lg)] backdrop-blur-xl text-xs">
        {/* Row 1: Play/Pause, Shuttle & Frame Step Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
          {/* Primary Play/Pause & NLE Shuttle Buttons */}
          <div className="flex items-center gap-2">
            {/* Direct Play/Pause Button */}
            <button
              type="button"
              onClick={togglePlayPause}
              title={isPaused ? "Play (Space / K)" : "Pause (Space / K)"}
              aria-label={isPaused ? "Play" : "Pause"}
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2 font-mono text-[11px] font-bold transition cursor-pointer shadow-xs ${
                isPaused
                  ? "bg-[var(--accent)] text-[var(--accent-text)] hover:brightness-110"
                  : "bg-[var(--surface-3)] border border-[var(--border-default)] text-[var(--text-primary)] hover:bg-[var(--surface-4)]"
              }`}
            >
              <AnimatedPlayPause size={15} isPlaying={!isPaused} className={isPaused ? "currentColor" : "text-emerald-400"} />
              <span>{isPaused ? "Play" : "Pause"}</span>
            </button>

            {/* Shuttle Group (J / K / L) */}
            <div className="flex items-center gap-1 bg-[var(--surface-3)] p-1 rounded-xl border border-[var(--border-default)]">
              <button
                type="button"
                onClick={handleShuttleReverse}
                title="Shuttle Reverse / Slow down (J)"
                className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-primary)] hover:bg-[var(--surface-4)] transition cursor-pointer"
              >
                <Rewind className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span className="hidden sm:inline font-bold">J</span>
              </button>
              <button
                type="button"
                onClick={handleShuttlePause}
                title="Pause Playback (K / Space)"
                className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-primary)] hover:bg-[var(--surface-4)] transition cursor-pointer"
              >
                <span className="font-bold">K</span>
              </button>
              <button
                type="button"
                onClick={handleShuttleForward}
                title="Shuttle Forward / Speed up (L)"
                className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-primary)] hover:bg-[var(--surface-4)] transition cursor-pointer"
              >
                <FastForward className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span className="hidden sm:inline font-bold">L</span>
              </button>
            </div>

            {/* Quick 5s Skip Buttons */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => skipBackward(5)}
                title="Skip 5s Back (Left Arrow)"
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-3)] px-2.5 py-2 font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)] transition cursor-pointer"
              >
                -5s
              </button>
              <button
                type="button"
                onClick={() => skipForward(5)}
                title="Skip 5s Forward (Right Arrow)"
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-3)] px-2.5 py-2 font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)] transition cursor-pointer"
              >
                +5s
              </button>
            </div>
          </div>

          {/* Precise Frame Stepping Buttons */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepFrameBackward(5)}
              title="Step 5 Frames Back (Shift + Comma)"
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-3)] px-2.5 py-2 font-mono text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)] transition cursor-pointer"
            >
              -5f
            </button>
            <button
              type="button"
              onClick={() => stepFrameBackward(1)}
              title="Step 1 Frame Back (Comma)"
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-3)] px-3 py-2 font-mono text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)] transition cursor-pointer"
            >
              ◀ 1f
            </button>
            <button
              type="button"
              onClick={() => stepFrameForward(1)}
              title="Step 1 Frame Forward (Period)"
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-3)] px-3 py-2 font-mono text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)] transition cursor-pointer"
            >
              1f ▶
            </button>
            <button
              type="button"
              onClick={() => stepFrameForward(5)}
              title="Step 5 Frames Forward (Shift + Period)"
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-3)] px-2.5 py-2 font-mono text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-4)] transition cursor-pointer"
            >
              +5f
            </button>
          </div>

          {/* Mute & Volume Control */}
          <div className="flex items-center gap-2 bg-[var(--surface-3)] border border-[var(--border-default)] rounded-xl px-3 py-1.5">
            <button
              type="button"
              onClick={handleToggleMute}
              title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
              className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
              aria-label={isMuted ? 'Unmute' : 'Mute'}
            >
              <AnimatedVolume size={15} isMuted={isMuted || volume === 0} className={isMuted || volume === 0 ? "text-rose-400" : "text-[var(--accent)]"} />
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              className="w-16 h-1 rounded-lg appearance-none cursor-pointer"
              style={{ accentColor: 'var(--accent)' }}
              title={`Volume: ${Math.round((isMuted ? 0 : volume) * 100)}%`}
              aria-label="Volume slider"
            />
          </div>
        </div>

        {/* Row 2: Speed Spectrum Presets & Pro Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Playback Speed Spectrum Buttons */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
            <Gauge className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
            <div className="flex items-center gap-1">
              {speedOptions.map((rate) => {
                const isSelected = playRate === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => changePlayRate(rate)}
                    className={`rounded-md px-2 py-1 font-mono text-[10px] transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--accent)] font-bold text-[var(--accent-text)] shadow-xs'
                        : 'border border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {rate}x
                  </button>
                );
              })}
            </div>
          </div>

          {/* Action Tools: Loop, Capture, PiP, Fullscreen, Keyboard Help */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsLooping(!isLooping)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-wider transition cursor-pointer ${
                isLooping
                  ? 'bg-[var(--accent-muted)] border border-[var(--accent-border)] text-[var(--accent)] font-bold'
                  : 'border border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Loop: {isLooping ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={handleCaptureFrame}
              disabled={isCapturing || !isPaused}
              title={!isPaused ? 'Pause video first to capture frame (C)' : 'Capture frame snapshot (C)'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-muted)] px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>{isCapturing ? 'Saving…' : 'Capture (C)'}</span>
            </button>

            <button
              type="button"
              onClick={handleTogglePiP}
              title="Picture-in-Picture (P)"
              aria-label="Picture-in-Picture"
              className={`p-1.5 rounded-lg border transition cursor-pointer ${
                isPiPActive
                  ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-muted)] text-[var(--accent-cyan)]'
                  : 'border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)]'
              }`}
            >
              <PictureInPicture2 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              title="Fullscreen (F)"
              aria-label="Fullscreen"
              className="p-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] transition cursor-pointer"
            >
              <AnimatedMaximize size={14} isFullscreen={isFullscreen} />
            </button>

            <button
              type="button"
              onClick={() => setShowKeyboardHelp(true)}
              title="Keyboard Shortcuts (?)"
              aria-label="Keyboard Shortcuts"
              className="p-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] transition cursor-pointer"
            >
              <Keyboard className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <KeyboardHelp isOpen={showKeyboardHelp} onClose={() => setShowKeyboardHelp(false)} />
    </div>
  );
}
