import React from 'react';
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
}

function pad(n: number) {
  return String(n + 1).padStart(2, '0');
}

function formatTimecode(secs: number) {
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
}: ClipTimelineProps) {
  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const fraction = Math.max(0, Math.min(1, clickX / rect.width));
    onSeek(fraction * duration);
  };

  return (
    <div className="flex flex-col gap-2 p-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)]">
      <div className="flex items-center justify-between font-mono text-[0.68rem] text-[var(--color-text-tertiary)]">
        <div className="flex items-center gap-2">
          <Film className="h-3.5 w-3.5 text-[var(--color-accent)]" />
          <span className="uppercase tracking-wider font-semibold text-[var(--color-text-primary)]">
            Clip Timeline
          </span>
          <span className="text-[var(--color-text-ghost)]">·</span>
          <span>{clips.length} Clips Indexed</span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[var(--color-accent)] font-semibold">
            {formatTimecode(currentTime)} / {formatTimecode(duration)}
          </span>

          {onOpenSplitEditor && (
            <button
              type="button"
              onClick={onOpenSplitEditor}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-default)] bg-[var(--surface-3)] text-xs text-[var(--color-accent)] hover:border-[var(--color-accent)] hover:bg-[var(--color-accent-subtle)] transition"
            >
              <Scissors className="h-3 w-3" />
              <span>Chop Clips</span>
            </button>
          )}
        </div>
      </div>

      {/* Visual Timeline Track */}
      <div
        onClick={handleTimelineClick}
        className="relative h-7 w-full rounded-lg bg-[var(--surface-1)] border border-[var(--border-default)] cursor-pointer overflow-hidden group select-none"
      >
        {/* Clips overlay distribution */}
        {clips.length > 0 && (
          <div className="absolute inset-0 flex divide-x divide-black/40">
            {clips.map((clip, idx) => {
              const isSelected = selectedMediaPath === clip.mediaPath;
              return (
                <div
                  key={clip.mediaPath}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectClip(clip.mediaPath);
                  }}
                  className={`relative flex-1 h-full transition-all hover:bg-[var(--color-accent-subtle)] flex items-center justify-center ${
                    isSelected ? 'bg-[var(--color-accent-muted)] border-b-2 border-[var(--color-accent)]' : 'bg-transparent'
                  }`}
                  title={`Play Clip ${pad(idx)}`}
                >
                  <span className="font-mono text-[0.55rem] text-[var(--color-text-tertiary)] group-hover:text-[var(--color-text-primary)]">
                    #{pad(idx)}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Scrubbing Playhead Indicator */}
        <div
          className="absolute top-0 bottom-0 left-0 bg-[var(--color-accent)]/20 border-r-2 border-[var(--color-accent)] pointer-events-none transition-[width] duration-75"
          style={{ width: `${progressPercent}%` }}
        >
          <div className="absolute right-0 top-0 bottom-0 w-1 bg-[var(--color-accent)] shadow-[0_0_8px_rgba(245,158,11,0.8)]" />
        </div>
      </div>
    </div>
  );
}
