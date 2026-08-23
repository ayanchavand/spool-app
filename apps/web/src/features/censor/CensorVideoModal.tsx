import React, { useState, useEffect } from "react";
import {
  Shield,
  Film,
  Check,
  Play,
  Clock,
  Monitor,
  SlidersHorizontal,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import {
  Dialog,
  Button,
  Badge,
} from "../../components/ui";
import { fetchCensorStatus, sampleVideoCensor } from "../../lib/api";
import type {
  CensorStyle,
  CensorShape,
  CensorTarget,
  CensorStatusResponse,
  CensorStyleOptions,
  VideoSampleFrame,
  CensorPreset,
  CensorPresetConfig,
} from "@reference-vault/shared";
import { CENSOR_STYLES } from "./CensorModal";
import { CensorStyleCustomizer, DEFAULT_STYLE_OPTIONS } from "./CensorStyleCustomizer";
import { VideoSamplePreviewGrid } from "./VideoSamplePreviewGrid";
import { CensorPresetPicker } from "./CensorPresetPicker";

interface CensorVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  rootPath: string;
  mediaRelativePath: string;
  videoTitle?: string;
  posterUrl?: string;
  duration?: number;
  width?: number;
  height?: number;
  framerate?: string;
  onStartCensor: (config: {
    style: CensorStyle;
    shape: CensorShape;
    targets: CensorTarget[];
    scale: number;
    margin: number;
    feather: number;
    adaptive: boolean;
    styleOptions: CensorStyleOptions;
  }) => void;
}

