import React, { useRef, useState, useEffect, useCallback } from 'react';
import type { VideoDetail as VideoDetailType } from '@reference-vault/shared';
import { Film, Scissors } from 'lucide-react';

interface ClipTimelineProps {
  duration: number;
  currentTime: number;
  clips: VideoDetailType['clips'];
  selectedMediaPath: string;
  onSelectClip: (mediaPath: string) => void;
  onSeek: (seconds: number) => void;
  onOpenSplitEditor?: () => void;
  bufferedRanges?: Array<{ start: number; end: number }>;
}

function pad(n: number) {
  return String(n + 1).padStart(2, '0');
}

function formatTimecode(secs: number) {
  if (isNaN(secs) || secs < 0) return '00:00';
  const minutes = Math.floor(secs / 60);
  const seconds = Math.floor(secs % 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function ClipTimeline({
  duration,
  currentTime,
  clips,
  selectedMediaPath,
  onSelectClip,
  onSeek,
  onOpenSplitEditor,
  bufferedRanges = [],
}: ClipTimelineProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPos, setHoverPos] = useState<number>(0);
  const rafIdRef = useRef<number | null>(null);

  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const getTimeFromX = useCallback(
    (clientX: number): number => {
      if (!trackRef.current || duration <= 0) return 0;
      const rect = trackRef.current.getBoundingClientRect();
      const clickX = clientX - rect.left;
      const fraction = Math.max(0, Math.min(1, clickX / rect.width));
      return fraction * duration;
    },
    [duration]
  );

  const updateSeekFromEvent = useCallback(
    (clientX: number) => {
      const seekSec = getTimeFromX(clientX);
      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = requestAnimationFrame(() => {
        onSeek(seekSec);
      });
    },
    [getTimeFromX, onSeek]
  );

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    updateSeekFromEvent(e.clientX);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches && e.touches[0]) {
      setIsDragging(true);
      updateSeekFromEvent(e.touches[0].clientX);
    }
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      updateSeekFromEvent(e.clientX);
    };

    const handleMouseUp = (e: MouseEvent) => {
      setIsDragging(false);
      updateSeekFromEvent(e.clientX);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches && e.touches[0]) {
        updateSeekFromEvent(e.touches[0].clientX);
      }
    };

    const handleTouchEnd = () => {
      setIsDragging(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('touchmove', handleTouchMove);
    window.addEventListener('touchend', handleTouchEnd);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    };
  }, [isDragging, updateSeekFromEvent]);

  const handleMouseMoveTrack = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!trackRef.current || duration <= 0) return;
    const rect = trackRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const fraction = Math.max(0, Math.min(1, x / rect.width));
    setHoverTime(fraction * duration);
    setHoverPos(x);
  };

  const handleMouseLeaveTrack = () => {
    setHoverTime(null);
  };

  return (
    <div className="flex flex-col gap-2 p-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)]">
      <div className="flex items-center justify-between font-mono text-[11px] text-[var(--text-tertiary)]">
        <div className="flex items-center gap-2">
          <Film className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span className="uppercase tracking-wider font-semibold text-[var(--text-primary)]">
            Clip Timeline
          </span>
          <span className="text-[var(--text-ghost)]">·</span>
          <span>{clips.length} Clips Indexed</span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[var(--accent)] font-semibold">
            {formatTimecode(currentTime)} / {formatTimecode(duration)}
          </span>

          {onOpenSplitEditor && (
            <button
              type="button"
              onClick={onOpenSplitEditor}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-default)] bg-[var(--surface-3)] text-xs text-[var(--accent)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-muted)] transition cursor-pointer"
            >
              <Scissors className="h-3 w-3" />
              <span>Chop Clips</span>
            </button>
          )}
        </div>
      </div>

      {/* Visual Timeline Track */}
      <div
        ref={trackRef}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        onMouseMove={handleMouseMoveTrack}
        onMouseLeave={handleMouseLeaveTrack}
        className="relative h-7 w-full rounded-lg bg-[var(--surface-1)] border border-[var(--border-default)] cursor-pointer overflow-hidden group select-none touch-none"
      >
        {/* Buffered Ranges Visualization */}
        {duration > 0 &&
          bufferedRanges.map((range, idx) => {
            const startPct = (range.start / duration) * 100;
            const widthPct = Math.max(0, ((range.end - range.start) / duration) * 100);
            return (
              <div
                key={idx}
                className="absolute top-0 bottom-0 bg-emerald-400/20 pointer-events-none"
                style={{ left: `${startPct}%`, width: `${widthPct}%` }}
              />
            );
          })}

        {/* Clips overlay distribution */}
        {clips.length > 0 && (
          <div className="absolute inset-0 flex divide-x divide-black/40 pointer-events-none">
            {clips.map((clip, idx) => {
              const isSelected = selectedMediaPath === clip.mediaPath;
              return (
                <div
                  key={clip.mediaPath}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectClip(clip.mediaPath);
                  }}
                  className={`relative flex-1 h-full transition-all pointer-events-auto flex items-center justify-center cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--accent)]/25 border-2 border-[var(--accent)] shadow-[0_0_12px_var(--accent-glow)] z-10'
                      : 'bg-transparent hover:bg-white/10'
                  }`}
                  title={`Play Clip ${pad(idx)}`}
                >
                  <span
                    className={`font-mono text-[10px] ${
                      isSelected ? 'text-[var(--accent)] font-extrabold' : 'text-[var(--text-tertiary)] group-hover:text-[var(--text-primary)]'
                    }`}
                  >
                    #{pad(idx)}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Scrubbing Playhead Indicator */}
        <div
          className="absolute top-0 bottom-0 left-0 bg-[var(--accent)]/20 border-r-2 border-[var(--accent)] pointer-events-none transition-[width] duration-75"
          style={{ width: `${progressPercent}%` }}
        >
          <div className="absolute right-0 top-0 bottom-0 w-1 bg-[var(--accent)]" />
        </div>

        {/* Hover Timecode Tooltip */}
        {hoverTime !== null && !isDragging && (
          <div
            className="absolute top-1/2 -translate-y-1/2 pointer-events-none z-30 transform -translate-x-1/2 rounded bg-black/90 px-1.5 py-0.5 text-[10px] font-mono font-bold text-[var(--accent)] border border-[var(--accent-border)] shadow-md"
            style={{ left: `${hoverPos}px` }}
          >
            {formatTimecode(hoverTime)}
          </div>
        )}
      </div>
    </div>
  );
}
