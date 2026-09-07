import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Film,
  Check,
  Loader2,
  Keyboard,
  X,
  AlertCircle,
  Tv,
} from "lucide-react";
import { apiUrl, captureFrame, fetchVideoAnnotations, saveVideoAnnotations } from "../../lib/api";
import { useToast } from "../../components/ui/ToastProvider";
import { HudTooltip } from "../../components/ui/HudTooltip";
import { VideoDrawingCanvas, type VideoDrawingCanvasRef } from "./VideoDrawingCanvas";
import { AnalysisTimeline } from "./AnalysisTimeline";
import { AnalyzerDrawingToolbar } from "./AnalyzerDrawingToolbar";
import { KeyframesDrawer } from "./KeyframesDrawer";
import {
  COMMON_FPS_PRESETS,
  type VideoDrawingStroke,
  type VideoDrawingTool,
  type VideoFrameAnnotation,
  type VideoAnnotationsData,
  type OnionSkinConfig,
  type LoopRegion,
} from "./types";

interface AnalyzeVideoViewProps {
  rootPath: string;
  mediaPath: string;
  initialTime?: number;
  backView?: string;
  onBack: () => void;
}

export function AnalyzeVideoView({
  rootPath,
  mediaPath,
  initialTime = 0,
  backView: _backView,
  onBack,
}: AnalyzeVideoViewProps) {
  const { showToast } = useToast();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const drawingCanvasRef = useRef<VideoDrawingCanvasRef | null>(null);

  // ── Video State ──
  const [currentTime, setCurrentTime] = useState(initialTime);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playRate, setPlayRate] = useState(1);
  const [fps, setFps] = useState<number>(24);
  const [videoDimensions, setVideoDimensions] = useState<{ width: number; height: number }>({
    width: 1920,
    height: 1080,
  });
  const [fittedSize, setFittedSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [showShortcutModal, setShowShortcutModal] = useState(false);
  const [isTheaterMode, setIsTheaterMode] = useState(false);

  // ── Drawing & Onion Skinning State ──
  const [isDrawMode, setIsDrawMode] = useState(true);
  const [tool, setTool] = useState<VideoDrawingTool>("pen");
  const [drawColor, setDrawColor] = useState<string>("#ef4444");
  const [strokeSize, setStrokeSize] = useState<number>(4);
  const [isSketchVisible, setIsSketchVisible] = useState(true);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const [onionSkin, setOnionSkin] = useState<OnionSkinConfig>({
    enabled: true,
    mode: "frames",
    prevFrames: 1,
    nextFrames: 1,
    prevColor: "#f43f5e",
    nextColor: "#06b6d4",
    opacity: 0.35,
  });

  // ── Loop Region State ──
  const [loopRegion, setLoopRegion] = useState<LoopRegion>({
    enabled: false,
    startTime: null,
    endTime: null,
  });

  // ── Annotations & Keyframes Persistence State ──
  const [allFramesMap, setAllFramesMap] = useState<Record<number, VideoFrameAnnotation>>({});
  const [isLoadingAnnotations, setIsLoadingAnnotations] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [isKeyframesDrawerOpen, setIsKeyframesDrawerOpen] = useState(false);

  const currentFrameIndex = useMemo(() => {
    return Math.floor(currentTime * fps);
  }, [currentTime, fps]);

  const activeFrameStrokes = useMemo(() => {
    return allFramesMap[currentFrameIndex]?.strokes || [];
  }, [allFramesMap, currentFrameIndex]);

  const activeFrameNote = useMemo(() => {
    return allFramesMap[currentFrameIndex]?.note || "";
  }, [allFramesMap, currentFrameIndex]);

  // Video URL constructor
  const mediaUrl = useMemo(() => {
    return apiUrl(`/api/media?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(mediaPath)}`);
  }, [rootPath, mediaPath]);

  const videoDisplayTitle = useMemo(() => {
    return mediaPath.split("/").pop() || mediaPath;
  }, [mediaPath]);

  // ── Load saved annotations on mount ──
  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      setIsLoadingAnnotations(true);
      try {
        const data = await fetchVideoAnnotations(rootPath, mediaPath);
        if (isMounted && data) {
          if (data.framerate && data.framerate > 0) {
            setFps(data.framerate);
          }
          if (data.frames) {
            setAllFramesMap(data.frames);
          }
          if (data.updatedAt) {
            setLastSavedTime(data.updatedAt);
          }
        }
      } catch {
        // First time opening file with no annotations is expected
      } finally {
        if (isMounted) setIsLoadingAnnotations(false);
      }
    }
    loadData();
    return () => {
      isMounted = false;
    };
  }, [rootPath, mediaPath]);

  // ── Manual & Auto Save ──
  const handleManualSave = useCallback(
    async (framesToSave?: Record<number, VideoFrameAnnotation>, silent = false) => {
      setIsSaving(true);
      try {
        const payload: VideoAnnotationsData = {
          mediaPath,
          framerate: fps,
          duration,
          updatedAt: new Date().toISOString(),
          frames: framesToSave ?? allFramesMap,
        };
        const res = await saveVideoAnnotations(rootPath, mediaPath, payload);
        setLastSavedTime(res.updatedAt);
        setIsDirty(false);
        if (!silent) {
          showToast({ type: "success", title: "Saved", message: "Annotations saved successfully." });
        }
      } catch {
        if (!silent) {
          showToast({ type: "error", title: "Save Failed", message: "Could not save annotations." });
        }
      } finally {
        setIsSaving(false);
      }
    },
    [rootPath, mediaPath, fps, duration, allFramesMap, showToast]
  );

  // ── Debounced Auto-save ──
  useEffect(() => {
    if (!isDirty || isLoadingAnnotations) return;
    const timer = setTimeout(() => {
      handleManualSave(allFramesMap, true);
    }, 4000);
    return () => clearTimeout(timer);
  }, [isDirty, allFramesMap, handleManualSave, isLoadingAnnotations]);

  // ── Prevent accidental navigation when dirty ──
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // ── Fullscreen change listener ──
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  // ── Sync Video Time & Loop Handling ──
  const handleTimeUpdate = () => {
    if (!videoRef.current) return;
    const t = videoRef.current.currentTime;
    setCurrentTime(t);

    // Loop region constraint with safe min/max handling
    if (loopRegion.enabled && loopRegion.startTime !== null && loopRegion.endTime !== null) {
      const start = Math.min(loopRegion.startTime, loopRegion.endTime);
      const end = Math.max(loopRegion.startTime, loopRegion.endTime);
      if (t >= end || t < start) {
        videoRef.current.currentTime = start;
        setCurrentTime(start);
      }
    }
  };

  const handleLoadedMetadata = () => {
    if (!videoRef.current) return;
    const vid = videoRef.current;
    setDuration(vid.duration || 0);
    setVideoDimensions({
      width: vid.videoWidth || 1920,
      height: vid.videoHeight || 1080,
    });
    setVideoError(null);
    if (initialTime > 0 && initialTime < vid.duration) {
      vid.currentTime = initialTime;
      setCurrentTime(initialTime);
    }
  };

  // ── Calculate dynamic 1:1 pixel fitted size for Video & Canvas overlay ──
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const containerW = el.clientWidth || rect.width;
      const containerH = el.clientHeight || rect.height;
      if (containerW <= 0 || containerH <= 0) return;

      const vidW = videoDimensions.width || 1920;
      const vidH = videoDimensions.height || 1080;
      const vidAspect = vidW / vidH;
      const containerAspect = containerW / containerH;

      let w: number;
      let h: number;

      if (vidAspect > containerAspect) {
        // Video is wider than container: fit to width
        w = containerW;
        h = containerW / vidAspect;
      } else {
        // Video is taller than container: fit to height
        h = containerH;
        w = containerH * vidAspect;
      }

      setFittedSize({
        width: Math.floor(w),
        height: Math.floor(h),
      });
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [videoDimensions, isTheaterMode, isKeyframesDrawerOpen, isFullscreen]);

  // ── Navigation & Stepping ──
  const seekToTime = (t: number) => {
    if (!videoRef.current) return;
    const clamped = Math.max(0, Math.min(duration || 0, t));
    videoRef.current.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const stepFrame = (delta: number) => {
    if (!videoRef.current) return;
    if (!videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
    }
    const frameDelta = (1 / fps) * delta;
    seekToTime(videoRef.current.currentTime + frameDelta);
  };

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const jumpToKeyframe = (direction: "prev" | "next") => {
    const sortedKeyframes = Object.keys(allFramesMap)
      .map(Number)
      .sort((a, b) => a - b);
    if (sortedKeyframes.length === 0) return;

    if (direction === "prev") {
      const prevs = sortedKeyframes.filter((f) => f < currentFrameIndex);
      if (prevs.length > 0) {
        const targetFrame = prevs[prevs.length - 1]!;
        seekToTime(targetFrame / fps);
      } else {
        seekToTime(sortedKeyframes[sortedKeyframes.length - 1]! / fps);
      }
    } else {
      const nexts = sortedKeyframes.filter((f) => f > currentFrameIndex);
      if (nexts.length > 0) {
        const targetFrame = nexts[0]!;
        seekToTime(targetFrame / fps);
      } else {
        seekToTime(sortedKeyframes[0]! / fps);
      }
    }
  };

  // ── Stroke & Note Mutations ──
  const handleStrokesChange = (newStrokes: VideoDrawingStroke[]) => {
    setAllFramesMap((prev) => {
      const next = { ...prev };
      const existing = next[currentFrameIndex];
      if (newStrokes.length === 0 && (!existing || !existing.note?.trim())) {
        delete next[currentFrameIndex];
      } else {
        next[currentFrameIndex] = {
          frameIndex: currentFrameIndex,
          time: currentTime,
          note: existing?.note || "",
          strokes: newStrokes,
          updatedAt: new Date().toISOString(),
        };
      }
      return next;
    });
    setIsDirty(true);
  };

  const handleUpdateNote = (note: string) => {
    setAllFramesMap((prev) => {
      const next = { ...prev };
      const existing = next[currentFrameIndex];
      if (!note.trim() && (!existing || existing.strokes.length === 0)) {
        delete next[currentFrameIndex];
      } else {
        next[currentFrameIndex] = {
          frameIndex: currentFrameIndex,
          time: currentTime,
          note,
          strokes: existing?.strokes || [],
          updatedAt: new Date().toISOString(),
        };
      }
      return next;
    });
    setIsDirty(true);
  };

  const handleDeleteFrameAnnotation = (frameIndex: number) => {
    setAllFramesMap((prev) => {
      const next = { ...prev };
      delete next[frameIndex];
      return next;
    });
    if (frameIndex === currentFrameIndex) {
      drawingCanvasRef.current?.clear();
    }
    setIsDirty(true);
  };

  // ── Loop Region Handlers ──
  const handleSetLoopIn = () => {
    setLoopRegion((prev) => {
      const nextEnd = prev.endTime !== null ? Math.max(currentTime + 0.1, prev.endTime) : duration;
      return {
        ...prev,
        startTime: currentTime,
        endTime: nextEnd,
        enabled: true,
      };
    });
    showToast({
      type: "info",
      title: "In Point Set",
      message: `Loop start: ${currentTime.toFixed(2)}s (Frame ${currentFrameIndex})`,
    });
  };

  const handleSetLoopOut = () => {
    setLoopRegion((prev) => {
      const nextStart = prev.startTime !== null ? Math.min(currentTime - 0.1, prev.startTime) : 0;
      return {
        ...prev,
        startTime: nextStart,
        endTime: currentTime,
        enabled: true,
      };
    });
    showToast({
      type: "info",
      title: "Out Point Set",
      message: `Loop end: ${currentTime.toFixed(2)}s (Frame ${currentFrameIndex})`,
    });
  };

  const handleSetLoopRange = (start: number, end: number) => {
    setLoopRegion({
      enabled: true,
      startTime: Math.min(start, end),
      endTime: Math.max(start, end),
    });
  };

  const handleToggleLoop = () => {
    if (loopRegion.startTime === null || loopRegion.endTime === null) {
      setLoopRegion({
        enabled: true,
        startTime: 0,
        endTime: duration,
      });
      showToast({ type: "info", title: "Loop Active", message: "Looping entire video duration." });
    } else {
      setLoopRegion((prev) => ({ ...prev, enabled: !prev.enabled }));
    }
  };

  // ── Snapshots & Exports ──
  const handleCaptureSnapshot = async () => {
    if (!videoRef.current) return;
    setShutterFlash(true);
    setTimeout(() => setShutterFlash(false), 150);

    try {
      const response = await captureFrame({
        rootPath,
        mediaPath,
        timestamp: videoRef.current.currentTime,
      });
      showToast({
        type: "success",
        title: "Frame Snapshot Captured",
        message: `Saved snapshot: ${response.savedPath.split("/").pop()}`,
      });
    } catch {
      showToast({ type: "error", title: "Capture Failed", message: "Could not save frame snapshot." });
    }
  };

  const handleExportCompositePng = () => {
    if (!drawingCanvasRef.current || !videoRef.current) return;
    const dataUrl = drawingCanvasRef.current.exportCompositeDataUrl(videoRef.current);
    if (!dataUrl) {
      showToast({
        type: "error",
        title: "Export Failed",
        message: "Could not generate composite export from current video frame.",
      });
      return;
    }

    const link = document.createElement("a");
    link.download = `breakdown_frame_${currentFrameIndex}_${Date.now()}.png`;
    link.href = dataUrl;
    link.click();

    showToast({
      type: "success",
      title: "Frame + Sketches Exported",
      message: `Downloaded frame ${currentFrameIndex} with drawing overlay.`,
    });
  };

  // ── Fullscreen Toggle ──
  const handleToggleFullscreen = () => {
    if (!containerRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    } else {
      containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    }
  };

  // ── Keyboard Shortcuts (Mode-Aware Dispatcher) ──
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInput =
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          (activeEl as HTMLElement).isContentEditable);
      if (isInput) return;

      const keyLower = e.key.toLowerCase();

      // Universal Modifiers
      if ((e.ctrlKey || e.metaKey) && keyLower === "s") {
        e.preventDefault();
        handleManualSave();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && keyLower === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          drawingCanvasRef.current?.redo();
        } else {
          drawingCanvasRef.current?.undo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && keyLower === "y") {
        e.preventDefault();
        drawingCanvasRef.current?.redo();
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        setShowShortcutModal((prev) => !prev);
        return;
      }
      if (keyLower === "f" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleToggleFullscreen();
        return;
      }
      if (keyLower === "c" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleCaptureSnapshot();
        return;
      }

      // Drawing Mode Tool Selection Shortcuts
      if (isDrawMode) {
        if (keyLower === "p" || keyLower === "b") {
          e.preventDefault();
          setTool("pen");
          return;
        }
        if (keyLower === "l") {
          e.preventDefault();
          setTool("line");
          return;
        }
        if (keyLower === "a") {
          e.preventDefault();
          setTool("arrow");
          return;
        }
        if (keyLower === "r") {
          e.preventDefault();
          setTool("rect");
          return;
        }
        if (keyLower === "o") {
          e.preventDefault();
          setTool("ellipse");
          return;
        }
        if (keyLower === "e") {
          e.preventDefault();
          setTool("eraser");
          return;
        }
        if (keyLower === "s") {
          e.preventDefault();
          setOnionSkin((prev) => ({ ...prev, enabled: !prev.enabled }));
          return;
        }
        if (keyLower === "v") {
          e.preventDefault();
          setIsSketchVisible((prev) => !prev);
          return;
        }
        if (keyLower === "d" || e.key === "Escape") {
          e.preventDefault();
          setIsDrawMode(false);
          return;
        }
      }

      // Playback / Navigation Mode Shortcuts
      if (!isDrawMode) {
        if (e.key === " " || e.code === "Space") {
          e.preventDefault();
          togglePlay();
          return;
        }
        if (keyLower === "j") {
          e.preventDefault();
          setPlayRate((r) => (r > 1 ? 1 : r === 1 ? 0.5 : r === 0.5 ? 0.25 : 0.1));
          return;
        }
        if (keyLower === "k") {
          e.preventDefault();
          if (videoRef.current) {
            videoRef.current.pause();
            setIsPlaying(false);
            setPlayRate(1);
          }
          return;
        }
        if (keyLower === "l") {
          e.preventDefault();
          if (isPlaying) {
            setPlayRate((r) => (r === 1 ? 2 : r === 2 ? 4 : 1));
          } else {
            togglePlay();
          }
          return;
        }
        if (keyLower === "i") {
          e.preventDefault();
          handleSetLoopIn();
          return;
        }
        if (keyLower === "o") {
          e.preventDefault();
          handleSetLoopOut();
          return;
        }
        if (keyLower === "r") {
          e.preventDefault();
          handleToggleLoop();
          return;
        }
        if (keyLower === "d") {
          e.preventDefault();
          setIsDrawMode(true);
          return;
        }
        if (keyLower === "t") {
          e.preventDefault();
          setIsTheaterMode((prev) => !prev);
          return;
        }
      }

      // Frame Stepping & Keyframe Navigation (Works in both modes)
      if (e.key === ",") {
        e.preventDefault();
        stepFrame(e.shiftKey ? -5 : -1);
      } else if (e.key === ".") {
        e.preventDefault();
        stepFrame(e.shiftKey ? 5 : 1);
      } else if (e.key === "[") {
        e.preventDefault();
        jumpToKeyframe("prev");
      } else if (e.key === "]") {
        e.preventDefault();
        jumpToKeyframe("next");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isDrawMode,
    isPlaying,
    fps,
    currentFrameIndex,
    allFramesMap,
    currentTime,
    duration,
    loopRegion,
    handleManualSave,
  ]);

  return (
    <div
      ref={containerRef}
      className={`flex flex-col gap-2 h-full w-full select-none p-1.5 sm:p-2.5 transition-all duration-300 ${
        isTheaterMode ? "max-w-[100vw]" : "max-w-[1920px] mx-auto"
      }`}
    >
      {/* ── 1. Top Header Bar ── */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-[rgba(18,18,24,0.94)] border border-[rgba(255,255,255,0.12)] shadow-xl backdrop-blur-2xl">
        {/* Left: Back button & Title */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-[var(--text-secondary)] hover:text-white hover:bg-white/10 hover:border-white/20 transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <Film className="h-4 w-4 text-[var(--accent)] shrink-0" />
            <h1 className="text-sm sm:text-base font-bold text-white truncate">
              {videoDisplayTitle}
            </h1>
            <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[10px] font-mono text-[var(--accent)] font-semibold shrink-0">
              Animation Studio
            </span>
          </div>
        </div>

        {/* Right: FPS selector, Status Pill, Shortcut Help, Fullscreen */}
        <div className="flex items-center gap-2 shrink-0">
          {/* FPS preset dropdown */}
          <div className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-xl px-2.5 py-1">
            <span className="text-[11px] font-mono text-white/50">FPS:</span>
            <select
              value={fps}
              onChange={(e) => setFps(parseFloat(e.target.value))}
              aria-label="Frame Rate"
              className="bg-transparent text-xs font-mono text-white font-bold focus:outline-none cursor-pointer"
            >
              {COMMON_FPS_PRESETS.map((p) => (
                <option key={p.value} value={p.value} className="bg-[#121218] text-white">
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {/* Save Status & Button */}
          <button
            type="button"
            onClick={() => handleManualSave()}
            disabled={isSaving}
            title="Save annotations (Ctrl+S)"
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              isDirty
                ? "bg-amber-500/20 border border-amber-500/50 text-amber-300 hover:bg-amber-500/30"
                : "bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
            }`}
          >
            {isSaving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Saving…</span>
              </>
            ) : isDirty ? (
              <>
                <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
                <span>Save</span>
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>Saved</span>
              </>
            )}
          </button>

          {/* Theater Mode Button */}
          <HudTooltip label={isTheaterMode ? "Standard View (T)" : "Theater Mode (T)"} side="bottom">
            <button
              type="button"
              onClick={() => setIsTheaterMode((prev) => !prev)}
              aria-label="Toggle Theater Mode"
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition cursor-pointer ${
                isTheaterMode
                  ? "bg-[var(--accent)] text-black border-[var(--accent)] font-bold shadow-lg shadow-[var(--accent)]/20"
                  : "bg-white/5 border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
              }`}
            >
              <Tv className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {/* Keyboard Shortcuts Button */}
          <HudTooltip label="Keyboard Shortcuts (?)" side="bottom">
            <button
              type="button"
              onClick={() => setShowShortcutModal(true)}
              aria-label="Keyboard Shortcuts"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <Keyboard className="h-3.5 w-3.5" />
            </button>
          </HudTooltip>

          {/* Fullscreen Button */}
          <HudTooltip label={isFullscreen ? "Exit Fullscreen (F)" : "Fullscreen (F)"} side="bottom">
            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-label="Toggle Fullscreen"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </HudTooltip>
        </div>
      </div>

      {/* ── 2. Viewport & Aspect-Ratio-Locked Overlay Canvas ── */}
      <div
        ref={viewportRef}
        className="relative flex-1 min-h-[360px] w-full flex items-center justify-center rounded-2xl bg-black overflow-hidden border border-white/10 shadow-2xl transition-all duration-300"
      >
        {/* Shutter flash animation */}
        <div
          className={`pointer-events-none absolute inset-0 z-50 bg-white transition-opacity duration-150 ${
            shutterFlash ? "opacity-90" : "opacity-0"
          }`}
        />

        {/* Video Error Message if decode fails */}
        {videoError ? (
          <div className="flex flex-col items-center gap-2 p-6 text-center z-30">
            <AlertCircle className="h-10 w-10 text-rose-500" />
            <span className="text-sm text-white font-semibold">Video Playback Error</span>
            <span className="text-xs text-white/50 max-w-sm">{videoError}</span>
          </div>
        ) : (
          /* Exact 1:1 Pixel Synchronized Box locking Video & Canvas overlay */
          <div
            className="relative flex items-center justify-center"
            style={{
              width: fittedSize.width > 0 ? `${fittedSize.width}px` : "100%",
              height: fittedSize.height > 0 ? `${fittedSize.height}px` : "100%",
              maxWidth: "100%",
              maxHeight: "100%",
            }}
          >
            {/* Video Player */}
            <video
              ref={videoRef}
              src={mediaUrl}
              crossOrigin="anonymous"
              onTimeUpdate={handleTimeUpdate}
              onLoadedMetadata={handleLoadedMetadata}
              onEnded={() => setIsPlaying(false)}
              onError={() => setVideoError("Failed to load or decode video format.")}
              className="w-full h-full block"
              playsInline
            />

            {/* High Performance Vector Drawing & Onion Skinning Canvas Overlay */}
            <VideoDrawingCanvas
              ref={drawingCanvasRef}
              isDrawMode={isDrawMode}
              tool={tool}
              color={drawColor}
              size={strokeSize}
              currentFrameIndex={currentFrameIndex}
              fps={fps}
              isPlaying={isPlaying}
              currentStrokes={activeFrameStrokes}
              allFramesMap={allFramesMap}
              onionSkin={onionSkin}
              isVisible={isSketchVisible}
              onStrokesChange={handleStrokesChange}
              onHistoryChange={(undoable, redoable) => {
                setCanUndo(undoable);
                setCanRedo(redoable);
              }}
            />
          </div>
        )}

        {/* Floating Drawing Toolbar (Pinned at bottom center of viewport) */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40">
          <AnalyzerDrawingToolbar
            tool={tool}
            onSelectTool={setTool}
            color={drawColor}
            onSelectColor={setDrawColor}
            size={strokeSize}
            onSelectSize={setStrokeSize}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={() => drawingCanvasRef.current?.undo()}
            onRedo={() => drawingCanvasRef.current?.redo()}
            onClear={() => drawingCanvasRef.current?.clear()}
            isVisible={isSketchVisible}
            onToggleVisibility={() => setIsSketchVisible((prev) => !prev)}
            onionSkin={onionSkin}
            onUpdateOnionSkin={setOnionSkin}
            isDrawMode={isDrawMode}
            onToggleDrawMode={() => setIsDrawMode((prev) => !prev)}
          />
        </div>
      </div>

      {/* ── 3. Pro Animation Reference Timeline Bar ── */}
      <div className="shrink-0">
        <AnalysisTimeline
          currentTime={currentTime}
          duration={duration}
          fps={fps}
          isPlaying={isPlaying}
          playRate={playRate}
          loopRegion={loopRegion}
          annotatedFrames={allFramesMap}
          onSeek={seekToTime}
          onTogglePlay={togglePlay}
          onStepFrame={stepFrame}
          onJumpToKeyframe={jumpToKeyframe}
          onSetPlayRate={(r) => {
            setPlayRate(r);
            if (videoRef.current) videoRef.current.playbackRate = r;
          }}
          onSetLoopIn={handleSetLoopIn}
          onSetLoopOut={handleSetLoopOut}
          onSetLoopRange={handleSetLoopRange}
          onToggleLoop={handleToggleLoop}
          onClearLoop={() => setLoopRegion({ enabled: false, startTime: null, endTime: null })}
          onCaptureSnapshot={handleCaptureSnapshot}
        />
      </div>

      {/* ── 4. Keyframe Remarks & Breakdown Notes Drawer ── */}
      {!isTheaterMode && (
        <div className="shrink-0">
          <KeyframesDrawer
            isOpen={isKeyframesDrawerOpen}
            onToggleOpen={() => setIsKeyframesDrawerOpen((prev) => !prev)}
            currentFrameIndex={currentFrameIndex}
            currentTime={currentTime}
            fps={fps}
            allFramesMap={allFramesMap}
            currentNote={activeFrameNote}
            onUpdateNote={handleUpdateNote}
            onJumpToFrame={(fIndex) => seekToTime(fIndex / fps)}
            onDeleteFrameAnnotation={handleDeleteFrameAnnotation}
            onExportCompositePng={handleExportCompositePng}
          />
        </div>
      )}

      {/* ── 5. Keyboard Shortcut Cheat Sheet Modal ── */}
      {showShortcutModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setShowShortcutModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[rgba(18,18,24,0.98)] border border-white/20 p-5 shadow-2xl flex flex-col gap-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-[var(--accent)]" />
                <h2 className="text-sm font-bold text-white">Animator Keyboard Shortcuts</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutModal(false)}
                className="text-white/40 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 max-h-[65vh] overflow-y-auto pr-1">
              {/* Drawing Mode */}
              <div className="flex flex-col gap-2">
                <span className="font-bold text-[var(--accent)] uppercase tracking-wider text-[10px]">
                  Drawing Tools (In Draw Mode)
                </span>
                <div className="flex flex-col gap-1 text-white/80">
                  <div className="flex justify-between"><span>Pen / Brush</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">P / B</kbd></div>
                  <div className="flex justify-between"><span>Straight Line</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">L</kbd></div>
                  <div className="flex justify-between"><span>Motion Arrow</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">A</kbd></div>
                  <div className="flex justify-between"><span>Rectangle</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">R</kbd></div>
                  <div className="flex justify-between"><span>Ellipse / Arc</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">O</kbd></div>
                  <div className="flex justify-between"><span>Eraser</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">E</kbd></div>
                  <div className="flex justify-between"><span>Toggle Onion Skin</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">S</kbd></div>
                  <div className="flex justify-between"><span>Toggle Sketches</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">V</kbd></div>
                  <div className="flex justify-between"><span>Exit Draw Mode</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">D / Esc</kbd></div>
                </div>
              </div>

              {/* Playback & Navigation */}
              <div className="flex flex-col gap-2">
                <span className="font-bold text-[var(--accent)] uppercase tracking-wider text-[10px]">
                  Playback & Navigation
                </span>
                <div className="flex flex-col gap-1 text-white/80">
                  <div className="flex justify-between"><span>Play / Pause</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">Space / K</kbd></div>
                  <div className="flex justify-between"><span>Step 1 Frame</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">, / .</kbd></div>
                  <div className="flex justify-between"><span>Step 5 Frames</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">Shift + , / .</kbd></div>
                  <div className="flex justify-between"><span>Prev / Next Keyframe</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">[ / ]</kbd></div>
                  <div className="flex justify-between"><span>Set Loop In / Out</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">I / O</kbd></div>
                  <div className="flex justify-between"><span>Toggle Loop Range</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">R</kbd></div>
                  <div className="flex justify-between"><span>Enter Draw Mode</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">D</kbd></div>
                  <div className="flex justify-between"><span>Capture Snapshot</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">C</kbd></div>
                  <div className="flex justify-between"><span>Theater Mode</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">T</kbd></div>
                  <div className="flex justify-between"><span>Fullscreen</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">F</kbd></div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowShortcutModal(false)}
                className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-text)] font-semibold cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

