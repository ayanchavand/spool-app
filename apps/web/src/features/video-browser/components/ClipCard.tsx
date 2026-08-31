import React, { useMemo } from 'react';
import { Shield, Play } from 'lucide-react';
import type { VideoDetail as VideoDetailType, LibraryConfig } from '@reference-vault/shared';
import { useLazyThumbnail, usePrefetchOnHover } from '../Uselazythumbnail';
import { useFeature } from '../../../lib/featuresContext';

interface ClipCardProps {
  rootPath: string;
  clip: VideoDetailType['clips'][number];
  index: number;
  active: boolean;
  onSelect(): void;
  libraryConfig?: LibraryConfig;
}

function pad(index: number) {
  return String(index + 1).padStart(2, '0');
}

function formatClipDuration(meta?: any): string | null {
  if (!meta) return null;
  let durationSec = 0;
  if (typeof meta.duration === 'number' && meta.duration > 0) {
    durationSec = meta.duration;
  } else if (typeof meta.start === 'number' && typeof meta.end === 'number' && meta.end > meta.start) {
    durationSec = meta.end - meta.start;
  }
  if (!durationSec) return null;
  const mins = Math.floor(durationSec / 60);
  const secs = Math.floor(durationSec % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function ClipCard({
  rootPath,
  clip,
  index,
  active,
  onSelect,
}: ClipCardProps) {
  const mediaUrl = useMemo(() => {
    return `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
      clip.mediaPath,
    )}`;
  }, [rootPath, clip.mediaPath]);

  const posterUrl = useMemo(() => {
    return `/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
      clip.mediaPath,
    )}`;
  }, [rootPath, clip.mediaPath]);

  const { containerRef, poster } = useLazyThumbnail({ mediaUrl, posterUrl });
  const prefetchHandlers = usePrefetchOnHover(mediaUrl);

  const customTitle = clip.metadata?.title ? String(clip.metadata.title).trim() : '';
  const displayTitle = customTitle || `Clip #${pad(index)}`;
  const rating = typeof clip.metadata?.rating === 'number' ? clip.metadata.rating : undefined;
  const censoringEnabled = useFeature("censoring");
  const isCensored = clip.mediaPath.toLowerCase().includes('_censored');
  const durationText = formatClipDuration(clip.metadata);
  const tags = useMemo(() => {
    const raw = clip.metadata?.tags;
    if (Array.isArray(raw)) return raw.filter((t): t is string => typeof t === 'string');
    if (typeof raw === 'string' && raw.trim()) return [raw.trim()];
    return [];
  }, [clip.metadata?.tags]);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? 'true' : undefined}
      {...prefetchHandlers}
      className="group relative flex flex-col w-full text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
    >
      {/* 16:9 Aspect Ratio Thumbnail Viewport */}
      <div
        ref={containerRef}
        className={`relative aspect-video w-full overflow-hidden rounded-xl bg-black/90 transition-all duration-200 ${
          active
            ? 'ring-2 ring-[var(--accent)] shadow-[0_0_12px_var(--accent-glow)]'
            : 'group-hover:brightness-105'
        }`}
      >
        {poster ? (
          <img
            src={poster}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[var(--surface-3)]">
            <span className="font-mono text-[9px] uppercase tracking-widest text-[var(--text-ghost)]">
              Loading…
            </span>
          </div>
        )}

        {/* Hover Play Button Overlay */}
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-[1px]">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-text)] shadow-md group-hover:scale-110 transition-transform">
            <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
          </div>
        </div>

        {/* Index Overlay Badge (Bottom Left) */}
        <span className="absolute bottom-1 left-1 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[var(--accent)] backdrop-blur-xs border border-white/10 shadow-xs">
          #{pad(index)}
        </span>

        {/* YouTube-style Duration Badge (Bottom Right) */}
        {durationText && (
          <span className="absolute bottom-1 right-1 rounded bg-black/85 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-xs border border-white/10 shadow-xs">
            {durationText}
          </span>
        )}

        {/* Censored Copy Badge (Top Left) */}
        {censoringEnabled && isCensored && (
          <span className="absolute left-1 top-1 flex items-center gap-0.5 rounded bg-cyan-950/90 border border-cyan-500/50 px-1.5 py-0.5 backdrop-blur-xs">
            <Shield className="h-2.5 w-2.5 text-cyan-300" />
            <span className="font-mono text-[9px] uppercase tracking-wider text-cyan-300 font-bold">
              censored
            </span>
          </span>
        )}

        {/* Active Playing Pill Indicator (Top Right) */}
        {active && (
          <span className="absolute right-1 top-1 flex items-center gap-1 rounded bg-black/85 border border-[var(--accent)]/60 px-1.5 py-0.5 backdrop-blur-xs">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent)] shadow-[0_0_6px_var(--accent)]" />
            <span className="font-mono text-[9px] uppercase tracking-wider text-[var(--accent)] font-bold">
              playing
            </span>
          </span>
        )}
      </div>

      {/* Minimal Title & Rating Below Thumbnail */}
      <div className="flex items-center justify-between gap-1.5 px-1 pt-1.5 pb-0.5 w-full min-w-0">
        <span
          className={`truncate font-medium text-xs ${
            active ? 'text-[var(--accent)] font-semibold' : 'text-[var(--text-primary)] group-hover:text-[var(--accent)]'
          } transition-colors`}
          title={displayTitle}
        >
          {displayTitle}
        </span>

        {rating !== undefined && rating > 0 && (
          <span className="shrink-0 font-mono text-[10px] text-amber-400 font-bold">
            ★ {rating}
          </span>
        )}
      </div>
    </button>
  );
}
