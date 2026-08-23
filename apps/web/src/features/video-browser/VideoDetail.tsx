import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { VideoDetail as VideoDetailType, LibraryConfig, CensorVideoProgress, CensorStyle, CensorShape, CensorTarget, CensorStyleOptions } from '@reference-vault/shared';
import { CensorVideoModal } from '../censor/CensorVideoModal';
import { VideoPlayer } from './components/VideoPlayer';
import { MetadataPanel } from './components/MetadataPanel';
import { ClipTimeline } from './components/ClipTimeline';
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
  Sparkles,
  Layers,
  Monitor,
  Clock,
  Search,
  Copy,
  CheckCircle2,
  SlidersHorizontal,
  RefreshCw,
  VideoOff,
  Shield,
} from 'lucide-react';
import { getVideoDetail, putVideoMetadata, regenerateThumbnails, censorVideo } from '../../lib/api';
import { useToast } from '../../components/ui';

interface VideoDetailProps {
  rootPath: string;
  video: VideoDetailType;
  globalTags: string[];
  onUpdateVideoDetail(updatedVideo: VideoDetailType): void;
  onDeleteVideo(): void;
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

function isCensoredPath(path: string): boolean {
  const ext = path.split('.').pop() || '';
  const stem = path.slice(0, -(ext.length + 1));
  return stem.toLowerCase().endsWith('_censored');
}

function getOriginalCompanionPath(path: string): string {
  if (!isCensoredPath(path)) return path;
  const ext = path.split('.').pop() || '';
  const stem = path.slice(0, -(ext.length + 1));
  const cleanStem = stem.replace(/(_censored)+$/i, '');
  return `${cleanStem}.${ext}`;
}

function getCensoredCompanionPath(path: string): string {
  const ext = path.split('.').pop() || '';
  const stem = path.slice(0, -(ext.length + 1));
  const cleanStem = stem.replace(/(_censored)+$/i, '');
  return `${cleanStem}_censored.${ext}`;
}

export function VideoDetail({
  rootPath,
  video,
  globalTags,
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

  // Inline Title Editing state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState('');
  const [isSavingTitle, setIsSavingTitle] = useState(false);
  const [isRefreshingThumb, setIsRefreshingThumb] = useState(false);

  async function handleRefreshThumbnail() {
    setIsRefreshingThumb(true);
    try {
      await regenerateThumbnails(rootPath, video.relativePath);
      window.dispatchEvent(new CustomEvent("rv-thumbnails-regenerated"));
      onUpdateVideoDetail({ ...video });
    } catch {
      // Ignore
    } finally {
      setIsRefreshingThumb(false);
    }
  }

  const { showToast } = useToast();
  const [isCensoringClip, setIsCensoringClip] = useState(false);
  const [censorProgress, setCensorProgress] = useState<CensorVideoProgress | null>(null);
  const [isCensorConfigModalOpen, setIsCensorConfigModalOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedRanges, setBufferedRanges] = useState<Array<{ start: number; end: number }>>([]);

  const isCurrentCensored = isCensoredPath(selectedMediaPath);
  const originalCompanionPath = getOriginalCompanionPath(selectedMediaPath);
  const censoredCompanionPath = getCensoredCompanionPath(selectedMediaPath);

  const companionCensoredExists = useMemo(() => {
    if (isCurrentCensored) return true;
    return video.clips.some((c) => c.mediaPath.toLowerCase() === censoredCompanionPath.toLowerCase());
  }, [video.clips, isCurrentCensored, censoredCompanionPath]);

  const handleOpenCensorModal = () => {
    if (!selectedMediaPath || isCensoringClip) return;
    setIsCensorConfigModalOpen(true);
  };

  const handleStartCensorWithConfig = async (config: {
    style: CensorStyle;
    shape: CensorShape;
    targets: CensorTarget[];
    scale: number;
    margin: number;
    feather: number;
    adaptive: boolean;
    styleOptions: CensorStyleOptions;
  }) => {
    if (!selectedMediaPath || isCensoringClip) return;
    setIsCensoringClip(true);
    setCensorProgress({
      jobId: '',
      status: 'processing',
      phase: 'starting',
      currentFrame: 0,
      totalFrames: 0,
      percent: 0,
      detectionsCount: 0,
      fps: 0,
      elapsedSec: 0,
      etaSec: 0,
    });
    try {
      const res = await censorVideo(
        {
          rootPath,
          mediaRelativePath: selectedMediaPath,
          style: config.style,
          shape: config.shape,
          targets: config.targets,
          scale: config.scale,
          margin: config.margin,
          feather: config.feather,
          adaptive: config.adaptive,
          styleOptions: config.styleOptions,
        },
        (progress) => {
          setCensorProgress(progress);
        }
      );
      const refreshed = await getVideoDetail({
        rootPath,
        videoRelativePath: video.relativePath,
      });
      onUpdateVideoDetail(refreshed.video);
      if (res.censoredRelativePath) {
        setSelectedMediaPath(res.censoredRelativePath);
      }
      showToast({
        type: 'success',
        title: 'Clip Censored',
        message: `Protected video created (${res.detectionsCount} sensitive frames censored in ${(res.elapsedMs / 1000).toFixed(1)}s).`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Video Censor Failed',
        message: err?.message || 'Failed to censor clip.',
      });
    } finally {
      setIsCensoringClip(false);
      setTimeout(() => setCensorProgress(null), 3000);
    }
  };

  useEffect(() => {
    setSelectedMediaPath(video.mainVideoPath);
  }, [video.mainVideoPath]);

  const mediaUrl = useMemo(() => {
    return `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
      selectedMediaPath,
    )}`;
  }, [rootPath, selectedMediaPath]);

  const posterUrl = useMemo(() => {
    if (video.thumbnailPath) {
      return `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
        video.thumbnailPath,
      )}`;
    }
    return `/api/media/thumbnail?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
      video.mainVideoPath,
    )}`;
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
      return (
        title.toLowerCase().includes(query) ||
        notes.toLowerCase().includes(query) ||
        path.toLowerCase().includes(query)
      );
    });
  }, [filteredClips, clipSearchQuery]);

