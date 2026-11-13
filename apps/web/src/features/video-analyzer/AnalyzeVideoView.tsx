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
  Compass,
  RotateCcw,
} from "lucide-react";
import { apiUrl, captureFrame, fetchVideoAnnotations, getVideoDetail, saveVideoAnnotations } from "../../lib/api";
import { onDesktopCloseRequested } from "../../lib/desktop";
import { useSendLoopToBlender } from "../../hooks/useSendLoopToBlender";
import { useToast } from "../../components/ui/ToastProvider";
import { HudTooltip } from "../../components/ui/HudTooltip";
import { VideoDrawingCanvas, type VideoDrawingCanvasRef } from "./VideoDrawingCanvas";
import { AnalysisTimeline } from "./AnalysisTimeline";
import { DrawingToolbar } from "../../components/drawing/DrawingToolbar";
import { VideoAnalysisGuidesOverlay } from "./VideoAnalysisGuidesOverlay";
import { generateLoopAnnotationOverlays } from "./renderAnnotatedOverlays";
import {
  COMMON_FPS_PRESETS,
  POSE_ARCHETYPES,
  type VideoDrawingStroke,
  type VideoDrawingTool,
  type VideoFrameAnnotation,
  type VideoAnnotationsData,
  type OnionSkinConfig,
  type LoopRegion,
  type PoseArchetype,
  type PlaybackCadence,
  type CompositionGuidesConfig,
  type SavedLoopRegion,
  LOOP_COLOR_PALETTE,
} from "./types";

/**
 * Maps a media file path to its library video folder, which is what the video detail
 * endpoint expects: `<folder>/main.mp4` and `<folder>/clips/<clip>` both map to `<folder>`.
 * Returns null for media that isn't part of a library video (e.g. loose media files).
 */
function videoFolderForMediaPath(mediaPath: string): string | null {
  const parts = mediaPath.split("/").filter(Boolean);
  const fileName = parts[parts.length - 1] ?? "";
  if (parts.length >= 2 && /^main\.[^./]+$/i.test(fileName)) {
    return parts.slice(0, -1).join("/");
  }
  if (parts.length >= 3 && parts[parts.length - 2] === "clips") {
    return parts.slice(0, -2).join("/");
  }
  return null;
}

