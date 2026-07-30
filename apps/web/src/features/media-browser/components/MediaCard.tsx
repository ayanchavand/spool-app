import React, { useState, useRef, useEffect } from "react";
import type { MediaCardProps } from "./types";
import { captureFrame, ApiError } from "../../../lib/api";
import { IconButton, Badge } from "../../../components/ui";
import { 
  Play, 
  Pause, 
  Volume2, 
  VolumeX, 
  Camera, 
  Tag, 
  Copy, 
  FolderPlus, 
  Trash2, 
  ChevronUp, 
  ChevronDown,
  AlertTriangle,
  Check,
  Loader2
} from "lucide-react";

function buildMediaUrl(rootPath: string, relativePath: string): string {
  return `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(relativePath)}`;
}

export function MediaCard({
  item,
  rootPath,
  exitDirection,
  onAnimationEnd,
  isMuted,
  onToggleMute,
  index,
  onNext,
  onPrev,
  onDelete,
  onToggleFilter,
  onCategorize,
  onEditTags,
}: MediaCardProps) {
  const url = buildMediaUrl(rootPath, item.relativePath);
  const isVideo = item.type === "video";
  const isGif = item.type === "gif";
  const [loaded, setLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [isLandscape, setIsLandscape] = useState(false);
  const [mediaAspectRatio, setMediaAspectRatio] = useState<number | null>(null);
  const [isMobile, setIsMobile] = useState(typeof window !== "undefined" ? window.innerWidth <= 640 : false);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardSize, setCardSize] = useState({ width: 0, height: 0 });

  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureResult, setCaptureResult] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function togglePlayPause() {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play().catch(() => {});
    } else {
      videoRef.current.pause();
    }
  }

  async function handleCaptureFrame() {
    if (!videoRef.current) return;
    setIsCapturing(true);
    setCaptureError(null);
    setCaptureResult(null);

    if (!videoRef.current.paused) {
      videoRef.current.pause();
    }

    try {
      const response = await captureFrame({
        rootPath,
        mediaPath: item.relativePath,
        timestamp: videoRef.current.currentTime,
      });
      setCaptureResult(response.savedPath);
      setTimeout(() => {
        setCaptureResult(null);
      }, 4000);
    } catch (err) {
      setCaptureError(err instanceof ApiError ? err.message : "Failed to capture frame.");
      setTimeout(() => {
        setCaptureError(null);
      }, 5000);
    } finally {
      setIsCapturing(false);
    }
  }

  useEffect(() => {
    function handleResize() {
      setIsMobile(window.innerWidth <= 640);
    }
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (!cardRef.current) return;
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setCardSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    resizeObserver.observe(cardRef.current);
    return () => resizeObserver.disconnect();
  }, [loaded]);

  const mediaStyle: React.CSSProperties = (isMobile && isLandscape)
    ? {
        position: "absolute",
        width: `${cardSize.height}px`,
        height: `${cardSize.width}px`,
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%) rotate(90deg)",
        objectFit: "contain",
      }
    : {
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        objectFit: isLandscape ? "contain" : "cover",
      };

  const exitStyle: React.CSSProperties =
    exitDirection === "up"
      ? {
          transform: "translateY(-120%)",
          opacity: 0,
          transition: "transform 0.35s cubic-bezier(0.4,0,0.2,1), opacity 0.3s ease",
        }
      : exitDirection === "down"
        ? {
            transform: "translateY(120%)",
            opacity: 0,
            transition: "transform 0.35s cubic-bezier(0.4,0,0.2,1), opacity 0.3s ease",
          }
        : {};

  const fileName = item.relativePath.split("/").pop() ?? "";

  return (
    <div
      className="tiktok-card-container transition-all"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", item.relativePath);
      }}
      style={{ ...exitStyle }}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && exitDirection !== null && e.propertyName === "transform") {
          onAnimationEnd();
        }
      }}
    >
      {/* Loading Skeleton */}
      {!loaded && !imgError && (
        <div className="absolute inset-4 rounded-2xl overflow-hidden bg-white/[0.03] animate-pulse" />
      )}

      {/* Error display */}
      {imgError && (
        <div className="flex flex-col items-center justify-center gap-2 p-6 text-center text-red-400">
          <AlertTriangle className="w-8 h-8" />
          <p className="font-mono text-xs text-white/40 max-w-[240px]">
            Could not load: {fileName}
          </p>
        </div>
      )}

      <div
        ref={cardRef}
        className="tiktok-card relative rounded-2xl overflow-hidden bg-surface-2 border border-white/10 shadow-2xl"
        style={{
          opacity: loaded ? 1 : 0,
          maxWidth: (!isMobile && isLandscape) ? "100%" : undefined,
          height: "calc(100% - 32px)",
          aspectRatio: (!isMobile && isLandscape && mediaAspectRatio) ? `${mediaAspectRatio}` : undefined,
        }}
      >
        {isVideo ? (
          <video
            ref={videoRef}
            key={url}
            src={url}
            autoPlay
            loop
            preload="metadata"
            muted={isMuted}
            playsInline
            onPlay={() => setIsPaused(false)}
            onPause={() => setIsPaused(true)}
            onClick={(e) => {
              e.stopPropagation();
              togglePlayPause();
            }}
            onLoadedMetadata={(e) => {
              const video = e.currentTarget;
              if (video.videoWidth && video.videoHeight) {
                setIsLandscape(video.videoWidth > video.videoHeight);
                setMediaAspectRatio(video.videoWidth / video.videoHeight);
              }
              setLoaded(true);
            }}
            onCanPlay={() => setLoaded(true)}
            onLoadedData={() => setLoaded(true)}
            onError={() => {
              setLoaded(false);
              setImgError(true);
            }}
            style={{
              ...mediaStyle,
              cursor: "pointer",
            }}
          />
        ) : (
          <img
            key={url}
            src={url}
            alt={fileName}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth && img.naturalHeight) {
                setIsLandscape(img.naturalWidth > img.naturalHeight);
                setMediaAspectRatio(img.naturalWidth / img.naturalHeight);
              }
              setLoaded(true);
            }}
            onError={() => {
              setLoaded(false);
              setImgError(true);
            }}
            style={mediaStyle}
            loading="eager"
            decoding="async"
          />
        )}

        {/* Frame Capture Feedback */}
        {(captureResult || captureError || isCapturing) && (
          <div className="absolute top-5 left-5 z-40 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-black/60 backdrop-blur-md border border-white/10 text-xs font-mono shadow-xl animate-fadeIn">
            {isCapturing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
            ) : captureError ? (
              <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
            ) : (
              <Check className="w-3.5 h-3.5 text-green-400" />
            )}
            <span className={captureError ? "text-red-400" : "text-emerald-400"}>
              {isCapturing
                ? "Capturing frame..."
                : captureResult
                ? `Saved: ${captureResult.split("/").pop()}`
                : `Error: ${captureError}`}
            </span>
          </div>
        )}

        {/* Bottom Metadata Info */}
        <div className="absolute bottom-6 left-6 right-20 text-white z-20 pointer-events-none flex flex-col items-start drop-shadow-md">
          <p className="font-mono text-xs font-semibold truncate w-full">
            {fileName}
          </p>
          <p className="font-mono text-[10px] text-white/60 mt-1 truncate w-full">
            {item.relativePath}
          </p>
          {item.tags && item.tags.length > 0 && (
            <div className="flex items-center gap-1.5 mt-2 flex-wrap pointer-events-auto max-h-16 overflow-y-auto custom-scrollbar">
              {item.tags.map((tag, idx) => (
                <Badge key={idx} variant="accent" className="text-[10px] px-2 py-0.5">
                  <Tag className="w-2.5 h-2.5 mr-1 inline-block" />
                  {tag.split("/").join(" > ")}
                </Badge>
              ))}
            </div>
          )}
        </div>

        {/* Action Bar (Right Side) */}
        <div className="absolute right-4 bottom-[15%] flex flex-col items-center gap-3 z-30">
          {/* Index Pill */}
          <Badge variant="accent" className="w-9 h-9 rounded-full flex items-center justify-center p-0 font-mono text-xs shadow-lg">
            {index + 1}
          </Badge>

          {/* Filter toggle */}
          <IconButton
            icon={<Tag size={16} />}
            label="Filter by tags"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFilter();
            }}
            className="w-10 h-10 rounded-full bg-black/60 backdrop-blur-md border border-white/20 hover:scale-110 transition-transform"
          />

          {/* Play / Pause toggle */}
          {isVideo && (
            <IconButton
              icon={isPaused ? <Play size={16} /> : <Pause size={16} />}
              label={isPaused ? "Play video" : "Pause video"}
              active={isPaused}
              onClick={(e) => {
                e.stopPropagation();
                togglePlayPause();
              }}
              className="w-10 h-10 rounded-full backdrop-blur-md border border-white/20 hover:scale-110 transition-transform"
            />
          )}

          {/* Capture Frame */}
          {isVideo && (
            <IconButton
              icon={<Camera size={16} />}
              label="Pause & capture current frame"
              disabled={isCapturing}
              onClick={(e) => {
                e.stopPropagation();
                handleCaptureFrame();
              }}
              className="w-10 h-10 rounded-full backdrop-blur-md border border-white/20 hover:scale-110 transition-transform"
            />
          )}

          {/* Mute toggle */}
          {isVideo && (
            <IconButton
              icon={isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              label={isMuted ? "Unmute" : "Mute"}
              onClick={(e) => {
                e.stopPropagation();
                onToggleMute();
              }}
              className="w-10 h-10 rounded-full bg-black/60 backdrop-blur-md border border-white/20 hover:scale-110 transition-transform"
            />
          )}

          {/* Copy path */}
          <IconButton
            icon={copied ? <Check size={16} /> : <Copy size={16} />}
            label={copied ? "Copied!" : "Copy path"}
            onClick={(e) => {
              e.stopPropagation();
              navigator.clipboard.writeText(item.relativePath);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="w-10 h-10 rounded-full bg-black/60 backdrop-blur-md border border-white/20 hover:scale-110 transition-transform"
          />

          {/* Categorize Folder */}
          <IconButton
            icon={<FolderPlus size={16} />}
            label="Categorize Folder (C)"
            onClick={(e) => {
              e.stopPropagation();
              onCategorize();
            }}
            className="w-10 h-10 rounded-full bg-black/60 backdrop-blur-md border border-white/20 hover:scale-110 transition-transform"
          />

          {/* Edit Sidecar Tags */}
          {onEditTags && (
            <IconButton
              icon={<Tag size={16} />}
              label="Edit Sidecar Tags (T)"
              onClick={(e) => {
                e.stopPropagation();
                onEditTags();
              }}
              className="w-10 h-10 rounded-full bg-amber-500/20 text-amber-300 backdrop-blur-md border border-amber-500/40 hover:scale-110 transition-transform"
            />
          )}

          {/* Delete */}
          <IconButton
            icon={<Trash2 size={16} />}
            label="Delete media asset"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="w-10 h-10 rounded-full backdrop-blur-md border border-red-500/40 text-red-400 hover:scale-110 transition-transform"
          />

          {/* Prev item */}
          <IconButton
            icon={<ChevronUp size={16} />}
            label="Previous (ArrowUp)"
            onClick={(e) => {
              e.stopPropagation();
              onPrev();
            }}
            className="w-10 h-10 rounded-full bg-black/60 backdrop-blur-md border border-white/20 hover:scale-110 transition-transform"
          />

          {/* Next item */}
          <IconButton
            icon={<ChevronDown size={16} />}
            label="Next (ArrowDown)"
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
            className="w-10 h-10 rounded-full bg-black/60 backdrop-blur-md border border-white/20 hover:scale-110 transition-transform"
          />
        </div>

        {/* Top Type Badges */}
        <div className="absolute top-5 right-5 flex items-center gap-2 z-30">
          {isGif && (
            <Badge variant="accent" className="font-mono text-[9px] uppercase font-bold tracking-wider">
              GIF
            </Badge>
          )}
          {isVideo && (
            <Badge variant="info" className="font-mono text-[9px] uppercase font-bold tracking-wider">
              LOOP
            </Badge>
          )}
        </div>
      </div>
    </div>
  );
}
