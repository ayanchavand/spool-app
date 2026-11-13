import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import type {
  VideoDetail as VideoDetailType,
  LibraryConfig,
} from '@reference-vault/shared';
import { VideoPlayer } from './components/VideoPlayer';
import { MetadataPanel } from './components/MetadataPanel';
import { ClipCard } from './components/ClipCard';
import { SplitPlanEditor } from './components/SplitPlanEditor';
import {
  Scissors,
  Film,
  PlayCircle,
  ArrowLeft,
  Pencil,
  Check,
  X,
  Loader2,
  Search,
  Copy,
  SlidersHorizontal,
  RefreshCw,
  VideoOff,
  Star,
  ScanLine,
  MoreHorizontal,
} from 'lucide-react';
import { getVideoDetail, putVideoMetadata, regenerateThumbnails, apiUrl } from '../../lib/api';
import { useToast } from '../../components/ui';
import { BlenderIcon } from '../../components/ui/BlenderIcon';
import { useSendToBlender } from '../../lib/useSendToBlender';
import { useVaultNavigate } from '../../lib/router';

interface VideoDetailProps {
  rootPath: string;
  video: VideoDetailType;
  globalTags: string[];
  globalArtists?: string[];
  onUpdateVideoDetail(updatedVideo: VideoDetailType): void;
  onDeleteVideo(): void | Promise<void>;
  libraryConfig?: LibraryConfig;
  onBack?: () => void;
}