/** Parses a probed framerate such as "29.97 fps", "24", or a raw "30000/1001" fraction. */
function parseFramerate(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const text = raw.replace(/fps/i, "").trim();
  const fraction = text.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  const value = fraction
    ? Number(fraction[2]) > 0
      ? Number(fraction[1]) / Number(fraction[2])
      : NaN
    : parseFloat(text);
  return Number.isFinite(value) && value > 0 && value <= 240 ? value : null;
}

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

  // ── Viewport Pan & Zoom State ──
  const [viewportZoom, setViewportZoom] = useState<number>(1);
  const [viewportPan, setViewportPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const panStartRef = useRef<{ mouseX: number; mouseY: number; panX: number; panY: number }>({
    mouseX: 0,
    mouseY: 0,
    panX: 0,
    panY: 0,
  });

  // ── Animation Playback Cadence & Ping-Pong State ──
  const [isPingPong, setIsPingPong] = useState(false);
  const isPingPongRef = useRef(false);
  isPingPongRef.current = isPingPong;
  const pingPongDirRef = useRef<1 | -1>(1);
  const lastReverseTimeRef = useRef<number>(0);
  const [cadence, setCadence] = useState<PlaybackCadence>(1);
  const cadenceRef = useRef<PlaybackCadence>(1);
  cadenceRef.current = cadence;

  // ── Composition & Alignment Guides State ──
  const [guidesConfig, setGuidesConfig] = useState<CompositionGuidesConfig>({
    centerCrosshair: false,
    ruleOfThirds: false,
    horizonLine: false,
    horizonY: 0.5,
  });

  // ── Quick-Flip A/B Comparison Ref ──
  const quickFlipFrameRef = useRef<number | null>(null);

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

  // ── Loop Region & Multi-Loop State ──
  const [loopRegion, setLoopRegion] = useState<LoopRegion>({
    enabled: false,
    startTime: null,
    endTime: null,
  });
  const [savedLoops, setSavedLoopsState] = useState<SavedLoopRegion[]>([]);
  const [activeLoopId, setActiveLoopIdState] = useState<string | null>(null);
  const [isLoopFocused, setIsLoopFocused] = useState(false);

  // ── Annotations & Keyframes Persistence State ──
  const [allFramesMap, setAllFramesMapState] = useState<Record<number, VideoFrameAnnotation>>({});
  const [isLoadingAnnotations, setIsLoadingAnnotations] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);

  // Persisted data mirrors. Every write goes through the setters below so the refs are
  // always current, letting saves read the latest data synchronously (no stale closures,
  // no reliance on when React runs state updaters).
  const allFramesMapRef = useRef<Record<number, VideoFrameAnnotation>>({});
  const savedLoopsRef = useRef<SavedLoopRegion[]>([]);
  const activeLoopIdRef = useRef<string | null>(null);
  const durationRef = useRef(0);
  // Persistence bookkeeping
  const canPersistRef = useRef(false); // false while loading or after a failed load
  const editRevisionRef = useRef(0); // bumped on every unsaved edit
  const isDirtyRef = useRef(false);
  const saveChainRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const leaveArmedRef = useRef(false);
  // Set when a saved active loop is restored on open; the playhead is aligned to it
  // once the video's metadata is available.
  const restoredLoopSeekPendingRef = useRef(false);

  const setAllFramesMap = useCallback(
    (
      next:
        | Record<number, VideoFrameAnnotation>
        | ((prev: Record<number, VideoFrameAnnotation>) => Record<number, VideoFrameAnnotation>)
    ) => {
      const resolved = typeof next === "function" ? next(allFramesMapRef.current) : next;
      allFramesMapRef.current = resolved;
      setAllFramesMapState(resolved);
    },
    []
  );

  const setSavedLoops = useCallback(
    (next: SavedLoopRegion[] | ((prev: SavedLoopRegion[]) => SavedLoopRegion[])) => {
      const resolved = typeof next === "function" ? next(savedLoopsRef.current) : next;
      savedLoopsRef.current = resolved;
      setSavedLoopsState(resolved);
    },
    []
  );

  const setActiveLoopId = useCallback((id: string | null) => {
    activeLoopIdRef.current = id;
    setActiveLoopIdState(id);
  }, []);

  const markDirty = useCallback(() => {
    editRevisionRef.current += 1;
    isDirtyRef.current = true;
    leaveArmedRef.current = false;
    setIsDirty(true);
  }, []);

  // ── Blender Loop Send Bridge ──
  const { sendLoopClip, isSendingLoop } = useSendLoopToBlender();

  // Keep refs synchronized for the zero-latency frame callback loop
  isPlayingRef.current = isPlaying;
  loopRegionRef.current = loopRegion;
  fpsRef.current = fps;
  durationRef.current = duration;

  // Editing is only allowed once saved annotations have loaded successfully; otherwise a
  // save could overwrite the existing file with partial data.
  const canEdit = !isLoadingAnnotations && !loadError;

  const currentFrameIndex = useMemo(() => {
    return Math.floor(currentTime * fps);
  }, [currentTime, fps]);

  const activeFrameStrokes = useMemo(() => {
    return allFramesMap[currentFrameIndex]?.strokes || [];
  }, [allFramesMap, currentFrameIndex]);

  const currentFrameArchetype = useMemo(() => {
    const ann = allFramesMap[currentFrameIndex];
    if (!ann) return undefined;
    return ann.archetype || (ann.strokes?.length || ann.note?.trim() ? "key" : undefined);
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
      canPersistRef.current = false;
      setIsLoadingAnnotations(true);
      setLoadError(null);
      try {
        const videoFolder = videoFolderForMediaPath(mediaPath);
        const [annotResult, detailResult] = await Promise.allSettled([
          fetchVideoAnnotations(rootPath, mediaPath),
          // Library videos and their clips can look up the probed native framerate.
          // Loose media files have no detail entry, so skip the request entirely.
          videoFolder
            ? getVideoDetail({ rootPath, videoRelativePath: videoFolder })
            : Promise.resolve(null),
        ]);

        if (!isMounted) return;

        let detectedFps: number | null = null;
        if (annotResult.status === "rejected") {
          // The server returns an empty document for videos that were never annotated, so a
          // rejection is a real failure. Keep saving disabled so we never overwrite the file.
          const reason = annotResult.reason;
          setLoadError(reason instanceof Error && reason.message ? reason.message : "Unknown error");
        } else if (annotResult.value) {
          const data = annotResult.value;
          if (data.framerate && data.framerate > 0) {
            detectedFps = data.framerate;
          }
          setAllFramesMap(data.frames ?? {});
          setSavedLoops(data.loops ?? []);
          if (data.loops && data.loops.length > 0) {
            // Only engage an active loop if data.activeLoopId was explicitly saved as active
            if (data.activeLoopId) {
              const target = data.loops.find((l) => l.id === data.activeLoopId);
              if (target) {
                restoredLoopSeekPendingRef.current = true;
                setActiveLoopId(target.id);
                setLoopRegion({
                  enabled: true,
                  startTime: target.startTime,
                  endTime: target.endTime,
                });
              }
            }
          }
          if (data.updatedAt) {
            setLastSavedTime(data.updatedAt);
          }
          canPersistRef.current = true;
        }

        // If no custom framerate in annotations, check the video's probed native framerate from database
        if (!detectedFps && detailResult.status === "fulfilled") {
          const parsed = parseFramerate(detailResult.value?.video?.framerate);
          if (parsed) {
            detectedFps = parsed;
          }
        }

        if (detectedFps && detectedFps > 0) {
          setFps(detectedFps);
        } else if (initialFps && initialFps > 0) {
          setFps(initialFps);
        }
      } catch (err) {
        if (isMounted) {
          setLoadError(err instanceof Error && err.message ? err.message : "Unknown error");
        }
      } finally {
        if (isMounted) setIsLoadingAnnotations(false);
      }
    }
    loadData();
    return () => {
      isMounted = false;
    };
  }, [rootPath, mediaPath, initialFps, loadAttempt, setAllFramesMap, setSavedLoops, setActiveLoopId]);

  // ── Manual & Auto Save ──
  // Saves are queued so they reach the server in order, and each one snapshots the latest
  // data from refs at the moment it runs. Resolves true when everything is persisted.
  const handleManualSave = useCallback(
    (options?: { silent?: boolean }): Promise<boolean> => {
      const silent = options?.silent ?? false;
      const run = async (): Promise<boolean> => {
        if (!canPersistRef.current) {
          if (!silent) {
            showToast({
              type: "error",
              title: "Saving Disabled",
              message: "Saved sketches for this video couldn't be loaded, so saving is paused to protect them.",
            });
          }
          return false;
        }
        const revision = editRevisionRef.current;
        setIsSaving(true);
        try {
          const payload: VideoAnnotationsData = {
            mediaPath,
            framerate: fpsRef.current,
            duration: durationRef.current,
            updatedAt: new Date().toISOString(),
            frames: allFramesMapRef.current,
            loops: savedLoopsRef.current,
            activeLoopId: activeLoopIdRef.current ?? undefined,
          };
          const res = await saveVideoAnnotations(rootPath, mediaPath, payload);
          setLastSavedTime(res.updatedAt);
          setSaveFailed(false);
          // Only mark clean if nothing changed while the request was in flight.
          if (editRevisionRef.current === revision) {
            isDirtyRef.current = false;
            setIsDirty(false);
          }
          if (!silent) {
            showToast({ type: "success", title: "Saved", message: "Annotations saved successfully." });
          }
          return true;
        } catch {
          setSaveFailed(true);
          if (!silent) {
            showToast({ type: "error", title: "Save Failed", message: "Could not save annotations." });
          }
          return false;
        } finally {
          setIsSaving(false);
        }
      };
      const next = saveChainRef.current.then(run, run);
      saveChainRef.current = next;
      return next;
    },
    [rootPath, mediaPath, showToast]
  );

  // Persist everything that's still unsaved. Resolves true when nothing is left unsaved.
  const flushPendingSave = useCallback(async (): Promise<boolean> => {
    if (!isDirtyRef.current) {
      // A save may still be in flight; wait for it so we don't navigate mid-request.
      await saveChainRef.current;
      return !isDirtyRef.current;
    }
    await handleManualSave({ silent: true });
    return !isDirtyRef.current;
  }, [handleManualSave]);
  const flushPendingSaveRef = useRef(flushPendingSave);
  flushPendingSaveRef.current = flushPendingSave;

  // ── Debounced Auto-save ──
  useEffect(() => {
    if (!isDirty || !canEdit) return;
    const timer = setTimeout(() => {
      handleManualSave({ silent: true });
    }, 1200);
    return () => clearTimeout(timer);
  }, [isDirty, allFramesMap, savedLoops, activeLoopId, handleManualSave, canEdit]);

  // ── Save before the desktop window closes ──
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    onDesktopCloseRequested(async () => {
      if (!isDirtyRef.current) return;
      // Never block closing for long if the server is unreachable.
      await Promise.race([
        flushPendingSaveRef.current(),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // ── Back navigation: save first, never drop unsaved work silently ──
  const handleBack = useCallback(async () => {
    if (!canPersistRef.current || leaveArmedRef.current) {
      onBack();
      return;
    }
    const saved = await flushPendingSave();
    if (saved) {
      onBack();
      return;
    }
    leaveArmedRef.current = true;
    showToast({
      type: "error",
      title: "Couldn't Save Your Sketches",
      message: "Your changes are still here. Press Back again to leave without saving them.",
    });
  }, [flushPendingSave, onBack, showToast]);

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
    let reverseRafId: number | null = null;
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
            // Ping-Pong Mode: reverse direction instead of jumping
            if (isPingPongRef.current) {
              pingPongDirRef.current = -1;
              if (activeVid) activeVid.pause();
              lastReverseTimeRef.current = performance.now();
              return;
            }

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

      // Cadence Hold: when playing on 2s or 3s, quantize the active time
      if (cadenceRef.current > 1) {
        const holdFrames = cadenceRef.current;
        const rawFrame = Math.floor(mediaTime * currentFps);
        const heldFrame = Math.floor(rawFrame / holdFrames) * holdFrames;
        setCurrentTime(heldFrame / currentFps);
      } else {
        setCurrentTime(mediaTime);
      }
    };

    // Dedicated reverse stepping loop for Ping-Pong mode
    const reverseStep = (now: number) => {
      if (!isActive) return;
      if (isPingPongRef.current && pingPongDirRef.current === -1 && isPlayingRef.current) {
        const curSlot = activeSlotRef.current;
        const activeVid = curSlot === 1 ? v1 : v2;
        const region = loopRegionRef.current;
        const start =
          region.startTime !== null && region.endTime !== null
            ? Math.min(region.startTime, region.endTime)
            : 0;
        const currentFps = fpsRef.current || 24;
        const playbackRate = activeVid?.playbackRate || 1;

        if (lastReverseTimeRef.current > 0) {
          const elapsed = (now - lastReverseTimeRef.current) / 1000;
          const delta = elapsed * Math.abs(playbackRate);
          const nextTime = (activeVid?.currentTime ?? 0) - delta;

          if (nextTime <= start + (1 / currentFps) * 0.45) {
            // Reached loop start: turn around and play forward!
            if (activeVid) {
              activeVid.currentTime = start;
              activeVid.play().catch(() => {});
            }
            setCurrentTime(start);
            pingPongDirRef.current = 1;
          } else {
            if (activeVid) {
              activeVid.currentTime = nextTime;
            }
            if (cadenceRef.current > 1) {
              const holdFrames = cadenceRef.current;
              const rawFrame = Math.floor(nextTime * currentFps);
              const heldFrame = Math.floor(rawFrame / holdFrames) * holdFrames;
              setCurrentTime(heldFrame / currentFps);
            } else {
              setCurrentTime(nextTime);
            }
          }
        }
        lastReverseTimeRef.current = now;
      }
      reverseRafId = requestAnimationFrame(reverseStep);
    };
    reverseRafId = requestAnimationFrame(reverseStep);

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
      if (reverseRafId !== null) {
        cancelAnimationFrame(reverseRafId);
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
  }, [videoDimensions, isTheaterMode, isFullscreen]);

  // ── Viewport Wheel Zoom Listener ──
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.15 : 0.87;
      setViewportZoom((prev) => {
        const next = Math.max(0.5, Math.min(5.0, prev * zoomFactor));
        return parseFloat(next.toFixed(2));
      });
    };

    vp.addEventListener("wheel", handleWheel, { passive: false });
    return () => vp.removeEventListener("wheel", handleWheel);
  }, []);

  // ── Space Key Listener for Viewport Pan Mode ──
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInput =
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          (activeEl as HTMLElement).isContentEditable);
      if (isInput) return;

      if (e.code === "Space" && !e.repeat && isDrawMode) {
        setIsSpacePressed(true);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setIsSpacePressed(false);
        setIsPanning(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [isDrawMode]);

  // ── Viewport Pan Drag Handlers ──
  const handleViewportPointerDown = (e: React.PointerEvent) => {
    // Middle-click (1) OR (Left-click with Space pressed or when not in draw mode and zoomed)
    if (e.button === 1 || (e.button === 0 && isSpacePressed) || (e.button === 0 && !isDrawMode && viewportZoom > 1)) {
      e.preventDefault();
      setIsPanning(true);
      panStartRef.current = {
        mouseX: e.clientX,
        mouseY: e.clientY,
        panX: viewportPan.x,
        panY: viewportPan.y,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent) => {
    if (!isPanning) return;
    const dx = e.clientX - panStartRef.current.mouseX;
    const dy = e.clientY - panStartRef.current.mouseY;
    setViewportPan({
      x: panStartRef.current.panX + dx,
      y: panStartRef.current.panY + dy,
    });
  };

  const handleViewportPointerUp = (e: React.PointerEvent) => {
    if (isPanning) {
      setIsPanning(false);
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  // ── Navigation & Stepping ──
  const seekToTime = (t: number) => {
    pingPongDirRef.current = 1;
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
    pingPongDirRef.current = 1;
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
    pingPongDirRef.current = 1;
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

  // ── Align playhead with a restored active loop ──
  // The timeline shows loop-relative frames ("L+n") whenever a loop is active, so the
  // playhead must actually be inside it; otherwise sketches land on a different frame
  // than the readout suggests.
  useEffect(() => {
    if (!restoredLoopSeekPendingRef.current || duration <= 0) return;
    const { enabled, startTime, endTime } = loopRegion;
    if (!enabled || startTime === null || endTime === null) {
      restoredLoopSeekPendingRef.current = false;
      return;
    }
    restoredLoopSeekPendingRef.current = false;
    const start = Math.min(startTime, endTime);
    const end = Math.max(startTime, endTime);
    const time = getActiveVid()?.currentTime ?? currentTime;
    if (time >= start && time < end) return;

    if (initialTime > 0) {
      // The user opened the analyzer at a specific moment outside the loop: keep that
      // moment and leave the saved loop inactive (still listed and visible on the timeline).
      setActiveLoopId(null);
      setLoopRegion({ enabled: false, startTime: null, endTime: null });
      return;
    }
    seekToTime(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duration, loopRegion]);

  // ── Stroke & Note Mutations ──
  const handleStrokesChange = (newStrokes: VideoDrawingStroke[]) => {
    if (!canPersistRef.current) return;
    // Nothing to record: clearing an already-empty frame.
    if (newStrokes.length === 0 && !allFramesMapRef.current[currentFrameIndex]) return;
    setAllFramesMap((prev) => {
      const next = { ...prev };
      const existing = next[currentFrameIndex];
      if (newStrokes.length === 0 && (!existing || !existing.note?.trim()) && !existing?.archetype) {
        delete next[currentFrameIndex];
      } else {
        next[currentFrameIndex] = {
          frameIndex: currentFrameIndex,
          time: currentTime,
          note: existing?.note || "",
          archetype: existing?.archetype || "key",
          strokes: newStrokes,
          updatedAt: new Date().toISOString(),
        };
      }
      return next;
    });
    markDirty();
  };

  const handleDeleteFrameAnnotation = (frameIndex: number) => {
    if (!canPersistRef.current) return;
    setAllFramesMap((prev) => {
      const next = { ...prev };
      delete next[frameIndex];
      return next;
    });
    if (frameIndex === currentFrameIndex) {
      drawingCanvasRef.current?.clear();
    }
    markDirty();
  };

  const handleSetArchetype = useCallback(
    (frameIndex: number, archetype?: PoseArchetype) => {
      if (!canPersistRef.current) return;
      // setAllFramesMap resolves the update synchronously against the ref, so the save
      // below always sees the new marker (previously it could save an empty map).
      setAllFramesMap((prev) => {
        const next = { ...prev };
        const existing = next[frameIndex];
        if (!existing) {
          if (!archetype) return prev;
          next[frameIndex] = {
            frameIndex,
            time: frameIndex / (fps || 24),
            note: "",
            strokes: [],
            archetype,
            updatedAt: new Date().toISOString(),
          };
        } else {
          if (!archetype && (!existing.note?.trim()) && existing.strokes.length === 0) {
            delete next[frameIndex];
          } else {
            const updated = { ...existing, updatedAt: new Date().toISOString() };
            if (archetype) {
              updated.archetype = archetype;
            } else {
              delete updated.archetype;
            }
            next[frameIndex] = updated;
          }
        }
        return next;
      });
      markDirty();
      // Auto-save immediately so archetype selection is persisted to disk
      handleManualSave({ silent: true });
    },
    [fps, handleManualSave, setAllFramesMap, markDirty]
  );

  const handleToggleCurrentArchetype = useCallback(
    (archetype: PoseArchetype) => {
      if (!canPersistRef.current) return;
      const existing = allFramesMap[currentFrameIndex];
      const current = existing?.archetype || (existing?.strokes?.length ? "key" : undefined);
      const nextArchetype = current === archetype ? undefined : archetype;
      handleSetArchetype(currentFrameIndex, nextArchetype);
      showToast({
        type: "info",
        title: nextArchetype ? `${POSE_ARCHETYPES[nextArchetype].label} Marked` : "Mark Removed",
        message: nextArchetype
          ? `Frame ${currentFrameIndex} set as ${POSE_ARCHETYPES[nextArchetype].label}`
          : `Frame ${currentFrameIndex} pose marker cleared`,
      });
    },
    [allFramesMap, currentFrameIndex, handleSetArchetype, showToast]
  );

  const handleTogglePingPong = useCallback(() => {
    setIsPingPong((prev) => {
      const next = !prev;
      pingPongDirRef.current = 1;
      showToast({
        type: "info",
        title: next ? "Yo-Yo (Ping-Pong) Loop: Active" : "Standard Forward Loop: Active",
        message: next
          ? "Loop bounces forward ↔ reverse seamlessly."
          : "Standard loop behavior restored.",
      });
      return next;
    });
  }, [showToast]);

  const handleResetViewportZoomPan = useCallback(() => {
    setViewportZoom(1);
    setViewportPan({ x: 0, y: 0 });
    showToast({
      type: "info",
      title: "Viewport Reset",
      message: "Zoom restored to 100% fit.",
    });
  }, [showToast]);

  const handleQuickFlip = useCallback(() => {
    const sortedKeyframes = Object.keys(allFramesMap)
      .map(Number)
      .sort((a, b) => a - b);

    if (quickFlipFrameRef.current !== null) {
      const returnFrame = quickFlipFrameRef.current;
      quickFlipFrameRef.current = null;
      seekToTime(returnFrame / fps);
      showToast({
        type: "info",
        title: "Quick-Flip ↔",
        message: `Returned to Frame ${returnFrame}`,
      });
    } else {
      if (sortedKeyframes.length === 0) {
        showToast({
          type: "info",
          title: "Quick-Flip",
          message: "No keyframes to flip to. Create a drawing or note first.",
        });
        return;
      }
      const prevs = sortedKeyframes.filter((f) => f < currentFrameIndex);
      const targetFrame = prevs.length > 0 ? prevs[prevs.length - 1]! : sortedKeyframes[0]!;
      quickFlipFrameRef.current = currentFrameIndex;
      seekToTime(targetFrame / fps);
      showToast({
        type: "info",
        title: "Quick-Flip ↔",
        message: `Flipped: Frame ${currentFrameIndex} ➔ Frame ${targetFrame} (Press \\ to return)`,
      });
    }
  }, [allFramesMap, currentFrameIndex, fps, showToast]);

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
    if (activeLoopId) {
      setSavedLoops((prev) =>
        prev.map((l) => {
          if (l.id !== activeLoopId) return l;
          const minEnd = inTime + 1 / safeFps;
          const nextEnd = l.endTime > minEnd ? l.endTime : duration;
          return { ...l, startTime: inTime, endTime: nextEnd };
        })
      );
      markDirty();
    }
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
    if (activeLoopId) {
      setSavedLoops((prev) =>
        prev.map((l) => {
          if (l.id !== activeLoopId) return l;
          const maxStart = Math.max(0, outTime - 1 / safeFps);
          const nextStart = l.startTime < maxStart ? l.startTime : 0;
          return { ...l, startTime: nextStart, endTime: outTime };
        })
      );
      markDirty();
    }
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
    const newStart = Math.max(0, startFrame / safeFps);
    const newEnd = Math.min(duration, endFrame / safeFps);
    setLoopRegion({
      enabled: true,
      startTime: newStart,
      endTime: newEnd,
    });
    if (activeLoopId) {
      setSavedLoops((prev) =>
        prev.map((l) => (l.id === activeLoopId ? { ...l, startTime: newStart, endTime: newEnd } : l))
      );
      markDirty();
    }
  };

  // Record a loop change and persist it right away.
  const persistLoopChange = useCallback(() => {
    markDirty();
    handleManualSave({ silent: true });
  }, [markDirty, handleManualSave]);

  const handleClearLoop = useCallback(() => {
    setActiveLoopId(null);
    setLoopRegion({ enabled: false, startTime: null, endTime: null });
    persistLoopChange();
    showToast({
      type: "info",
      title: "Loop Deselected",
      message: "Ready to pick new In and Out points for another action.",
    });
  }, [setActiveLoopId, persistLoopChange, showToast]);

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

  // ── Multi-Loop Handlers ──
  const handleSaveCurrentLoop = useCallback(
    (customName?: string) => {
      if (loopRegion.startTime === null || loopRegion.endTime === null) {
        showToast({
          type: "warning",
          title: "No Loop Range",
          message: "Set an In and Out point first before saving a loop.",
        });
        return;
      }
      if (!canPersistRef.current) {
        showToast({
          type: "error",
          title: "Can't Save Loop",
          message: "Saved data for this video didn't load, so saving is paused. Retry loading first.",
        });
        return;
      }
      const safeFps = fps && fps > 0 ? fps : 24;
      const start = Math.min(loopRegion.startTime, loopRegion.endTime);
      const end = Math.max(loopRegion.startTime, loopRegion.endTime);
      const loopId = `loop-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const color = LOOP_COLOR_PALETTE[savedLoops.length % LOOP_COLOR_PALETTE.length] || "#3b82f6";
      const name = customName?.trim() || `Loop ${savedLoops.length + 1}`;

      const newLoop: SavedLoopRegion = {
        id: loopId,
        name,
        startTime: start,
        endTime: end,
        color,
        createdAt: new Date().toISOString(),
      };

      const nextLoops = [...savedLoops, newLoop];
      setSavedLoops(nextLoops);

      // Disengage active working loop so the saved loop is frozen on the timeline,
      // visible but disabled from actively constraining playback unless clicked.
      setActiveLoopId(null);
      setLoopRegion({
        enabled: false,
        startTime: null,
        endTime: null,
      });

      persistLoopChange();

      const fStart = Math.floor(start * safeFps);
      const fEnd = Math.ceil(end * safeFps);
      showToast({
        type: "success",
        title: "Loop Saved & Preserved",
        message: `"${name}" (Frames ${fStart}–${fEnd}) saved on timeline. Ready for next loop!`,
      });
    },
    [loopRegion, fps, savedLoops, setSavedLoops, setActiveLoopId, persistLoopChange, showToast]
  );

  const handleSelectLoop = useCallback(
    (loopId: string) => {
      if (activeLoopId === loopId) {
        // Toggle off the active loop
        setActiveLoopId(null);
        setLoopRegion({
          enabled: false,
          startTime: null,
          endTime: null,
        });
        persistLoopChange();
        showToast({
          type: "info",
          title: "Loop Deactivated",
          message: "Saved loops remain visible on timeline. Double-click any loop to select.",
        });
        return;
      }

      const found = savedLoops.find((l) => l.id === loopId);
      if (!found) return;

      setActiveLoopId(found.id);
      setLoopRegion({
        enabled: true,
        startTime: found.startTime,
        endTime: found.endTime,
      });
      seekToTime(found.startTime);

      persistLoopChange();

      showToast({
        type: "info",
        title: "Loop Activated",
        message: `Active: "${found.name}" (Click again on timeline to deactivate)`,
      });
    },
    [savedLoops, activeLoopId, seekToTime, setActiveLoopId, persistLoopChange, showToast]
  );

  const handleUpdateLoop = useCallback(
    (updated: SavedLoopRegion) => {
      setSavedLoops((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
      if (activeLoopId === updated.id) {
        setLoopRegion((prev) => ({
          ...prev,
          startTime: updated.startTime,
          endTime: updated.endTime,
        }));
      }
      persistLoopChange();
    },
    [activeLoopId, setSavedLoops, persistLoopChange]
  );

  const handleDeleteLoop = useCallback(
    (loopId: string) => {
      setSavedLoops((prev) => prev.filter((l) => l.id !== loopId));
      if (activeLoopId === loopId) {
        setActiveLoopId(null);
        setLoopRegion({ enabled: false, startTime: null, endTime: null });
        setIsLoopFocused(false);
      }
      // Deleting a different loop no longer clears the saved active loop.
      persistLoopChange();
      showToast({
        type: "info",
        title: "Loop Deleted",
        message: "Loop removed.",
      });
    },
    [activeLoopId, setSavedLoops, setActiveLoopId, persistLoopChange, showToast]
  );

  const handleToggleFocusLoop = useCallback(() => {
    if (loopRegion.startTime === null || loopRegion.endTime === null) {
      showToast({
        type: "warning",
        title: "No Loop Range",
        message: "Set In and Out points first to focus on a loop.",
      });
      return;
    }
    setIsLoopFocused((prev) => !prev);
  }, [loopRegion, showToast]);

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

      // Universal Modifiers & Shortcuts
      if (e.key === "0" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleResetViewportZoomPan();
        return;
      }
      if (e.key === "\\") {
        e.preventDefault();
        handleQuickFlip();
        return;
      }
      if (e.shiftKey && keyLower === "r") {
        e.preventDefault();
        handleTogglePingPong();
        return;
      }
      if (e.shiftKey && keyLower === "k" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleToggleCurrentArchetype("key");
        return;
      }
      if (e.shiftKey && keyLower === "b" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleToggleCurrentArchetype("breakdown");
        return;
      }
      if (keyLower === "g" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setShowTopOverflowMenu((prev) => !prev);
        return;
      }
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
        if (e.shiftKey) {
          handleToggleFullscreen();
        } else {
          handleToggleFocusLoop();
        }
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
          if (canEdit) setIsDrawMode(true);
          return;
        }
        if (keyLower === "t") {
          e.preventDefault();
          setIsTheaterMode((prev) => !prev);
          return;
        }
        if (e.key === "Escape") {
          if (isLoopFocused) {
            e.preventDefault();
            setIsLoopFocused(false);
            return;
          }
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
    handleResetViewportZoomPan,
    handleQuickFlip,
    handleTogglePingPong,
    handleToggleFocusLoop,
    handleToggleCurrentArchetype,
    isLoopFocused,
    canEdit,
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
            onClick={handleBack}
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

        {/* Right: Save Status · Fullscreen · ⋯ Overflow Menu */}
        <div className="flex items-center gap-2 shrink-0 font-mono text-xs">
          {/* Save Status indicator */}
          <div className="flex items-center text-[11px]">
            {isLoadingAnnotations ? (
              <span className="flex items-center gap-1 text-white/60 font-sans">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Loading…</span>
              </span>
            ) : loadError ? (
              <span className="flex items-center gap-1 text-rose-300 font-sans">
                <AlertCircle className="h-3 w-3" />
                <span>Not loaded</span>
              </span>
            ) : isSaving ? (
              <span className="flex items-center gap-1 text-white/50">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Saving…</span>
              </span>
            ) : isDirty && saveFailed ? (
              <button
                type="button"
                onClick={() => handleManualSave()}
                className="flex items-center gap-1.5 text-rose-300 hover:text-rose-200 cursor-pointer font-sans"
              >
                <AlertCircle className="h-3 w-3" />
                <span>Save failed · Retry</span>
              </button>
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
          <HudTooltip label={isFullscreen ? "Exit Fullscreen (Shift+F)" : "Fullscreen (Shift+F)"} side="bottom">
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
                <div className="absolute top-9 right-0 w-56 rounded-xl bg-[rgba(18,18,24,0.98)] border border-white/20 p-2 shadow-2xl backdrop-blur-2xl z-50 flex flex-col gap-1 text-xs font-sans animate-[rv-fade-up_0.12s_ease-out]">
                  {/* Theater Mode */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsTheaterMode((prev) => !prev);
                      setShowTopOverflowMenu(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
                  >
                    <Tv className="h-3.5 w-3.5 text-white/60" />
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
                    <Keyboard className="h-3.5 w-3.5 text-white/60" />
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

                  {/* Frame Rate Selector Row */}
                  <div className="flex items-center justify-between px-2.5 py-1.5 border-t border-white/10 mt-0.5 pt-1.5 text-white/70">
                    <span className="text-[11px] font-mono">Frame Rate:</span>
                    <select
                      value={fps}
                      onChange={(e) => setFps(parseFloat(e.target.value))}
                      aria-label="Frame Rate"
                      className="bg-black/60 border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-white focus:outline-none cursor-pointer"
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

                  {/* Composition & Motion Guides */}
                  <div className="border-t border-white/10 mt-0.5 pt-1.5 flex flex-col gap-1">
                    <div className="px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider text-white/50 font-bold flex items-center gap-1.5">
                      <Compass className="h-3 w-3 text-[var(--accent)]" />
                      <span>Composition Guides</span>
                    </div>

                    <label className="flex items-center justify-between px-2 py-1 rounded-lg hover:bg-white/5 cursor-pointer text-white/85 text-[11px]">
                      <span className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-cyan-400" />
                        Center Crosshair
                      </span>
                      <input
                        type="checkbox"
                        checked={guidesConfig.centerCrosshair}
                        onChange={(e) =>
                          setGuidesConfig((prev) => ({ ...prev, centerCrosshair: e.target.checked }))
                        }
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                    </label>

                    <label className="flex items-center justify-between px-2 py-1 rounded-lg hover:bg-white/5 cursor-pointer text-white/85 text-[11px]">
                      <span className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-white/60" />
                        Rule of Thirds (3×3)
                      </span>
                      <input
                        type="checkbox"
                        checked={guidesConfig.ruleOfThirds}
                        onChange={(e) =>
                          setGuidesConfig((prev) => ({ ...prev, ruleOfThirds: e.target.checked }))
                        }
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                    </label>

                    <label className="flex items-center justify-between px-2 py-1 rounded-lg hover:bg-white/5 cursor-pointer text-white/85 text-[11px]">
                      <span className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-amber-400" />
                        Horizon Line
                      </span>
                      <input
                        type="checkbox"
                        checked={guidesConfig.horizonLine}
                        onChange={(e) =>
                          setGuidesConfig((prev) => ({ ...prev, horizonLine: e.target.checked }))
                        }
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── 2. Viewport & Aspect-Ratio-Locked Overlay Canvas ── */}
      <div
        ref={viewportRef}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
        style={{
          cursor: isPanning ? "grabbing" : isSpacePressed ? "grab" : "default",
        }}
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
            className="relative flex items-center justify-center transition-transform duration-75"
            style={{
              width: fittedSize.width > 0 ? `${fittedSize.width}px` : "100%",
              height: fittedSize.height > 0 ? `${fittedSize.height}px` : "100%",
              maxWidth: "100%",
              maxHeight: "100%",
              transform: `translate3d(${viewportPan.x}px, ${viewportPan.y}px, 0) scale(${viewportZoom})`,
              transformOrigin: "center center",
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

            {/* Composition & Motion Alignment Guides */}
            <VideoAnalysisGuidesOverlay
              config={guidesConfig}
              onUpdateHorizonY={(y) => setGuidesConfig((prev) => ({ ...prev, horizonY: y }))}
            />

            {/* High Performance Vector Drawing & Onion Skinning Canvas Overlay */}
            <VideoDrawingCanvas
              ref={drawingCanvasRef}
              isDrawMode={isDrawMode && canEdit}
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

        {/* ── Saved-data load failure: editing paused so nothing gets overwritten ── */}
        {loadError && (
          <div
            role="alert"
            className="absolute top-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 max-w-[calc(100%-24px)] px-3 py-2 rounded-xl bg-rose-950/90 border border-rose-500/60 text-xs text-rose-100 shadow-2xl backdrop-blur-md"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>
              Couldn't load this video's saved sketches and loops. Drawing and saving are paused so
              nothing gets overwritten.
            </span>
            <button
              type="button"
              onClick={() => setLoadAttempt((n) => n + 1)}
              className="shrink-0 px-2.5 py-1 rounded-lg bg-rose-500 text-white font-semibold hover:bg-rose-400 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* ── Draw Mode Activation Button (When toolbar is hidden) ── */}
        {!(isDrawMode && canEdit) && (
          <div className="absolute top-3 left-3 z-30">
            <HudTooltip
              label={canEdit ? "Enter Drawing Mode (D)" : isLoadingAnnotations ? "Loading saved sketches…" : "Drawing paused: saved data didn't load"}
              side="bottom"
            >
              <button
                type="button"
                onClick={() => setIsDrawMode(true)}
                disabled={!canEdit}
                aria-label="Enter Drawing Mode"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-none bg-[rgba(12,13,18,0.9)] border border-white/15 text-white/80 hover:text-white hover:bg-[rgba(12,13,18,0.98)] shadow-lg backdrop-blur-md transition cursor-pointer text-xs font-medium disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Pencil className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Draw (D)</span>
              </button>
            </HudTooltip>
          </div>
        )}

        {/* ── On-Screen Viewport Key / Breakdown HUD Badge ── */}
        {currentFrameArchetype && (
          <div className="absolute top-3 right-3 z-30 pointer-events-none animate-[rv-fade-in_0.15s_ease-out]">
            <div
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl backdrop-blur-2xl border shadow-2xl font-mono text-xs font-bold transition-all ${
                currentFrameArchetype === "key"
                  ? "bg-red-950/85 border-red-500/70 text-red-200 shadow-[0_0_20px_rgba(239,68,68,0.45)]"
                  : currentFrameArchetype === "breakdown"
                  ? "bg-blue-950/85 border-blue-500/70 text-blue-200 shadow-[0_0_20px_rgba(59,130,246,0.45)]"
                  : "bg-black/85 border-white/20 text-white shadow-lg"
              }`}
            >
              <span
                className="w-2.5 h-2.5 rotate-45 rounded-[1px]"
                style={{
                  backgroundColor:
                    currentFrameArchetype === "key"
                      ? "#ef4444"
                      : currentFrameArchetype === "breakdown"
                      ? "#3b82f6"
                      : POSE_ARCHETYPES[currentFrameArchetype]?.color,
                  boxShadow:
                    currentFrameArchetype === "key"
                      ? "0 0 10px #ef4444"
                      : "0 0 10px #3b82f6",
                }}
              />
              <span className="tracking-wide">
                {currentFrameArchetype === "key"
                  ? "KEY"
                  : currentFrameArchetype === "breakdown"
                  ? "BREAKDOWN"
                  : POSE_ARCHETYPES[currentFrameArchetype]?.shortLabel.toUpperCase()}
              </span>
              <span className="text-white/40 font-normal">·</span>
              <span className="text-white/90 font-normal">F{currentFrameIndex}</span>
            </div>
          </div>
        )}

        {/* ── Floating Breakdown Drawing Toolbar HUD (Active when isDrawMode is ON) ── */}
        {isDrawMode && canEdit && (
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

        {/* ── Viewport Zoom & Pan Floating Controls Chip ── */}
        <div className="absolute bottom-3 right-3 z-30 flex items-center gap-1 bg-black/75 border border-white/15 rounded-lg p-1 backdrop-blur-md shadow-2xl">
          <button
            type="button"
            disabled={viewportZoom <= 0.5}
            onClick={() => setViewportZoom((z) => Math.max(0.5, parseFloat((z - 0.25).toFixed(2))))}
            aria-label="Zoom Out Viewport"
            className="p-1 rounded text-white/60 hover:text-white disabled:opacity-20 cursor-pointer"
          >
            <ZoomOut className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={handleResetViewportZoomPan}
            title="Reset Viewport Zoom & Pan (0)"
            className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-white/90 hover:text-[var(--accent)] hover:bg-white/10 transition cursor-pointer"
          >
            {Math.round(viewportZoom * 100)}%
          </button>
          <button
            type="button"
            disabled={viewportZoom >= 5}
            onClick={() => setViewportZoom((z) => Math.min(5, parseFloat((z + 0.25).toFixed(2))))}
            aria-label="Zoom In Viewport"
            className="p-1 rounded text-white/60 hover:text-white disabled:opacity-20 cursor-pointer"
          >
            <ZoomIn className="h-3 w-3" />
          </button>
          {(viewportZoom !== 1 || viewportPan.x !== 0 || viewportPan.y !== 0) && (
            <button
              type="button"
              onClick={handleResetViewportZoomPan}
              title="Reset to 100% Fit (0)"
              className="ml-0.5 p-1 rounded text-[var(--accent)] hover:bg-[var(--accent)]/20 transition cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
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
          currentArchetype={currentFrameArchetype}
          onToggleArchetype={handleToggleCurrentArchetype}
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
          onClearLoop={handleClearLoop}
          onCaptureSnapshot={handleCaptureSnapshot}
          onExportCompositePng={handleExportCompositePng}
          isMuted={isMuted}
          onToggleMute={() => setIsMuted((m) => !m)}
          zoomLevel={zoomLevel}
          onSetZoomLevel={setZoomLevel}
          isPingPong={isPingPong}
          onTogglePingPong={handleTogglePingPong}
          cadence={cadence}
          onSetCadence={setCadence}
          onSendLoopToBlender={handleSendLoopToBlender}
          isSendingToBlender={isSendingLoop}
          savedLoops={savedLoops}
          activeLoopId={activeLoopId}
          onSelectLoop={handleSelectLoop}
          onSaveCurrentLoop={handleSaveCurrentLoop}
          onUpdateLoop={handleUpdateLoop}
          onDeleteLoop={handleDeleteLoop}
          isLoopFocused={isLoopFocused}
          onToggleFocusLoop={handleToggleFocusLoop}
        />
      </div>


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
                  <div className="flex justify-between"><span className="text-red-300 font-semibold">Mark Key (Red)</span><kbd className="px-1.5 py-0.5 rounded bg-red-950/80 border border-red-500/40 font-mono text-red-200">Shift + K</kbd></div>
                  <div className="flex justify-between"><span className="text-blue-300 font-semibold">Mark Breakdown (Blue)</span><kbd className="px-1.5 py-0.5 rounded bg-blue-950/80 border border-blue-500/40 font-mono text-blue-200">Shift + B</kbd></div>
                  <div className="flex justify-between"><span>Prev / Next Keyframe</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">[ / ]</kbd></div>
                  <div className="flex justify-between"><span>Quick-Flip A/B Comparison</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">\</kbd></div>
                  <div className="flex justify-between"><span>Set Loop In / Out</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">I / O</kbd></div>
                  <div className="flex justify-between"><span>Toggle Loop Range</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">R</kbd></div>
                  <div className="flex justify-between"><span>Focus on Loop (100% Zoom)</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">F</kbd></div>
                  <div className="flex justify-between"><span>Toggle Yo-Yo (Ping-Pong) Loop</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">Shift + R</kbd></div>
                  <div className="flex justify-between"><span>Reset Viewport Zoom (100%)</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">0</kbd></div>
                  <div className="flex justify-between"><span>Pan Viewport</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">Space + Drag / MMB</kbd></div>
                  <div className="flex justify-between"><span>Composition Guides</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">G</kbd></div>
                  <div className="flex justify-between"><span>Mute / Unmute Audio</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">M</kbd></div>
                  <div className="flex justify-between"><span>Enter Draw Mode</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">D</kbd></div>
                  <div className="flex justify-between"><span>Capture Snapshot</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">C</kbd></div>
                  <div className="flex justify-between"><span>Theater Mode</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">T</kbd></div>
                  <div className="flex justify-between"><span>Fullscreen</span><kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">Shift + F</kbd></div>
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