  const handleSeek = (seconds: number) => {
    if (videoRef.current) {
      const vid = videoRef.current;
      const maxDur = vid.duration || duration || 0;
      const targetTime = Math.max(0, Math.min(maxDur, seconds));
      if ('fastSeek' in vid && typeof (vid as any).fastSeek === 'function') {
        try {
          (vid as any).fastSeek(targetTime);
        } catch {
          vid.currentTime = targetTime;
        }
      } else {
        vid.currentTime = targetTime;
      }
      setCurrentTime(targetTime);
    }
  };

  return (
    <div className="flex flex-col gap-6 min-h-[calc(100vh-5rem)] pb-8 animate-[rv-fade-up_0.35s_ease-out_both]">
      {/* ── Top Header Card — Breadcrumb, Title & Quick Spec Badges ────────────── */}
      <div className="rv-glass p-4 rounded-2xl border border-white/[0.08] shadow-[0_8px_32px_rgba(0,0,0,0.4)] flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Left: Back button + Title */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="rv-icon-btn shrink-0 hover:bg-white/10 hover:text-amber-400 transition-colors"
                title="Back to library"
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
                  className="rv-input rv-input-sm flex-1 min-w-0 font-medium text-sm text-slate-100 bg-black/40 focus:border-amber-500/60"
                  placeholder="Enter video title..."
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
              <div className="flex items-center gap-2.5 min-w-0 group">
                <h1 className="text-xl font-bold tracking-tight text-white truncate font-sans">
                  {videoDisplayTitle}
                </h1>
                <button
                  type="button"
                  onClick={handleStartRename}
                  className="opacity-60 group-hover:opacity-100 p-1 rounded-md hover:bg-white/10 text-slate-400 hover:text-amber-400 transition-all shrink-0"
                  title="Rename Video"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Right: Quick Action Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {!isMainPlaying && video.hasMainVideo !== false && (
              <button
                type="button"
                onClick={() => setSelectedMediaPath(video.mainVideoPath)}
                className="rv-btn rv-btn-primary rv-btn-sm shadow-md shadow-amber-500/20 animate-pulse"
              >
                <PlayCircle className="h-4 w-4" />
                <span>Play Main Source</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyPath}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-slate-300 transition-all"
              title="Copy relative path"
            >
              {copiedPath ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-400 font-mono">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-mono text-[11px] truncate max-w-[160px]">
                    {video.relativePath}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isRefreshingThumb}
              onClick={handleRefreshThumbnail}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/20 bg-amber-500/10 hover:bg-amber-500/20 text-xs font-medium text-amber-300 transition-all cursor-pointer"
              title="Generate new cover thumbnail at a random timestamp"
            >
              {isRefreshingThumb ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
              )}
              <span className="font-mono text-[11px]">New Cover</span>
            </button>

            <button
              type="button"
              disabled={isCensoringClip}
              onClick={handleOpenCensorModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-xs font-medium text-cyan-300 transition-all cursor-pointer disabled:opacity-50 shadow-sm"
              title="Configure and run AI censor detection on this active clip / video"
            >
              {isCensoringClip ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
                  <span className="font-mono text-[11px]">Censoring...</span>
                </>
              ) : (
                <>
                  <Shield className="h-3.5 w-3.5 text-cyan-400" />
                  <span className="font-mono text-[11px]">{isCurrentCensored ? 'Re-Censor' : 'Censor Clip'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Video Spec Badges Strip */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
          {/* Active View Badge */}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold tracking-wide border ${
              isMainPlaying
                ? video.hasMainVideo === false
                  ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                  : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                : 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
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
                    : `Clip ${activeClipIndex >= 0 ? activeClipIndex + 1 : ''} Selected`}
                </span>
              </>
            )}
          </span>

          {/* Resolution Badge */}
          {video.width && video.height && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-white/[0.05] text-slate-300 border border-white/10">
              <Monitor className="h-3 w-3 text-slate-400" />
              {video.width}×{video.height}
            </span>
          )}

          {/* Framerate Badge */}
          {video.framerate && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-white/[0.05] text-slate-300 border border-white/10">
              <SlidersHorizontal className="h-3 w-3 text-slate-400" />
              {parseFloat(video.framerate) ? `${parseFloat(video.framerate).toFixed(1)} fps` : video.framerate}
            </span>
          )}

