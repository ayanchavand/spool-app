import React, { useState, useEffect } from "react";
import {
  Shield,
  Image as ImageIcon,
  Check,
  Loader2,
  Grid,
  Download,
} from "lucide-react";
import {
  Dialog,
  Button,
  Badge,
  BeforeAfterSlider,
  useToast,
} from "../../components/ui";
import { applyCensor, generateCensorShowcase, fetchCensorStatus } from "../../lib/api";
import type {
  CensorStyle,
  CensorShape,
  CensorTarget,
  CensorStatusResponse,
  CensorStyleOptions,
  CensorPreset,
  CensorPresetConfig,
} from "@reference-vault/shared";
import { CensorStyleCustomizer, DEFAULT_STYLE_OPTIONS } from "./CensorStyleCustomizer";
import { CensorPresetPicker } from "./CensorPresetPicker";

export const CENSOR_STYLES: { id: CensorStyle; name: string; desc: string; icon: string }[] = [
  { id: "blur", name: "Gaussian Blur", desc: "Smooth natural feathered blur", icon: "🌫️" },
  { id: "frosted_glass", name: "Frosted Glass", desc: "Icy textured glass refraction", icon: "🧊" },
  { id: "pixelate", name: "Pixel Mosaic", desc: "Retro 8-bit digital pixel grid", icon: "👾" },
  { id: "blackout", name: "Solid Blackout", desc: "Clean solid dark circle / box", icon: "⬛" },
  { id: "stamp", name: "Anime Stamp", desc: "Bold [ CENSORED ] anime badge", icon: "🏷️" },
  { id: "vignette", name: "Vignette Halo", desc: "Deep radial dark shadow halo", icon: "🌑" },
  { id: "heart", name: "Heart Sticker", desc: "Cute pink emoji heart badge", icon: "💖" },
  { id: "star", name: "Sparkle Star", desc: "Golden anime sparkle star badge", icon: "⭐" },
  { id: "glitch", name: "Cyber Glitch", desc: "Cyberpunk RGB channel split & slice", icon: "⚡" },
  { id: "halftone", name: "Manga Halftone", desc: "Comic book / manga dot matrix", icon: "📰" },
  { id: "neon", name: "Cyber Neon", desc: "Glowing cyan & magenta shield", icon: "🛡️" },
  { id: "debug", name: "Debug Overlay", desc: "Raw boxes, peaks & areola contours", icon: "🎯" },
];

interface CensorModalProps {
  isOpen: boolean;
  onClose: () => void;
  rootPath: string;
  mediaRelativePath: string;
  mediaUrl: string;
  onCensorComplete?: (censoredRelativePath: string) => void;
}

