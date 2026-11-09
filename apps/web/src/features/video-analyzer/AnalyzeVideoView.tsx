import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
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
  MoreHorizontal,
  Download,
  ZoomIn,
  ZoomOut,
  Pencil,
} from "lucide-react";
import { apiUrl, captureFrame, fetchVideoAnnotations, saveVideoAnnotations } from "../../lib/api";
import { useSendLoopToBlender } from "../../hooks/useSendLoopToBlender";
import { useToast } from "../../components/ui/ToastProvider";
import { HudTooltip } from "../../components/ui/HudTooltip";
import { VideoDrawingCanvas, type VideoDrawingCanvasRef } from "./VideoDrawingCanvas";
import { AnalysisTimeline } from "./AnalysisTimeline";
import { DrawingToolbar } from "../../components/drawing/DrawingToolbar";
import { KeyframesDrawer } from "./KeyframesDrawer";
import { generateLoopAnnotationOverlays } from "./renderAnnotatedOverlays";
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
  initialFps?: number;
  backView?: string;
  onBack: () => void;
}

export function AnalyzeVideoView({
  rootPath,
  mediaPath,
  initialTime = 0,
  initialFps,
  backView: _backView,
  onBack,
}: AnalyzeVideoViewProps) {
  const { showToast } = useToast();
  const video1Ref = useRef<HTMLVideoElement | null>(null);
  const video2Ref = useRef<HTMLVideoElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [activeSlot, setActiveSlot] = useState<1 | 2>(1);
  const activeSlotRef = useRef<1 | 2>(1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const drawingCanvasRef = useRef<VideoDrawingCanvasRef | null>(null);
  const topOverflowMenuRef = useRef<HTMLDivElement | null>(null);

  const getActiveVid = useCallback(() => {
    return activeSlotRef.current === 1 ? video1Ref.current : video2Ref.current;
  }, []);

  const getStandbyVid = useCallback(() => {
    return activeSlotRef.current === 1 ? video2Ref.current : video1Ref.current;
  }, []);

  // Keep videoRef in sync with whichever slot is active
  videoRef.current = getActiveVid();

  // ── Video State ──
  const [currentTime, setCurrentTime] = useState(initialTime);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playRate, setPlayRate] = useState(1);
  const [fps, setFps] = useState<number>(initialFps && initialFps > 0 ? initialFps : 24);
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
  const [showTopOverflowMenu, setShowTopOverflowMenu] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [isMuted, setIsMuted] = useState(true);

  // High-performance loop & frame presentation synchronization refs
  const isPlayingRef = useRef(false);
  const loopRegionRef = useRef<LoopRegion>({ enabled: false, startTime: null, endTime: null });
  const fpsRef = useRef(24);

  // ── Drawing & Onion Skinning State ──
  // Starts collapsed/hidden unless activated by pressing D or clicking Draw button
  const [isDrawMode, setIsDrawMode] = useState(false);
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

  // ── Blender Loop Send Bridge ──
  const { sendLoopClip, isSendingLoop } = useSendLoopToBlender();

  // Keep refs synchronized for the zero-latency frame callback loop
  isPlayingRef.current = isPlaying;
  loopRegionRef.current = loopRegion;
  fpsRef.current = fps;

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

  // Keep DOM properties strictly synced across both dual-video elements
  useEffect(() => {
    if (video1Ref.current) video1Ref.current.muted = isMuted;
    if (video2Ref.current) video2Ref.current.muted = isMuted;
  }, [isMuted]);

  useEffect(() => {
    if (video1Ref.current) video1Ref.current.playbackRate = playRate;
    if (video2Ref.current) video2Ref.current.playbackRate = playRate;
  }, [playRate]);

  // Pre-prime standby video element at loop start whenever loop region changes
  useEffect(() => {
    if (loopRegion.enabled && loopRegion.startTime !== null) {
      const start = Math.min(loopRegion.startTime, loopRegion.endTime ?? loopRegion.startTime);
      const standby = getStandbyVid();
      if (standby) {
        standby.currentTime = start;
      }
    }
  }, [loopRegion, getStandbyVid]);

  const videoDisplayTitle = useMemo(() => {
    return mediaPath.split("/").pop() || mediaPath;
  }, [mediaPath]);

  // Close top overflow menu on outside click or Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (topOverflowMenuRef.current && !topOverflowMenuRef.current.contains(e.target as Node)) {
        setShowTopOverflowMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowTopOverflowMenu(false);
    };

    if (showTopOverflowMenu) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showTopOverflowMenu]);

  // ── Load saved annotations and native video framerate on mount ──
  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      setIsLoadingAnnotations(true);
      try {
        const [annotResult, detailResult] = await Promise.allSettled([
          fetchVideoAnnotations(rootPath, mediaPath),
          fetch("/api/videos/detail", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ rootPath, videoRelativePath: mediaPath }),
          }).then((r) => (r.ok ? r.json() : null)),
        ]);

        if (!isMounted) return;

        let detectedFps: number | null = null;
        if (annotResult.status === "fulfilled" && annotResult.value) {
          const data = annotResult.value;
          if (data.framerate && data.framerate > 0) {
            detectedFps = data.framerate;
          }
          if (data.frames) {
            setAllFramesMap(data.frames);
          }
          if (data.updatedAt) {
            setLastSavedTime(data.updatedAt);
          }
        }

        // If no custom framerate in annotations, check the video's probed native framerate from database
        if (!detectedFps && detailResult.status === "fulfilled" && detailResult.value?.video?.framerate) {
          const parsed = parseFloat(detailResult.value.video.framerate);
          if (!isNaN(parsed) && parsed > 0) {
            detectedFps = parsed;
          }
        }

        if (detectedFps && detectedFps > 0) {
          setFps(detectedFps);
        } else if (initialFps && initialFps > 0) {
          setFps(initialFps);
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
  }, [rootPath, mediaPath, initialFps]);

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

  // ── High-Performance Dual-Video Zero-Latency Loop Engine ──
  useEffect(() => {
    const v1 = video1Ref.current;
    const v2 = video2Ref.current;
    if (!v1) return;

    let rVFCId1: number | null = null;
    let rVFCId2: number | null = null;
    let rAFId: number | null = null;
    let isActive = true;

    const checkLoopAndSyncTime = (mediaTime: number, fromSlot: 1 | 2) => {
      // Only process presentation callbacks from the currently active video element
      if (activeSlotRef.current !== fromSlot) return;

      const activeVid = fromSlot === 1 ? v1 : v2;
      const standbyVid = fromSlot === 1 ? v2 : v1;
      const region = loopRegionRef.current;
      const currentFps = fpsRef.current || 24;
      const playbackRate = activeVid?.playbackRate || 1;
      const frameDuration = 1 / currentFps;

      if (region.enabled && region.startTime !== null && region.endTime !== null && isPlayingRef.current) {
        const start = Math.min(region.startTime, region.endTime);
        const end = Math.max(region.startTime, region.endTime);

        if (end > start + 0.02) {
          // Half-frame threshold triggers seamless flip before compositor draws past boundary
          const endThreshold = end - frameDuration * 0.45 * Math.abs(playbackRate);

          if (mediaTime >= endThreshold) {
            if (standbyVid && activeVid) {
              // 1. Prime and play the standby video (which was already seeked & decoded to start!)
              standbyVid.currentTime = start;
              standbyVid.playbackRate = playbackRate;
              standbyVid.muted = isMuted;
              standbyVid.play().catch(() => {});

              // 2. Flip active slot instantly
              const nextSlot = fromSlot === 1 ? 2 : 1;
              activeSlotRef.current = nextSlot;
              setActiveSlot(nextSlot);
              videoRef.current = standbyVid;
              setCurrentTime(start);

              // 3. Retire old active video: pause and pre-seek to start in background for next iteration
              activeVid.pause();
              activeVid.currentTime = start;
              return;
            } else if (activeVid) {
              // Single-video fallback
              activeVid.currentTime = start;
              setCurrentTime(start);
              if (isPlayingRef.current) {
                activeVid.play().catch(() => {});
              }
              return;
            }
          }
        }
      }

      setCurrentTime(mediaTime);
    };

    if ("requestVideoFrameCallback" in HTMLVideoElement.prototype) {
      const onFrame1 = (_now: DOMHighResTimeStamp, metadata: { mediaTime: number }) => {
        if (!isActive) return;
        checkLoopAndSyncTime(metadata.mediaTime, 1);
        rVFCId1 = (v1 as any).requestVideoFrameCallback(onFrame1);
      };
      rVFCId1 = (v1 as any).requestVideoFrameCallback(onFrame1);

      if (v2) {
        const onFrame2 = (_now: DOMHighResTimeStamp, metadata: { mediaTime: number }) => {
          if (!isActive) return;
          checkLoopAndSyncTime(metadata.mediaTime, 2);
          rVFCId2 = (v2 as any).requestVideoFrameCallback(onFrame2);
        };
        rVFCId2 = (v2 as any).requestVideoFrameCallback(onFrame2);
      }
    } else {
      const onRaf = () => {
        if (!isActive) return;
        const curSlot = activeSlotRef.current;
        const active = curSlot === 1 ? v1 : v2;
        if (active && !active.paused) {
          checkLoopAndSyncTime(active.currentTime, curSlot);
        }
        rAFId = requestAnimationFrame(onRaf);
      };
      rAFId = requestAnimationFrame(onRaf);
    }

    return () => {
      isActive = false;
      if (rVFCId1 !== null && "cancelVideoFrameCallback" in HTMLVideoElement.prototype) {
        (v1 as any).cancelVideoFrameCallback(rVFCId1);
      }
      if (v2 && rVFCId2 !== null && "cancelVideoFrameCallback" in HTMLVideoElement.prototype) {
        (v2 as any).cancelVideoFrameCallback(rVFCId2);
      }
      if (rAFId !== null) {
        cancelAnimationFrame(rAFId);
      }
    };
  }, [mediaUrl, isMuted]);

  // Auxiliary sync for scrubbing or state changes
  const handleTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    if (e.currentTarget === getActiveVid()) {
      setCurrentTime(e.currentTarget.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    const vid = video1Ref.current;
    if (!vid) return;
    setDuration(vid.duration || 0);
    setVideoDimensions({
      width: vid.videoWidth || 1920,
      height: vid.videoHeight || 1080,
    });
    setVideoError(null);
    if (initialTime > 0 && initialTime < vid.duration) {
      vid.currentTime = initialTime;
      setCurrentTime(initialTime);
      if (video2Ref.current) {
        video2Ref.current.currentTime = initialTime;
      }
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
    const active = getActiveVid();
    if (!active) return;
    const clamped = Math.max(0, Math.min(duration || 0, t));
    active.currentTime = clamped;
    setCurrentTime(clamped);

    // If loop is active, keep standby video ready at loop start
    const standby = getStandbyVid();
    if (standby && loopRegion.enabled && loopRegion.startTime !== null) {
      const start = Math.min(loopRegion.startTime, loopRegion.endTime ?? loopRegion.startTime);
      standby.currentTime = start;
    }
  };

  const stepFrame = (delta: number) => {
    const active = getActiveVid();
    if (!active) return;
    if (!active.paused) {
      active.pause();
      const standby = getStandbyVid();
      if (standby) standby.pause();
      setIsPlaying(false);
    }
    const frameDelta = (1 / fps) * delta;
    seekToTime(active.currentTime + frameDelta);
  };

  const togglePlay = () => {
    const active = getActiveVid();
    if (!active) return;
    if (active.paused) {
      if (loopRegion.enabled && loopRegion.startTime !== null && loopRegion.endTime !== null) {
        const start = Math.min(loopRegion.startTime, loopRegion.endTime);
        const end = Math.max(loopRegion.startTime, loopRegion.endTime);
        if (currentTime < start || currentTime >= end) {
          active.currentTime = start;
          setCurrentTime(start);
        }
        const standby = getStandbyVid();
        if (standby) {
          standby.currentTime = start;
          standby.pause();
        }
      }
      active.play().catch(() => {});
      setIsPlaying(true);
    } else {
      active.pause();
      const standby = getStandbyVid();
      if (standby) standby.pause();
      setIsPlaying(false);
    }
  };

  const handleEnded = () => {
    if (loopRegion.enabled && loopRegion.startTime !== null) {
      const start = Math.min(loopRegion.startTime, loopRegion.endTime ?? loopRegion.startTime);
      const standby = getStandbyVid();
      const active = getActiveVid();
      if (standby && active && isPlayingRef.current) {
        standby.currentTime = start;
        standby.playbackRate = playRate;
        standby.muted = isMuted;
        standby.play().catch(() => {});
        const nextSlot = activeSlotRef.current === 1 ? 2 : 1;
        activeSlotRef.current = nextSlot;
        setActiveSlot(nextSlot);
        videoRef.current = standby;
        setCurrentTime(start);
        active.pause();
        active.currentTime = start;
      } else {
        seekToTime(start);
        if (active && isPlayingRef.current) {
          active.play().catch(() => {});
        }
      }
    } else {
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
    const safeFps = fps && fps > 0 ? fps : 24;
    const startFrame = Math.floor(currentTime * safeFps);
    const inTime = Math.max(0, startFrame / safeFps);

    setLoopRegion((prev) => {
      const minEnd = inTime + 1 / safeFps;
      const nextEnd = prev.endTime !== null ? Math.max(minEnd, prev.endTime) : duration;
      return {
        ...prev,
        startTime: inTime,
        endTime: nextEnd,
        enabled: true,
      };
    });
    showToast({
      type: "info",
      title: "In Point Set",
      message: `Loop start: ${inTime.toFixed(2)}s (Frame ${startFrame})`,
    });
  };

  const handleSetLoopOut = () => {
    const safeFps = fps && fps > 0 ? fps : 24;
    // Inclusive end: includes the current frame being viewed through its end boundary
    const endFrame = currentFrameIndex + 1;
    const outTime = Math.min(duration, endFrame / safeFps);

    setLoopRegion((prev) => {
      const maxStart = Math.max(0, outTime - 1 / safeFps);
      const nextStart = prev.startTime !== null ? Math.min(maxStart, prev.startTime) : 0;
      return {
        ...prev,
        startTime: nextStart,
        endTime: outTime,
        enabled: true,
      };
    });
    showToast({
      type: "info",
      title: "Out Point Set",
      message: `Loop end: ${outTime.toFixed(2)}s (Frame ${currentFrameIndex} inclusive)`,
    });
  };

  const handleSetLoopRange = (start: number, end: number) => {
    const safeFps = fps && fps > 0 ? fps : 24;
    const startFrame = Math.floor(Math.min(start, end) * safeFps);
    const endFrame = Math.max(startFrame + 1, Math.round(Math.max(start, end) * safeFps));
    setLoopRegion({
      enabled: true,
      startTime: Math.max(0, startFrame / safeFps),
      endTime: Math.min(duration, endFrame / safeFps),
    });
  };

  const handleToggleLoop = () => {
    if (loopRegion.startTime === null || loopRegion.endTime === null) {
      // Create a focused movement loop centered around current playhead for motion analysis
      if (duration > 0) {
        const span = Math.min(2.0, duration);
        const half = span / 2;
        let start = Math.max(0, currentTime - half);
        let end = Math.min(duration, currentTime + half);
        if (end - start < span) {
          if (start === 0) end = Math.min(duration, span);
          else if (end === duration) start = Math.max(0, duration - span);
        }
        setLoopRegion({
          enabled: true,
          startTime: start,
          endTime: end,
        });
        showToast({
          type: "info",
          title: "Movement Loop Active",
          message: `Looping ${start.toFixed(2)}s → ${end.toFixed(2)}s (${(end - start).toFixed(2)}s)`,
        });
      } else {
        setLoopRegion({
          enabled: true,
          startTime: 0,
          endTime: duration,
        });
      }
    } else {
      setLoopRegion((prev) => {
        const nextEnabled = !prev.enabled;
        if (nextEnabled && prev.startTime !== null && prev.endTime !== null) {
          const s = Math.min(prev.startTime, prev.endTime);
          const e = Math.max(prev.startTime, prev.endTime);
          if (currentTime < s || currentTime >= e) {
            seekToTime(s);
          }
        }
        return { ...prev, enabled: nextEnabled };
      });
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

  const handleSendLoopToBlender = useCallback(
    async (options?: { includeAnnotations: boolean; holdKeyframes: boolean }) => {
      if (!loopRegion.enabled || loopRegion.startTime === null || loopRegion.endTime === null) return;
      const safeFps = fps && fps > 0 ? fps : 24;
      const rawStart = Math.min(loopRegion.startTime, loopRegion.endTime);
      const rawEnd = Math.max(loopRegion.startTime, loopRegion.endTime);
      const startFrame = Math.floor(rawStart * safeFps);
      const endFrame = Math.max(startFrame + 1, Math.round(rawEnd * safeFps));
      const start = Math.max(0, startFrame / safeFps);
      const end = Math.min(duration > 0 ? duration : rawEnd, endFrame / safeFps);
      if (end <= start) return;

      let overlays: Record<number, string> | undefined = undefined;
      let shouldIncludeAnnotations = options?.includeAnnotations ?? false;

      if (shouldIncludeAnnotations) {
        const vid = videoRef.current;
        const vWidth = vid?.videoWidth || 1920;
        const vHeight = vid?.videoHeight || 1080;
        const res = generateLoopAnnotationOverlays(
          allFramesMap,
          startFrame,
          endFrame,
          vWidth,
          vHeight
        );
        if (res.annotatedCount > 0) {
          overlays = res.overlays;
        } else {
          shouldIncludeAnnotations = false;
        }
      }

      await sendLoopClip({
        rootPath,
        mediaPath,
        startTime: start,
        endTime: end,
        fps: safeFps,
        includeAnnotations: shouldIncludeAnnotations,
        holdKeyframes: options?.holdKeyframes ?? true,
        overlays,
      });
    },
    [loopRegion, fps, duration, allFramesMap, rootPath, mediaPath, sendLoopClip]
  );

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
          const active = getActiveVid();
          if (active) {
            active.pause();
            const standby = getStandbyVid();
            if (standby) standby.pause();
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
        if (keyLower === "m") {
          e.preventDefault();
          setIsMuted((prev) => !prev);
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

  const activeFpsPreset = COMMON_FPS_PRESETS.find((p) => p.value === fps);

  return (
    <div
      ref={containerRef}
      className={`flex flex-col gap-2 h-full w-full select-none p-1.5 sm:p-2 transition-all duration-300 ${
        isTheaterMode ? "max-w-[100vw]" : "max-w-[1920px] mx-auto"
      }`}
    >
      {/* ── 1. Top Header Bar: ← Back main.mp4 on the left, 12 fps • Saved ⛶ ⋯ on the right ── */}
      <div className="shrink-0 relative z-40 flex items-center justify-between gap-2 px-3 py-1.5 rounded-2xl bg-[rgba(18,18,24,0.94)] border border-[rgba(255,255,255,0.12)] shadow-xl backdrop-blur-2xl text-xs">
        {/* Left: Back button & Title */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-xs font-medium text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-1.5 min-w-0 font-sans">
            <Film className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
            <h1 className="text-xs sm:text-sm font-semibold text-white truncate max-w-[280px] sm:max-w-md" title={videoDisplayTitle}>
              {videoDisplayTitle}
            </h1>
          </div>
        </div>

        {/* Right: 12 fps • Saved ⛶ ⋯ */}
        <div className="flex items-center gap-2.5 shrink-0 font-mono text-xs">
          {/* FPS selector */}
          <HudTooltip label={activeFpsPreset?.label || `${fps} fps`} side="bottom">
            <div className="flex items-center bg-black/40 border border-white/10 rounded-lg px-2 py-0.5">
              <select
                value={fps}
                onChange={(e) => setFps(parseFloat(e.target.value))}
                aria-label="Frame Rate"
                className="bg-transparent text-[11px] font-mono text-white/90 font-medium focus:outline-none cursor-pointer"
              >
                {!COMMON_FPS_PRESETS.some((p) => Math.abs(p.value - fps) < 0.05) && (
                  <option value={fps} className="bg-[#121218] text-white">
                    {Number.isInteger(fps) ? fps : fps.toFixed(2)} fps (Native)
                  </option>
                )}
                {COMMON_FPS_PRESETS.map((p) => (
                  <option key={p.value} value={p.value} className="bg-[#121218] text-white">
                    {p.value} fps
                  </option>
                ))}
              </select>
            </div>
          </HudTooltip>

          {/* Save Status indicator */}
          <div className="flex items-center text-[11px]">
            {isSaving ? (
              <span className="flex items-center gap-1 text-white/50">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Saving…</span>
              </span>
            ) : isDirty ? (
              <button
                type="button"
                onClick={() => handleManualSave()}
                className="flex items-center gap-1.5 text-amber-300 hover:text-amber-200 cursor-pointer font-sans"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                <span>Save</span>
              </button>
            ) : (
              <span className="text-white/40 flex items-center gap-1 font-sans">
                • Saved
              </span>
            )}
          </div>

          {/* Fullscreen Button */}
          <HudTooltip label={isFullscreen ? "Exit Fullscreen (F)" : "Fullscreen (F)"} side="bottom">
            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-label="Toggle Fullscreen"
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 border border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </HudTooltip>

          {/* ⋯ Top Overflow Menu */}
          <div className="relative" ref={topOverflowMenuRef}>
            <button
              type="button"
              title="More options"
              onClick={() => setShowTopOverflowMenu((prev) => !prev)}
              aria-label="More options"
              className={`flex h-7 w-7 items-center justify-center rounded-lg border transition cursor-pointer ${
                showTopOverflowMenu
                  ? "bg-white/15 border-white/30 text-white"
                  : "bg-white/5 border-white/10 text-[var(--text-secondary)] hover:text-white hover:bg-white/10"
              }`}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>

            {showTopOverflowMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowTopOverflowMenu(false)}
                />
                <div className="absolute top-9 right-0 w-48 rounded-xl bg-[rgba(18,18,24,0.98)] border border-white/20 p-1.5 shadow-2xl backdrop-blur-2xl z-50 flex flex-col gap-0.5 text-xs font-sans">
                  {/* Theater Mode */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsTheaterMode((prev) => !prev);
                      setShowTopOverflowMenu(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
                  >
                    <Tv className="h-3.5 w-3.5" />
                    <span>{isTheaterMode ? "Standard View" : "Theater Mode"}</span>
                  </button>

                  {/* Keyboard Shortcuts */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowShortcutModal(true);
                      setShowTopOverflowMenu(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
                  >
                    <Keyboard className="h-3.5 w-3.5" />
                    <span>Keyboard Shortcuts (?)</span>
                  </button>

                  {/* Save Annotations */}
                  <button
                    type="button"
                    onClick={() => {
                      handleManualSave();
                      setShowTopOverflowMenu(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Save Annotations</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── 2. Viewport & Aspect-Ratio-Locked Overlay Canvas ── */}
      <div
        ref={viewportRef}
        className="relative z-10 flex-1 min-h-[320px] w-full flex items-center justify-center rounded-2xl bg-black overflow-hidden border border-white/10 shadow-2xl transition-all duration-300"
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
            {/* Dual Video Elements: Seamless Ping-Pong Looping */}
            <video
              ref={video1Ref}
              src={mediaUrl}
              crossOrigin="anonymous"
              preload="auto"
              muted={isMuted}
              playsInline
              onTimeUpdate={handleTimeUpdate}
              onLoadedMetadata={handleLoadedMetadata}
              onEnded={handleEnded}
              onError={() => setVideoError("Failed to load or decode video format.")}
              className={`w-full h-full block absolute inset-0 ${
                activeSlot === 1 ? "opacity-100 z-10" : "opacity-0 z-0 pointer-events-none"
              }`}
            />
            <video
              ref={video2Ref}
              src={mediaUrl}
              crossOrigin="anonymous"
              preload="auto"
              muted={isMuted}
              playsInline
              onTimeUpdate={handleTimeUpdate}
              onEnded={handleEnded}
              className={`w-full h-full block absolute inset-0 ${
                activeSlot === 2 ? "opacity-100 z-10" : "opacity-0 z-0 pointer-events-none"
              }`}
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

        {/* ── Draw Mode Activation Button (When toolbar is hidden) ── */}
        {!isDrawMode && (
          <div className="absolute top-3 left-3 z-30">
            <HudTooltip label="Enter Drawing Mode (D)" side="bottom">
              <button
                type="button"
                onClick={() => setIsDrawMode(true)}
                aria-label="Enter Drawing Mode"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-none bg-[rgba(12,13,18,0.9)] border border-white/15 text-white/80 hover:text-white hover:bg-[rgba(12,13,18,0.98)] shadow-lg backdrop-blur-md transition cursor-pointer text-xs font-medium"
              >
                <Pencil className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Draw (D)</span>
              </button>
            </HudTooltip>
          </div>
        )}

        {/* ── Floating Breakdown Drawing Toolbar HUD (Active when isDrawMode is ON) ── */}
        {isDrawMode && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-40 pointer-events-auto">
            <DrawingToolbar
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
              onClose={() => setIsDrawMode(false)}
              onionSkin={onionSkin}
              onUpdateOnionSkin={setOnionSkin}
            />
          </div>
        )}

        {/* ── Floating Timeline Zoom Chip in Corner of Video ── */}
        <div className="absolute bottom-3 right-3 z-30 flex items-center gap-0.5 bg-black/60 border border-white/10 rounded-lg p-0.5 backdrop-blur-md">
          <button
            type="button"
            disabled={zoomLevel <= 1}
            onClick={() => setZoomLevel((z) => (z === 8 ? 4 : z === 4 ? 2 : 1))}
            aria-label="Zoom Out Timeline"
            className="p-1 rounded text-white/50 hover:text-white disabled:opacity-20 cursor-pointer"
          >
            <ZoomOut className="h-3 w-3" />
          </button>
          <span className="text-[10px] font-mono font-bold px-1 text-white/70">
            {zoomLevel}x
          </span>
          <button
            type="button"
            disabled={zoomLevel >= 8}
            onClick={() => setZoomLevel((z) => (z === 1 ? 2 : z === 2 ? 4 : 8))}
            aria-label="Zoom In Timeline"
            className="p-1 rounded text-white/50 hover:text-white disabled:opacity-20 cursor-pointer"
          >
            <ZoomIn className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* ── 3. Pro Animation Reference Timeline Bar ── */}
      <div className="shrink-0 relative z-30">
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
          onExportCompositePng={handleExportCompositePng}
          isMuted={isMuted}
          onToggleMute={() => setIsMuted((m) => !m)}
          zoomLevel={zoomLevel}
          onSetZoomLevel={setZoomLevel}
          onSendLoopToBlender={handleSendLoopToBlender}
          isSendingToBlender={isSendingLoop}
        />
      </div>

      {/* ── 4. Keyframe Remarks & Breakdown Notes Drawer ── */}
      {!isTheaterMode && (
        <div className="shrink-0 relative z-20">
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

            <div className="grid grid-cols-2 gap-4 max-h-[65vh] overflow-y-auto pr-1 font-sans">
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
                  <div className="flex justify-between"><span>Toggle Ghosting</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">S</kbd></div>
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
                  <div className="flex justify-between"><span>Mute / Unmute Audio</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">M</kbd></div>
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