          {/* Duration Badge */}
          {duration > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-white/[0.05] text-slate-300 border border-white/10">
              <Clock className="h-3 w-3 text-slate-400" />
              {formatDuration(duration)}
            </span>
          )}

          {/* Clips Counter Badge */}
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-purple-500/10 text-purple-300 border border-purple-500/30">
            <Layers className="h-3 w-3" />
            {filteredClips.length} {filteredClips.length === 1 ? 'Clip' : 'Clips'}
          </span>
        </div>
      </div>

      {/* ── Main 60% Left / 40% Right Side-by-Side Grid ──────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (60% width = 7 columns out of 12) */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* Active Video Censor Live Progress Banner */}
          {isCensoringClip && (
            <div className="relative overflow-hidden rounded-2xl p-4 bg-gradient-to-r from-slate-950 via-slate-900 to-cyan-950 border border-cyan-500/40 shadow-[0_12px_40px_rgba(6,182,212,0.25)] backdrop-blur-xl animate-[rv-fade-up_0.25s_ease-out]">
              <div className="absolute -inset-1 bg-cyan-500/10 blur-xl pointer-events-none" />
              
              <div className="relative z-10 flex flex-col gap-3">
                {/* Header row with Phase and Title */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-cyan-400 shadow-sm">
                      <Shield className="h-4 w-4 animate-pulse" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-cyan-200">
                          EraX NSFW Censor Engine
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          {censorProgress?.phase || 'Processing'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 truncate max-w-md">
                        Censoring: <span className="font-mono text-cyan-300">{selectedMediaPath.split('/').pop()}</span>
                      </p>
                    </div>
                  </div>

                  {/* Telemetry Pills */}
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    {censorProgress && censorProgress.fps > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-slate-200">
                        ⚡ {censorProgress.fps.toFixed(1)} FPS
                      </span>
                    )}
                    {censorProgress && censorProgress.detectionsCount > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 font-semibold">
                        🛡️ {censorProgress.detectionsCount} Detections
                      </span>
                    )}
                    {censorProgress && (
                      <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300">
                        ⏱️ Elapsed: {formatSeconds(censorProgress.elapsedSec)}
                        {censorProgress.etaSec > 0 ? ` · ETA: ${formatSeconds(censorProgress.etaSec)}` : ''}
                      </span>
                    )}
                  </div>
                </div>

                {/* Progress Bar Track */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-slate-300 font-medium">
                      {censorProgress?.totalFrames && censorProgress.totalFrames > 0
                        ? `Frame ${censorProgress.currentFrame} of ${censorProgress.totalFrames}`
                        : 'Extracting video frames & initializing model...'}
                    </span>
                    <span className="text-cyan-300 font-bold text-sm">
                      {(censorProgress?.percent || 0).toFixed(1)}%
                    </span>
                  </div>

                  {/* Outer Bar */}
                  <div className="h-3 w-full rounded-full bg-black/70 border border-cyan-500/30 p-0.5 overflow-hidden shadow-inner">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-teal-400 to-amber-400 shadow-[0_0_12px_rgba(6,182,212,0.8)] transition-all duration-250 ease-out"
                      style={{ width: `${Math.max(2, Math.min(100, censorProgress?.percent || 0))}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Enhanced Video Player Wrapper with Atmospheric Ambient Glow */}
          <div className="relative rounded-2xl p-1 bg-gradient-to-b from-white/[0.12] via-white/[0.04] to-white/[0.01] border border-white/[0.12] shadow-[0_24px_70px_rgba(0,0,0,0.85)] group">
            {/* Soft backdrop lighting effect */}
            <div className="absolute -inset-3 bg-gradient-to-r from-amber-500/15 via-purple-500/15 to-cyan-500/15 blur-3xl opacity-60 pointer-events-none rounded-3xl group-hover:opacity-80 transition-opacity duration-500" />

            {/* Top Bar Indicator above player */}
            <div className="relative z-10 flex flex-wrap items-center justify-between px-3 py-2 bg-black/60 backdrop-blur-md rounded-t-xl border-b border-white/[0.06] text-xs font-mono text-slate-300 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <span className="font-semibold tracking-wider text-[11px] uppercase text-slate-200 truncate">
                  {isMainPlaying ? 'Player — Main Source' : `Player — Clip ${activeClipIndex + 1}`}
                </span>
                <span className="text-[11px] text-slate-400 truncate max-w-[140px] hidden sm:inline">
                  ({selectedMediaPath.split('/').pop()})
                </span>
              </div>

              {/* Censored vs Original Tabs / Censor Action */}
              <div className="flex items-center gap-2 shrink-0">
                {companionCensoredExists ? (
                  <div className="flex items-center rounded-lg bg-black/50 border border-white/10 p-0.5 font-mono text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSelectedMediaPath(originalCompanionPath)}
                      className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                        !isCurrentCensored
                          ? 'bg-amber-400 text-black font-bold shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Original
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedMediaPath(censoredCompanionPath)}
                      className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                        isCurrentCensored
                          ? 'bg-cyan-500 text-white font-bold shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Shield className="h-3 w-3 text-cyan-200" />
                      <span>Censored</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isCensoringClip}
                    onClick={handleOpenCensorModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 text-[11px] font-mono font-medium transition-all cursor-pointer disabled:opacity-50"
                    title="Configure and generate a protected censored copy of this clip with EraX YOLO11"
                  >
                    {isCensoringClip ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
                        <span>Censoring Clip...</span>
                      </>
                    ) : (
                      <>
                        <Shield className="h-3.5 w-3.5 text-cyan-400" />
                        <span>Censor Clip</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Video Player Display */}
            <div className="relative z-10 rounded-b-xl overflow-hidden bg-black">
              {isMainPlaying && video.hasMainVideo === false ? (
                <div className="p-8 flex flex-col items-center justify-center text-center gap-4 min-h-[340px] bg-slate-950/90 border border-rose-500/20">
                  <div className="p-4 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400">
                    <VideoOff className="h-10 w-10" />
                  </div>
                  <div className="space-y-1.5 max-w-md">
                    <h3 className="text-base font-bold text-white font-sans">Main Video Source Unavailable</h3>
                    <p className="text-xs text-slate-400 leading-relaxed font-sans">
                      The full-length video was deleted to free up disk space. All extracted clips remain fully functional and saved.
                    </p>
                  </div>
                  {firstClip && (
                    <button
                      type="button"
                      onClick={() => setSelectedMediaPath(firstClip.mediaPath)}
                      className="rv-btn rv-btn-primary rv-btn-sm mt-2 shadow-md shadow-amber-500/20"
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
                />
              )}
            </div>
          </div>

          {/* Clip Scrubbing Timeline below player */}
          <div className="rv-glass p-4 rounded-2xl border border-white/[0.08] shadow-lg flex flex-col gap-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Clip Timeline & Range Markers
                </span>
              </div>
              <span className="text-[11px] text-slate-400 font-mono">
                Click markers to jump to clip segment
              </span>
            </div>
            <ClipTimeline
              duration={duration}
              currentTime={currentTime}
              clips={filteredClips}
              selectedMediaPath={selectedMediaPath}
              onSelectClip={setSelectedMediaPath}
              onSeek={handleSeek}
              onOpenSplitEditor={() => setIsEditingSegments(true)}
              bufferedRanges={bufferedRanges}
            />
          </div>
        </div>

        {/* Right Column (40% width = 5 columns out of 12) */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Auto-saving Metadata Panel */}
          <div className="rv-glass rounded-2xl border border-white/[0.08] shadow-lg overflow-hidden">
            <MetadataPanel
              rootPath={rootPath}
              video={video}
              selectedMediaPath={selectedMediaPath}
              globalTags={globalTags}
              onUpdateVideoDetail={onUpdateVideoDetail}
              onDeleteVideo={onDeleteVideo}
              onSelectMainVideo={() => setSelectedMediaPath(video.mainVideoPath)}
              libraryConfig={libraryConfig}
              onCensorClip={handleOpenCensorModal}
              isCensoringClip={isCensoringClip}
              censorProgress={censorProgress}
            />
          </div>

          {/* Polished Clip Rail / Segment Editor */}
          <div className="rv-glass p-4 rounded-2xl border border-white/[0.08] shadow-lg flex flex-col gap-4">
            {/* Header & Mode Switcher */}
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3 gap-2">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
                  <Scissors className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-sans text-sm font-bold text-slate-100">
                      {isEditingSegments ? 'Segment Split Log' : 'Clips Index'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-white/[0.08] text-slate-300">
                      {filteredClips.length}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    {isEditingSegments
                      ? 'Mark start and end points to cut segments.'
                      : 'Browse and replay extracted reference clips.'}
                  </p>
                </div>
              </div>

              {!isEditingSegments ? (
                <button
                  type="button"
                  onClick={() => setIsEditingSegments(true)}
                  className="rv-btn rv-btn-primary rv-btn-sm shrink-0 shadow-sm"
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
                  <span>Close Editor</span>
                </button>
              )}
            </div>

            {/* Search filter input if clips > 3 */}
            {!isEditingSegments && filteredClips.length > 3 && (
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={clipSearchQuery}
                  onChange={(e) => setClipSearchQuery(e.target.value)}
                  placeholder="Filter clips by title or notes..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl text-xs bg-black/40 border border-white/10 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50"
                />
              </div>
            )}

            {/* Content area: Split Editor vs Clips List vs Empty State */}
            {isEditingSegments ? (
              <SplitPlanEditor
                rootPath={rootPath}
                video={video}
                globalTags={globalTags}
                currentTime={currentTime}
                videoRef={videoRef}
                onSaveSuccess={async () => {
                  try {
                    const result = await getVideoDetail({
                      rootPath,
                      videoRelativePath: video.relativePath,
                    });
                    onUpdateVideoDetail(result.video);
                    setIsEditingSegments(false);
                  } catch {
                    setIsEditingSegments(false);
                  }
                }}
                onCancel={() => setIsEditingSegments(false)}
              />
            ) : filteredClips.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-6 text-center">
                <div className="p-3 rounded-full bg-white/[0.05] text-slate-400 border border-white/10">
                  <Film className="h-6 w-6 text-amber-400" />
                </div>
                <div className="space-y-1">
                  <span className="font-semibold text-xs text-slate-200">
                    No Reference Clips Extracted
                  </span>
                  <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                    Split this video into shorter motion loops or action timestamps to build your reference clip index.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditingSegments(true)}
                  className="rv-btn rv-btn-primary rv-btn-sm mt-1"
                >
                  <Scissors className="h-3.5 w-3.5" />
                  <span>Create First Clip</span>
                </button>
              </div>
            ) : searchedClips.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No clips matched "{clipSearchQuery}"
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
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
        </div>
      </div>

      {/* Censor Video Configuration Modal */}
      {isCensorConfigModalOpen && (
        <CensorVideoModal
          isOpen={isCensorConfigModalOpen}
          onClose={() => setIsCensorConfigModalOpen(false)}
          rootPath={rootPath}
          mediaRelativePath={selectedMediaPath}
          videoTitle={videoDisplayTitle}
          posterUrl={posterUrl}
          duration={duration}
          width={video.width}
          height={video.height}
          framerate={video.framerate}
          onStartCensor={handleStartCensorWithConfig}
        />
      )}
    </div>
  );
}