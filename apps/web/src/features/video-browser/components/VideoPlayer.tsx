import React, { useEffect, useRef, useState } from 'react';
import { PlayCircle, Gauge, Repeat, Camera, Keyboard } from 'lucide-react';
import { captureFrame, ApiError } from '../../../lib/api';
import { KeyboardHelp } from './KeyboardHelp';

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
  videoRef?: React.RefObject<HTMLVideoElement | null>;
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
  videoRef: externalVideoRef,
}: VideoPlayerProps) {
  const internalVideoRef = useRef<HTMLVideoElement>(null);
  const videoRef = externalVideoRef || internalVideoRef;

  const [isPaused, setIsPaused] = useState(true);
  const [playRate, setPlayRate] = useState(1);
  const [isLooping, setIsLooping] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [resolutionText, setResolutionText] = useState('1080p · 24fps');

  const [isCapturing, setIsCapturing] = useState(false);
  const [captureResult, setCaptureResult] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [showKeyboardHelp, setShowKeyboardHelp] = useState(false);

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

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playRate;
      videoRef.current.loop = isLooping;
    }
  }, [mediaUrl, playRate, isLooping]);

  function skipForward(seconds = 10) {
    if (videoRef.current) {
      const newTime = Math.min(videoRef.current.duration || 0, videoRef.current.currentTime + seconds);
      videoRef.current.currentTime = newTime;
      setCurrentTime(newTime);
      onTimeUpdate?.(newTime);
    }
  }

  function skipBackward(seconds = 10) {
    if (videoRef.current) {
      const newTime = Math.max(0, videoRef.current.currentTime - seconds);
      videoRef.current.currentTime = newTime;
      setCurrentTime(newTime);
      onTimeUpdate?.(newTime);
    }
  }

  function stepFrameForward() {
    if (videoRef.current) {
      const newTime = videoRef.current.currentTime + 0.04;
      videoRef.current.currentTime = newTime;
      setCurrentTime(newTime);
      onTimeUpdate?.(newTime);
    }
  }

  function stepFrameBackward() {
    if (videoRef.current) {
      const newTime = Math.max(0, videoRef.current.currentTime - 0.04);
      videoRef.current.currentTime = newTime;
      setCurrentTime(newTime);
      onTimeUpdate?.(newTime);
    }
  }

  function changePlayRate(rate: number) {
    setPlayRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  }

  async function handleCaptureFrame() {
    if (!videoRef.current) return;
    setIsCapturing(true);
    setCaptureError(null);
    setCaptureResult(null);

    try {
      const response = await captureFrame({
        rootPath,
        mediaPath: selectedMediaPath,
        timestamp: videoRef.current.currentTime,
      });
      setCaptureResult(response.savedPath);
      setTimeout(() => setCaptureResult(null), 4000);
    } catch (err) {
      setCaptureError(err instanceof ApiError ? err.message : 'Failed to capture frame.');
      setTimeout(() => setCaptureError(null), 5000);
    } finally {
      setIsCapturing(false);
    }
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const activeEl = document.activeElement;
      const isTyping = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
      if (isTyping) return;

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (videoRef.current) {
          if (videoRef.current.paused) {
            videoRef.current.play().catch(() => {});
          } else {
            videoRef.current.pause();
          }
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        skipBackward(10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        skipForward(10);
      } else if (e.key === ',') {
        e.preventDefault();
        stepFrameBackward();
      } else if (e.key === '.') {
        e.preventDefault();
        stepFrameForward();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="flex flex-col gap-3">
      {/* Video Viewport with HUD overlays */}
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-[var(--border-default)] bg-black shadow-2xl group">
        {/* Corner Viewfinder Braces */}
        <div className="pointer-events-none absolute -inset-1 z-10 hidden md:block">
          <span className="absolute left-0 top-0 h-6 w-6 border-l-2 border-t-2 border-[var(--color-accent)]/60" />
          <span className="absolute right-0 top-0 h-6 w-6 border-r-2 border-t-2 border-[var(--color-accent)]/60" />
          <span className="absolute bottom-0 left-0 h-6 w-6 border-b-2 border-l-2 border-[var(--color-accent)]/60" />
          <span className="absolute bottom-0 right-0 h-6 w-6 border-b-2 border-r-2 border-[var(--color-accent)]/60" />
        </div>

        {/* Viewfinder HUD Overlays */}
        <div className="absolute top-3.5 right-3.5 z-20 pointer-events-none hidden md:flex items-center gap-2 font-mono text-[0.65rem] tracking-wider text-white/70 bg-black/60 px-2.5 py-1 rounded-lg backdrop-blur-md border border-white/10">
          <span>{resolutionText}</span>
        </div>

        {/* Ambilight Ambient Glow */}
        <div className="absolute inset-0 z-0 bg-[var(--color-accent)]/15 blur-[90px] rounded-full scale-90 mix-blend-screen opacity-40 pointer-events-none" />

        <div className="relative z-10 h-full w-full bg-black aspect-video">
          <video
            ref={videoRef}
            controls
            className="h-full w-full bg-black aspect-video object-contain"
            src={mediaUrl}
            poster={posterUrl}
            preload="metadata"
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
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              onTimeUpdate?.(t);
            }}
            onSeeked={(e) => {
              setIsPaused(e.currentTarget.paused);
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              onTimeUpdate?.(t);
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              onTimeUpdate?.(t);
            }}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              setDuration(d);
              onDurationChange?.(d);
              const w = e.currentTarget.videoWidth;
              const h = e.currentTarget.videoHeight;
              if (w && h) {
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
        </div>
      </div>

      {/* Frame Capture Feedback Toast */}
      {(captureResult || captureError) && (
        <div
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-[0.7rem] font-mono uppercase tracking-wider ${
            captureResult
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-400'
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${captureResult ? 'bg-emerald-400 animate-ping' : 'bg-rose-400'}`} />
          <span>
            {captureResult ? `Captured frame saved: ${captureResult.split('/').pop()}` : `Error: ${captureError}`}
          </span>
        </div>
      )}

      {/* Advanced Playback Control Panel */}
      <div className="flex flex-col gap-3 p-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] text-xs sm:text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Frame step buttons */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={stepFrameBackward}
              title="Step 1 Frame Back (Comma)"
              className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-wider text-[var(--color-text-secondary)] hover:border-[var(--color-accent)] hover:text-[var(--color-text-primary)] transition"
            >
              ◀ Frame
            </button>
            <button
              type="button"
              onClick={stepFrameForward}
              title="Step 1 Frame Forward (Period)"
              className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-wider text-[var(--color-text-secondary)] hover:border-[var(--color-accent)] hover:text-[var(--color-text-primary)] transition"
            >
              Frame ▶
            </button>
          </div>

          {/* Speed presets */}
          <div className="flex items-center gap-1.5">
            <Gauge className="h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
            <div className="flex items-center gap-1">
              {[0.25, 0.5, 1, 2].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => changePlayRate(rate)}
                  className={`rounded-lg px-2 py-1 font-mono text-[0.68rem] transition ${
                    playRate === rate
                      ? 'bg-[var(--color-accent)] font-semibold text-[#0A0B0D]'
                      : 'border border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--color-text-secondary)] hover:bg-[var(--surface-4)]'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>

          {/* Actions: Loop, Capture, Keyboard Shortcuts */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsLooping(!isLooping)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-wider transition ${
                isLooping
                  ? 'bg-[var(--color-accent-subtle)] border border-[var(--color-accent)] text-[var(--color-accent)] font-semibold'
                  : 'border border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
              <span>Loop: {isLooping ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={handleCaptureFrame}
              disabled={isCapturing || !isPaused}
              title={!isPaused ? 'Pause video first to capture frame' : 'Capture frame'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] px-2.5 py-1.5 font-mono text-[0.65rem] uppercase tracking-wider text-[var(--color-text-secondary)] hover:border-[var(--color-accent)] hover:text-[var(--color-text-primary)] transition disabled:opacity-40"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>{isCapturing ? 'Capturing...' : 'Capture'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowKeyboardHelp(true)}
              title="Keyboard Shortcuts"
              className="p-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] hover:border-[var(--color-accent)] transition"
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
