import { FormEvent, useState, useMemo, useRef } from "react";
import {
  Settings as SettingsIcon,
  AlertCircle,
  Plus,
  Trash2,
  Edit,
  X,
  Sliders,
  Play,
  EyeOff,
  Eye,
  Folder,
  Film,
  CheckSquare,
  Layers,
  LayoutList,
  Kanban,
  Sparkles,
  Check,
  Info,
  Zap,
  RefreshCw,
  SlidersHorizontal,
  Palette,
  Loader2,
  Shield,
  ShieldAlert,
  Grid,
  FolderPlus,
  ArrowRight,
  Filter,
  RotateCcw,
} from "lucide-react";
import {
  ApiError,
  putLibraryConfig,
  renameProject,
  regenerateThumbnails,
  fetchCensorStatus,
  batchCensorMedia,
  purgeCensoredMedia,
  scanMedia,
  scanLibrary,
  sortMediaByAspects,
  rebuildSidecars,
} from "../../lib/api";
import { Button, Input, Badge, Card, IconButton, Dialog, useToast } from "../../components/ui";
import { ThemeSelector } from "../../components/ui/ThemeSelector";
import type {
  LibraryConfig,
  LibraryConfigField,
  ProjectInfo,
  CensorStatusResponse,
  CensorStyle,
  CensorShape,
  CensorTarget,
  CensorStyleOptions,
  CensorPreset,
  CensorPresetConfig,
  SortMediaAspectPreset,
  SortMediaByAspectsRequest,
  SortMediaByAspectsResponse,
  RebuildSidecarsRequest,
  RebuildSidecarsResponse,
} from "@reference-vault/shared";
import { HOVER_DELAY_STORAGE_KEY, DEFAULT_HOVER_DELAY_MS } from "../clip-feed/types";
import { CENSOR_STYLES } from "../censor/CensorModal";
import { CensorStyleCustomizer, DEFAULT_STYLE_OPTIONS } from "../censor/CensorStyleCustomizer";
import { CensorPresetPicker } from "../censor/CensorPresetPicker";

export const showTitleInListKey = "reference-vault.show-title-in-list";
export const showTitleInBoardKey = "reference-vault.show-title-in-board";
export const focusBlurEnabledKey = "reference-vault.focus-blur-enabled";
export const defaultCensorStyleKey = "reference-vault.default-censor-style";
export const censorStyleOptionsKey = "reference-vault.censor-style-options";
export const onlyCensoredKey = "rv_clip_feed_only_censored";

interface SettingsProps {
  videoLibraryPath: string;
  activeProject?: ProjectInfo | null;
  libraryConfig: LibraryConfig;
  onUpdateLibraryConfig(newConfig: LibraryConfig): void;
  onProjectRenamed?: (newProject: ProjectInfo) => void;
}

type TabType = "all" | "project" | "metadata" | "display" | "media-wall" | "censor";

interface PresetSchema {
  name: string;
  type: "video" | "clip";
  isMulti: boolean;
  values: string[];
  description: string;
}

const PRESET_SCHEMAS: PresetSchema[] = [
  {
    name: "Lighting Setup",
    type: "video",
    isMulti: true,
    values: ["Daylight", "Golden Hour", "Neon / Cyberpunk", "Moody Low-Key", "High-Key Studio", "Practical Lights"],
    description: "Atmospheric and illumination styles across full videos",
  },
  {
    name: "Camera Motion",
    type: "clip",
    isMulti: false,
    values: ["Static / Fixed", "Pan / Tilt", "Tracking / Dolly", "Handheld", "FPV Drone", "Zoom"],
    description: "Camera movement and dynamic framing for clips",
  },
  {
    name: "Shot Type",
    type: "clip",
    isMulti: false,
    values: ["Wide / Extreme Wide", "Medium Shot", "Close-Up (CU)", "Extreme Close-Up (ECU)", "Over the Shoulder (OTS)"],
    description: "Framing distance and composition classification",
  },
  {
    name: "Color Palette & Tone",
    type: "video",
    isMulti: true,
    values: ["Teal & Orange", "Monochrome / B&W", "Warm Film Grain", "Desaturated Noir", "Vibrant Cyber", "Pastel Soft"],
    description: "Color grade, mood, and aesthetic signatures",
  },
];

interface SortPresetOption {
  id: SortMediaAspectPreset;
  title: string;
  badge: string;
  defaultFolder: string;
  icon: string;
  description: string;
  ruleSummary: string;
}

const SORT_PRESET_OPTIONS: SortPresetOption[] = [
  {
    id: "breast_only",
    title: "Breast Only Nudity",
    badge: "Topless",
    defaultFolder: "breast_only",
    icon: "👙",
    description: "Detects topless / breast nudity only (nipple present, zero genital or sexual detections).",
    ruleSummary: "nipple ONLY (no vagina, penis, anus, make_love)",
  },
  {
    id: "breast_and_vagina",
    title: "Breast & Vagina Only",
    badge: "Solo Female",
    defaultFolder: "breast_and_vagina",
    icon: "🌸",
    description: "Detects female full nudity with both breasts and vagina (no male genitals or sexual act).",
    ruleSummary: "nipple + vagina ONLY (no penis, anus, make_love)",
  },
  {
    id: "breast_and_penis",
    title: "Breast & Penis",
    badge: "Hetero / Trans",
    defaultFolder: "breast_and_penis",
    icon: "⚡",
    description: "Detects nudity containing both breasts and penis (no vagina or sexual act).",
    ruleSummary: "nipple + penis ONLY (no vagina, anus, make_love)",
  },
  {
    id: "genitals_only",
    title: "Genitals Only",
    badge: "Bottom Nude",
    defaultFolder: "genitals_only",
    icon: "🍑",
    description: "Detects lower-body genital nudity (vagina, penis, or anus present, no breasts/nipples).",
    ruleSummary: "vagina / penis / anus (no nipple)",
  },
  {
    id: "sexual_acts",
    title: "Sexual Activity",
    badge: "Intercourse",
    defaultFolder: "sexual_acts",
    icon: "🔞",
    description: "Detects explicit sexual interaction, intercourse, or contact poses.",
    ruleSummary: "make_love detection",
  },
  {
    id: "custom",
    title: "Custom Anatomy Filter",
    badge: "Advanced",
    defaultFolder: "custom_sorted",
    icon: "⚙️",
    description: "Specify custom combinations of required and excluded anatomical classes.",
    ruleSummary: "Custom multi-class rules & match mode",
  },
];