export function CensorVideoModal({
  isOpen,
  onClose,
  rootPath,
  mediaRelativePath,
  videoTitle,
  posterUrl,
  duration,
  width,
  height,
  framerate,
  onStartCensor,
}: CensorVideoModalProps) {
  const [selectedStyle, setSelectedStyle] = useState<CensorStyle>(() => {
    try {
      return (localStorage.getItem("reference-vault.default-censor-style") as CensorStyle) || "blur";
    } catch {
      return "blur";
    }
  });
  const [selectedShape, setSelectedShape] = useState<CensorShape>("ellipse");
  const [selectedTargets, setSelectedTargets] = useState<CensorTarget[]>(["all"]);
  const [scale, setScale] = useState(1.0);
  const [margin, setMargin] = useState(0.12);
  const [feather, setFeather] = useState(0.25);
  const [adaptive, setAdaptive] = useState(true);
  const [styleOptions, setStyleOptions] = useState<CensorStyleOptions>(() => DEFAULT_STYLE_OPTIONS["blur"]);

  const [sampleCount, setSampleCount] = useState(6);
  const [sampleFrames, setSampleFrames] = useState<VideoSampleFrame[]>([]);
  const [isLoadingSamples, setIsLoadingSamples] = useState(false);
  const [sampleError, setSampleError] = useState<string | null>(null);

  const [engineStatus, setEngineStatus] = useState<CensorStatusResponse | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSampleFrames([]);
      setSampleError(null);
      fetchCensorStatus()
        .then((s) => setEngineStatus(s))
        .catch(() => setEngineStatus(null));
    }
  }, [isOpen, mediaRelativePath]);

  const handleSelectStyle = (newStyle: CensorStyle) => {
    setSelectedStyle(newStyle);
    setStyleOptions((prev) => ({
      ...prev,
      ...(DEFAULT_STYLE_OPTIONS[newStyle] || {}),
    }));
  };

  const handleApplyPreset = (preset: CensorPreset) => {
    const cfg = preset.config;
    setSelectedStyle(cfg.style);
    setSelectedShape(cfg.shape);
    setSelectedTargets(cfg.targets);
    setScale(cfg.scale);
    setMargin(cfg.margin);
    setFeather(cfg.feather);
    setAdaptive(cfg.adaptive);
    if (cfg.styleOptions) {
      setStyleOptions(cfg.styleOptions);
    }
  };

  const currentConfig: CensorPresetConfig = {
    style: selectedStyle,
    shape: selectedShape,
    targets: selectedTargets,
    scale,
    margin,
    feather,
    adaptive,
    styleOptions,
  };

  const toggleTarget = (target: CensorTarget) => {
    if (target === "all") {
      setSelectedTargets(["all"]);
      return;
    }
    const filtered = selectedTargets.filter((t) => t !== "all");
    if (filtered.includes(target)) {
      const next = filtered.filter((t) => t !== target);
      setSelectedTargets(next.length === 0 ? ["all"] : next);
    } else {
      setSelectedTargets([...filtered, target]);
    }
  };

  const handleGenerateSamples = async () => {
    if (!rootPath || !mediaRelativePath || isLoadingSamples) return;
    setIsLoadingSamples(true);
    setSampleError(null);
    try {
      const res = await sampleVideoCensor({
        rootPath,
        mediaRelativePath,
        frameCount: sampleCount,
        style: selectedStyle,
        shape: selectedShape,
        targets: selectedTargets,
        scale,
        margin,
        feather,
        adaptive,
        styleOptions,
      });
      setSampleFrames(res.samples || []);
    } catch (err: any) {
      setSampleError(err.message || "Failed to generate test previews");
    } finally {
      setIsLoadingSamples(false);
    }
  };

  const handleConfirm = () => {
    onStartCensor({
      style: selectedStyle,
      shape: selectedShape,
      targets: selectedTargets,
      scale,
      margin,
      feather,
      adaptive,
      styleOptions,
    });
    onClose();
  };

  const fileName = mediaRelativePath.split("/").pop() || mediaRelativePath;

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      maxWidth="1080px"
      title="Configure Video Censorship Settings"
      footer={
        <div className="flex items-center justify-between w-full">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={handleConfirm}
              className="bg-cyan-600 hover:bg-cyan-500 text-white font-medium shadow-md shadow-cyan-500/20 flex items-center gap-2 px-4 py-2"
            >
              <Shield className="w-4 h-4" />
              <span>Start Censoring Video</span>
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Subheader with telemetry */}
        <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] -mt-2 mb-1">
          <span>Choose filter effects, targeted anatomy regions, and boundary fitting before starting inference.</span>
          <div className="flex items-center gap-1.5">
            {engineStatus?.cudaAvailable && (
              <Badge variant="accent" className="text-[10px] bg-emerald-500/10 text-emerald-400 border-emerald-500/30">
                CUDA GPU Active ({engineStatus.gpuName || "GPU"})
              </Badge>
            )}
            {engineStatus?.nvencAvailable && (
              <Badge variant="accent" className="text-[10px] bg-cyan-500/10 text-cyan-400 border-cyan-500/30 font-mono">
                NVENC HW Encoder
              </Badge>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Left Column: Video Preview & Metadata summary */}
          <div className="md:col-span-5 flex flex-col gap-3 p-3.5 rounded-xl bg-[var(--surface-1)] border border-[var(--border-subtle)]">
            <span className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5 uppercase tracking-wider">
              <Film className="w-3.5 h-3.5 text-cyan-400" />
              Target Clip Summary
            </span>

            {/* Poster / Preview Container */}
            <div className="relative aspect-video rounded-lg overflow-hidden bg-black border border-[var(--border-subtle)] flex items-center justify-center group shadow-inner">
              {posterUrl ? (
                <img
                  src={posterUrl}
                  alt={fileName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Film className="w-12 h-12 text-slate-700" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-2.5">
                <p className="text-xs font-semibold text-white truncate font-sans">
                  {videoTitle || fileName}
                </p>
                <p className="text-[11px] text-slate-400 truncate font-mono">
                  {mediaRelativePath}
                </p>
              </div>
            </div>

            {/* Spec Badges */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              {width && height && (
                <div className="p-2 rounded-lg bg-black/30 border border-[var(--border-subtle)] flex items-center gap-2 text-xs">
                  <Monitor className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono text-[11px] text-slate-200">{width}×{height}</span>
                </div>
              )}
              {duration !== undefined && duration > 0 && (
                <div className="p-2 rounded-lg bg-black/30 border border-[var(--border-subtle)] flex items-center gap-2 text-xs">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono text-[11px] text-slate-200">{duration.toFixed(1)}s</span>
                </div>
              )}
              {framerate && (
                <div className="p-2 rounded-lg bg-black/30 border border-[var(--border-subtle)] flex items-center gap-2 text-xs">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono text-[11px] text-slate-200">{parseFloat(framerate) ? `${parseFloat(framerate).toFixed(0)} fps` : framerate}</span>
                </div>
              )}
              <div className="p-2 rounded-lg bg-black/30 border border-[var(--border-subtle)] flex items-center gap-2 text-xs">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="font-mono text-[11px] text-cyan-300">YOLO11 GPU</span>
              </div>
            </div>

            {/* Quick Helper Note */}
            <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-[11px] text-cyan-200/90 leading-relaxed">
              💡 Censored video will be saved as a companion copy (<code className="font-mono text-cyan-300">_censored.mp4</code>). Your original video is never overwritten.
            </div>
          </div>

          {/* Right Column: Settings & Filter Customizers */}
          <div className="md:col-span-7 space-y-4 overflow-y-auto max-h-[520px] pr-1">
            {/* Preset Selector */}
            <div className="p-3 rounded-xl bg-[var(--surface-1)] border border-[var(--border-subtle)]">
              <CensorPresetPicker
                currentConfig={currentConfig}
                onApplyPreset={handleApplyPreset}
              />
            </div>

            {/* 1. Censoring Style Grid */}
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider block mb-2">
                1. Censoring Style ({CENSOR_STYLES.length} Available)
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {CENSOR_STYLES.map((st) => {
                  const isSelected = selectedStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleSelectStyle(st.id)}
                      className={`p-2 rounded-lg text-left border transition-all flex items-center gap-2 cursor-pointer ${
                        isSelected
                          ? "bg-cyan-500/15 border-cyan-500/60 text-cyan-200 shadow-sm"
                          : "bg-[var(--surface-1)] border-[var(--border-subtle)] hover:border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span className="text-base">{st.icon}</span>
                      <div className="min-w-0">
                        <p className="text-xs font-medium leading-tight truncate">{st.name}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fine-Tuning Style Customizer Panel */}
            <CensorStyleCustomizer
              style={selectedStyle}
              options={styleOptions}
              onChange={setStyleOptions}
              compact
            />

            {/* 2. Target Anatomy */}
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider block mb-2">
                2. Target Anatomy Regions
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "all", label: "All Anatomy" },
                  { id: "nipples", label: "Nipples / Breasts" },
                  { id: "genitals", label: "Genitals (Penis/Vagina)" },
                  { id: "anus", label: "Anus" },
                ].map((t) => {
                  const isChecked = selectedTargets.includes(t.id as CensorTarget);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTarget(t.id as CensorTarget)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                        isChecked
                          ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/50"
                          : "bg-[var(--surface-1)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-default)]"
                      }`}
                    >
                      {isChecked && <Check className="w-3 h-3 inline mr-1" />}
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Shape & Geometry Sliders */}
            <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-secondary)] font-medium">Boundary Shape</span>
                <div className="flex rounded-lg bg-[var(--surface-1)] p-0.5 border border-[var(--border-subtle)]">
                  {(["ellipse", "circle", "rect"] as CensorShape[]).map((shape) => (
                    <button
                      key={shape}
                      type="button"
                      onClick={() => setSelectedShape(shape)}
                      className={`px-2 py-0.5 text-xs rounded-md capitalize transition-colors cursor-pointer ${
                        selectedShape === shape ? "bg-[var(--surface-2)] text-[var(--text-primary)] font-medium" : "text-[var(--text-tertiary)]"
                      }`}
                    >
                      {shape}
                    </button>
                  ))}
                </div>
              </div>

              {/* Adaptive Areola / Contour Fitting Toggle */}
              <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[var(--surface-1)] border border-[var(--border-subtle)] hover:border-cyan-500/40 transition-colors cursor-pointer group">
                <input
                  type="checkbox"
                  checked={adaptive}
                  onChange={(e) => setAdaptive(e.target.checked)}
                  className="mt-0.5 rounded bg-[var(--surface-2)] border-[var(--border-default)] text-cyan-500 focus:ring-0 cursor-pointer accent-cyan-500"
                />
                <div className="flex flex-col select-none">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-cyan-200 transition-colors">
                      Adaptive Areola / Mucosa Contour Fitting
                    </span>
                    <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${adaptive ? "bg-amber-500/10 text-amber-300 border border-amber-500/30" : "bg-emerald-500/10 text-emerald-300 border border-emerald-500/30"}`}>
                      {adaptive ? "High Precision (Slower)" : "Fast Mode (Recommended)"}
                    </span>
                  </div>
                  <span className="text-[11px] text-[var(--text-tertiary)] leading-normal mt-0.5">
                    Dynamically analyzes color pigmentation contours inside each region. Turn off for 2-3x higher video FPS.
                  </span>
                </div>
              </label>

              {/* Scale Slider */}
              <div>
                <div className="flex justify-between text-xs text-[var(--text-secondary)] mb-1">
                  <span>Box Scale Multiplier</span>
                  <span className="font-mono text-[var(--text-primary)]">{scale.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min="0.50"
                  max="1.50"
                  step="0.05"
                  value={scale}
                  onChange={(e) => setScale(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-[var(--surface-2)] rounded-lg appearance-none cursor-pointer accent-cyan-400"
                />
              </div>

              {/* Feather Slider */}
              <div>
                <div className="flex justify-between text-xs text-[var(--text-secondary)] mb-1">
                  <span>Edge Feathering Softness</span>
                  <span className="font-mono text-[var(--text-primary)]">{(feather * 100).toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min="0.0"
                  max="0.50"
                  step="0.05"
                  value={feather}
                  onChange={(e) => setFeather(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-[var(--surface-2)] rounded-lg appearance-none cursor-pointer accent-cyan-400"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Test Quality & Multi-Frame Sample Previews Section */}
        <div className="p-4 rounded-xl bg-[var(--surface-1)] border border-[var(--border-subtle)] flex flex-col gap-3.5 mt-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                  Test Quality & Sample Previews
                </h4>
                <p className="text-[11px] text-[var(--text-tertiary)]">
                  Sample and censor representative frames throughout the video in &lt;300ms to inspect quality before full processing.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 bg-[var(--surface-2)] px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] text-xs">
                <span className="text-[var(--text-secondary)] text-[11px] font-medium">Frames:</span>
                {[3, 6, 9, 12].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setSampleCount(count)}
                    className={`px-2 py-0.5 rounded text-xs font-mono transition-colors cursor-pointer ${
                      sampleCount === count
                        ? "bg-cyan-500 text-white font-semibold shadow-sm"
                        : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={handleGenerateSamples}
                disabled={isLoadingSamples}
                className="bg-cyan-950/60 hover:bg-cyan-900/80 text-cyan-200 border-cyan-700/50 flex items-center gap-1.5 text-xs font-medium px-3.5 py-1.5 shadow-sm"
              >
                {isLoadingSamples ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
                    <span>Sampling...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Generate Test Previews ({sampleCount})</span>
                  </>
                )}
              </Button>
            </div>
          </div>

          {sampleError && (
            <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{sampleError}</span>
            </div>
          )}

          {/* Render Multi-Frame Preview Grid */}
          <VideoSamplePreviewGrid
            samples={sampleFrames}
            isLoading={isLoadingSamples}
            onRefresh={handleGenerateSamples}
          />
        </div>
      </div>
    </Dialog>
  );
}
