import React, { useMemo, useEffect, useRef } from 'react';
import { Play, Sparkles } from 'lucide-react';
import type { VideoDetail as VideoDetailType, LibraryConfig } from '@reference-vault/shared';
import { useLazyThumbnail, usePrefetchOnHover } from '../../../hooks/useLazyThumbnail';
import { apiUrl } from '../../../lib/api';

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
    return apiUrl(`/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
      clip.mediaPath,
    )}`);
  }, [rootPath, clip.mediaPath]);

  const posterUrl = useMemo(() => {
    return apiUrl(`/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
      clip.mediaPath,
    )}`);
  }, [rootPath, clip.mediaPath]);

  const { containerRef, poster } = useLazyThumbnail({ mediaUrl, posterUrl });
  const prefetchHandlers = usePrefetchOnHover(mediaUrl);
  const cardRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (active && cardRef.current) {
      // Smoothly bring active running clip into view without jumping the page
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [active]);

  const customTitle = clip.metadata?.title ? String(clip.metadata.title).trim() : '';
  const displayTitle = customTitle || `Clip #${pad(index)}`;
  const rating = typeof clip.metadata?.rating === 'number' ? clip.metadata.rating : undefined;
  const durationText = formatClipDuration(clip.metadata);
  const tags = useMemo(() => {
    const raw = clip.metadata?.tags;
    if (Array.isArray(raw)) return raw.filter((t): t is string => typeof t === 'string');
    if (typeof raw === 'string' && raw.trim()) return [raw.trim()];
    return [];
  }, [clip.metadata?.tags]);

  return (
    <button
      ref={cardRef}
      type="button"
      onClick={onSelect}
      aria-current={active ? 'true' : undefined}
      {...prefetchHandlers}
      className={`group relative flex flex-col w-full text-left rounded-2xl p-2.5 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
        active
          ? 'border-2 border-[var(--accent)] bg-[var(--accent-subtle,rgba(217,119,6,0.08))] shadow-[0_0_24px_var(--accent-glow,rgba(217,119,6,0.25))] ring-2 ring-[var(--accent)]/30'
          : 'border border-[var(--border-subtle)] hover:border-[var(--border-hover)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)] shadow-xs'
      }`}
    >
      {/* 16:9 Aspect Ratio Thumbnail Viewport */}
      <div
        ref={containerRef}
        className={`rv-on-dark relative aspect-video w-full overflow-hidden rounded-xl bg-black/90 transition-all duration-200 ${
          active
            ? 'ring-2 ring-[var(--accent)] shadow-[0_0_16px_var(--accent-glow)]'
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
        <span className="rv-on-dark absolute bottom-1 left-1 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-[var(--accent)] backdrop-blur-xs border border-white/10 shadow-xs">
          #{pad(index)}
        </span>

        {/* YouTube-style Duration Badge (Bottom Right) */}
        {durationText && (
          <span className="rv-on-dark absolute bottom-1 right-1 rounded bg-black/85 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-xs border border-white/10 shadow-xs">
            {durationText}
          </span>
        )}

        {/* Active Playing Pill Indicator (Top Right) */}
        {active && (
          <span className="absolute right-1.5 top-1.5 flex items-center gap-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-text)] px-2 py-0.5 shadow-lg border border-white/20">
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
            </span>
            <span className="font-mono text-[9px] uppercase tracking-wider font-extrabold">
              Now Playing
            </span>
          </span>
        )}
      </div>

      {/* Minimal Title & Rating Below Thumbnail */}
      <div className="flex items-center justify-between gap-1.5 px-1 pt-2 pb-0.5 w-full min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {active && (
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] shrink-0 animate-pulse" />
          )}
          <span
            className={`truncate font-medium text-xs ${
              active ? 'text-[var(--accent)] font-bold' : 'text-[var(--text-primary)] group-hover:text-[var(--accent)]'
            } transition-colors`}
            title={displayTitle}
          >
            {displayTitle}
          </span>
        </div>

        {rating !== undefined && rating > 0 && (
          <span className="shrink-0 font-mono text-[10px] text-[var(--accent)] font-bold">
            ★ {rating}
          </span>
        )}
      </div>
    </button>
  );
}
