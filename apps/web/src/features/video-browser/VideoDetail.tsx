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
  Layers,
  Monitor,
  Clock,
  Search,
  Copy,
  CheckCircle2,
  SlidersHorizontal,
  RefreshCw,
  VideoOff,
  Star,
  Tag,
  User,
  ScanLine,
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
      {/* ── Top Header Navigation & Meta Strip (Clean, Borderless) ────────────── */}
      <div className="flex flex-col gap-3 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Back button + Video Title (Inline Editable) */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="rv-icon-btn shrink-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
                title="Back to library"
                aria-label="Back to library"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}

            {isEditingTitle ? (
              <div className="flex items-center gap-2 flex-1 min-w-0 max-w-xl">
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
                  className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--accent)] hover:bg-[var(--surface-2)] transition-all shrink-0 cursor-pointer"
                  title="Rename Video"
                  aria-label="Rename Video"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Right: Actions + Metadata Drawer Trigger */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isMainPlaying && video.hasMainVideo !== false && (
              <button
                type="button"
                onClick={() => setSelectedMediaPath(video.mainVideoPath)}
                className="rv-btn rv-btn-primary rv-btn-sm"
              >
                <PlayCircle className="h-4 w-4" />
                <span>Play Main Video</span>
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-subtle)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)] text-xs font-medium text-[var(--accent)] border border-[var(--accent-border)] transition-all cursor-pointer shadow-sm"
              title="Analyze video frame-by-frame and create animation sketches"
            >
              <ScanLine className="h-3.5 w-3.5" />
              <span className="font-mono text-[11px] font-semibold">Analyze Video</span>
            </button>

            <button
              type="button"
              onClick={() => {
                sendToBlenderWorkspace({
                  rootPath,
                  mediaPath: selectedMediaPath,
                  title: videoDisplayTitle,
                  mediaType: isMainPlaying ? "video" : "clip",
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-subtle)] hover:bg-[var(--accent-muted)] text-xs font-medium text-[var(--accent)] border border-[var(--accent-border)] transition-all cursor-pointer"
              title="Send active video/clip to Blender 3D viewport"
            >
              <BlenderIcon size={14} />
              <span className="font-mono text-[11px]">Send to Blender</span>
            </button>

            <button
              type="button"
              onClick={handleCopyPath}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-xs font-medium text-[var(--text-secondary)] transition-all cursor-pointer"
              title="Copy relative path"
            >
              {copiedPath ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-400 font-mono text-[11px]">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                  <span className="font-mono text-[11px] truncate max-w-[140px]">
                    {video.relativePath}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isRefreshingThumb}
              onClick={handleRefreshThumbnail}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer disabled:opacity-50"
              title="Generate new cover thumbnail at a random timestamp"
            >
              {isRefreshingThumb ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span className="font-mono text-[11px] hidden sm:inline">New Cover</span>
            </button>

            {/* ── Metadata Drawer Open Button ── */}
            <button
              type="button"
              onClick={() => setIsMetadataDrawerOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                isMetadataDrawerOpen
                  ? 'bg-[var(--accent)] text-[var(--accent-text)] ring-2 ring-[var(--accent)]/40 shadow-sm'
                  : 'bg-[var(--surface-3)] text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-text)]'
              }`}
              title="Open video & clip metadata editor panel"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Edit Details</span>
            </button>
          </div>
        </div>

        {/* Video Spec Badges & Tags Strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Active View Badge */}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
              isMainPlaying
                ? video.hasMainVideo === false
                  ? 'bg-rose-500/15 text-rose-300'
                  : 'bg-[var(--accent-muted)] text-[var(--accent)]'
                : 'bg-[var(--accent-cyan-muted)] text-[var(--accent-cyan)]'
            }`}
          >
            {isMainPlaying && video.hasMainVideo === false ? (
              <>
                <VideoOff className="h-3 w-3 text-rose-400" />
                <span>Main Video Unavailable</span>
              </>
            ) : (
              <>
                <Film className="h-3 w-3" />
                <span>
                  {isMainPlaying
                    ? 'Main Source Video'
                    : `Clip ${activeClipIndex >= 0 ? activeClipIndex + 1 : ''}`}
                </span>
              </>
            )}
          </span>

          {/* Rating Badge */}
          {videoRating > 0 && (
            <button
              type="button"
              onClick={() => setIsMetadataDrawerOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--accent-subtle)] text-[var(--accent)] hover:bg-[var(--accent-muted)] transition cursor-pointer"
              title="Click to edit rating in metadata panel"
            >
              <Star className="h-3 w-3 fill-[var(--accent)] text-[var(--accent)]" />
              <span>{videoRating} / 5</span>
            </button>
          )}

          {/* Artist Badge */}
          {videoArtist && (
            <button
              type="button"
              onClick={() => setIsMetadataDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
              title="Click to edit artist in metadata panel"
            >
              <User className="h-3 w-3 text-[var(--text-tertiary)]" />
              <span>{videoArtist}</span>
            </button>
          )}

          {/* Resolution Badge */}
          {video.width && video.height && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-mono bg-[var(--surface-2)] text-[var(--text-secondary)]">
              <Monitor className="h-3 w-3 text-[var(--text-tertiary)]" />
              {video.width}×{video.height}
            </span>
          )}

          {/* Framerate Badge */}
          {video.framerate && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-mono bg-[var(--surface-2)] text-[var(--text-secondary)]">
              <SlidersHorizontal className="h-3 w-3 text-[var(--text-tertiary)]" />
              {parseFloat(video.framerate) ? `${parseFloat(video.framerate).toFixed(1)} fps` : video.framerate}
            </span>
          )}

          {/* Duration Badge */}
          {duration > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-mono bg-[var(--surface-2)] text-[var(--text-secondary)]">
              <Clock className="h-3 w-3 text-[var(--text-tertiary)]" />
              {formatDuration(duration)}
            </span>
          )}

          {/* Clips Counter Badge */}
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-medium bg-[var(--surface-2)] text-[var(--text-secondary)]">
            <Layers className="h-3 w-3" />
            {filteredClips.length} {filteredClips.length === 1 ? 'Clip' : 'Clips'}
          </span>

          {/* Quick Header Tags */}
          {headerTags.length > 0 && (
            <div className="flex items-center gap-1.5 ml-auto">
              <Tag className="h-3 w-3 text-[var(--text-tertiary)] shrink-0 hidden sm:inline" />
              {headerTags.slice(0, 4).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setIsMetadataDrawerOpen(true)}
                  className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--surface-3)] transition cursor-pointer"
                  title={`Tag: ${tag} (Click to open metadata)`}
                >
                  #{tag}
                </button>
              ))}
              {headerTags.length > 4 && (
                <button
                  type="button"
                  onClick={() => setIsMetadataDrawerOpen(true)}
                  className="px-1.5 py-0.5 rounded-md text-[10px] font-mono text-[var(--text-tertiary)] hover:text-[var(--accent)]"
                >
                  +{headerTags.length - 4} more
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Main Hero Video Player (Clean, Borderless Centerpiece) ─────────── */}
      <div className="flex flex-col gap-2 group">
        {/* Stream status indicator */}
        <div className="flex flex-wrap items-center justify-between px-1 text-xs font-mono text-[var(--text-secondary)] gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="font-semibold tracking-wider text-[11px] uppercase text-[var(--text-primary)] truncate">
              {isMainPlaying ? 'Main Source' : `Clip ${activeClipIndex + 1}`}
            </span>
            <span className="text-[11px] text-[var(--text-tertiary)] truncate max-w-[240px] hidden sm:inline">
              ({selectedMediaPath.split('/').pop()})
            </span>
          </div>
        </div>

        {/* Video Player Viewport */}
        <div className="relative rounded-2xl overflow-hidden bg-black shadow-2xl w-full flex items-center justify-center">
          {isMainPlaying && video.hasMainVideo === false ? (
            <div className="p-12 flex flex-col items-center justify-center text-center gap-4 min-h-[380px] bg-[var(--surface-1)] w-full">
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