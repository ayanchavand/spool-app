import { memo } from "react";
import { ExternalLink, Film, Play, Scissors } from "lucide-react";
import type { ScannedVideo } from "@reference-vault/shared";
import { useLazyThumbnail, usePrefetchOnHover } from "../../hooks/useLazyThumbnail";
import { apiUrl } from "../../lib/api";
import { fileName, mediaUrlParams, videoTitle, type TaggedClip } from "./matching";

export const ClipCard = memo(function ClipCard({
  rootPath,
  entry,
  video,
  onOpenVideo,
  onQuickLook,
}: {
  rootPath: string;
  entry: TaggedClip;
  video?: ScannedVideo;
  onOpenVideo(video: ScannedVideo): void;
  onQuickLook(entry: TaggedClip): void;
}) {
  const mediaUrl = apiUrl(`/api/media?${mediaUrlParams(rootPath, entry.clip.mediaPath)}`);
  const posterUrl = apiUrl(
    entry.source === "video" && video?.thumbnailPath
      ? `/api/media?${mediaUrlParams(rootPath, video.thumbnailPath)}`
      : `/api/media/thumbnail?${mediaUrlParams(rootPath, entry.clip.mediaPath)}`
  );
  const { containerRef, poster } = useLazyThumbnail({ mediaUrl, posterUrl });
  const prefetchHandlers = usePrefetchOnHover(mediaUrl);
  const name = fileName(entry.clip.mediaPath);
  const SourceIcon = entry.source === "clip" ? Scissors : Film;

  return (
    <div className="group flex flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] transition hover:border-[var(--border-hover)] focus-within:ring-2 focus-within:ring-[var(--accent)]">
      <div ref={containerRef} className="rv-on-dark relative aspect-video overflow-hidden bg-black" {...prefetchHandlers}>
        {poster ? (
          <img src={poster} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <div className="h-full w-full animate-pulse bg-[var(--surface-3)]" />
        )}
        <button
          type="button"
          onClick={() => onQuickLook(entry)}
          aria-label={`Preview ${name}`}
          className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
        >
          <span className="rounded-full bg-[var(--accent)] p-2 text-[var(--accent-text)] shadow-md">
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </span>
        </button>
        {video && (
          <button
            type="button"
            onClick={() => onOpenVideo(video)}
            title="Open in timeline"
            aria-label="Open in timeline"
            className="rv-on-dark absolute right-2 top-2 rounded-lg bg-black/60 p-1.5 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:bg-black/80 cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <div className="flex items-start gap-2 p-2.5">
        <SourceIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" aria-label={entry.source} />
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-[var(--text-primary)]" title={name}>
            {name}
          </p>
          <p className="truncate text-[11px] text-[var(--text-tertiary)]">{videoTitle(entry.video)}</p>
        </div>
      </div>
    </div>
  );
});
