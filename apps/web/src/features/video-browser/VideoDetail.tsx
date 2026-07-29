import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { VideoDetail as VideoDetailType, LibraryConfig } from '@reference-vault/shared';
import { getVideoDetail } from '../../lib/api';
import { VideoPlayer } from './components/VideoPlayer';
import { MetadataPanel } from './components/MetadataPanel';
import { ClipTimeline } from './components/ClipTimeline';
import { ClipCard } from './components/ClipCard';
import { SplitPlanEditor } from './components/SplitPlanEditor';
import { Scissors, Film, PlayCircle, ArrowLeft } from 'lucide-react';

interface VideoDetailProps {
  rootPath: string;
  video: VideoDetailType;
  globalTags: string[];
  onUpdateVideoDetail(updatedVideo: VideoDetailType): void;
  onDeleteVideo(): void;
  libraryConfig?: LibraryConfig;
  onBack?: () => void;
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
  const [isEditingSegments, setIsEditingSegments] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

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

  const isMainPlaying = selectedMediaPath === video.mainVideoPath;

  const handleSeek = (seconds: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = seconds;
      setCurrentTime(seconds);
    }
  };

  return (
    <div className="flex flex-col gap-4 p-4 lg:p-6 min-h-[calc(100vh-5rem)] bg-[var(--surface-0)] text-[var(--color-text-primary)]">
      {/* Top Breadcrumb & Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[var(--border-default)]">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="p-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] transition"
              title="Back to library"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2 w-2 rounded-full bg-[var(--color-accent)] shadow-[0_0_8px_rgba(245,158,11,0.6)]" />
            <div className="min-w-0">
              <span className="font-mono text-[0.62rem] uppercase tracking-widest text-[var(--color-accent)] font-semibold">
                Library / Video Detail
              </span>
              <h1 className="text-base font-semibold text-[var(--color-text-primary)] truncate max-w-xl">
                {videoDisplayTitle}
              </h1>
            </div>
          </div>
        </div>

        {!isMainPlaying && (
          <button
            type="button"
            onClick={() => setSelectedMediaPath(video.mainVideoPath)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-accent)] text-xs font-semibold text-[#0A0B0D] hover:bg-[var(--color-accent-hover)] transition"
          >
            <PlayCircle className="h-4 w-4" />
            <span>Play Main Video</span>
          </button>
        )}
      </div>

      {/* 60% Left / 40% Right Side-by-Side Layout Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (60% width = 7 columns out of 12) */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          {/* Video Player */}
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
            videoRef={videoRef}
          />

          {/* Clip Scrubbing Timeline below player */}
          <ClipTimeline
            duration={duration}
            currentTime={currentTime}
            clips={filteredClips}
            selectedMediaPath={selectedMediaPath}
            onSelectClip={setSelectedMediaPath}
            onSeek={handleSeek}
            onOpenSplitEditor={() => setIsEditingSegments(true)}
          />
        </div>

        {/* Right Column (40% width = 5 columns out of 12) */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          {/* Auto-saving Metadata Panel */}
          <MetadataPanel
            rootPath={rootPath}
            video={video}
            selectedMediaPath={selectedMediaPath}
            globalTags={globalTags}
            onUpdateVideoDetail={onUpdateVideoDetail}
            onDeleteVideo={onDeleteVideo}
            onSelectMainVideo={() => setSelectedMediaPath(video.mainVideoPath)}
            libraryConfig={libraryConfig}
          />

          {/* Clip Rail / Segment Editor */}
          <div className="flex flex-col gap-3 p-4 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-2)]">
            <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
              <div>
                <span className="font-mono text-[0.62rem] uppercase tracking-widest text-[var(--color-accent)] font-semibold">
                  {isEditingSegments ? 'Segment Log' : 'Clips Index'}
                </span>
                <p className="text-xs text-[var(--color-text-tertiary)]">
                  {isEditingSegments ? 'Mark start/end points to split.' : 'Select a clip to play.'}
                </p>
              </div>

              {!isEditingSegments ? (
                <button
                  type="button"
                  onClick={() => setIsEditingSegments(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-3)] text-xs font-semibold text-[var(--color-accent)] hover:border-[var(--color-accent)] transition"
                >
                  <Scissors className="h-3.5 w-3.5" />
                  <span>Create Clips</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditingSegments(false)}
                  className="text-xs font-mono text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]"
                >
                  Close Split Editor
                </button>
              )}
            </div>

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
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-default)] px-4 py-8 text-center">
                <Film className="h-8 w-8 text-[var(--color-text-ghost)] mb-1" />
                <span className="font-mono text-[0.65rem] uppercase tracking-widest text-[var(--color-text-tertiary)]">
                  No Clips Extracted
                </span>
                <p className="text-xs text-[var(--color-text-ghost)]">
                  Use "Create Clips" above to split this video into reusable reference segments.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {filteredClips.map((clip, index) => (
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
    </div>
  );
}