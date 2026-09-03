import React, { useState, useRef } from "react";
import {
  Shield,
  Zap,
  AlertCircle,
  RefreshCw,
  Trash2,
  X,
  Loader2,
  Check,
} from "lucide-react";
import { Button, Badge, Dialog, useToast } from "../../../components/ui";
import {
  fetchCensorStatus,
  batchCensorMedia,
  purgeCensoredMedia,
  scanMedia,
} from "../../../lib/api";
import {
  defaultCensorStyleKey,
  censorStyleOptionsKey,
  onlyCensoredKey,
} from "../constants";
import { CENSOR_STYLES } from "../../censor/CensorModal";
import {
  CensorStyleCustomizer,
  DEFAULT_STYLE_OPTIONS,
} from "../../censor/CensorStyleCustomizer";
import { CensorPresetPicker } from "../../censor/CensorPresetPicker";
import { MediaSorterSection } from "./MediaSorterSection";
import type {
  CensorStatusResponse,
  CensorStyle,
  CensorShape,
  CensorTarget,
  CensorStyleOptions,
  CensorPreset,
  CensorPresetConfig,
} from "@reference-vault/shared";

interface PrivacySettingsTabProps {
  videoLibraryPath: string;
}

export function PrivacySettingsTab({ videoLibraryPath }: PrivacySettingsTabProps) {
  const { showToast } = useToast();

  const [censorStatus, setCensorStatus] = useState<CensorStatusResponse | null>(null);
  const [isCheckingCensorStatus, setIsCheckingCensorStatus] = useState(false);

  const [defaultCensorStyle, setDefaultCensorStyle] = useState<CensorStyle>(
    () => (localStorage.getItem(defaultCensorStyleKey) as CensorStyle) || "blur"
  );
  const [onlyCensoredMode, setOnlyCensoredMode] = useState<boolean>(
    () => localStorage.getItem(onlyCensoredKey) === "true"
  );

  const [defaultCensorShape, setDefaultCensorShape] = useState<CensorShape>("ellipse");
  const [defaultTargets, setDefaultTargets] = useState<CensorTarget[]>(["all"]);
  const [defaultScale, setDefaultScale] = useState(1.0);
  const [defaultMargin, setDefaultMargin] = useState(0.12);
  const [defaultFeather, setDefaultFeather] = useState(0.25);
  const [defaultAdaptive, setDefaultAdaptive] = useState(true);

  const [censorStyleOptions, setCensorStyleOptions] = useState<Record<CensorStyle, CensorStyleOptions>>(() => {
    try {
      const saved = localStorage.getItem(censorStyleOptionsKey);
      if (saved) {
        return { ...DEFAULT_STYLE_OPTIONS, ...JSON.parse(saved) };
      }
    } catch {}
    return DEFAULT_STYLE_OPTIONS;
  });

  const [isBatchCensoring, setIsBatchCensoring] = useState(false);
  const [batchResultSummary, setBatchResultSummary] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    percent: number;
    currentItemName: string;
    totalDetections: number;
    failedCount: number;
    statusText: string;
  } | null>(null);
  const cancelBatchRef = useRef<boolean>(false);
  const [isPurgingCensored, setIsPurgingCensored] = useState(false);
  const [isPurgeConfirmOpen, setIsPurgeConfirmOpen] = useState(false);

  const checkCensorEngine = async () => {
    setIsCheckingCensorStatus(true);
    try {
      const status = await fetchCensorStatus();
      setCensorStatus(status);
      if (status.status === "missing_dependencies") {
        showToast({
          type: "warning",
          title: "AI Dependencies Missing",
          message: "Python found, but PyTorch/Ultralytics is not installed. Install requirements to enable AI censoring.",
          duration: 6000,
        });
      } else {
        showToast({
          type: "success",
          title: "Censor Engine Online",
          message: status.cudaAvailable
            ? `CUDA GPU active (${status.gpuName || "GPU"}), model: ${status.model}`
            : `Running on CPU (model: ${status.model})`,
        });
      }
    } catch (err: any) {
      setCensorStatus(null);
      showToast({
        type: "error",
        title: "Engine Check Failed",
        message: err?.message || "Could not connect to censor service.",
      });
    } finally {
      setIsCheckingCensorStatus(false);
    }
  };

  const handleApplyPresetInSettings = (preset: CensorPreset) => {
    const cfg = preset.config;
    setDefaultCensorStyle(cfg.style);
    localStorage.setItem(defaultCensorStyleKey, cfg.style);
    setDefaultCensorShape(cfg.shape);
    setDefaultTargets(cfg.targets);
    setDefaultScale(cfg.scale);
    setDefaultMargin(cfg.margin);
    setDefaultFeather(cfg.feather);
    setDefaultAdaptive(cfg.adaptive);
    if (cfg.styleOptions) {
      handleUpdateStyleOptions(cfg.style, cfg.styleOptions);
    }
    showToast({
      type: "success",
      title: `Applied preset "${preset.name}" as default`,
    });
  };

  const currentSettingsPresetConfig: CensorPresetConfig = {
    style: defaultCensorStyle,
    shape: defaultCensorShape,
    targets: defaultTargets,
    scale: defaultScale,
    margin: defaultMargin,
    feather: defaultFeather,
    adaptive: defaultAdaptive,
    styleOptions: censorStyleOptions[defaultCensorStyle] || DEFAULT_STYLE_OPTIONS[defaultCensorStyle],
  };

  const handleUpdateStyleOptions = (style: CensorStyle, newOpts: CensorStyleOptions) => {
    setCensorStyleOptions((prev) => {
      const next = {
        ...prev,
        [style]: newOpts,
      };
      try {
        localStorage.setItem(censorStyleOptionsKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleToggleOnlyCensoredMode = () => {
    const next = !onlyCensoredMode;
    setOnlyCensoredMode(next);
    localStorage.setItem(onlyCensoredKey, String(next));
    showToast({
      type: "info",
      title: next ? "Strict Privacy Mode Enabled" : "Strict Privacy Mode Disabled",
      message: next
        ? "Only protected image copies will be loaded in the feed."
        : "All original reference images and videos are now visible.",
    });
  };

  const handleDefaultCensorStyleChange = (style: CensorStyle): void => {
    setDefaultCensorStyle(style);
    localStorage.setItem(defaultCensorStyleKey, style);
    showToast({
      type: "info",
      title: "Default Filter Style Updated",
      message: `Default style set to "${style}".`,
    });
  };

  const handleCancelBatchCensor = () => {
    cancelBatchRef.current = true;
    setBatchProgress((prev) => (prev ? { ...prev, statusText: "Stopping batch process..." } : null));
  };

  const handleRunBatchCensorProject = async () => {
    if (!videoLibraryPath) return;
    setIsBatchCensoring(true);
    setBatchResultSummary(null);
    cancelBatchRef.current = false;

    try {
      const engine = await fetchCensorStatus().catch(() => null);
      if (!engine || engine.status === "offline") {
        showToast({
          type: "error",
          title: "AI Privacy Service Offline",
          message: "The AI detection service is offline. Start the service or check your settings.",
          duration: 8000,
        });
        setIsBatchCensoring(false);
        return;
      }
      if (engine.status === "missing_dependencies") {
        showToast({
          type: "warning",
          title: "AI Dependencies Missing",
          message: "Dependencies are not installed. Run setup instructions to enable AI censoring.",
          duration: 8000,
        });
        setIsBatchCensoring(false);
        return;
      }

      const mediaRes = await scanMedia(videoLibraryPath);
      const imageItems = mediaRes.items.filter(
        (item) => item.type === "image" && !item.relativePath.includes("_censored")
      );

      if (imageItems.length === 0) {
        showToast({
          type: "info",
          title: "No Uncensored Images Found",
          message: "No original image media items found in this project to censor.",
        });
        setIsBatchCensoring(false);
        return;
      }

      const total = imageItems.length;
      let processed = 0;
      let censored = 0;
      let clean = 0;
      let totalDetections = 0;
      let failed = 0;
      const CHUNK_SIZE = 8;

      setBatchProgress({
        current: 0,
        total,
        percent: 0,
        currentItemName: imageItems[0]?.relativePath.split("/").pop() || "",
        totalDetections: 0,
        failedCount: 0,
        statusText: `Starting batch censor on ${total} images...`,
      });

      for (let i = 0; i < total; i += CHUNK_SIZE) {
        if (cancelBatchRef.current) {
          showToast({
            type: "warning",
            title: "Batch Censoring Stopped",
            message: `Stopped by user. Processed ${processed} of ${total} images.`,
          });
          break;
        }

        const chunk = imageItems.slice(i, i + CHUNK_SIZE);
        const currentItemName = chunk[0]?.relativePath.split("/").pop() || "";

        setBatchProgress({
          current: processed,
          total,
          percent: Math.round((processed / total) * 100),
          currentItemName,
          totalDetections,
          failedCount: failed,
          statusText: `Processing images ${i + 1}–${Math.min(i + CHUNK_SIZE, total)} of ${total}...`,
        });

        try {
          const res = await batchCensorMedia({
            rootPath: videoLibraryPath,
            mediaRelativePaths: chunk.map((item) => item.relativePath),
            style: defaultCensorStyle,
            targets: ["all"],
            styleOptions: censorStyleOptions[defaultCensorStyle],
          });

          processed += res.processedCount;
          censored += res.censoredCount ?? (res.totalDetections > 0 ? res.processedCount : 0);
          clean += res.cleanCount ?? (res.totalDetections === 0 ? res.processedCount : 0);
          totalDetections += res.totalDetections;
          if (res.processedCount < chunk.length) {
            failed += chunk.length - res.processedCount;
          }
        } catch (chunkErr: any) {
          failed += chunk.length;
          console.error("Batch chunk error:", chunkErr);
          if (processed === 0 && i === 0) {
            throw new Error(chunkErr?.message || "Failed to communicate with Censor service.");
          }
        }

        setBatchProgress({
          current: processed,
          total,
          percent: Math.round((processed / total) * 100),
          currentItemName,
          totalDetections,
          failedCount: failed,
          statusText: `Processed ${processed} / ${total} images (${censored} censored, ${clean} not explicit)...`,
        });
      }

      const wasCancelled = cancelBatchRef.current;
      const summary = `${wasCancelled ? "Stopped" : "Finished"}: processed ${processed} of ${total} images (${censored} censored copies created with ${totalDetections} sensitive regions, ${clean} marked as not explicit${failed > 0 ? `, ${failed} errors/skipped` : ""}).`;
      setBatchResultSummary(summary);

      showToast({
        type: processed > 0 ? "success" : "warning",
        title: wasCancelled ? "Batch Censoring Stopped" : "Batch Censoring Complete",
        message: summary,
      });
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Batch Censor Failed",
        message: err?.message || "Error running batch censor.",
      });
    } finally {
      setIsBatchCensoring(false);
    }
  };

  const handlePurgeAllCensored = async () => {
    if (!videoLibraryPath) return;
    setIsPurgingCensored(true);
    try {
      const res = await purgeCensoredMedia({ rootPath: videoLibraryPath });
      setIsPurgeConfirmOpen(false);
      const mb = (res.freedBytes / (1024 * 1024)).toFixed(2);
      showToast({
        type: res.removedCount > 0 ? "success" : "info",
        title: res.removedCount > 0 ? "Censored Copies Removed" : "No Censored Copies Found",
        message:
          res.removedCount > 0
            ? `Successfully removed ${res.removedCount} protected image copies (freed ${mb} MB). Originals remain intact.`
            : "No protected image copies were found in this library.",
      });
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Purge Failed",
        message: err?.message || "Failed to remove protected copies.",
      });
    } finally {
      setIsPurgingCensored(false);
    }
  };

  return (
    <div className="rv-glass p-6 md:p-8 space-y-6 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-cyan-400" />
            AI Privacy Shield & Content Filters
          </h3>
          <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
            Configure automatic AI privacy detection, set default filter styles, and batch-censor reference media on your device.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={checkCensorEngine}
          disabled={isCheckingCensorStatus}
          className="text-xs border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/10 flex items-center gap-2"
        >
          {isCheckingCensorStatus ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          <span>Check Service Status</span>
        </Button>
      </div>

      <div className="space-y-6">
        {/* Engine Status Banner */}
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
                censorStatus?.status === "online"
                  ? "bg-green-500/10 border-green-500/20 text-green-400"
                  : censorStatus?.status === "ready_via_cli"
                  ? "bg-cyan-500/10 border-cyan-500/20 text-cyan-400"
                  : "bg-amber-500/10 border-amber-500/20 text-amber-400"
              }`}
            >
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-white">Local AI Detection Service</p>
                <Badge
                  variant="default"
                  className={`text-[10px] font-mono capitalize ${
                    censorStatus?.status === "online"
                      ? "bg-green-500/15 text-green-400 border-green-500/30"
                      : censorStatus?.status === "ready_via_cli"
                      ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
                      : censorStatus?.status === "missing_dependencies"
                      ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                      : "bg-zinc-500/15 text-zinc-400 border-zinc-500/30"
                  }`}
                >
                  {censorStatus?.status === "online"
                    ? `Ready (${censorStatus.cudaAvailable ? censorStatus.gpuName || "GPU Accelerated" : "CPU"})`
                    : censorStatus?.status === "ready_via_cli"
                    ? "Terminal Helper Ready"
                    : censorStatus?.status === "missing_dependencies"
                    ? "Setup Required"
                    : "Offline"}
                </Badge>
              </div>
              <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
                Local privacy protection running directly on your computer.
              </p>
            </div>
          </div>
        </div>

        {/* Setup Guidance Card if offline or missing dependencies */}
        {censorStatus && (censorStatus.status === "offline" || censorStatus.status === "missing_dependencies") && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2 text-xs text-amber-200">
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>AI Censor Engine Setup</span>
            </div>
            <p className="text-white/80 leading-relaxed">
              To enable automatic AI privacy protection in Spool, start the local AI helper on your computer:
            </p>
            <div className="rounded-lg bg-black/50 p-2.5 font-mono text-[11px] text-amber-300 space-y-1 select-all border border-white/5">
              <p className="text-white/40"># 1. Install dependencies (with CUDA GPU acceleration)</p>
              <p>pip install -r erax-censor-cli/requirements.txt</p>
              <p className="text-white/40 pt-1"># 2. Start the local AI background service</p>
              <p>python erax-censor-cli/api_server.py --port 4315</p>
            </div>
          </div>
        )}

        {/* Strict Privacy Mode Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl border border-white/[0.08] bg-white/[0.02]">
          <div className="space-y-1 max-w-xl">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-cyan-400" />
              <p className="text-xs font-bold text-white">Strict Privacy Mode (Display Censored Copies Only)</p>
              {onlyCensoredMode && (
                <Badge variant="accent" className="font-mono text-[9px] bg-cyan-500/15 text-cyan-300 border-cyan-500/30">
                  Active
                </Badge>
              )}
            </div>
            <p className="text-xs text-[var(--text-tertiary)]">
              When enabled, Spool will globally hide all raw uncensored images across the Media Wall and strictly load only protected censored copies.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={onlyCensoredMode}
            onClick={handleToggleOnlyCensoredMode}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              onlyCensoredMode ? "bg-cyan-500 shadow-[0_0_12px_rgba(6,182,212,0.5)]" : "bg-white/20"
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                onlyCensoredMode ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        {/* Unified Censoring Style Studio */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-white flex items-center gap-2">
                Censoring Style & Presets Studio
                <Badge variant="accent" className="font-mono text-[9px] capitalize">
                  {defaultCensorStyle.replace("_", " ")}
                </Badge>
              </p>
              <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
                Select a global preset or customize parameters below. Presets are applied automatically across single-image operations, video censoring, and project batch runs.
              </p>
            </div>
          </div>

          {/* Global Preset Selector & Manager */}
          <div className="p-3.5 rounded-xl bg-surface-2/60 border border-white/[0.08]">
            <CensorPresetPicker
              currentConfig={currentSettingsPresetConfig}
              onApplyPreset={handleApplyPresetInSettings}
            />
          </div>

          {/* Single Master Style Selector Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {CENSOR_STYLES.map((st) => {
              const isSelected = defaultCensorStyle === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleDefaultCensorStyleChange(st.id)}
                  className={`p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${
                    isSelected
                      ? "bg-cyan-500/20 border-cyan-500/70 text-cyan-200 shadow-md shadow-cyan-500/10 scale-[1.01]"
                      : "bg-surface-2/80 border-white/[0.08] hover:border-white/20 text-white/70 hover:text-white"
                  }`}
                >
                  <span className="text-lg">{st.icon}</span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{st.name}</p>
                    <p className="text-[10px] text-white/40 truncate">{st.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Live Fine-Tuning Controls for Active Style */}
          <CensorStyleCustomizer
            style={defaultCensorStyle}
            options={censorStyleOptions[defaultCensorStyle] || DEFAULT_STYLE_OPTIONS[defaultCensorStyle]}
            onChange={(opts) => handleUpdateStyleOptions(defaultCensorStyle, opts)}
          />
        </div>

        {/* Batch Censor Project Images */}
        <div className="border-t border-white/10 pt-5 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
                Batch Censor Project Reference Images
              </label>
              {censorStatus?.cudaAvailable && (
                <Badge variant="accent" className="text-[10px] bg-green-500/10 text-green-400 border-green-500/30">
                  CUDA Accelerated ({censorStatus.gpuName || "GPU"})
                </Badge>
              )}
            </div>
            <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
              Run AI detection on all images in this project and generate protected copies using the active <strong className="text-cyan-300 capitalize">{defaultCensorStyle.replace("_", " ")}</strong> style. Existing censored copies are updated in place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!isBatchCensoring ? (
              <>
                <Button
                  type="button"
                  variant="primary"
                  disabled={!videoLibraryPath}
                  onClick={handleRunBatchCensorProject}
                  className="bg-cyan-600 hover:bg-cyan-500 text-white flex items-center gap-2 cursor-pointer"
                >
                  <Shield className="h-4 w-4" />
                  <span>Run Batch Censor with {defaultCensorStyle.replace("_", " ")}</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!videoLibraryPath || isPurgingCensored}
                  onClick={() => setIsPurgeConfirmOpen(true)}
                  className="border-red-500/30 text-red-300 hover:bg-red-500/10 hover:border-red-500/50 flex items-center gap-1.5 cursor-pointer text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove All Censored Copies</span>
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={handleCancelBatchCensor}
                className="flex items-center gap-1.5 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel Batch</span>
              </Button>
            )}
          </div>

          {/* Confirmation Dialog for Purging Censored Images */}
          {isPurgeConfirmOpen && (
            <Dialog
              open={isPurgeConfirmOpen}
              onClose={() => setIsPurgeConfirmOpen(false)}
              title="Remove All Censored Image Copies?"
              maxWidth="480px"
              footer={
                <div className="flex items-center justify-end gap-2 w-full">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsPurgeConfirmOpen(false)}
                    disabled={isPurgingCensored}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={handlePurgeAllCensored}
                    disabled={isPurgingCensored}
                    className="bg-red-600 hover:bg-red-500 text-white flex items-center gap-1.5"
                  >
                    {isPurgingCensored ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    <span>Delete Censored Copies</span>
                  </Button>
                </div>
              }
            >
              <div className="space-y-3 text-sm text-[var(--text-secondary)]">
                <p>
                  This will permanently delete all generated censored image copies across this reference library to free up storage space.
                </p>
                <p className="text-xs text-green-300/90 font-medium">
                  ✓ Your original images and tags will remain completely untouched.
                </p>
              </div>
            </Dialog>
          )}

          {/* Active Live Progress Card */}
          {isBatchCensoring && batchProgress && (
            <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/30 p-4 space-y-3.5 shadow-lg animate-[rv-fade-in_0.2s_ease-out]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Loader2 className="h-4 w-4 text-cyan-400 animate-spin shrink-0" />
                  <span className="text-xs font-semibold text-cyan-200 truncate">
                    {batchProgress.statusText}
                  </span>
                </div>
                <span className="font-mono text-xs font-bold text-cyan-300 ml-2 shrink-0">
                  {batchProgress.percent}%
                </span>
              </div>

              <div className="w-full h-2.5 bg-black/40 rounded-full overflow-hidden border border-cyan-500/20 p-0.5">
                <div
                  className="h-full bg-gradient-to-r from-cyan-500 via-teal-400 to-emerald-400 rounded-full transition-all duration-300 shadow-[0_0_10px_rgba(6,182,212,0.5)]"
                  style={{ width: `${Math.max(2, batchProgress.percent)}%` }}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[11px]">
                <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2">
                  <span className="text-white/40 block text-[10px] uppercase">Processed</span>
                  <span className="text-white font-semibold">{batchProgress.current} / {batchProgress.total}</span>
                </div>
                <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2">
                  <span className="text-white/40 block text-[10px] uppercase">Detections</span>
                  <span className="text-cyan-300 font-semibold">{batchProgress.totalDetections} found</span>
                </div>
                <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2">
                  <span className="text-white/40 block text-[10px] uppercase">Style Applied</span>
                  <span className="text-amber-300 font-semibold capitalize">{defaultCensorStyle.replace("_", " ")}</span>
                </div>
                <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2">
                  <span className="text-white/40 block text-[10px] uppercase">Current Image</span>
                  <span className="text-white/80 truncate block" title={batchProgress.currentItemName}>
                    {batchProgress.currentItemName || "Processing..."}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Completed Summary Card */}
          {!isBatchCensoring && batchResultSummary && (
            <div className="rounded-xl border border-green-500/30 bg-green-500/10 p-3.5 text-xs text-green-300 flex items-start gap-2.5 animate-[rv-fade-in_0.2s_ease-out]">
              <Check className="w-4 h-4 shrink-0 text-green-400 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-green-200">Batch Processing Summary</p>
                <p className="text-green-300/80 font-mono text-[11px] leading-relaxed">{batchResultSummary}</p>
              </div>
            </div>
          )}
        </div>

        {/* AI Media Sorter Sub-section */}
        <MediaSorterSection videoLibraryPath={videoLibraryPath} />
      </div>
    </div>
  );
}
