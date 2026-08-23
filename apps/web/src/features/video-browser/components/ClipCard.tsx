import React, { useMemo } from 'react';
import { Shield } from 'lucide-react';
import type { VideoDetail as VideoDetailType, LibraryConfig, LibraryConfigField } from '@reference-vault/shared';
import { useLazyThumbnail, usePrefetchOnHover } from '../Uselazythumbnail';

interface ClipCardProps {
  rootPath: string;
  clip: VideoDetailType['clips'][number];
  index: number;
  active: boolean;
  onSelect(): void;
  libraryConfig?: LibraryConfig;
}

function pad(index: number) {
  return String(index + 1).padStart(3, '0');
}

function getTagColorClass(tag: string): string {
  const clean = tag.toLowerCase().trim();
  if (clean.includes('camera') || clean.includes('pan') || clean.includes('tilt') || clean.includes('zoom')) {
    return 'border-sky-500/20 bg-sky-500/5 text-sky-300';
  }
  if (clean.includes('light') || clean.includes('shadow') || clean.includes('glow')) {
    return 'border-amber-500/20 bg-amber-500/5 text-amber-300';
  }
  if (clean.includes('cut') || clean.includes('transition') || clean.includes('edit')) {
    return 'border-emerald-500/20 bg-emerald-500/5 text-emerald-300';
  }
  if (clean.includes('color') || clean.includes('grade') || clean.includes('mood')) {
    return 'border-rose-500/20 bg-rose-500/5 text-rose-300';
  }
  return 'border-white/[0.08] bg-white/[0.03] text-white/70';
}

function MetadataTags({ metadata, libraryConfig }: { metadata: NonNullable<VideoDetailType['clips'][number]['metadata']>; libraryConfig?: LibraryConfig }) {
  const tags = useMemo(() => {
    const t = metadata.tags;
    if (!t) return [];
    if (typeof t === 'string') return [t];
    if (Array.isArray(t)) return t.filter((x): x is string => typeof x === 'string');
    return [];
  }, [metadata.tags]);

  const rating = typeof metadata.rating === 'number' ? metadata.rating : undefined;

  const configuredClipFields = useMemo(() => {
    return libraryConfig?.fields.filter((f: LibraryConfigField) => f.type === 'clip') ?? [];
  }, [libraryConfig]);

  const hasConfiguredValues = configuredClipFields.some((field: LibraryConfigField) => metadata[field.name]);

  if (tags.length === 0 && !rating && !hasConfiguredValues) {
    return null;
  }

  const visibleTags = tags.slice(0, 3);
  const hiddenCount = tags.length - visibleTags.length;

  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {rating !== undefined && rating > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-500/20 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[0.6rem] text-amber-300">
          ★ {rating}
        </span>
      )}
      {visibleTags.map((tag, i) => (
        <span
          key={`${tag}-${i}`}
          className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[0.6rem] ${getTagColorClass(tag)}`}
        >
          <span className="max-w-[8rem] truncate">{tag}</span>
        </span>
      ))}
      {hiddenCount > 0 && (
        <span className="rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[0.6rem] text-white/50">
          +{hiddenCount}
        </span>
      )}
    </div>
  );
}

export function ClipCard({
  rootPath,
  clip,
  index,
  active,
  onSelect,
  libraryConfig,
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

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect();
        }
      }}
      aria-current={active}
      {...prefetchHandlers}
      className={`group relative flex w-full cursor-pointer gap-3 rounded-xl border p-2.5 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] ${
        active
          ? 'border-[var(--color-accent)] bg-[var(--surface-3)] shadow-[0_0_12px_rgba(245,158,11,0.15)]'
          : 'border-[var(--border-default)] bg-[var(--surface-2)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-3)]'
      }`}
    >
      <span
        className={`absolute left-0 top-0 h-full w-[3px] rounded-l-xl transition-all duration-200 origin-top ${
          active ? 'bg-[var(--color-accent)] scale-y-100' : 'scale-y-0 bg-transparent group-hover:scale-y-100 group-hover:bg-[var(--color-accent)]/40'
        }`}
        aria-hidden="true"
      />

      <div
        ref={containerRef}
        className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-black/60 sm:w-32"
      >
        {poster ? (
          <img
            src={poster}
            alt=""
            className="h-full w-full object-cover opacity-90 transition-opacity duration-200 group-hover:opacity-100"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-white/[0.04]">
            <span className="font-mono text-[0.6rem] uppercase tracking-widest text-white/25">
              indexing
            </span>
          </div>
        )}
        <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[0.6rem] tabular-nums text-amber-300 backdrop-blur-sm">
          {pad(index)}
        </span>
        {clip.mediaPath.toLowerCase().includes('_censored') && (
          <span className="absolute left-1 top-1 flex items-center gap-0.5 rounded bg-cyan-950/85 border border-cyan-500/40 px-1 py-0.5 backdrop-blur-sm">
            <Shield className="h-2.5 w-2.5 text-cyan-300" />
            <span className="font-mono text-[0.55rem] uppercase tracking-wider text-cyan-300">
              censored
            </span>
          </span>
        )}
        {active && (
          <span className="absolute right-1 top-1 flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 backdrop-blur-sm">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--color-accent)]" />
            <span className="font-mono text-[0.55rem] uppercase tracking-wider text-amber-300">
              active
            </span>
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1 py-0.5 flex flex-col gap-1">
        <p className="truncate font-mono text-xs font-semibold text-[var(--color-text-primary)]">
          Clip {pad(index)}
        </p>
        {clip.metadata && <MetadataTags metadata={clip.metadata} libraryConfig={libraryConfig} />}
      </div>
    </div>
  );
}