export function Settings({
  videoLibraryPath,
  activeProject,
  libraryConfig,
  onUpdateLibraryConfig,
  onProjectRenamed,
}: SettingsProps) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<TabType>("all");

  const [projectNameInput, setProjectNameInput] = useState(
    () => activeProject?.name || videoLibraryPath.split("/").pop() || ""
  );
  const [isRenamingProject, setIsRenamingProject] = useState(false);
  const [isRegeneratingThumbnails, setIsRegeneratingThumbnails] = useState(false);
  const [isRescanningMedia, setIsRescanningMedia] = useState(false);

  const handleForceRescanMedia = async () => {
    if (!videoLibraryPath) return;
    setIsRescanningMedia(true);
    try {
      const [mediaRes, libRes] = await Promise.all([
        scanMedia(videoLibraryPath, { force: true }),
        scanLibrary(videoLibraryPath, { force: true }),
      ]);
      const mediaCount = (mediaRes?.items || []).length;
      const videoCount = (libRes?.videos || []).length;
      showToast({
        type: "success",
        title: "Library Rescanned & Cache Purged",
        message: `Synced ${mediaCount} media items and ${videoCount} videos. All deleted files were purged from the database.`,
      });
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Rescan Failed",
        message: err?.message || "Failed to rescan media library.",
      });
    } finally {
      setIsRescanningMedia(false);
    }
  };

  const [editingField, setEditingField] = useState<LibraryConfigField | null>(null);
  const [editingOriginalName, setEditingOriginalName] = useState<string | null>(null);
  const [newValueInput, setNewValueInput] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [isSavingField, setIsSavingField] = useState(false);
  const [isSeedingPresets, setIsSeedingPresets] = useState(false);

  // Preference states
  const [showTitleInList, setShowTitleInList] = useState(
    () => localStorage.getItem(showTitleInListKey) !== "false"
  );
  const [showTitleInBoard, setShowTitleInBoard] = useState(
    () => localStorage.getItem(showTitleInBoardKey) !== "false"
  );
  const [focusBlurEnabled, setFocusBlurEnabled] = useState(
    () => localStorage.getItem(focusBlurEnabledKey) === "true"
  );
  const [hoverDelayMs, setHoverDelayMs] = useState<number>(() => {
    try {
      const stored = localStorage.getItem(HOVER_DELAY_STORAGE_KEY);
      if (stored) {
        const parsed = parseInt(stored, 10);
        if (!isNaN(parsed) && parsed >= 0) return parsed;
      }
    } catch {}
    return DEFAULT_HOVER_DELAY_MS;
  });

  // Demo state for hover delay preview zone
  const [hoverPreviewing, setHoverPreviewing] = useState(false);
  const [hoverStreamStarted, setHoverStreamStarted] = useState(false);

  // Censor Preference states
  const [defaultCensorStyle, setDefaultCensorStyle] = useState<CensorStyle>(
    () => (localStorage.getItem(defaultCensorStyleKey) as CensorStyle) || "blur"
  );
  const [onlyCensoredMode, setOnlyCensoredMode] = useState<boolean>(
    () => localStorage.getItem(onlyCensoredKey) === "true"
  );
  const [censorStatus, setCensorStatus] = useState<CensorStatusResponse | null>(null);
  const [isCheckingCensorStatus, setIsCheckingCensorStatus] = useState(false);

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
        ? "Only censored image copies (*_censored.*) will be loaded in the feed."
        : "All original reference images and videos are now visible.",
    });
  };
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

  // Sidecar Rebuild state
  const [isRebuildingSidecars, setIsRebuildingSidecars] = useState(false);
  const [isRebuildConfirmOpen, setIsRebuildConfirmOpen] = useState(false);
  const [rebuildResultSummary, setRebuildResultSummary] = useState<string | null>(null);

  const handleRebuildSidecars = async () => {
    if (!videoLibraryPath) return;
    setIsRebuildingSidecars(true);
    setRebuildResultSummary(null);
    try {
      const res = await rebuildSidecars({ rootPath: videoLibraryPath });
      const sec = (res.elapsedMs / 1000).toFixed(2);
      const msg = `Purged ${res.purgedCount} sidecar file(s) and repopulated ${res.repopulatedCount} clean metadata sidecars in ${sec}s.`;
      setRebuildResultSummary(msg);
      setIsRebuildConfirmOpen(false);
      showToast({
        type: "success",
        title: "Sidecars Rebuilt Successfully",
        message: msg,
      });
      // Force rescan media so UI reflects newly populated tags
      await scanMedia(videoLibraryPath, { force: true });
      window.dispatchEvent(new CustomEvent("rv-media-sorted"));
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Rebuild Sidecars Failed",
        message: err?.message || "Failed to rebuild sidecars.",
      });
    } finally {
      setIsRebuildingSidecars(false);
    }
  };

  // Media Sorter states
  const [selectedSortPreset, setSelectedSortPreset] = useState<SortMediaAspectPreset>("breast_only");
  const [customRequiredClasses, setCustomRequiredClasses] = useState<string[]>(["nipple"]);
  const [customExcludedClasses, setCustomExcludedClasses] = useState<string[]>(["vagina", "penis", "anus", "make_love"]);
  const [customMatchMode, setCustomMatchMode] = useState<"exact" | "contains_all" | "contains_any">("exact");
  const [sortScopeMode, setSortScopeMode] = useState<"root_only" | "all_subfolders" | "specific_subfolder">("root_only");
  const [sortSourceSubfolder, setSortSourceSubfolder] = useState<string>("");
  const [sortFolderName, setSortFolderName] = useState<string>("breast_only");
  const [isSortingMedia, setIsSortingMedia] = useState<boolean>(false);
  const [sortResultSummary, setSortResultSummary] = useState<string | null>(null);
  const [sortProgress, setSortProgress] = useState<SortMediaByAspectsResponse | null>(null);

  const handleSelectSortPreset = (preset: SortPresetOption) => {
    setSelectedSortPreset(preset.id);
    setSortFolderName(preset.defaultFolder);
    if (preset.id === "breast_only") {
      setCustomRequiredClasses(["nipple"]);
      setCustomExcludedClasses(["vagina", "penis", "anus", "make_love"]);
      setCustomMatchMode("exact");
    } else if (preset.id === "breast_and_vagina") {
      setCustomRequiredClasses(["nipple", "vagina"]);
      setCustomExcludedClasses(["penis", "anus", "make_love"]);
      setCustomMatchMode("exact");
    } else if (preset.id === "breast_and_penis") {
      setCustomRequiredClasses(["nipple", "penis"]);
      setCustomExcludedClasses(["vagina", "anus", "make_love"]);
      setCustomMatchMode("exact");
    } else if (preset.id === "genitals_only") {
      setCustomRequiredClasses(["vagina"]);
      setCustomExcludedClasses(["nipple"]);
      setCustomMatchMode("contains_any");
    } else if (preset.id === "sexual_acts") {
      setCustomRequiredClasses(["make_love"]);
      setCustomExcludedClasses([]);
      setCustomMatchMode("contains_any");
    }
  };

  const handleToggleCustomClass = (clsName: string, isRequired: boolean) => {
    if (isRequired) {
      setCustomRequiredClasses((prev) =>
        prev.includes(clsName) ? prev.filter((c) => c !== clsName) : [...prev, clsName]
      );
      setCustomExcludedClasses((prev) => prev.filter((c) => c !== clsName));
    } else {
      setCustomExcludedClasses((prev) =>
        prev.includes(clsName) ? prev.filter((c) => c !== clsName) : [...prev, clsName]
      );
      setCustomRequiredClasses((prev) => prev.filter((c) => c !== clsName));
    }
  };

  const handleRunSortMedia = async () => {
    if (!videoLibraryPath) return;
    const cleanFolder = sortFolderName.trim();
    if (!cleanFolder) {
      showToast({
        type: "warning",
        title: "Folder Name Required",
        message: "Please enter a target folder name for sorting.",
      });
      return;
    }

    setIsSortingMedia(true);
    setSortResultSummary(null);
    setSortProgress(null);

    try {
      const res = await sortMediaByAspects({
        rootPath: videoLibraryPath,
        folderName: cleanFolder,
        preset: selectedSortPreset,
        requiredClasses: selectedSortPreset === "custom" ? customRequiredClasses : undefined,
        excludedClasses: selectedSortPreset === "custom" ? customExcludedClasses : undefined,
        matchMode: selectedSortPreset === "custom" ? customMatchMode : undefined,
        includeSubfolders: sortScopeMode === "all_subfolders",
        sourceSubfolder: sortScopeMode === "specific_subfolder" ? sortSourceSubfolder : undefined,
      });

      setSortProgress(res);
      const elapsedSec = (res.elapsedMs / 1000).toFixed(2);

      if (res.movedCount > 0) {
        const summary = `Successfully organized ${res.movedCount} of ${res.totalScanned} scanned image(s) into "refvault_media/images/${res.targetFolder}/" in ${elapsedSec}s.`;
        setSortResultSummary(summary);
        showToast({
          type: "success",
          title: "Images Sorted & Moved",
          message: summary,
        });

        // Trigger cache rescan to sync tags and directory trees in the UI
        try {
          await scanMedia(videoLibraryPath, { force: true });
          window.dispatchEvent(new CustomEvent("rv-media-sorted"));
        } catch {}
      } else {
        const summary = `Scanned ${res.totalScanned} image(s), but found 0 matches for "${selectedSortPreset.replace("_", " ")}". No files were moved.`;
        setSortResultSummary(summary);
        showToast({
          type: "info",
          title: "No Matches Found",
          message: summary,
        });
      }
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Media Sorting Failed",
        message: err?.message || "Failed to sort media by aspects.",
      });
    } finally {
      setIsSortingMedia(false);
    }
  };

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
      // 1. Check engine status
      const engine = await fetchCensorStatus().catch(() => null);
      if (!engine || engine.status === "offline") {
        showToast({
          type: "error",
          title: "AI Censor Engine Offline",
          message: "The Censor sidecar is offline. Start the daemon with 'python erax-censor-cli/api_server.py --port 4315' or set CENSOR_API_URL if using Docker.",
          duration: 8000,
        });
        setIsBatchCensoring(false);
        return;
      }
      if (engine.status === "missing_dependencies") {
        showToast({
          type: "warning",
          title: "AI Dependencies Missing",
          message: "PyTorch/Ultralytics dependencies are not installed. Run 'pip install -r erax-censor-cli/requirements.txt' to enable AI censoring.",
          duration: 8000,
        });
        setIsBatchCensoring(false);
        return;
      }

      // 2. Scan media files
      const mediaRes = await scanMedia(videoLibraryPath);
      // Only process raw images (skip existing *_censored copies)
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
          // If first chunk fails completely, throw to stop cascade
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
      const summary = `${wasCancelled ? "Stopped" : "Finished"}: processed ${processed} of ${total} images (${censored} censored copies created with ${totalDetections} sensitive regions, ${clean} marked as not explicit with 0 duplicates${failed > 0 ? `, ${failed} errors/skipped` : ""}).`;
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
            ? `Successfully removed ${res.removedCount} censored image copies (freed ${mb} MB). Originals remain intact.`
            : "No censored image copies (*_censored.ext) were found in this library.",
      });
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Purge Failed",
        message: err?.message || "Failed to remove censored copies.",
      });
    } finally {
      setIsPurgingCensored(false);
    }
  };

  function handleDefaultCensorStyleChange(style: CensorStyle): void {
    setDefaultCensorStyle(style);
    localStorage.setItem(defaultCensorStyleKey, style);
    showToast({
      type: "info",
      title: "Default Censor Style Updated",
      message: `Default style set to "${style}".`,
    });
  }

  // Counts
  const videoCategoriesCount = useMemo(
    () => libraryConfig.fields.filter((f) => f.type === "video").length,
    [libraryConfig.fields]
  );
  const clipCategoriesCount = useMemo(
    () => libraryConfig.fields.filter((f) => f.type === "clip").length,
    [libraryConfig.fields]
  );
  const activeDisplayTweaksCount = useMemo(() => {
    let c = 0;
    if (showTitleInList) c++;
    if (showTitleInBoard) c++;
    if (focusBlurEnabled) c++;
    return c;
  }, [showTitleInList, showTitleInBoard, focusBlurEnabled]);

  async function handleRenameProjectSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    const cleanName = projectNameInput.trim();
    if (!videoLibraryPath || !cleanName) return;
    setIsRenamingProject(true);
    try {
      const res = await renameProject({
        projectPath: videoLibraryPath,
        newName: cleanName,
      });
      showToast({
        type: "success",
        title: "🎉 Project Renamed",
        message: `Successfully renamed project to "${res.project.name}".`,
      });
      if (onProjectRenamed) {
        onProjectRenamed(res.project);
      }
    } catch (err) {
      showToast({
        type: "error",
        title: "Rename Failed",
        message: err instanceof ApiError ? err.message : "Failed to rename project.",
      });
    } finally {
      setIsRenamingProject(false);
    }
  }

  async function handleRegenerateAllThumbnails(): Promise<void> {
    if (!videoLibraryPath) return;
    setIsRegeneratingThumbnails(true);
    try {
      try {
        await caches.delete("thumbnail-extraction-cache-v2");
      } catch {
        // Ignore cache storage errors
      }
      const res = await regenerateThumbnails(videoLibraryPath);
      showToast({
        type: "success",
        title: "🎲 Thumbnails Regenerated!",
        message: `Successfully generated new representative cover thumbnails for ${res.count} video(s).`,
      });
      window.dispatchEvent(new Event("storage"));
      window.dispatchEvent(new CustomEvent("rv-thumbnails-regenerated"));
    } catch (err) {
      showToast({
        type: "error",
        title: "Regeneration Failed",
        message: err instanceof ApiError ? err.message : "Failed to regenerate thumbnails.",
      });
    } finally {
      setIsRegeneratingThumbnails(false);
    }
  }

  // Handlers for Metadata Fields
  function handleStartAdd(): void {
    setEditingOriginalName(null);
    setEditingField({ name: "", type: "video", isMulti: false, values: [] });
    setNewValueInput("");
    setFieldError(null);
  }

  function handleStartEdit(field: LibraryConfigField): void {
    setEditingOriginalName(field.name);
    setEditingField({ ...field, values: [...field.values] });
    setNewValueInput("");
    setFieldError(null);
  }

  function handleAddValue(): void {
    if (!newValueInput.trim()) return;
    const val = newValueInput.trim();
    if (editingField!.values.includes(val)) {
      setFieldError("Value already exists in this category.");
      return;
    }
    setEditingField({
      ...editingField!,
      values: [...editingField!.values, val],
    });
    setNewValueInput("");
    setFieldError(null);
  }

  function handleRemoveValue(val: string): void {
    setEditingField({
      ...editingField!,
      values: editingField!.values.filter((v) => v !== val),
    });
  }

  async function handleSaveField(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!editingField) return;
    const name = editingField.name.trim();
    if (!name) {
      setFieldError("Field category name is required.");
      return;
    }
    if (editingField.values.length === 0) {
      setFieldError("Please add at least one predefined value.");
      return;
    }

    const otherFields = libraryConfig.fields.filter(
      (f) => f.name !== editingOriginalName
    );
    if (otherFields.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
      setFieldError("A category with this name already exists.");
      return;
    }

    setIsSavingField(true);
    setFieldError(null);

    const newField: LibraryConfigField = {
      ...editingField,
      name,
    };

    let updatedFields: LibraryConfigField[] = [];
    if (editingOriginalName === null) {
      updatedFields = [...libraryConfig.fields, newField];
    } else {
      updatedFields = libraryConfig.fields.map((f) =>
        f.name === editingOriginalName ? newField : f
      );
    }

    const updatedConfig: LibraryConfig = { fields: updatedFields };

    try {
      const res = await putLibraryConfig({ rootPath: videoLibraryPath, config: updatedConfig });
      onUpdateLibraryConfig(res.config);
      setEditingField(null);
      setEditingOriginalName(null);
      showToast({
        type: "success",
        title: editingOriginalName ? "Category Updated" : "Category Created",
        message: `Successfully saved category "${name}".`,
      });
    } catch (cause) {
      const msg =
        cause instanceof ApiError ? cause.message : "Failed to save field configuration.";
      setFieldError(msg);
      showToast({
        type: "error",
        title: "Save Failed",
        message: msg,
      });
    } finally {
      setIsSavingField(false);
    }
  }

  async function handleDeleteField(fieldName: string): Promise<void> {
    if (
      !window.confirm(
        `Are you sure you want to delete the field category "${fieldName}"? This will hide it from the metadata editors, but values already stored in files will remain intact.`
      )
    ) {
      return;
    }

    setIsSavingField(true);
    setFieldError(null);

    const updatedFields = libraryConfig.fields.filter((f) => f.name !== fieldName);
    const updatedConfig: LibraryConfig = { fields: updatedFields };

    try {
      const res = await putLibraryConfig({ rootPath: videoLibraryPath, config: updatedConfig });
      onUpdateLibraryConfig(res.config);
      showToast({
        type: "info",
        title: "Category Deleted",
        message: `Removed category "${fieldName}".`,
      });
    } catch (cause) {
      const msg =
        cause instanceof ApiError ? cause.message : "Failed to delete field category.";
      setFieldError(msg);
      showToast({
        type: "error",
        title: "Delete Failed",
        message: msg,
      });
    } finally {
      setIsSavingField(false);
    }
  }

  // 1-Click Preset Schema Loader
  async function handleAddPreset(preset: PresetSchema): Promise<void> {
    if (!videoLibraryPath) return;

    if (libraryConfig.fields.some((f) => f.name.toLowerCase() === preset.name.toLowerCase())) {
      showToast({
        type: "warning",
        title: "Preset Exists",
        message: `Category "${preset.name}" is already defined.`,
      });
      return;
    }

    setIsSeedingPresets(true);
    const newField: LibraryConfigField = {
      name: preset.name,
      type: preset.type,
      isMulti: preset.isMulti,
      values: preset.values,
    };
    const updatedConfig: LibraryConfig = {
      fields: [...libraryConfig.fields, newField],
    };

    try {
      const res = await putLibraryConfig({ rootPath: videoLibraryPath, config: updatedConfig });
      onUpdateLibraryConfig(res.config);
      showToast({
        type: "success",
        title: "Preset Category Added",
        message: `Added preset category "${preset.name}" with ${preset.values.length} predefined options.`,
      });
    } catch (cause) {
      showToast({
        type: "error",
        title: "Failed to Add Preset",
        message: cause instanceof ApiError ? cause.message : "Could not add preset category.",
      });
    } finally {
      setIsSeedingPresets(false);
    }
  }

  // Visual Toggles
  function handleToggleTitleInList(): void {
    const next = !showTitleInList;
    setShowTitleInList(next);
    localStorage.setItem(showTitleInListKey, String(next));
    showToast({
      type: "info",
      title: "List View Preference Updated",
      message: next ? "Folder titles enabled in List view." : "Folder titles hidden in List view.",
    });
  }

  function handleToggleTitleInBoard(): void {
    const next = !showTitleInBoard;
    setShowTitleInBoard(next);
    localStorage.setItem(showTitleInBoardKey, String(next));
    showToast({
      type: "info",
      title: "Board View Preference Updated",
      message: next ? "Hover overlay titles enabled in Board view." : "Overlay titles hidden in Board view.",
    });
  }

  function handleToggleFocusBlur(): void {
    const next = !focusBlurEnabled;
    setFocusBlurEnabled(next);
    localStorage.setItem(focusBlurEnabledKey, String(next));
    window.dispatchEvent(new Event("storage"));
    window.dispatchEvent(new CustomEvent("focus-blur-changed", { detail: next }));
    showToast({
      type: "info",
      title: "Focus Mode Updated",
      message: next ? "Media thumbnail blur activated." : "Media thumbnail blur disabled.",
    });
  }

  function handleHoverDelayChange(newMs: number): void {
    setHoverDelayMs(newMs);
    try {
      localStorage.setItem(HOVER_DELAY_STORAGE_KEY, String(newMs));
      showToast({
        type: "info",
        title: "Hover Delay Updated",
        message: `Video preview hover delay set to ${newMs === 0 ? "Instant (0s)" : `${newMs / 1000}s`}.`,
      });
    } catch {}
  }

  const hoverDelayOptions: { label: string; value: number }[] = [
    { label: "Instant (0s)", value: 0 },
    { label: "1 second", value: 1000 },
    { label: "2 seconds", value: 2000 },
    { label: "3 seconds (default)", value: 3000 },
    { label: "4 seconds", value: 4000 },
    { label: "5 seconds", value: 5000 },
  ];

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8 px-4 py-6 animate-[rv-fade-up_0.35s_ease-out_both]">
      {/* Ambient Lumina Hero Header */}
      <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-surface-1 p-6 md:p-8 shadow-2xl backdrop-blur-2xl">
        <div className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-gradient-to-br from-amber-500/20 via-purple-500/10 to-transparent blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-gradient-to-tr from-cyan-500/10 via-amber-500/10 to-transparent blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 border border-amber-500/30 shadow-[0_0_20px_rgba(245,158,11,0.15)] text-amber-400">
                <SettingsIcon className="h-7 w-7" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight text-white">Settings & Preferences</h1>
                  <Badge variant="accent" className="font-mono text-[10px] uppercase tracking-wider">
                    Lumina v2.0
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-tertiary)] mt-1 max-w-lg">
                  Configure structured metadata taxonomy for video tagging, customize display modes, and tweak media playback delay.
                </p>
              </div>
            </div>

            {/* Active Project Path Status Card */}
            {videoLibraryPath ? (
              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <Folder className="h-4 w-4" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-emerald-400 font-bold">
                      Active Library
                    </span>
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  </div>
                  <p className="font-mono text-xs text-white truncate max-w-[200px]" title={videoLibraryPath}>
                    {videoLibraryPath}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-amber-300">
                <AlertCircle className="h-5 w-5 shrink-0" />
                <span className="text-xs font-mono">No active video project selected.</span>
              </div>
            )}
          </div>

          {/* Quick Stat Counter Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition hover:border-amber-500/30">
              <span className="block font-mono text-[10px] uppercase text-[var(--text-tertiary)]">Total Categories</span>
              <span className="font-mono text-xl font-bold text-white">{libraryConfig.fields.length}</span>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition hover:border-amber-500/30">
              <span className="block font-mono text-[10px] uppercase text-amber-400">Video Categories</span>
              <span className="font-mono text-xl font-bold text-amber-300">{videoCategoriesCount}</span>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition hover:border-purple-500/30">
              <span className="block font-mono text-[10px] uppercase text-purple-400">Clip Categories</span>
              <span className="font-mono text-xl font-bold text-purple-300">{clipCategoriesCount}</span>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition hover:border-cyan-500/30">
              <span className="block font-mono text-[10px] uppercase text-cyan-400">Active Toggles</span>
              <span className="font-mono text-xl font-bold text-cyan-300">{activeDisplayTweaksCount} / 3</span>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tab Bar */}
      <div className="flex items-center gap-1 rounded-2xl border border-white/[0.08] bg-surface-1 p-1.5 shadow-lg backdrop-blur-xl overflow-x-auto scrollbar-none">
        {[
          { id: "all" as const, label: "All Settings", icon: SlidersHorizontal },
          { id: "project" as const, label: "Project & Name", icon: Folder },
          { id: "metadata" as const, label: "Metadata Schema", icon: Sliders, badge: libraryConfig.fields.length },
          { id: "display" as const, label: "Visual & Display", icon: Eye, badge: activeDisplayTweaksCount },
          { id: "media-wall" as const, label: "Media Wall", icon: Play },
          { id: "censor" as const, label: "NSFW & Privacy", icon: Shield },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium transition-all shrink-0 cursor-pointer ${
                isActive
                  ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-[var(--shadow-sm)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-mono ${
                    isActive ? "bg-black/20 text-current" : "bg-[var(--surface-3)] text-[var(--text-tertiary)]"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          SECTION 0: Project Details & Rename
          ───────────────────────────────────────────────────────────────── */}
      {(activeTab === "all" || activeTab === "project") && (
        <div className="rv-glass p-6 md:p-8 space-y-6 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-5">
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
                <Folder className="h-5 w-5 text-amber-400" />
                Project Details & Rename
              </h3>
              <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
                Rename active reference project and view current library folder directory location.
              </p>
            </div>
          </div>

          <form onSubmit={handleRenameProjectSubmit} className="space-y-4 max-w-xl">
            <div className="space-y-2">
              <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
                Project Name
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <Input
                  value={projectNameInput}
                  onChange={(e) => setProjectNameInput(e.target.value)}
                  placeholder="Enter new project name..."
                  disabled={isRenamingProject || !videoLibraryPath}
                  className="bg-black/30 border-white/15 focus:border-amber-400 font-medium"
                />
                <Button
                  type="submit"
                  variant="primary"
                  disabled={
                    isRenamingProject ||
                    !videoLibraryPath ||
                    !projectNameInput.trim() ||
                    projectNameInput.trim() === (activeProject?.name || "")
                  }
                  className="shrink-0 flex items-center justify-center gap-2 shadow-lg shadow-amber-500/10 px-5"
                >
                  {isRenamingProject ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-black" />
                      <span>Renaming...</span>
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4 text-black" />
                      <span>Save Name</span>
                    </>
                  )}
                </Button>
              </div>
              <p className="text-[11px] font-mono text-white/40">
                Renaming updates the project folder on disk and syncs your active Reference Vault session.
              </p>
            </div>
          </form>

          <div className="border-t border-white/10 pt-5 space-y-3">
            <div className="space-y-1">
              <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
                Regenerate Video Cover Thumbnails
              </label>
              <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
                Force-regenerate video cover thumbnails across your project using randomized frame timestamps. Overwrites existing <code className="text-amber-400">thumbnail.jpg</code> files in your video folders.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={isRegeneratingThumbnails || !videoLibraryPath}
              onClick={handleRegenerateAllThumbnails}
              className="flex items-center gap-2"
            >
              {isRegeneratingThumbnails ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                  <span>Regenerating Thumbnails...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4 text-amber-400" />
                  <span>Regenerate All Video Thumbnails (Random Timestamps)</span>
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────
          SECTION 1: Structured Metadata Fields
          ───────────────────────────────────────────────────────────────── */}
      {(activeTab === "all" || activeTab === "metadata") && (
        <div className="rv-glass p-6 md:p-8 space-y-6 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-5">
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
                <Sliders className="h-5 w-5 text-amber-400" />
                Structured Metadata Fields
              </h3>
              <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
                Define custom categorizations for videos & clips. Stored directly in project settings for consistent team tagging.
              </p>
            </div>
            {videoLibraryPath && !editingField && (
              <Button variant="primary" size="sm" onClick={handleStartAdd} className="shadow-lg shadow-amber-500/10">
                <Plus className="h-4 w-4 mr-1.5" />
                Add Category
              </Button>
            )}
          </div>

          {!videoLibraryPath ? (
            <div className="py-10 text-center space-y-3 border border-dashed border-white/10 rounded-2xl bg-white/[0.01]">
              <AlertCircle className="h-8 w-8 text-amber-400/60 mx-auto" />
              <p className="text-xs font-mono text-white/50">
                Please select an active project root path to manage metadata categories.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Preset Quick-Start Launcher Banner */}
              {!editingField && (
                <div className="rounded-2xl border border-amber-500/20 bg-gradient-to-r from-amber-500/10 via-purple-500/5 to-transparent p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-amber-400 animate-pulse" />
                      <span className="text-xs font-bold text-white">Recommended Production Presets</span>
                    </div>
                    <span className="text-[10px] font-mono text-amber-300/70 uppercase">1-Click Seed</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                    {PRESET_SCHEMAS.map((preset) => {
                      const exists = libraryConfig.fields.some(
                        (f) => f.name.toLowerCase() === preset.name.toLowerCase()
                      );
                      return (
                        <button
                          key={preset.name}
                          type="button"
                          disabled={exists || isSeedingPresets}
                          onClick={() => handleAddPreset(preset)}
                          className={`flex flex-col justify-between p-3 rounded-xl border text-left transition-all ${
                            exists
                              ? "border-white/5 bg-white/[0.02] opacity-50 cursor-not-allowed"
                              : "border-white/10 bg-white/[0.04] hover:border-amber-400/50 hover:bg-white/[0.08]"
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-white truncate">{preset.name}</span>
                              {exists ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                              ) : (
                                <Plus className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                              )}
                            </div>
                            <p className="text-[10px] text-white/50 line-clamp-2">{preset.description}</p>
                          </div>
                          <div className="mt-2.5 flex items-center gap-1.5">
                            <Badge
                              variant={preset.type === "video" ? "accent" : "info"}
                              className="text-[9px] font-mono py-0"
                            >
                              {preset.type}
                            </Badge>
                            <span className="text-[9px] font-mono text-white/40">
                              {preset.values.length} values
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {libraryConfig.fields.length === 0 && !editingField ? (
                <div className="py-12 text-center text-xs font-mono text-white/40 border border-dashed border-white/10 rounded-2xl space-y-4">
                  <Sliders className="h-10 w-10 text-white/20 mx-auto" />
                  <p>No structured metadata fields defined yet for this project.</p>
                  <Button variant="secondary" size="sm" onClick={handleStartAdd}>
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Create your first category
                  </Button>
                </div>
              ) : (
                <>
                  {!editingField && (
                    <div className="grid gap-6 md:grid-cols-2">
                      {/* Video Level Fields */}
                      <div className="space-y-3.5">
                        <div className="flex items-center justify-between border-b border-amber-500/20 pb-2">
                          <span className="font-mono text-xs uppercase tracking-wider text-amber-400 font-bold flex items-center gap-2">
                            <Folder className="h-4 w-4" />
                            Video-Level Categories
                          </span>
                          <span className="text-xs font-mono text-white/40">{videoCategoriesCount}</span>
                        </div>
                        {videoCategoriesCount === 0 ? (
                          <p className="text-xs text-white/30 italic py-4 text-center border border-dashed border-white/5 rounded-xl font-mono">
                            No video-level categories defined
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {libraryConfig.fields
                              .filter((f) => f.type === "video")
                              .map((field) => (
                                <FieldCategoryRow
                                  key={field.name}
                                  field={field}
                                  onEdit={handleStartEdit}
                                  onDelete={handleDeleteField}
                                />
                              ))}
                          </div>
                        )}
                      </div>

                      {/* Clip Level Fields */}
                      <div className="space-y-3.5">
                        <div className="flex items-center justify-between border-b border-purple-500/20 pb-2">
                          <span className="font-mono text-xs uppercase tracking-wider text-purple-400 font-bold flex items-center gap-2">
                            <Film className="h-4 w-4" />
                            Clip-Level Categories
                          </span>
                          <span className="text-xs font-mono text-white/40">{clipCategoriesCount}</span>
                        </div>
                        {clipCategoriesCount === 0 ? (
                          <p className="text-xs text-white/30 italic py-4 text-center border border-dashed border-white/5 rounded-xl font-mono">
                            No clip-level categories defined
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {libraryConfig.fields
                              .filter((f) => f.type === "clip")
                              .map((field) => (
                                <FieldCategoryRow
                                  key={field.name}
                                  field={field}
                                  onEdit={handleStartEdit}
                                  onDelete={handleDeleteField}
                                />
                              ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Field Add / Edit Form */}
                  {editingField && (
                    <form
                      onSubmit={handleSaveField}
                      className="rounded-2xl border border-amber-500/30 bg-gradient-to-b from-surface-2 to-surface-1 p-6 space-y-6 shadow-2xl"
                    >
                      <div className="flex items-center justify-between border-b border-white/10 pb-3">
                        <h4 className="font-mono text-xs uppercase tracking-wider text-amber-400 font-bold flex items-center gap-2">
                          <Edit className="h-4 w-4" />
                          {editingOriginalName
                            ? `Editing Category: "${editingOriginalName}"`
                            : "Create New Field Category"}
                        </h4>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingField(null);
                            setEditingOriginalName(null);
                          }}
                          className="text-white/40 hover:text-white transition"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="space-y-5">
                        {/* Name Input */}
                        <div className="space-y-1.5">
                          <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold">
                            Category Name
                          </label>
                          <Input
                            value={editingField.name}
                            onChange={(e) => setEditingField({ ...editingField, name: e.target.value })}
                            placeholder="e.g. Lighting, Camera Motion, Mood"
                            disabled={isSavingField}
                            className="bg-black/30 border-white/15 focus:border-amber-400"
                          />
                        </div>

                        <div className="grid gap-5 sm:grid-cols-2">
                          {/* Level Selection */}
                          <div className="space-y-2">
                            <span className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
                              Metadata Target Level
                            </span>
                            <div className="grid grid-cols-2 gap-2">
                              {[
                                { value: "video" as const, label: "Video-level", icon: Folder },
                                { value: "clip" as const, label: "Clip-level", icon: Film },
                              ].map((opt) => {
                                const Icon = opt.icon;
                                const isSelected = editingField.type === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    disabled={isSavingField}
                                    onClick={() => setEditingField({ ...editingField, type: opt.value })}
                                    className={`flex items-center justify-center gap-2 rounded-xl p-3 text-xs font-mono border transition-all ${
                                      isSelected
                                        ? "border-amber-400 bg-amber-400/10 text-amber-300 font-bold shadow-sm shadow-amber-400/10"
                                        : "border-white/10 bg-white/[0.02] text-white/60 hover:text-white hover:bg-white/[0.05]"
                                    }`}
                                  >
                                    <Icon className="h-4 w-4" />
                                    <span>{opt.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Selection Mode Selection */}
                          <div className="space-y-2">
                            <span className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
                              Selection Mode
                            </span>
                            <div className="grid grid-cols-2 gap-2">
                              {[
                                { value: false, label: "Single-select", icon: CheckSquare },
                                { value: true, label: "Multi-select", icon: Layers },
                              ].map((opt) => {
                                const Icon = opt.icon;
                                const isSelected = editingField.isMulti === opt.value;
                                return (
                                  <button
                                    key={String(opt.value)}
                                    type="button"
                                    disabled={isSavingField}
                                    onClick={() => setEditingField({ ...editingField, isMulti: opt.value })}
                                    className={`flex items-center justify-center gap-2 rounded-xl p-3 text-xs font-mono border transition-all ${
                                      isSelected
                                        ? "border-purple-400 bg-purple-400/10 text-purple-300 font-bold shadow-sm shadow-purple-400/10"
                                        : "border-white/10 bg-white/[0.02] text-white/60 hover:text-white hover:bg-white/[0.05]"
                                    }`}
                                  >
                                    <Icon className="h-4 w-4" />
                                    <span>{opt.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {/* Predefined Values Tag Builder */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold">
                              Predefined Options (At least one required)
                            </span>
                            <span className="text-[10px] font-mono text-white/40">
                              Press <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/20 text-white">Enter ↵</kbd> to add
                            </span>
                          </div>
                          <div className="flex gap-2">
                            <Input
                              value={newValueInput}
                              onChange={(e) => setNewValueInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleAddValue();
                                }
                              }}
                              placeholder="Type option name (e.g. Daylight) and press Enter"
                              disabled={isSavingField}
                              className="flex-1 font-mono text-xs bg-black/30 border-white/15"
                            />
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={handleAddValue}
                              disabled={isSavingField || newValueInput.trim().length === 0}
                            >
                              Add Option
                            </Button>
                          </div>

                          {/* Display value chips */}
                          <div className="flex flex-wrap gap-2 min-h-[3.5rem] p-3.5 rounded-xl bg-black/30 border border-white/10 items-center">
                            {editingField.values.length === 0 ? (
                              <span className="text-xs font-mono text-white/30 italic">No options added yet.</span>
                            ) : (
                              editingField.values.map((val) => (
                                <Badge
                                  key={val}
                                  variant="accent"
                                  className="font-mono text-xs py-1 px-3 flex items-center gap-2 bg-amber-400/10 text-amber-300 border-amber-400/30"
                                >
                                  <span>{val}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveValue(val)}
                                    disabled={isSavingField}
                                    className="hover:text-red-400 transition"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </Badge>
                              ))
                            )}
                          </div>
                        </div>
                      </div>

                      {fieldError && (
                        <div className="flex items-center gap-2.5 rounded-xl bg-red-500/10 p-3.5 text-xs font-mono text-red-300 border border-red-500/30">
                          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                          <span>{fieldError}</span>
                        </div>
                      )}

                      <div className="flex items-center gap-3 border-t border-white/10 pt-4">
                        <Button type="submit" variant="primary" disabled={isSavingField} className="shadow-lg shadow-amber-500/10">
                          {isSavingField ? (
                            <>
                              <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                              Saving Category...
                            </>
                          ) : (
                            "Save Category"
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            setEditingField(null);
                            setEditingOriginalName(null);
                          }}
                          disabled={isSavingField}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}
                </>
              )}

              {/* Reset & Repopulate Sidecars Card */}
              <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.03] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <RotateCcw className="h-4 w-4 text-amber-400" />
                      <h4 className="text-sm font-bold text-white">Reset & Repopulate All Sidecar JSON Files</h4>
                    </div>
                    <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
                      Purges all companion <code className="text-amber-300">.*.json</code> sidecar metadata files across this library to remove stale or obsolete tags, then immediately re-scans the directory tree to generate fresh sidecars populated from folder names.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!videoLibraryPath || isRebuildingSidecars}
                    onClick={() => setIsRebuildConfirmOpen(true)}
                    className="border-amber-500/30 text-amber-300 hover:bg-amber-500/10 hover:border-amber-500/50 flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {isRebuildingSidecars ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                        <span>Rebuilding Sidecars...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-4 w-4 text-amber-300" />
                        <span>Rebuild All Sidecars</span>
                      </>
                    )}
                  </Button>
                </div>

                {/* Rebuild confirmation dialog */}
                {isRebuildConfirmOpen && (
                  <Dialog
                    open={isRebuildConfirmOpen}
                    onClose={() => setIsRebuildConfirmOpen(false)}
                    title="Reset & Repopulate All Sidecar Files?"
                    maxWidth="480px"
                    footer={
                      <div className="flex items-center justify-end gap-2 w-full">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setIsRebuildConfirmOpen(false)}
                          disabled={isRebuildingSidecars}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={handleRebuildSidecars}
                          disabled={isRebuildingSidecars}
                          className="bg-amber-500 hover:bg-amber-400 text-black font-bold flex items-center gap-1.5"
                        >
                          {isRebuildingSidecars ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                          <span>Purge & Recreate Sidecars</span>
                        </Button>
                      </div>
                    }
                  >
                    <div className="space-y-3 text-sm text-[var(--text-secondary)]">
                      <p>
                        This will permanently delete all existing companion <code className="text-amber-300">.*.json</code> sidecar metadata files in this library and re-extract clean tags based on current directory and folder structures.
                      </p>
                      <p className="text-xs text-amber-300/90 font-medium">
                        ✓ Ideal for purging stale, test, or leftover tags. Your original media files will remain completely untouched.
                      </p>
                    </div>
                  </Dialog>
                )}

                {/* Result Summary */}
                {rebuildResultSummary && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 flex items-start gap-2.5 animate-[rv-fade-in_0.2s_ease-out]">
                    <Check className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-semibold text-white">Sidecars Reset & Rebuilt</p>
                      <p className="text-amber-200/90 font-mono text-[11px] leading-relaxed">{rebuildResultSummary}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────
          SECTION 2: Display & Visual Preferences
          ───────────────────────────────────────────────────────────────── */}
      {(activeTab === "all" || activeTab === "display") && (
        <div className="rv-glass p-6 md:p-8 space-y-6 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
          <div className="border-b border-white/10 pb-5">
            <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
              <Eye className="h-5 w-5 text-[var(--accent)]" />
              Library Display & Visual Preferences
            </h3>
            <p className="mt-1 text-xs text-[var(--text-tertiary)] max-w-xl">
              Customize visual density, theme color presets, thumbnail blur modes, and metadata overlays across library views.
            </p>
          </div>

          {/* Visual Theme Presets Section */}
          <div className="space-y-3 pb-6 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-[var(--accent)]" />
              <h4 className="text-sm font-bold text-white">Visual Theme & Color Preset</h4>
            </div>
            <p className="text-xs text-[var(--text-tertiary)]">
              Choose your studio aesthetic theme. Presets dynamically adjust primary accents, surface contrast, glass layers, and tag colors.
            </p>
            <ThemeSelector variant="full" />
          </div>

          <div className="grid gap-6 lg:grid-cols-5">
            {/* Setting Switches Controls */}
            <div className="lg:col-span-3 space-y-4">
              {/* Setting 1: List View Titles */}
              <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04] transition">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <LayoutList className="h-4 w-4 text-amber-400" />
                    <p className="text-xs font-bold text-white">Show Title in List View</p>
                  </div>
                  <p className="text-xs text-[var(--text-tertiary)]">
                    Display video folder title directly underneath thumbnail in the compact list view.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleTitleInList}
                  aria-pressed={showTitleInList}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    showTitleInList ? "bg-amber-400" : "bg-white/10"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-black shadow-lg ring-0 transition duration-200 ease-in-out ${
                      showTitleInList ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Setting 2: Board View Titles */}
              <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04] transition">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Kanban className="h-4 w-4 text-amber-400" />
                    <p className="text-xs font-bold text-white">Show Title in Board View</p>
                  </div>
                  <p className="text-xs text-[var(--text-tertiary)]">
                    Display video folder title in hover overlay cards on Kanban & Board grids.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleTitleInBoard}
                  aria-pressed={showTitleInBoard}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    showTitleInBoard ? "bg-amber-400" : "bg-white/10"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-black shadow-lg ring-0 transition duration-200 ease-in-out ${
                      showTitleInBoard ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Setting 3: Focus Mode (Blur) */}
              <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04] transition">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <EyeOff className="h-4 w-4 text-purple-400" />
                    <p className="text-xs font-bold text-white">Focus Mode (Blur Media Thumbnails)</p>
                  </div>
                  <p className="text-xs text-[var(--text-tertiary)]">
                    Blurs all video & clip thumbnails across the application until hovered to minimize visual distraction during tagging.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleFocusBlur}
                  aria-pressed={focusBlurEnabled}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    focusBlurEnabled ? "bg-purple-400" : "bg-white/10"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-black shadow-lg ring-0 transition duration-200 ease-in-out ${
                      focusBlurEnabled ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Live Interactive Preview Card Mockup */}
            <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-black/40 p-4 space-y-3 flex flex-col justify-between">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-amber-400 font-bold flex items-center gap-1.5">
                  <Zap className="h-3.5 w-3.5" />
                  Live Preview Mockup
                </span>
                <Badge variant="default" className="text-[9px] font-mono">
                  Real-time
                </Badge>
              </div>

              {/* Simulated Card Component */}
              <div className="group relative overflow-hidden rounded-xl border border-white/15 bg-surface-2 p-3 space-y-2">
                {/* Media Container with Focus Mode Effect */}
                <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-gradient-to-br from-amber-500/20 via-purple-900/40 to-slate-900 flex items-center justify-center">
                  <div
                    className={`absolute inset-0 bg-cover bg-center transition-all duration-300 ${
                      focusBlurEnabled ? "blur-md scale-105 opacity-60 group-hover:blur-none group-hover:scale-100 group-hover:opacity-100" : ""
                    }`}
                    style={{
                      backgroundImage: `radial-gradient(circle at 30% 30%, rgba(245,158,11,0.4), transparent 60%), radial-gradient(circle at 70% 70%, rgba(139,92,246,0.5), transparent 60%)`,
                    }}
                  />
                  {focusBlurEnabled && (
                    <div className="relative z-10 flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-mono text-purple-300 backdrop-blur-md group-hover:opacity-0 transition-opacity">
                      <EyeOff className="h-3 w-3" />
                      <span>Focus Blur Active</span>
                    </div>
                  )}
                  {showTitleInBoard && (
                    <div className="absolute bottom-2 left-2 right-2 rounded-md bg-black/80 p-1.5 backdrop-blur-md border border-white/10 opacity-0 group-hover:opacity-100 transition-opacity">
                      <p className="text-[10px] font-bold text-white truncate">Board View Hover Title</p>
                    </div>
                  )}
                </div>

                {/* Card Title Label (List Mode) */}
                {showTitleInList ? (
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white truncate">Cyberpunk Street Walk</span>
                    <Badge variant="accent" className="text-[9px] font-mono">
                      4K
                    </Badge>
                  </div>
                ) : (
                  <div className="py-1 text-center border border-dashed border-white/10 rounded text-[10px] font-mono text-white/30 italic">
                    Title hidden in List view
                  </div>
                )}
              </div>

              <p className="text-[10px] text-white/40 text-center font-mono">
                Hover over the mockup above to test Focus Blur & Board overlay behavior!
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────
          SECTION 3: Media Wall & Playback Preferences
          ───────────────────────────────────────────────────────────────── */}
      {(activeTab === "all" || activeTab === "media-wall") && (
        <div className="rv-glass p-6 md:p-8 space-y-6 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
          <div className="border-b border-white/10 pb-5">
            <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
              <Play className="h-5 w-5 text-amber-400" />
              Media Wall & Playback Preferences
            </h3>
            <p className="mt-1 text-xs text-[var(--text-tertiary)] max-w-xl">
              Adjust hover stream delays and interactive preview behaviors for the Pinterest grid & media feed.
            </p>
          </div>

          <div className="space-y-6">
            {/* Hover Delay Setting */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-white flex items-center gap-2">
                    Video Hover-Preview Delay
                    <Badge variant="accent" className="font-mono text-[9px]">
                      {hoverDelayMs === 0 ? "Instant (0s)" : `${hoverDelayMs / 1000} second${hoverDelayMs > 1000 ? "s" : ""}`}
                    </Badge>
                  </p>
                  <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
                    Controls how long you must hover over a media grid card before the video stream initializes.
                  </p>
                </div>
              </div>

              {/* Option Selector Buttons */}
              <div className="flex items-center rounded-2xl border border-white/[0.08] bg-white/[0.02] p-1.5 gap-1.5 flex-wrap">
                {hoverDelayOptions.map((opt) => {
                  const isSelected = hoverDelayMs === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleHoverDelayChange(opt.value)}
                      aria-pressed={isSelected}
                      className={`flex-1 min-w-[100px] rounded-xl px-3 py-2 font-mono text-xs transition-all ${
                        isSelected
                          ? "bg-amber-400 text-black font-semibold shadow-md shadow-amber-400/10"
                          : "text-white/60 hover:text-white hover:bg-white/[0.05]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interactive Hover Test Zone */}
            <div className="rounded-2xl border border-white/10 bg-black/40 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-wider text-amber-400 font-bold flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5" />
                  Interactive Hover Test Box
                </span>
                <span className="text-[10px] font-mono text-white/40">
                  Delay: <strong className="text-amber-300">{hoverDelayMs}ms</strong>
                </span>
              </div>

              <div
                onMouseEnter={() => {
                  setHoverPreviewing(true);
                  setHoverStreamStarted(false);
                  if (hoverDelayMs === 0) {
                    setHoverStreamStarted(true);
                  } else {
                    const timer = setTimeout(() => {
                      setHoverStreamStarted(true);
                    }, hoverDelayMs);
                    (window as any).__testHoverTimer = timer;
                  }
                }}
                onMouseLeave={() => {
                  setHoverPreviewing(false);
                  setHoverStreamStarted(false);
                  if ((window as any).__testHoverTimer) {
                    clearTimeout((window as any).__testHoverTimer);
                  }
                }}
                className="relative h-24 w-full rounded-xl border border-dashed border-white/20 bg-surface-2 flex items-center justify-center cursor-pointer overflow-hidden transition-all hover:border-amber-400"
              >
                {hoverStreamStarted ? (
                  <div className="flex items-center gap-2 text-emerald-400 font-mono text-xs animate-pulse">
                    <Play className="h-4 w-4 fill-emerald-400" />
                    <span>Stream Activated! (Video playing)</span>
                  </div>
                ) : hoverPreviewing ? (
                  <div className="space-y-1 text-center">
                    <span className="text-xs font-mono text-amber-300">Waiting {hoverDelayMs / 1000}s hover threshold...</span>
                    <div className="w-36 h-1.5 rounded-full bg-white/10 mx-auto overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-all ease-linear"
                        style={{
                          width: hoverPreviewing ? "100%" : "0%",
                          transitionDuration: `${hoverDelayMs}ms`,
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <span className="text-xs font-mono text-white/40">Hover over this box to test hover preview response</span>
                )}
              </div>
            </div>

            {/* Regenerate Thumbnails Section */}
            <div className="border-t border-white/10 pt-5 space-y-3">
              <div className="space-y-1">
                <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
                  Regenerate Video Cover Thumbnails
                </label>
                <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
                  Force-generate representative cover thumbnails across your project using mid-stream video frames. Overwrites existing <code className="text-amber-400">thumbnail.jpg</code> files and clears browser thumbnail caches.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                disabled={isRegeneratingThumbnails || !videoLibraryPath}
                onClick={handleRegenerateAllThumbnails}
                className="flex items-center gap-2"
              >
                {isRegeneratingThumbnails ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                    <span>Regenerating Cover Thumbnails...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4 text-amber-400" />
                    <span>Regenerate All Cover Thumbnails</span>
                  </>
                )}
              </Button>
            </div>

            {/* Deep Rescan & Purge Deleted Files */}
            <div className="border-t border-white/10 pt-5 space-y-3">
              <div className="space-y-1">
                <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
                  Rescan Media Library & Purge Deleted Files
                </label>
                <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
                  Perform an immediate deep scan of your project files on disk to discover new media and instantly purge any manually deleted or moved files from the SQLite cache.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                disabled={isRescanningMedia || !videoLibraryPath}
                onClick={handleForceRescanMedia}
                className="flex items-center gap-2 cursor-pointer"
              >
                {isRescanningMedia ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                    <span>Scanning Disk & Purging Deleted Cache...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4 text-cyan-400" />
                    <span>Force Rescan & Purge Deleted Cache</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────
          SECTION 5: NSFW Censor AI & Privacy Shield
          ───────────────────────────────────────────────────────────────── */}
      {(activeTab === "all" || activeTab === "censor") && (
        <div className="rv-glass p-6 md:p-8 space-y-6 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-5">
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
                <Shield className="h-5 w-5 text-cyan-400" />
                NSFW Censor AI & Privacy Shield
              </h3>
              <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
                Configure EraX YOLO11 local AI model detection preferences, set default censorship styles, and batch-censor reference images.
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
              <span>Check Engine Health</span>
            </Button>
          </div>

          <div className="space-y-6">
            {/* Engine Status Banner */}
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
                  censorStatus?.status === "online"
                    ? "bg-green-500/10 border-green-500/20 text-green-400"
                    : censorStatus?.status === "ready_via_cli"
                    ? "bg-cyan-500/10 border-cyan-500/20 text-cyan-400"
                    : "bg-amber-500/10 border-amber-500/20 text-amber-400"
                }`}>
                  <Zap className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-white">EraX YOLO11 Censor Engine</p>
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
                        ? `Daemon Online (${censorStatus.cudaAvailable ? censorStatus.gpuName || "CUDA" : "CPU"})`
                        : censorStatus?.status === "ready_via_cli"
                        ? "CLI Mode"
                        : censorStatus?.status === "missing_dependencies"
                        ? "Missing Dependencies"
                        : "Offline"}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-tertiary)] mt-0.5 font-mono">
                    Model: {censorStatus?.modelFile || "erax_nsfw_yolo11m.pt"} • Classes: 5 (penis, vagina, anus, nipple, make_love)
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
                  To enable automatic AI censoring in Reference Vault, start the resident Python sidecar on your host machine:
                </p>
                <div className="rounded-lg bg-black/50 p-2.5 font-mono text-[11px] text-amber-300 space-y-1 select-all border border-white/5">
                  <p className="text-white/40"># 1. Install dependencies (with CUDA acceleration)</p>
                  <p>pip install -r erax-censor-cli/requirements.txt</p>
                  <p className="text-white/40 pt-1"># 2. Start the resident API daemon</p>
                  <p>python erax-censor-cli/api_server.py --port 4315</p>
                </div>
                <p className="text-[11px] text-white/50">
                  If running the web app in Docker, pass <code className="text-cyan-300">--add-host=host.docker.internal:host-gateway -e CENSOR_API_URL=http://host.docker.internal:4315</code>.
                </p>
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
                  When enabled, Reference Vault will globally hide all raw uncensored images across the Media Wall and strictly load only protected censored copies (<code className="text-cyan-400">*_censored.ext</code>).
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
                  Run AI detection on all images in this project and generate protected copies (<code className="text-cyan-400">*_censored.ext</code>) using the active <strong className="text-cyan-300 capitalize">{defaultCensorStyle.replace("_", " ")}</strong> style. Existing censored copies are updated in place.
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
                      This will permanently delete all generated censored image copies (<code className="text-cyan-300">*_censored.ext</code>) across this reference library to free up storage space.
                    </p>
                    <p className="text-xs text-green-300/90 font-medium">
                      ✓ Your original raw images and their sidecar metadata will remain completely untouched.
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

                  {/* Animated Progress Track */}
                  <div className="w-full h-2.5 bg-black/40 rounded-full overflow-hidden border border-cyan-500/20 p-0.5">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 via-teal-400 to-emerald-400 rounded-full transition-all duration-300 shadow-[0_0_10px_rgba(6,182,212,0.5)]"
                      style={{ width: `${Math.max(2, batchProgress.percent)}%` }}
                    />
                  </div>

                  {/* Detailed Metric Pills */}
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

            {/* ─────────────────────────────────────────────────────────────
                SECTION 5B: AI Media Sorter & Categorizer
                ───────────────────────────────────────────────────────────── */}
            <div className="border-t border-white/10 pt-6 space-y-5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold flex items-center gap-2">
                    <FolderPlus className="h-4 w-4 text-amber-400" />
                    <span>AI Media Sorter & Categorizer (Sort Media into Subfolders)</span>
                  </label>
                  <Badge variant="accent" className="text-[10px] bg-amber-500/10 text-amber-400 border-amber-500/30">
                    EraX YOLO11 Multi-Class
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
                  Automatically scan all reference images in <code className="text-amber-300">refvault_media/images/</code> using EraX AI detection, and move matching images into a custom subfolder.
                </p>
              </div>

              {/* Aspect Preset Selection Grid */}
              <div className="space-y-2.5">
                <span className="font-mono text-[11px] uppercase tracking-wider text-white/60 font-semibold block">
                  1. Select Anatomy / Nudity Aspect Rule
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {SORT_PRESET_OPTIONS.map((preset) => {
                    const isSelected = selectedSortPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectSortPreset(preset)}
                        className={`flex flex-col justify-between p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? "bg-amber-400/15 border-amber-400 text-white shadow-lg shadow-amber-500/10 scale-[1.01]"
                            : "bg-surface-2/80 border-white/[0.08] hover:border-white/20 text-white/70 hover:text-white"
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-sm flex items-center gap-1.5 font-bold">
                              <span>{preset.icon}</span>
                              <span className="truncate">{preset.title}</span>
                            </span>
                            <Badge
                              variant={isSelected ? "accent" : "default"}
                              className="text-[9px] font-mono py-0 px-1.5"
                            >
                              {preset.badge}
                            </Badge>
                          </div>
                          <p className="text-[11px] text-[var(--text-tertiary)] leading-snug line-clamp-2">
                            {preset.description}
                          </p>
                        </div>
                        <div className="mt-3 pt-2 border-t border-white/[0.06] flex items-center justify-between text-[10px] font-mono text-white/50">
                          <span className="truncate text-amber-300/80">{preset.ruleSummary}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Filter Controls if "custom" is active */}
              {selectedSortPreset === "custom" && (
                <div className="p-4 rounded-2xl border border-white/10 bg-black/40 space-y-4 animate-[rv-fade-in_0.2s_ease-out]">
                  <div className="flex items-center gap-2">
                    <Filter className="h-4 w-4 text-purple-400" />
                    <span className="text-xs font-bold text-white">Custom Anatomy Rule Builder</span>
                  </div>

                  {/* Required Classes Selection */}
                  <div className="space-y-2">
                    <span className="font-mono text-[10px] uppercase text-white/60 block">
                      Required Classes (Must be detected)
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {["nipple", "vagina", "penis", "anus", "make_love"].map((cls) => {
                        const isReq = customRequiredClasses.includes(cls);
                        return (
                          <button
                            key={cls}
                            type="button"
                            onClick={() => handleToggleCustomClass(cls, true)}
                            className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition ${
                              isReq
                                ? "bg-purple-500/20 border-purple-400 text-purple-200 font-bold"
                                : "bg-white/5 border-white/10 text-white/50 hover:text-white"
                            }`}
                          >
                            + {cls}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Excluded Classes Selection */}
                  <div className="space-y-2">
                    <span className="font-mono text-[10px] uppercase text-white/60 block">
                      Excluded Classes (Must NOT be detected)
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {["nipple", "vagina", "penis", "anus", "make_love"].map((cls) => {
                        const isEx = customExcludedClasses.includes(cls);
                        return (
                          <button
                            key={cls}
                            type="button"
                            onClick={() => handleToggleCustomClass(cls, false)}
                            className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition ${
                              isEx
                                ? "bg-red-500/20 border-red-400 text-red-200 font-bold"
                                : "bg-white/5 border-white/10 text-white/50 hover:text-white"
                            }`}
                          >
                            ✕ {cls}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Match Mode Selection */}
                  <div className="space-y-1.5">
                    <span className="font-mono text-[10px] uppercase text-white/60 block">Match Mode</span>
                    <div className="flex gap-2 flex-wrap">
                      {[
                        { id: "exact" as const, label: "Exact Match (Only required classes present)" },
                        { id: "contains_all" as const, label: "Contains All Required" },
                        { id: "contains_any" as const, label: "Contains Any Required" },
                      ].map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => setCustomMatchMode(mode.id)}
                          className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition ${
                            customMatchMode === mode.id
                              ? "bg-amber-400/20 border-amber-400 text-amber-200 font-bold"
                              : "bg-white/5 border-white/10 text-white/50 hover:text-white"
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Source Scope & Subfolder Filter */}
              <div className="p-4 rounded-2xl border border-white/[0.08] bg-white/[0.02] space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-mono text-[11px] uppercase tracking-wider text-white/60 font-semibold block">
                      2. Source Scan Scope & Subfolder Filter
                    </label>
                    <Badge variant="default" className="font-mono text-[9px] text-white/50">
                      {sortScopeMode === "root_only" ? "Root Folder Only" : sortScopeMode === "all_subfolders" ? "Recursive" : "Specific Subfolder"}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-tertiary)]">
                    Choose whether to scan only unorganized images in the top-level <code className="text-amber-300">images/</code> folder (skipping existing subfolders) or scan all subfolders.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    {[
                      {
                        id: "root_only" as const,
                        label: "Root Folder Only",
                        desc: "Skips all existing subfolders",
                        icon: "📁",
                      },
                      {
                        id: "all_subfolders" as const,
                        label: "All Subfolders",
                        desc: "Scans entire images tree recursively",
                        icon: "🗂️",
                      },
                      {
                        id: "specific_subfolder" as const,
                        label: "Specific Subfolder",
                        desc: "Target one specific directory",
                        icon: "📂",
                      },
                    ].map((mode) => {
                      const isSelected = sortScopeMode === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => setSortScopeMode(mode.id)}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                            isSelected
                              ? "bg-amber-400/15 border-amber-400 text-white font-semibold shadow-sm"
                              : "bg-surface-2/60 border-white/[0.08] hover:border-white/20 text-white/70 hover:text-white"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span>{mode.icon}</span>
                            <span className="text-xs">{mode.label}</span>
                          </div>
                          <span className="text-[10px] text-white/40 mt-1 font-mono">{mode.desc}</span>
                        </button>
                      );
                    })}
                  </div>

                  {sortScopeMode === "specific_subfolder" && (
                    <div className="pt-2 space-y-1 animate-[rv-fade-in_0.2s_ease-out]">
                      <span className="font-mono text-[10px] uppercase text-white/50 block">Source Subfolder Relative Path</span>
                      <Input
                        value={sortSourceSubfolder}
                        onChange={(e) => setSortSourceSubfolder(e.target.value)}
                        placeholder="e.g. raw_imports or unorganized"
                        className="bg-black/40 border-white/15 focus:border-amber-400 font-mono text-xs"
                      />
                      <span className="text-[10px] font-mono text-white/40 block">
                        Will scan: <code className="text-amber-300">refvault_media/images/{sortSourceSubfolder.trim() || "<subfolder>"}/</code>
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Target Folder Name Input & Path Preview */}
              <div className="p-4 rounded-2xl border border-white/[0.08] bg-white/[0.02] space-y-3">
                <div className="space-y-1.5">
                  <label className="font-mono text-[11px] uppercase tracking-wider text-white/60 font-semibold block">
                    3. Destination Subfolder Name
                  </label>
                  <div className="flex items-center gap-2">
                    <Input
                      value={sortFolderName}
                      onChange={(e) => setSortFolderName(e.target.value.replace(/[^a-zA-Z0-9_\- ]/g, "_"))}
                      placeholder="e.g. breast_only"
                      disabled={isSortingMedia}
                      className="bg-black/40 border-white/15 focus:border-amber-400 font-mono text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-mono text-white/50 pt-1">
                    <span className="text-amber-400 font-semibold">Target Path:</span>
                    <span className="text-white bg-black/40 px-2 py-0.5 rounded border border-white/10">
                      refvault_media/images/{sortFolderName.trim() || "<folder_name>"}/
                    </span>
                  </div>
                </div>
              </div>

              {/* Action Button & Feedback */}
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="primary"
                  disabled={!videoLibraryPath || isSortingMedia || !sortFolderName.trim()}
                  onClick={handleRunSortMedia}
                  className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-bold flex items-center gap-2 cursor-pointer shadow-lg shadow-amber-500/10 px-5"
                >
                  {isSortingMedia ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-black" />
                      <span>Scanning & Sorting Images...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4 text-black" />
                      <span>Scan & Sort Images into "{sortFolderName.trim() || "subfolder"}"</span>
                    </>
                  )}
                </Button>
              </div>

              {/* Live Sorting Progress Box */}
              {isSortingMedia && (
                <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-3 shadow-xl animate-[rv-fade-in_0.2s_ease-out]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Loader2 className="h-4 w-4 text-amber-400 animate-spin shrink-0" />
                      <span className="text-xs font-semibold text-amber-200">
                        Running EraX AI classification on library images...
                      </span>
                    </div>
                    <Badge variant="accent" className="text-[10px] font-mono bg-amber-400/20 text-amber-300">
                      Processing
                    </Badge>
                  </div>
                  <p className="text-[11px] font-mono text-white/50">
                    Inspecting anatomical classes and moving matching files into <code className="text-amber-300">refvault_media/images/{sortFolderName.trim()}/</code>...
                  </p>
                </div>
              )}

              {/* Result Summary Card */}
              {!isSortingMedia && sortResultSummary && (
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200 flex items-start gap-3 animate-[rv-fade-in_0.2s_ease-out]">
                  <Check className="w-5 h-5 shrink-0 text-amber-400 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold text-white text-sm">Media Sorting Complete</p>
                    <p className="text-amber-200/90 font-mono text-[11px] leading-relaxed">{sortResultSummary}</p>
                    {sortProgress && sortProgress.movedCount > 0 && (
                      <div className="pt-2 flex items-center gap-2 font-mono text-[10px] text-white/60">
                        <span>✓ Scanned: <strong>{sortProgress.totalScanned}</strong></span>
                        <span>• Matched: <strong className="text-amber-300">{sortProgress.matchedCount}</strong></span>
                        <span>• Moved: <strong className="text-emerald-400">{sortProgress.movedCount}</strong></span>
                        <span>• Folder: <code className="text-cyan-300">{sortProgress.targetRelativeDir}</code></span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FieldCategoryRow({
  field,
  onEdit,
  onDelete,
}: {
  field: LibraryConfigField;
  onEdit: (f: LibraryConfigField) => void;
  onDelete: (name: string) => void;
}) {
  const isVideo = field.type === "video";

  return (
    <Card className="p-4.5 flex flex-col justify-between gap-3 group border-white/10 bg-surface-2/90 hover:border-white/20 transition-all shadow-md">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-bold text-sm text-white truncate">{field.name}</p>
            <Badge
              variant={isVideo ? "accent" : "info"}
              className={`text-[9px] font-mono py-0.5 ${
                isVideo
                  ? "bg-amber-400/10 text-amber-300 border-amber-400/20"
                  : "bg-purple-400/10 text-purple-300 border-purple-400/20"
              }`}
            >
              {isVideo ? "Video-level" : "Clip-level"}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="default" className="text-[10px] font-mono text-white/60">
              {field.isMulti ? "Multi-select" : "Single-select"}
            </Badge>
            <span className="text-[10px] font-mono text-white/40">
              {field.values.length} predefined option{field.values.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
          <IconButton
            icon={<Edit size={14} />}
            label="Edit category"
            onClick={() => onEdit(field)}
          />
          <IconButton
            icon={<Trash2 size={14} />}
            label="Delete category"
            onClick={() => onDelete(field.name)}
            className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 pt-1">
        {field.values.map((val) => (
          <Badge key={val} variant="default" className="text-[10px] font-mono bg-white/[0.04] text-white/80 border-white/10">
            {val}
          </Badge>
        ))}
      </div>
    </Card>
  );
}