function formatDuration(seconds: number): string {
  if (!seconds || isNaN(seconds)) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatSeconds(sec: number): string {
  if (!sec || isNaN(sec) || sec <= 0) return '0s';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function VideoDetail({
  rootPath,
  video,
  globalTags,
  globalArtists,
  onUpdateVideoDetail,
  onDeleteVideo,
  libraryConfig,
  onBack,
}: VideoDetailProps) {
  const filteredClips = useMemo(() => {
    return video.clips.filter((c) => {
      const ext = c.mediaPath.split('.').pop()?.toLowerCase();
      return ext === 'mp4' || ext === 'webm' || ext === 'mov' || ext === 'gif';
    });
  }, [video.clips]);

  const [selectedMediaPath, setSelectedMediaPath] = useState(video.mainVideoPath);

  useEffect(() => {
    setSelectedMediaPath(video.mainVideoPath);
  }, [video.mainVideoPath]);

  const [isEditingSegments, setIsEditingSegments] = useState(false);
  const [clipSearchQuery, setClipSearchQuery] = useState('');
  const [copiedPath, setCopiedPath] = useState(false);

  // Metadata Slide-over Drawer State
  const [isMetadataDrawerOpen, setIsMetadataDrawerOpen] = useState(false);

  // Inline Title Editing state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState('');
  const [isSavingTitle, setIsSavingTitle] = useState(false);
  const [isRefreshingThumb, setIsRefreshingThumb] = useState(false);

  async function handleRefreshThumbnail() {
    setIsRefreshingThumb(true);
    try {
      await regenerateThumbnails(rootPath, video.relativePath);
      window.dispatchEvent(new CustomEvent('rv-thumbnails-regenerated'));
      onUpdateVideoDetail({ ...video });
    } catch {
      // Ignore
    } finally {
      setIsRefreshingThumb(false);
    }
  }

  const { showToast } = useToast();
  const { sendItem: sendToBlenderWorkspace } = useSendToBlender();
  const navigate = useVaultNavigate();

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const handleReleasePlayer = useCallback(() => {
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.removeAttribute('src');
        videoRef.current.load();
      } catch {
        // ignore
      }
    }
  }, []);

  const handleDeleteVideo = useCallback(async () => {
    handleReleasePlayer();
    await onDeleteVideo();
  }, [handleReleasePlayer, onDeleteVideo]);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedRanges, setBufferedRanges] = useState<Array<{ start: number; end: number }>>([]);

  const mediaUrl = useMemo(() => {
    return apiUrl(`/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
      selectedMediaPath,
    )}`);
  }, [rootPath, selectedMediaPath]);

  const posterUrl = useMemo(() => {
    if (video.thumbnailPath) {
      return apiUrl(`/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
        video.thumbnailPath,
      )}`);
    }
    return apiUrl(`/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
      video.mainVideoPath,
    )}`);
  }, [rootPath, video.thumbnailPath, video.mainVideoPath]);

  const videoDisplayTitle =
    typeof video.metadata?.title === 'string' && video.metadata.title.trim()
      ? video.metadata.title.trim()
      : video.relativePath.split('/').pop() || video.relativePath;

  const handleStartRename = () => {
    setEditedTitle(videoDisplayTitle);
    setIsEditingTitle(true);
  };

  const handleSaveRename = async () => {
    if (!editedTitle.trim()) return;
    setIsSavingTitle(true);
    try {
      const updatedMeta = {
        ...(video.metadata || {}),
        title: editedTitle.trim(),
      };
      const response = await putVideoMetadata({
        rootPath,
        videoRelativePath: video.relativePath,
        metadata: updatedMeta,
      });
      onUpdateVideoDetail({
        ...video,
        metadata: response.metadata,
      });
      setIsEditingTitle(false);
    } catch {
      // Keep edit mode open on error
    } finally {
      setIsSavingTitle(false);
    }
  };

  const isMainPlaying = selectedMediaPath === video.mainVideoPath;

  const activeClipIndex = useMemo(() => {
    if (isMainPlaying) return -1;
    return filteredClips.findIndex((c) => c.mediaPath === selectedMediaPath);
  }, [filteredClips, selectedMediaPath, isMainPlaying]);

  const firstClip = filteredClips[0];

  const handleCopyPath = () => {
    navigator.clipboard.writeText(video.relativePath);
    setCopiedPath(true);
    setTimeout(() => setCopiedPath(false), 2000);
  };

  const searchedClips = useMemo(() => {
    if (!clipSearchQuery.trim()) return filteredClips;
    const query = clipSearchQuery.toLowerCase();
    return filteredClips.filter((c) => {
      const title = (c.metadata?.title as string) || '';
      const notes = (c.metadata?.notes as string) || '';
      const path = c.mediaPath || '';
      const tags = Array.isArray(c.metadata?.tags) ? (c.metadata?.tags as string[]) : [];
      return (
        title.toLowerCase().includes(query) ||
        notes.toLowerCase().includes(query) ||
        path.toLowerCase().includes(query) ||
        tags.some((t) => typeof t === 'string' && t.toLowerCase().includes(query))
      );
    });
  }, [filteredClips, clipSearchQuery]);

  // Extract quick metadata tags and rating for header badges
  const headerTags = useMemo(() => {
    const raw = video.metadata?.tags;
    if (Array.isArray(raw)) return raw.filter((t): t is string => typeof t === 'string');
    if (typeof raw === 'string' && raw.trim()) return [raw.trim()];
    return [];
  }, [video.metadata?.tags]);

  const videoRating = typeof video.metadata?.rating === 'number' ? video.metadata.rating : 0;
  const videoArtist = typeof video.metadata?.artist === 'string' ? video.metadata.artist.trim() : '';

  // Header ⋯ menu
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!showHeaderMenu) return;
    const handleClick = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setShowHeaderMenu(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowHeaderMenu(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showHeaderMenu]);

  // The single details line under the title: source · resolution · fps · length · rating · artist · tags
  const detailParts = useMemo(() => {
    const parts: React.ReactNode[] = [];
    const openDetails = () => setIsMetadataDrawerOpen(true);
    const quietLink =
      'hover:text-[var(--text-primary)] hover:underline underline-offset-2 cursor-pointer';

    if (isMainPlaying && video.hasMainVideo === false) {
      parts.push(
        <span className="inline-flex items-center gap-1 text-rose-300">
          <VideoOff className="h-3 w-3" />
          Main video unavailable
        </span>
      );
    } else if (isMainPlaying) {
      parts.push(<span>Main video</span>);
    } else {
      parts.push(
        <span className="font-medium text-[var(--accent-cyan)]">
          Clip {activeClipIndex >= 0 ? activeClipIndex + 1 : ''}
        </span>
      );
    }

    if (video.width && video.height) {
      parts.push(<span className="font-mono">{video.width}×{video.height}</span>);
    }

    if (video.framerate) {
      const fpsNum = parseFloat(video.framerate);
      parts.push(
        <span className="font-mono">
          {fpsNum > 0 && !video.framerate.includes('/') ? `${Number(fpsNum.toFixed(2))} fps` : video.framerate}
        </span>
      );
    }

    if (duration > 0) {
      parts.push(<span className="font-mono">{formatDuration(duration)}</span>);
    }

    if (videoRating > 0) {
      parts.push(
        <button type="button" onClick={openDetails} className={`inline-flex items-center gap-1 ${quietLink}`} title="Edit rating">
          <Star className="h-3 w-3 fill-[var(--accent)] text-[var(--accent)]" />
          {videoRating}/5
        </button>
      );
    }

    if (videoArtist) {
      parts.push(
        <button type="button" onClick={openDetails} className={quietLink} title="Edit artist">
          {videoArtist}
        </button>
      );
    }

    if (headerTags.length > 0) {
      parts.push(
        <button type="button" onClick={openDetails} className={quietLink} title="Edit tags">
          {headerTags.slice(0, 3).map((t) => `#${t}`).join(' ')}
          {headerTags.length > 3 ? ` +${headerTags.length - 3}` : ''}
        </button>
      );
    }

    return parts;
  }, [
    isMainPlaying,
    video.hasMainVideo,
    video.width,
    video.height,
    video.framerate,
    activeClipIndex,
    duration,
    videoRating,
    videoArtist,
    headerTags,
  ]);

  // Close drawer on ESC key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isMetadataDrawerOpen) {
        setIsMetadataDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMetadataDrawerOpen]);

  return (
    <div className="flex flex-col gap-6 min-h-[calc(100vh-5rem)] pb-16 animate-[rv-fade-in_0.2s_ease-out_both] max-w-[1720px] mx-auto w-full px-2 sm:px-6">
      {/* ── Header: title + one quiet details line on the left, a few actions on the right ── */}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 pb-4 border-b border-[var(--border-subtle)]">
        {/* Left: Back + title, details line underneath. The basis makes the actions wrap
            below instead of squeezing the title when space is tight. */}
        <div className="flex items-start gap-3 min-w-0 flex-1 basis-80">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="rv-icon-btn shrink-0 mt-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
              title="Back to library"
              aria-label="Back to library"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}

          <div className="flex flex-col gap-1 min-w-0 flex-1">
            {isEditingTitle ? (
              <div className="flex items-center gap-2 min-w-0 max-w-xl">
                <input
                  type="text"
                  value={editedTitle}
                  onChange={(e) => setEditedTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveRename();
                    if (e.key === 'Escape') setIsEditingTitle(false);
                  }}
                  className="rv-input rv-input-sm flex-1 min-w-0 font-medium text-sm text-[var(--text-primary)]"
                  placeholder="Enter video title…"
                  aria-label="Video title"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleSaveRename}
                  disabled={isSavingTitle}
                  className="rv-btn rv-btn-primary rv-btn-sm shrink-0"
                  title="Save title (Enter)"
                >
                  {isSavingTitle ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingTitle(false)}
                  className="rv-btn rv-btn-ghost rv-btn-sm shrink-0"
                  title="Cancel (Esc)"
                  aria-label="Cancel rename"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 min-w-0 group">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] truncate">
                  {videoDisplayTitle}
                </h1>
                <button
                  type="button"
                  onClick={handleStartRename}
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1.5 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--accent)] hover:bg-[var(--surface-2)] transition-all shrink-0 cursor-pointer"
                  title="Rename video"
                  aria-label="Rename video"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* One quiet details line instead of a row of icon pills */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)]">
              {detailParts.map((part, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <span aria-hidden="true" className="text-[var(--text-tertiary)]">·</span>}
                  {part}
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>

        {/* Right: one primary action, two secondary, the rest in ⋯ */}
        <div className="flex items-center gap-2 shrink-0">
          {!isMainPlaying && video.hasMainVideo !== false && (
            <button
              type="button"
              onClick={() => setSelectedMediaPath(video.mainVideoPath)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] transition cursor-pointer"
            >
              <PlayCircle className="h-4 w-4" />
              <span>Back to main video</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const parsedFps = video.framerate ? parseFloat(video.framerate) : undefined;
              navigate({
                view: 'ANALYZE_VIDEO',
                mediaPath: selectedMediaPath,
                initialTime: currentTime,
                backView: 'VIEW_VIDEO',
                framerate: parsedFps && !isNaN(parsedFps) && parsedFps > 0 ? parsedFps : undefined,
              });
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-text)] hover:brightness-110 text-xs font-semibold transition cursor-pointer shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-0)]"
            title="Analyze video frame-by-frame and create animation sketches"
          >
            <ScanLine className="h-4 w-4" />
            <span>Analyze</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sendToBlenderWorkspace({
                rootPath,
                mediaPath: selectedMediaPath,
                title: videoDisplayTitle,
                mediaType: isMainPlaying ? 'video' : 'clip',
              });
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            title={isMainPlaying ? 'Send this video to Blender' : 'Send this clip to Blender'}
          >
            <BlenderIcon size={15} />
            <span className="hidden sm:inline">Blender</span>
          </button>

          <button
            type="button"
            onClick={() => setIsMetadataDrawerOpen(true)}
            aria-pressed={isMetadataDrawerOpen}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              isMetadataDrawerOpen
                ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]'
            }`}
            title="Edit tags, rating, artist and notes"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span className="hidden sm:inline">Details</span>
          </button>

          <div className="relative" ref={headerMenuRef}>
            <button
              type="button"
              onClick={() => setShowHeaderMenu((prev) => !prev)}
              aria-label="More video actions"
              aria-haspopup="menu"
              aria-expanded={showHeaderMenu}
              title="More video actions"
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                showHeaderMenu
                  ? 'bg-[var(--surface-3)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]'
              }`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {showHeaderMenu && (
              <div
                role="menu"
                aria-label="More video actions"
                className="absolute right-0 top-full z-50 mt-2 flex w-56 flex-col gap-0.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-1.5 shadow-2xl animate-[rv-fade-up_0.12s_ease-out]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowHeaderMenu(false);
                    handleStartRename();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--surface-3)] cursor-pointer"
                >
                  <Pencil className="h-4 w-4 text-[var(--text-secondary)]" />
                  <span>Rename</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowHeaderMenu(false);
                    handleCopyPath();
                    showToast({ type: 'success', title: 'Path Copied', message: video.relativePath });
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--surface-3)] cursor-pointer"
                >
                  <Copy className="h-4 w-4 text-[var(--text-secondary)]" />
                  <span>Copy folder path</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={isRefreshingThumb}
                  onClick={() => {
                    setShowHeaderMenu(false);
                    handleRefreshThumbnail();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--surface-3)] cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4 text-[var(--text-secondary)]" />
                  <span>New cover image</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Main Hero Video Player (Clean, Borderless Centerpiece) ─────────── */}
      <div className="flex flex-col gap-2 group">
        {/* Video Player (the header badge already says Main Source Video / Clip N) */}
        <div className="relative w-full">
          {isMainPlaying && video.hasMainVideo === false ? (
            <div className="p-12 flex flex-col items-center justify-center text-center gap-4 min-h-[380px] bg-[var(--surface-1)] w-full rounded-2xl">
              <div className="p-4 rounded-full bg-rose-500/10 text-rose-400">
                <VideoOff className="h-10 w-10" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h3 className="text-base font-bold text-[var(--text-primary)]">Main Video Source Unavailable</h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  The full-length video was deleted to free up disk space. All extracted clips remain fully functional and saved.
                </p>
              </div>
              {firstClip && (
                <button
                  type="button"
                  onClick={() => setSelectedMediaPath(firstClip.mediaPath)}
                  className="rv-btn rv-btn-primary rv-btn-sm mt-2"
                >
                  <PlayCircle className="h-4 w-4" />
                  <span>Play First Clip ({filteredClips.length} {filteredClips.length === 1 ? 'clip' : 'clips'} available)</span>
                </button>
              )}
            </div>
          ) : (
            <VideoPlayer
              rootPath={rootPath}
              selectedMediaPath={selectedMediaPath}
              posterUrl={posterUrl}
              mediaUrl={mediaUrl}
              videoWidth={video.width}
              videoHeight={video.height}
              framerate={video.framerate}
              onTimeUpdate={setCurrentTime}
              onDurationChange={setDuration}
              onBufferedUpdate={setBufferedRanges}
              videoRef={videoRef}
            >
              {/* ── Expandable Clip Studio (Above frame stepping / shuttle controls, below video viewport) ── */}
              <div
                className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out overflow-hidden w-full ${
                  isEditingSegments
                    ? 'grid-rows-[1fr] opacity-100 my-2'
                    : 'grid-rows-[0fr] opacity-0 my-0 pointer-events-none'
                }`}
              >
                <div className="min-h-0 overflow-hidden">
                  {isEditingSegments && (
                    <SplitPlanEditor
                      rootPath={rootPath}
                      video={video}
                      globalTags={globalTags}
                      currentTime={currentTime}
                      duration={duration}
                      videoRef={videoRef}
                      onSaveSuccess={async () => {
                        try {
                          const result = await getVideoDetail({
                            rootPath,
                            videoRelativePath: video.relativePath,
                          });
                          onUpdateVideoDetail(result.video);
                          setIsEditingSegments(false);
                          showToast({
                            type: 'success',
                            title: 'Clips Created',
                            message: 'New video reference clips successfully generated.',
                          });
                        } catch {
                          setIsEditingSegments(false);
                        }
                      }}
                      onCancel={() => setIsEditingSegments(false)}
                    />
                  )}
                </div>
              </div>
            </VideoPlayer>
          )}
        </div>
      </div>

      {/* ── YouTube-Style Full-Width Bottom Video Clips Shelf ─────────────────── */}
      <div className="flex flex-col gap-4 pt-4 border-t border-[var(--border-subtle)] transition-all duration-300">
        {/* Shelf Header: Title, Search & Split Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-bold text-[var(--text-primary)] tracking-tight">
              Clips
            </h2>
            <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-[var(--surface-2)] text-[var(--text-secondary)]">
              {filteredClips.length}
            </span>
          </div>

          {/* Right Controls: Search bar + Split button */}
          <div className="flex items-center gap-2.5">
            {filteredClips.length > 0 && (
              <div className="relative min-w-[200px] sm:min-w-[260px]">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                <input
                  type="text"
                  value={clipSearchQuery}
                  onChange={(e) => setClipSearchQuery(e.target.value)}
                  placeholder="Filter clips…"
                  className="rv-input rv-input-sm pl-9 pr-7 text-xs w-full bg-[var(--surface-2)]"
                />
                {clipSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setClipSearchQuery('')}
                    className="absolute right-2 top-2 p-0.5 rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                    title="Clear filter"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {!isEditingSegments ? (
              <button
                type="button"
                onClick={() => setIsEditingSegments(true)}
                className="rv-btn rv-btn-primary rv-btn-sm shrink-0 shadow-xs"
              >
                <Scissors className="h-3.5 w-3.5" />
                <span>Create Clips</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingSegments(false)}
                className="rv-btn rv-btn-ghost rv-btn-sm text-xs shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                <span>Close Trimmer</span>
              </button>
            )}
          </div>
        </div>

        {/* Content: YouTube Thumbnail Grid vs Empty State */}
        {filteredClips.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-[var(--surface-1)] p-10 text-center">
            <div className="p-4 rounded-2xl bg-[var(--surface-2)] text-[var(--text-tertiary)]">
              <Film className="h-8 w-8 text-[var(--accent)]" />
            </div>
            <div className="space-y-1 max-w-sm">
              <h3 className="font-bold text-sm text-[var(--text-primary)]">
                No Reference Clips Extracted
              </h3>
              <p className="text-xs text-[var(--text-tertiary)] leading-relaxed">
                Split this full video into shorter motion loops or action timestamps to build your reference library.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsEditingSegments(true)}
              className="rv-btn rv-btn-primary rv-btn-sm mt-2"
            >
              <Scissors className="h-3.5 w-3.5" />
              <span>Create First Clip</span>
            </button>
          </div>
        ) : searchedClips.length === 0 ? (
          <div className="py-12 text-center text-xs text-[var(--text-tertiary)] font-mono">
            No clips found matching "{clipSearchQuery}"
          </div>
        ) : (
          /* 3-across YouTube-style responsive thumbnail grid */
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
            {searchedClips.map((clip, index) => (
              <ClipCard
                key={clip.mediaPath}
                rootPath={rootPath}
                clip={clip}
                index={index}
                active={selectedMediaPath === clip.mediaPath}
                onSelect={() => setSelectedMediaPath(clip.mediaPath)}
                libraryConfig={libraryConfig}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Slide-Over Collapsible Video Metadata Drawer / Overlay ───────────── */}
      {isMetadataDrawerOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 transition-opacity animate-[rv-fade-in_0.2s_ease-out]"
          onClick={() => setIsMetadataDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <div
        className={`fixed top-0 right-0 bottom-0 w-full max-w-lg z-50 bg-[var(--surface-1)] border-l border-[var(--border-default)] shadow-2xl flex flex-col transition-transform duration-300 ease-out transform ${
          isMetadataDrawerOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Metadata and Properties"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-default)] bg-[var(--surface-2)]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[var(--accent-muted)] text-[var(--accent)]">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Metadata &amp; Properties
              </h3>
              <p className="text-[11px] text-[var(--text-tertiary)] truncate max-w-xs font-mono">
                {isMainPlaying ? 'Main Video Reference' : `Active Clip (${selectedMediaPath.split('/').pop()})`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsMetadataDrawerOpen(false)}
            className="p-1.5 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition cursor-pointer"
            title="Close drawer (Esc)"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Drawer Scrollable Body containing MetadataPanel */}
        <div className="flex-1 overflow-y-auto p-4">
          <MetadataPanel
            rootPath={rootPath}
            video={video}
            selectedMediaPath={selectedMediaPath}
            globalTags={globalTags}
            globalArtists={globalArtists}
            onUpdateVideoDetail={onUpdateVideoDetail}
            onDeleteVideo={handleDeleteVideo}
            onReleasePlayer={handleReleasePlayer}
            onSelectMainVideo={() => setSelectedMediaPath(video.mainVideoPath)}
            libraryConfig={libraryConfig}
            className="border-0 bg-transparent p-0 shadow-none"
            onClose={() => setIsMetadataDrawerOpen(false)}
          />
        </div>
      </div>
    </div>
  );
}
