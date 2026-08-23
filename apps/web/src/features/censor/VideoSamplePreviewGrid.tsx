import React, { useState } from "react";
import {
  Sparkles,
  Eye,
  Sliders,
  Maximize2,
  X,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { Badge, Button } from "../../components/ui";
import { BeforeAfterSlider } from "../../components/ui/BeforeAfterSlider";
import type { VideoSampleFrame } from "@reference-vault/shared";

interface VideoSamplePreviewGridProps {
  samples: VideoSampleFrame[];
  isLoading?: boolean;
  onRefresh?: () => void;
}

export function VideoSamplePreviewGrid({
  samples,
  isLoading,
  onRefresh,
}: VideoSamplePreviewGridProps) {
  const [activeModalSample, setActiveModalSample] = useState<VideoSampleFrame | null>(null);
  const [showOriginalIndices, setShowOriginalIndices] = useState<Set<number>>(new Set());

  const toggleShowOriginal = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setShowOriginalIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  if (samples.length === 0 && !isLoading) {
    return null;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-cyan-400" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Test Censor Previews ({samples.length} Sample Frames)
          </h4>
        </div>
        {onRefresh && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            disabled={isLoading}
            className="text-xs text-[var(--text-tertiary)] hover:text-cyan-400 h-7 px-2"
          >
            {isLoading ? "Generating..." : "Re-test Previews"}
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-8 bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-xl items-center justify-center text-center">
          <div className="col-span-full flex flex-col items-center justify-center gap-3 py-6">
            <div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              Extracting and Censoring Test Frames...
            </p>
            <p className="text-xs text-[var(--text-tertiary)]">
              Sampling representative moments across the video duration
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {samples.map((sample, idx) => {
            const isShowingOriginal = showOriginalIndices.has(idx);
            const detectionsCount = sample.detectionsCount || 0;
            const detClasses = Array.from(
              new Set((sample.detections || []).map((d) => d.class))
            );

            return (
              <div
                key={sample.frameIndex || idx}
                className="group relative bg-[var(--surface-1)] border border-[var(--border-subtle)] hover:border-cyan-500/50 rounded-xl overflow-hidden shadow-sm transition-all duration-200 cursor-pointer flex flex-col"
                onClick={() => setActiveModalSample(sample)}
              >
                {/* Frame Image Canvas */}
                <div className="relative aspect-video w-full bg-black/60 overflow-hidden select-none">
                  <img
                    src={isShowingOriginal ? sample.originalUrl : sample.censoredUrl}
                    alt={`Sample at ${sample.timestampFormatted}`}
                    className="w-full h-full object-contain"
                  />

                  {/* Timestamp Badge */}
                  <div className="absolute top-2 left-2 z-10">
                    <span className="px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[11px] font-mono font-medium text-white/90 shadow-sm border border-white/10">
                      {sample.timestampFormatted}
                    </span>
                  </div>

                  {/* Detection Count Badge */}
                  <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
                    {detectionsCount > 0 ? (
                      <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 backdrop-blur-md text-[11px] font-medium text-cyan-300 border border-cyan-500/30 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-cyan-400" />
                        <span>
                          {detectionsCount} {detClasses.length > 0 ? `(${detClasses.join(", ")})` : "censored"}
                        </span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-md text-[11px] font-medium text-[var(--text-tertiary)] border border-white/5">
                        Clean / 0 dets
                      </span>
                    )}
                  </div>

                  {/* Hover Controls */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-end justify-between p-2.5">
                    <button
                      type="button"
                      onClick={(e) => toggleShowOriginal(idx, e)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium backdrop-blur-md border transition-all flex items-center gap-1.5 ${
                        isShowingOriginal
                          ? "bg-amber-500/30 text-amber-200 border-amber-500/50"
                          : "bg-black/70 text-white/90 border-white/20 hover:bg-black/90"
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isShowingOriginal ? "Showing Original" : "Hold for Original"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveModalSample(sample);
                      }}
                      className="p-1.5 rounded-md bg-black/70 text-white/90 border border-white/20 hover:bg-black/90 hover:text-cyan-400 transition-colors"
                      title="Inspect with Slider"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Footer metadata */}
                <div className="px-3 py-2 bg-[var(--surface-2)]/60 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span className="text-[11px] text-[var(--text-tertiary)]">
                    Frame #{sample.frameIndex}
                  </span>
                  <span className="text-[11px] font-medium text-cyan-400/90 group-hover:underline">
                    Click to inspect slider →
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detailed Modal Inspection Dialog */}
      {activeModalSample && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setActiveModalSample(null)}
        >
          <div
            className="relative w-full max-w-4xl bg-[var(--surface-1)] border border-[var(--border-subtle)] rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--surface-2)]">
              <div className="flex items-center gap-3">
                <span className="font-semibold text-sm text-[var(--text-primary)]">
                  Sample Frame Inspection ({activeModalSample.timestampFormatted})
                </span>
                <span className="text-xs text-[var(--text-tertiary)] font-mono">
                  Frame #{activeModalSample.frameIndex}
                </span>
                {activeModalSample.detectionsCount > 0 && (
                  <Badge variant="default" className="text-xs bg-cyan-500/20 text-cyan-300 border-cyan-500/30">
                    {activeModalSample.detectionsCount} target(s) censored
                  </Badge>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveModalSample(null)}
                className="p-1 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body: Interactive Slider */}
            <div className="p-5 flex-1 overflow-auto flex flex-col items-center justify-center bg-black/40">
              <div className="w-full max-w-3xl aspect-video rounded-xl overflow-hidden border border-white/10 shadow-lg">
                <BeforeAfterSlider
                  beforeSrc={activeModalSample.originalUrl}
                  afterSrc={activeModalSample.censoredUrl}
                  className="w-full h-full"
                />
              </div>
              <p className="mt-3 text-xs text-[var(--text-tertiary)]">
                Drag the center slider left/right to compare original vs censored quality.
              </p>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--surface-2)] flex items-center justify-between">
              <span className="text-xs text-[var(--text-tertiary)]">
                {activeModalSample.detections && activeModalSample.detections.length > 0
                  ? `Detections: ${activeModalSample.detections.map((d) => `${d.class} (${d.conf})`).join(", ")}`
                  : "No explicit targets detected in this frame."}
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setActiveModalSample(null)}
              >
                Close Inspection
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
