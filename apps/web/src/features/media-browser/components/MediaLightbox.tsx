import React, { useState, useEffect, useRef } from "react";
import type { ScannedMediaItem } from "@reference-vault/shared";
import { Dialog, Button, IconButton, Badge } from "../../../components/ui";
import { captureFrame, ApiError } from "../../../lib/api";
import { 
  ChevronLeft, 
  ChevronRight, 
  X, 
  Info, 
  Camera, 
  Trash2, 
  Copy, 
  Tag as TagIcon,
  Check,
  AlertTriangle,
  Loader2
} from "lucide-react";

interface MediaLightboxProps {
  item: ScannedMediaItem | null;
  items: ScannedMediaItem[];
  rootPath: string;
  isOpen: boolean;
  onClose: () => void;
  onSelectIndex: (index: number) => void;
  onDelete?: (item: ScannedMediaItem) => void;
}

function buildMediaUrl(rootPath: string, relativePath: string): string {
  return `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(relativePath)}`;
}

export function MediaLightbox({
  item,
  items,
  rootPath,
  isOpen,
  onClose,
  onSelectIndex,
  onDelete,
}: MediaLightboxProps) {
  const [showInfo, setShowInfo] = useState(true);
  const [copied, setCopied] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureFeedback, setCaptureFeedback] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const currentIndex = items.findIndex((i) => i.relativePath === item?.relativePath);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < items.length - 1;

  const handlePrev = () => {
    if (hasPrev) onSelectIndex(currentIndex - 1);
  };

  const handleNext = () => {
    if (hasNext) onSelectIndex(currentIndex + 1);
  };

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNext();
      } else if (e.key === "i" || e.key === "I") {
        setShowInfo((prev) => !prev);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, currentIndex, items.length]);

  if (!item) return null;

  const url = buildMediaUrl(rootPath, item.relativePath);
  const isVideo = item.type === "video";
  const isGif = item.type === "gif";
  const fileName = item.relativePath.split("/").pop() ?? "";

  async function handleCaptureFrame() {
    if (!videoRef.current) return;
    setIsCapturing(true);
    setCaptureError(null);
    setCaptureFeedback(null);

    try {
      const response = await captureFrame({
        rootPath,
        mediaPath: item!.relativePath,
        timestamp: videoRef.current.currentTime,
      });
      setCaptureFeedback(`Frame saved to ${response.savedPath.split("/").pop()}`);
      setTimeout(() => setCaptureFeedback(null), 4000);
    } catch (err) {
      setCaptureError(err instanceof ApiError ? err.message : "Frame capture failed");
      setTimeout(() => setCaptureError(null), 4000);
    } finally {
      setIsCapturing(false);
    }
  }

  return (
    <Dialog open={isOpen} onClose={onClose} title="" maxWidth="90vw">
      <div className="relative w-full h-[85vh] flex flex-col md:flex-row bg-surface-0 rounded-xl overflow-hidden">
        {/* Main Media Viewport */}
        <div className="relative flex-1 bg-black flex items-center justify-center overflow-hidden">
          {isVideo ? (
            <video
              ref={videoRef}
              key={url}
              src={url}
              controls
              autoPlay
              className="max-w-full max-h-full object-contain"
            />
          ) : (
            <img
              key={url}
              src={url}
              alt={fileName}
              className="max-w-full max-h-full object-contain select-none"
            />
          )}

          {/* Navigation Controls */}
          {hasPrev && (
            <button
              onClick={handlePrev}
              className="absolute left-4 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-black/60 hover:bg-amber-500/80 text-white hover:text-black flex items-center justify-center transition-all border border-white/10 shadow-2xl backdrop-blur-md"
              title="Previous item (Left Arrow)"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
          )}

          {hasNext && (
            <button
              onClick={handleNext}
              className="absolute right-4 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-black/60 hover:bg-amber-500/80 text-white hover:text-black flex items-center justify-center transition-all border border-white/10 shadow-2xl backdrop-blur-md"
              title="Next item (Right Arrow)"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          )}

          {/* Top Bar Overlay */}
          <div className="absolute top-4 left-4 right-4 flex items-center justify-between z-10 pointer-events-none">
            <div className="flex items-center gap-2 pointer-events-auto">
              <Badge variant="default" className="font-mono text-xs">
                {currentIndex + 1} / {items.length}
              </Badge>
              {isGif && <Badge variant="accent">GIF</Badge>}
              {isVideo && <Badge variant="info">VIDEO</Badge>}
            </div>

            <div className="flex items-center gap-2 pointer-events-auto">
              {isVideo && (
                <IconButton
                  icon={isCapturing ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
                  label="Capture Frame"
                  disabled={isCapturing}
                  onClick={handleCaptureFrame}
                />
              )}

              <IconButton
                icon={<Info size={16} />}
                label="Toggle Details (I)"
                active={showInfo}
                onClick={() => setShowInfo(!showInfo)}
              />

              <IconButton
                icon={<X size={16} />}
                label="Close (Esc)"
                onClick={onClose}
              />
            </div>
          </div>

          {/* Feedback Toast */}
          {(captureFeedback || captureError) && (
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-surface-3 border border-white/10 px-4 py-2 rounded-lg backdrop-blur-md shadow-2xl flex items-center gap-2 font-mono text-xs z-20">
              {captureError ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-red-400" />
                  <span className="text-red-300">{captureError}</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span className="text-emerald-300">{captureFeedback}</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Sidebar Info Drawer */}
        {showInfo && (
          <div className="w-full md:w-80 bg-surface-1 border-t md:border-t-0 md:border-l border-white/10 p-6 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-6">
              <div>
                <h3 className="font-mono font-bold text-sm text-white break-all">
                  {fileName}
                </h3>
                <p className="font-mono text-xs text-white/40 mt-1 break-all">
                  {item.relativePath}
                </p>
              </div>

              {item.tags && item.tags.length > 0 && (
                <div>
                  <h4 className="font-mono text-[10px] uppercase tracking-wider text-white/40 mb-2">
                    Tags & Hierarchy
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {item.tags.map((t, idx) => (
                      <Badge key={idx} variant="accent">
                        <TagIcon className="w-3 h-3 mr-1 inline-block" />
                        {t}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-6 border-t border-white/10 space-y-3">
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-center"
                onClick={() => {
                  navigator.clipboard.writeText(item.relativePath);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400 mr-2" /> : <Copy className="w-4 h-4 mr-2" />}
                {copied ? "Path Copied" : "Copy Path"}
              </Button>

              {onDelete && (
                confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="danger"
                      size="sm"
                      className="flex-1 justify-center"
                      onClick={() => {
                        onDelete(item);
                        setConfirmDelete(false);
                      }}
                    >
                      Confirm Delete
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmDelete(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-center text-red-400 hover:text-red-300 hover:bg-red-500/10"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    Delete Asset
                  </Button>
                )
              )}
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