export function CensorModal({
  isOpen,
  onClose,
  rootPath,
  mediaRelativePath,
  mediaUrl,
  onCensorComplete,
}: CensorModalProps) {
  const { showToast } = useToast();

  const [selectedStyle, setSelectedStyle] = useState<CensorStyle>("blur");
  const [selectedShape, setSelectedShape] = useState<CensorShape>("ellipse");
  const [selectedTargets, setSelectedTargets] = useState<CensorTarget[]>(["all"]);
  const [scale, setScale] = useState(1.0);
  const [margin, setMargin] = useState(0.12);
  const [feather, setFeather] = useState(0.25);
  const [adaptive, setAdaptive] = useState(true);
  const [styleOptions, setStyleOptions] = useState<CensorStyleOptions>(() => DEFAULT_STYLE_OPTIONS["blur"]);

  const [isProcessing, setIsProcessing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showcaseGridUrl, setShowcaseGridUrl] = useState<string | null>(null);
  const [isShowcaseOpen, setIsShowcaseOpen] = useState(false);
  const [detectionsCount, setDetectionsCount] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);

  const [engineStatus, setEngineStatus] = useState<CensorStatusResponse | null>(null);

  useEffect(() => {
    if (isOpen) {
      fetchCensorStatus()
        .then((s) => setEngineStatus(s))
        .catch(() => setEngineStatus(null));
      setPreviewUrl(null);
      setShowcaseGridUrl(null);
      setDetectionsCount(null);
      setElapsedMs(null);
    }
  }, [isOpen]);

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

  const handleApplyPreview = async (saveAsNew: boolean) => {
    setIsProcessing(true);
    try {
      const res = await applyCensor({
        rootPath,
        mediaRelativePath,
        style: selectedStyle,
        shape: selectedShape,
        targets: selectedTargets,
        scale,
        margin,
        feather,
        adaptive,
        saveAsNew,
        styleOptions,
      });

      setDetectionsCount(res.detectionsCount);
      setElapsedMs(res.elapsedMs);

      // Build media url for new image
      const timestamp = Date.now();
      const newMediaUrl = `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
        res.censoredRelativePath
      )}&t=${timestamp}`;

      setPreviewUrl(newMediaUrl);

      showToast({
        type: "success",
        title: "Censorship Applied",
        message: saveAsNew
          ? `Saved censored copy: ${res.censoredRelativePath.split("/").pop()} (${res.detectionsCount} detected in ${res.elapsedMs}ms)`
          : `Applied censorship to original (${res.detectionsCount} detected in ${res.elapsedMs}ms)`,
      });

      if (onCensorComplete) {
        onCensorComplete(res.censoredRelativePath);
      }
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Censoring Failed",
        message: err?.message || "Censoring operation failed",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePreviewOnly = async () => {
    setIsProcessing(true);
    try {
      const res = await applyCensor({
        rootPath,
        mediaRelativePath,
        style: selectedStyle,
        shape: selectedShape,
        targets: selectedTargets,
        scale,
        margin,
        feather,
        adaptive,
        saveAsNew: true,
        styleOptions,
      });

      setDetectionsCount(res.detectionsCount);
      setElapsedMs(res.elapsedMs);

      const timestamp = Date.now();
      const newMediaUrl = `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
        res.censoredRelativePath
      )}&t=${timestamp}`;

      setPreviewUrl(newMediaUrl);
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Preview Failed",
        message: err?.message || "Generating preview failed",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleGenerateShowcase = async () => {
    setIsProcessing(true);
    try {
      const res = await generateCensorShowcase({
        rootPath,
        mediaRelativePath,
        scale,
        margin,
        feather,
        targets: selectedTargets,
        styleOptions,
      });

      const timestamp = Date.now();
      const gridUrl = `/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(
        res.gridRelativePath
      )}&t=${timestamp}`;

      setShowcaseGridUrl(gridUrl);
      setIsShowcaseOpen(true);
      showToast({
        type: "success",
        title: "Showcase Generated",
        message: "11-Style Showcase comparison grid generated!",
      });
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Showcase Failed",
        message: err?.message || "Showcase generation failed",
      });
    } finally {
      setIsProcessing(false);
    }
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

  return (
    <>
      <Dialog
        open={isOpen}
        onClose={onClose}
        maxWidth="960px"
        title="AI Privacy Shield & NSFW Censor Studio"
        footer={
          <div className="flex items-center justify-between w-full">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => handleApplyPreview(true)}
                disabled={isProcessing}
              >
                Save Censored Copy
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleApplyPreview(false)}
                disabled={isProcessing}
                className="bg-cyan-600 hover:bg-cyan-500 text-white font-medium shadow-sm flex items-center gap-1.5"
              >
                {isProcessing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Shield className="w-3.5 h-3.5" />}
                Replace Original
              </Button>
            </div>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] -mt-2 mb-1">
            <span>EraX YOLO11 local AI model detects sensitive anatomy and applies precision styled filters.</span>
            {engineStatus?.cudaAvailable && (
              <Badge variant="accent" className="text-[10px] bg-green-500/10 text-green-400 border-green-500/30">
                CUDA Accelerated ({engineStatus.gpuName || "GPU"})
              </Badge>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Left: Preview panel */}
            <div className="md:col-span-7 p-3 rounded-xl bg-[var(--surface-1)] border border-[var(--border-subtle)] flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5" />
                  {previewUrl ? "Before / After Comparison" : "Source Image"}
                </span>

                <div className="flex items-center gap-2">
                  {previewUrl && (
                    <span className="text-[10px] text-[var(--text-tertiary)] font-mono">
                      Drag slider to compare
                    </span>
                  )}
                  {detectionsCount !== null && (
                    <span className="text-[11px] text-[var(--text-tertiary)]">
                      <strong className="text-cyan-400">{detectionsCount}</strong> region{detectionsCount === 1 ? "" : "s"} ({elapsedMs}ms)
                    </span>
                  )}
                </div>
              </div>

              {/* Image Container — slider when censored preview exists, plain image otherwise */}
              <div className="flex-1 min-h-[280px] max-h-[400px] rounded-lg bg-black/40 border border-[var(--border-subtle)] flex items-center justify-center p-2 overflow-hidden relative group">
                {previewUrl ? (
                  <BeforeAfterSlider
                    beforeSrc={mediaUrl}
                    afterSrc={previewUrl}
                    beforeLabel="Original"
                    afterLabel="Censored"
                    maxHeight="380px"
                    className="w-full h-full"
                  />
                ) : (
                  <>
                    <img
                      src={mediaUrl}
                      alt="Source Image"
                      className="max-w-full max-h-[380px] object-contain rounded shadow-md"
                    />
                    {!isProcessing && (
                      <div className="absolute inset-0 bg-black/40 flex flex-col items-center justify-center gap-2 p-4 text-center">
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={handlePreviewOnly}
                          className="bg-cyan-600 hover:bg-cyan-500 text-white font-semibold shadow-lg flex items-center gap-2 px-4 py-2 text-xs"
                        >
                          <Shield className="w-4 h-4" />
                          Generate Before / After Comparison Slider
                        </Button>
                        <p className="text-[11px] text-white/70 max-w-xs">
                          Select a style on the right and click to preview detection with the interactive comparison slider.
                        </p>
                      </div>
                    )}
                  </>
                )}

                {isProcessing && (
                  <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex flex-col items-center justify-center gap-3 z-20 rounded-lg">
                    <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
                    <p className="text-xs text-white font-medium">Running EraX YOLO11 Model...</p>
                  </div>
                )}
              </div>

              {/* Action Triggers */}
              <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handlePreviewOnly}
                    disabled={isProcessing}
                    className="flex-1 text-xs text-cyan-300 border-cyan-500/30 hover:bg-cyan-500/10 flex items-center justify-center gap-1.5"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    {previewUrl ? "Update Comparison Slider" : "Generate Comparison Slider"}
                  </Button>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleGenerateShowcase}
                  disabled={isProcessing}
                  className="w-full text-xs text-[var(--text-secondary)] hover:text-white flex items-center justify-center gap-2"
                >
                  <Grid className="w-3.5 h-3.5" />
                  Generate 11-Style Comparison Showcase Grid
                </Button>
              </div>
            </div>

            {/* Right: Controls panel */}
            <div className="md:col-span-5 space-y-4 overflow-y-auto max-h-[500px] pr-1">
              {/* Preset Selector */}
              <div className="p-3 rounded-xl bg-[var(--surface-1)] border border-[var(--border-subtle)]">
                <CensorPresetPicker
                  currentConfig={currentConfig}
                  onApplyPreset={handleApplyPreset}
                />
              </div>

              {/* 1. Style Picker */}
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider block mb-2">
                  1. Censoring Style ({CENSOR_STYLES.length} Styles)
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
                  2. Target Regions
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
                        className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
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

              {/* 3. Shape & Sliders */}
              <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[var(--text-secondary)]">Boundary Shape</span>
                  <div className="flex rounded-lg bg-[var(--surface-1)] p-0.5 border border-[var(--border-subtle)]">
                    {(["ellipse", "circle", "rect"] as CensorShape[]).map((shape) => (
                      <button
                        key={shape}
                        type="button"
                        onClick={() => setSelectedShape(shape)}
                        className={`px-2 py-0.5 text-xs rounded-md capitalize transition-colors ${
                          selectedShape === shape ? "bg-[var(--surface-2)] text-[var(--text-primary)] font-medium" : "text-[var(--text-tertiary)]"
                        }`}
                      >
                        {shape}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Adaptive Areola Checkbox */}
                <label className="flex items-center gap-2 cursor-pointer text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={adaptive}
                    onChange={(e) => setAdaptive(e.target.checked)}
                    className="rounded bg-[var(--surface-2)] border-[var(--border-default)] text-cyan-500 focus:ring-0"
                  />
                  <span>Adaptive Areola / Mucosa Contour Fitting</span>
                </label>

                {/* Scale Slider */}
                <div>
                  <div className="flex justify-between text-xs text-[var(--text-secondary)] mb-1">
                    <span>Boundary Scale</span>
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
                    <span>Soft Edge Feathering</span>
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
        </div>
      </Dialog>

      {/* 11-Style Showcase Viewer Modal */}
      {isShowcaseOpen && showcaseGridUrl && (
        <Dialog
          open={isShowcaseOpen}
          onClose={() => setIsShowcaseOpen(false)}
          title="11-Style Comparison Showcase Collage"
          maxWidth="1000px"
          footer={
            <div className="flex justify-between items-center w-full">
              <span className="text-xs text-[var(--text-secondary)]">
                All 11 styles processed & generated directly on this reference image.
              </span>
              <a
                href={showcaseGridUrl}
                download="showcase_grid.jpg"
                className="px-3 py-1.5 bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-xs font-medium text-[var(--text-primary)] rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" /> Download Collage
              </a>
            </div>
          }
        >
          <div className="p-2 flex items-center justify-center bg-black/40 rounded-lg max-h-[70vh] overflow-auto">
            <img
              src={showcaseGridUrl}
              alt="Showcase Grid"
              className="max-w-full max-h-[65vh] object-contain rounded-lg border border-[var(--border-subtle)] shadow-xl"
            />
          </div>
        </Dialog>
      )}
    </>
  );
}
