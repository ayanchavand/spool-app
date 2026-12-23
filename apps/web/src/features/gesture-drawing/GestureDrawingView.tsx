import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  scanMedia,
  scanLibrary,
  fetchBoards,
  fetchBoard,
  fetchProjectFavorites,
  saveBoard,
  toggleProjectFavorite,
} from "../../lib/api";
import { buildMediaUrl, shuffleArray } from "../clip-feed/utils";
import { useVaultNavigate } from "../../lib/router";
import type {
  CanvasBoard,
  CanvasBoardInfo,
  CanvasNode,
  ScannedMediaItem,
  ScannedVideo,
} from "@reference-vault/shared";
import { GestureHUD } from "./GestureHUD";
import { GestureGridOverlay } from "./GestureGridOverlay";
import { GestureSetupModal } from "./GestureSetupModal";
import { GestureSummaryModal } from "./GestureSummaryModal";
import { useGestureAudio } from "./useGestureAudio";
import {
  FIGURE_CLASS_PRESETS,
  DEFAULT_SESSION_CONFIG,
  GESTURE_CONFIG_STORAGE_KEY,
} from "./constants";
import type {
  GestureSessionConfig,
  GesturePoseItem,
  GesturePoseRecord,
  GestureSessionSummary,
  GesturePracticeState,
  GridOverlayType,
} from "./types";

interface GestureDrawingViewProps {
  rootPath: string;
  initialTag?: string;
  initialBoardId?: string;
  initialMode?: string;
  onToast?: (message: string, type?: "success" | "error" | "info") => void;
}

const BROWSER_FAVORITES_KEY = "rv_clip_feed_favorites";

/**
 * Moves favorites that older versions kept in localStorage into the project.
 * Only entries that belong to this project are moved; the rest stay for theirs.
 */
function recoverBrowserFavorites(rootPath: string, items: ScannedMediaItem[]): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(BROWSER_FAVORITES_KEY) || "[]");
    if (!Array.isArray(saved) || saved.length === 0) return [];
    const inProject = new Set(items.map((i) => i.relativePath));
    const paths = saved.map((p) => String(p).replace(/^media-|^clip-/, ""));
    const recovered = [...new Set(paths.filter((p) => inProject.has(p)))];
    if (recovered.length === 0) return [];

    Promise.all(recovered.map((p) => toggleProjectFavorite(rootPath, p, true)))
      .then(() => {
        const rest = paths.filter((p) => !inProject.has(p));
        if (rest.length > 0) localStorage.setItem(BROWSER_FAVORITES_KEY, JSON.stringify(rest));
        else localStorage.removeItem(BROWSER_FAVORITES_KEY);
      })
      .catch((err) => console.warn("[Practice] Failed to move browser favorites:", err));
    return recovered;
  } catch {
    return [];
  }
}

export function GestureDrawingView({
  rootPath,
  initialTag,
  initialBoardId,
  initialMode,
  onToast,
}: GestureDrawingViewProps) {
  const navigate = useVaultNavigate();

  // ─── Data Loading State ──────────────────────────────────────────────────
  const [mediaItems, setMediaItems] = useState<ScannedMediaItem[]>([]);
  const [videos, setVideos] = useState<ScannedVideo[]>([]);
  const [boards, setBoards] = useState<CanvasBoardInfo[]>([]);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);

  // ─── App Phase: "setup" | "active" | "summary" ───────────────────────────
  const [sessionPhase, setSessionPhase] = useState<"setup" | "active" | "summary">("setup");

  // ─── Session Config & Sequence ───────────────────────────────────────────
  const [config, setConfig] = useState<GestureSessionConfig>(() => {
    try {
      const saved = localStorage.getItem(GESTURE_CONFIG_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : DEFAULT_SESSION_CONFIG;
      if (initialTag) {
        parsed.sourceType = "tags";
        parsed.selectedTags = [initialTag];
      } else if (initialBoardId) {
        parsed.sourceType = "board";
        parsed.boardId = initialBoardId;
      }
      return parsed;
    } catch {
      return {
        ...DEFAULT_SESSION_CONFIG,
        ...(initialTag ? { sourceType: "tags", selectedTags: [initialTag] } : {}),
        ...(initialBoardId ? { sourceType: "board", boardId: initialBoardId } : {}),
      };
    }
  });

  // ─── Active Session State ────────────────────────────────────────────────
  const [posePool, setPosePool] = useState<GesturePoseItem[]>([]);
  const [currentPoseIndex, setCurrentPoseIndex] = useState(0);
  const [timeRemainingSec, setTimeRemainingSec] = useState(60);
  const [currentIntervalDurationSec, setCurrentIntervalDurationSec] = useState(60);
  const [isPaused, setIsPaused] = useState(false);
  const [isResting, setIsResting] = useState(false);
  const [totalElapsedSec, setTotalElapsedSec] = useState(0);
  const [currentStageLabel, setCurrentStageLabel] = useState<string | undefined>(undefined);
  const [records, setRecords] = useState<GesturePoseRecord[]>([]);
  const [sessionStartTime, setSessionStartTime] = useState<Date>(new Date());
  const [summaryData, setSummaryData] = useState<GestureSessionSummary | null>(null);

  // ─── Active Visual Checking Tools ────────────────────────────────────────
  const [isFlippedH, setIsFlippedH] = useState(false);
  const [isFlippedV, setIsFlippedV] = useState(false);
  const [isGrayscale, setIsGrayscale] = useState(false);
  const [isHighContrast, setIsHighContrast] = useState(false);
  const [isInverted, setIsInverted] = useState(false);
  const [gridOverlay, setGridOverlay] = useState<GridOverlayType>("none");
  const [isFullscreen, setIsFullscreen] = useState(false);

  // ─── Pan & Zoom on Reference ─────────────────────────────────────────────
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ mouseX: 0, mouseY: 0, initialX: 0, initialY: 0 });

  // ─── Sound System ────────────────────────────────────────────────────────
  const { playIntervalChime, playWarningTick, playSessionComplete } = useGestureAudio(
    config.soundEnabled ?? true,
    config.soundVolume ?? 0.7,
    config.soundType ?? "chime"
  );

  // ─── Favorites State ─────────────────────────────────────────────────────
  // Loaded from the project (.vault/favorites.json), shared with the Media Wall.
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());

  // Load Library References, Boards & Tags
  useEffect(() => {
    if (!rootPath) return;
    setIsLoadingLibrary(true);

    Promise.all([
      scanMedia(rootPath).catch(() => ({ items: [] })),
      scanLibrary(rootPath).catch(() => ({ videos: [] })),
      fetchBoards(rootPath).catch(() => ({ boards: [] })),
      fetchProjectFavorites(rootPath).catch(() => ({ favorites: [] })),
    ])
      .then(([mediaRes, libRes, boardsRes, favoritesRes]) => {
        const items = mediaRes.items || [];
        const vids = libRes.videos || [];
        setMediaItems(items);
        setVideos(vids);
        setBoards(boardsRes.boards || []);

        // Poses starred here used to be kept in the browser only.
        const recovered = recoverBrowserFavorites(rootPath, items);
        setFavorites(new Set([...(favoritesRes.favorites || []), ...recovered]));

        // Aggregate unique tags
        const tagSet = new Set<string>();
        items.forEach((item) => (item.tags || []).forEach((t) => tagSet.add(t)));
        vids.forEach((v) => {
          (v.clips || []).forEach((c) => {
            const cTags = c.metadata?.tags;
            if (Array.isArray(cTags)) {
              cTags.forEach((t) => {
                if (typeof t === "string") tagSet.add(t);
              });
            }
          });
        });
        setAllTags(Array.from(tagSet).sort());
      })
      .finally(() => {
        setIsLoadingLibrary(false);
      });
  }, [rootPath]);

  // Pre-generate pose schedule sequence (steps)
  const scheduleSequence = useMemo(() => {
    if (config.timerMode === "fixed") {
      const count = config.totalPoseCount && config.totalPoseCount > 0 ? config.totalPoseCount : 100;
      return Array.from({ length: count }, () => ({
        durationSec: config.fixedIntervalSec,
        label: undefined,
      }));
    }

    const preset = FIGURE_CLASS_PRESETS.find((p) => p.id === config.schedulePresetId);
    if (!preset) return [];

    const seq: { durationSec: number; label?: string }[] = [];
    for (const step of preset.steps) {
      for (let i = 0; i < step.count; i++) {
        seq.push({
          durationSec: step.durationSec,
          label: step.label,
        });
      }
    }
    return seq;
  }, [config]);

  // Build Reference Pool & Launch Practice
  const handleStartSession = useCallback(
    async (sessionConfig: GestureSessionConfig) => {
      setConfig(sessionConfig);
      try {
        localStorage.setItem(GESTURE_CONFIG_STORAGE_KEY, JSON.stringify(sessionConfig));
      } catch {}

      let pool: GesturePoseItem[] = [];

      if (sessionConfig.sourceType === "board" && sessionConfig.boardId) {
        try {
          const boardRes = await fetchBoard(rootPath, sessionConfig.boardId);
          const boardNodes = (boardRes.board.nodes || []).filter(
            (n) => n.type === "image" || n.type === "video"
          );
          pool = boardNodes.map((n) => ({
            id: n.id,
            relativePath: n.relativePath || "",
            type: n.type as "image" | "video",
          }));
        } catch {
          pool = [];
        }
      } else {
        const includeImages = sessionConfig.mediaTypes?.includes("image") ?? true;
        const includeVideos = sessionConfig.mediaTypes?.includes("video") ?? true;

        if (includeImages) {
          mediaItems
            .filter((i) => i.type === "image" || i.type === "gif")
            .forEach((item) => {
              pool.push({
                id: item.relativePath,
                relativePath: item.relativePath,
                type: item.type,
                tags: item.tags,
                width: item.width,
                height: item.height,
                aspectRatio: item.aspectRatio,
              });
            });
        }

        if (includeVideos) {
          mediaItems
            .filter((i) => i.type === "video")
            .forEach((item) => {
              pool.push({
                id: item.relativePath,
                relativePath: item.relativePath,
                type: "video",
                tags: item.tags,
              });
            });
        }

        // Apply Tag filters if source is tags
        if (sessionConfig.sourceType === "tags" && sessionConfig.selectedTags?.length) {
          const sel = sessionConfig.selectedTags;
          const matchMode = sessionConfig.tagMatchMode || "any";
          pool = pool.filter((item) => {
            const tags = item.tags || [];
            return matchMode === "all"
              ? sel.every((t) => tags.includes(t))
              : sel.some((t) => tags.includes(t));
          });
        }

        // Apply Favorites filter
        if (sessionConfig.sourceType === "favorites") {
          pool = pool.filter((item) => favorites.has(item.id) || favorites.has(item.relativePath));
        }
      }

      if (pool.length === 0) {
        onToast?.("No reference items found for this selection.", "error");
        return;
      }

      // Shuffle randomized pool
      const shuffled = shuffleArray(pool);
      setPosePool(shuffled);
      setCurrentPoseIndex(0);
      setRecords([]);
      setTotalElapsedSec(0);
      setIsPaused(false);
      setIsResting(false);
      setSessionStartTime(new Date());

      // Initialize first pose interval
      const firstStep = scheduleSequence[0] || { durationSec: sessionConfig.fixedIntervalSec };
      setTimeRemainingSec(firstStep.durationSec);
      setCurrentIntervalDurationSec(firstStep.durationSec);
      setCurrentStageLabel(firstStep.label);

      // Apply initial modifiers
      setIsFlippedH(sessionConfig.autoFlip ? Math.random() > 0.5 : false);
      setIsFlippedV(false);
      setIsGrayscale(Boolean(sessionConfig.autoGrayscale));
      setIsHighContrast(false);
      setIsInverted(false);
      setGridOverlay("none");
      setZoom(1);
      setPan({ x: 0, y: 0 });

      setSessionPhase("active");
    },
    [rootPath, mediaItems, favorites, scheduleSequence, onToast]
  );

  // Active Pose Reference Item
  const currentPoseItem: GesturePoseItem | undefined = posePool[currentPoseIndex];

  // Preload next upcoming references for zero latency transitions
  useEffect(() => {
    if (sessionPhase !== "active" || !currentPoseItem) return;
    const next1 = posePool[currentPoseIndex + 1];
    const next2 = posePool[currentPoseIndex + 2];

    [next1, next2].forEach((item) => {
      if (item && item.type !== "video") {
        const img = new Image();
        img.src = buildMediaUrl(rootPath, item.relativePath);
      }
    });
  }, [sessionPhase, currentPoseIndex, posePool, rootPath]);

  // Finish Active Session -> Open Summary
  const handleFinishSession = useCallback(() => {
    playSessionComplete();
    const now = new Date();
    const totalSec = Math.round((now.getTime() - sessionStartTime.getTime()) / 1000);

    const summary: GestureSessionSummary = {
      startedAt: sessionStartTime.toISOString(),
      endedAt: now.toISOString(),
      totalDurationSec: totalSec > 0 ? totalSec : totalElapsedSec,
      completedPosesCount: records.length + (currentPoseItem ? 1 : 0),
      records: records.length > 0 ? records : currentPoseItem ? [
        {
          poseIndex: 0,
          item: currentPoseItem,
          durationSec: currentIntervalDurationSec,
          timeSpentSec: currentIntervalDurationSec - timeRemainingSec,
          skipped: false,
          timestamp: new Date().toISOString(),
        }
      ] : [],
      config,
    };

    setSummaryData(summary);
    setSessionPhase("summary");
  }, [
    playSessionComplete,
    sessionStartTime,
    totalElapsedSec,
    records,
    currentPoseItem,
    currentIntervalDurationSec,
    timeRemainingSec,
    config,
  ]);

  // Advance to Next Pose
  const handleNextPose = useCallback(
    (skipped = false) => {
      if (!currentPoseItem) return;

      // Record current pose history
      const timeSpent = currentIntervalDurationSec - timeRemainingSec;
      setRecords((prev) => [
        ...prev,
        {
          poseIndex: currentPoseIndex,
          item: currentPoseItem,
          durationSec: currentIntervalDurationSec,
          timeSpentSec: timeSpent > 0 ? timeSpent : currentIntervalDurationSec,
          skipped,
          timestamp: new Date().toISOString(),
        },
      ]);

      playIntervalChime();

      const nextIndex = currentPoseIndex + 1;
      const totalSteps = scheduleSequence.length;

      // Check if finished schedule
      if (totalSteps > 0 && nextIndex >= totalSteps) {
        handleFinishSession();
        return;
      }

      if (nextIndex >= posePool.length) {
        // Reshuffle loop if continuous
        setPosePool(shuffleArray([...posePool]));
        setCurrentPoseIndex(0);
      } else {
        setCurrentPoseIndex(nextIndex);
      }

      const nextStep = scheduleSequence[nextIndex] || { durationSec: config.fixedIntervalSec };
      setTimeRemainingSec(nextStep.durationSec);
      setCurrentIntervalDurationSec(nextStep.durationSec);
      setCurrentStageLabel(nextStep.label);

      // Auto-flip random chance if enabled
      setIsFlippedH(config.autoFlip ? Math.random() > 0.5 : false);
      setIsFlippedV(false);
      setZoom(1);
      setPan({ x: 0, y: 0 });
    },
    [
      currentPoseItem,
      currentIntervalDurationSec,
      timeRemainingSec,
      currentPoseIndex,
      scheduleSequence,
      config,
      posePool,
      playIntervalChime,
      handleFinishSession,
    ]
  );

  // Return to Previous Pose
  const handlePrevPose = useCallback(() => {
    if (currentPoseIndex <= 0) return;
    const prevIndex = currentPoseIndex - 1;
    setCurrentPoseIndex(prevIndex);

    const prevStep = scheduleSequence[prevIndex] || { durationSec: config.fixedIntervalSec };
    setTimeRemainingSec(prevStep.durationSec);
    setCurrentIntervalDurationSec(prevStep.durationSec);
    setCurrentStageLabel(prevStep.label);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [currentPoseIndex, scheduleSequence, config]);

  // +30s Time Extender
  const handleAddSeconds = useCallback((sec: number) => {
    setTimeRemainingSec((prev) => prev + sec);
    setCurrentIntervalDurationSec((prev) => prev + sec);
    onToast?.(`+${sec}s added to current pose`, "info");
  }, [onToast]);

  // Main 1000ms Countdown Timer Interval Loop
  useEffect(() => {
    if (sessionPhase !== "active" || isPaused) return;

    const timer = setInterval(() => {
      setTotalElapsedSec((prev) => prev + 1);

      setTimeRemainingSec((prev) => {
        if (prev <= 1) {
          // Time expired -> advance
          handleNextPose(false);
          return 0;
        }

        // Warning tick at 3s, 2s, 1s
        if (prev <= 4 && prev > 1) {
          playWarningTick(prev - 1);
        }

        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [sessionPhase, isPaused, handleNextPose, playWarningTick]);

  // Toggle Favorite Action
  const handleToggleFavorite = useCallback(() => {
    if (!currentPoseItem) return;
    const id = currentPoseItem.relativePath;
    const isNowFavorite = !favorites.has(id);
    const apply = (favorite: boolean) =>
      setFavorites((prev) => {
        const next = new Set(prev);
        if (favorite) next.add(id);
        else next.delete(id);
        return next;
      });

    apply(isNowFavorite);
    toggleProjectFavorite(rootPath, id, isNowFavorite)
      .then(() =>
        isNowFavorite
          ? onToast?.("Added to favorites!", "success")
          : onToast?.("Removed from favorites", "info")
      )
      .catch(() => {
        apply(!isNowFavorite);
        onToast?.("Couldn't save the favorite. Try again.", "error");
      });
  }, [currentPoseItem, favorites, rootPath, onToast]);

  // Quick Drop Reference to Active Board
  const handleAddToActiveBoard = useCallback(async () => {
    if (!currentPoseItem || boards.length === 0) return;
    try {
      const firstBoard = boards[0]!;
      const boardRes = await fetchBoard(rootPath, firstBoard.id);
      const b = boardRes.board;

      const maxZ = Math.max(0, ...(b.nodes.map((n) => n.zIndex) || [0])) + 1;
      const newNode: CanvasNode = {
        id: `node-${Date.now()}`,
        type: currentPoseItem.type === "video" ? "video" : "image",
        relativePath: currentPoseItem.relativePath,
        x: 100 + Math.random() * 200,
        y: 100 + Math.random() * 200,
        width: 640,
        height: 420,
        zIndex: maxZ,
      };

      const updatedBoard: CanvasBoard = {
        ...b,
        nodes: [...b.nodes, newNode],
      };

      await saveBoard(rootPath, updatedBoard);
      onToast?.(`Added reference to "${b.name}"!`, "success");
    } catch {
      onToast?.("Failed to add reference to board.", "error");
    }
  }, [currentPoseItem, boards, rootPath, onToast]);

  // Fullscreen Handler
  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // Global Keyboard Shortcuts during Practice
  useEffect(() => {
    if (sessionPhase !== "active") return;

    function handleKeyDown(e: KeyboardEvent) {
      const isInput =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable;

      if (isInput) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.code === "Space") {
        e.preventDefault();
        setIsPaused((prev) => !prev);
      } else if (e.key === "ArrowRight" || e.key === "Enter" || e.key === "n" || e.key === "N") {
        e.preventDefault();
        handleNextPose(true);
      } else if (e.key === "ArrowLeft" || e.key === "p" || e.key === "P") {
        e.preventDefault();
        handlePrevPose();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        handleAddSeconds(30);
      } else if (e.key === "h" || e.key === "H" || e.key === "f" || e.key === "F") {
        e.preventDefault();
        setIsFlippedH((prev) => !prev);
      } else if (e.key === "v" || e.key === "V") {
        e.preventDefault();
        setIsFlippedV((prev) => !prev);
      } else if (e.key === "g" || e.key === "G") {
        e.preventDefault();
        setIsGrayscale((prev) => !prev);
      } else if (e.key === "c" || e.key === "C") {
        e.preventDefault();
        setIsHighContrast((prev) => !prev);
      } else if (e.key === "i" || e.key === "I") {
        e.preventDefault();
        setIsInverted((prev) => !prev);
      } else if (e.key === "o" || e.key === "O" || e.key === "#") {
        e.preventDefault();
        setGridOverlay((prev) => {
          if (prev === "none") return "thirds";
          if (prev === "thirds") return "golden";
          if (prev === "golden") return "square";
          return "none";
        });
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        handleToggleFavorite();
      } else if (e.key === "b" || e.key === "B") {
        e.preventDefault();
        handleAddToActiveBoard();
      } else if (e.key === "Escape") {
        e.preventDefault();
        handleFinishSession();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    sessionPhase,
    handleNextPose,
    handlePrevPose,
    handleAddSeconds,
    handleToggleFavorite,
    handleAddToActiveBoard,
    handleFinishSession,
  ]);

  // Zoom & Pan Mouse Handlers
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.15 : 0.88;
    setZoom((prev) => Math.min(Math.max(0.6, prev * zoomFactor), 4.0));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button === 0 || e.button === 1 || e.button === 2) {
      isPanningRef.current = true;
      panStartRef.current = {
        mouseX: e.clientX,
        mouseY: e.clientY,
        initialX: pan.x,
        initialY: pan.y,
      };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isPanningRef.current) {
      const dx = e.clientX - panStartRef.current.mouseX;
      const dy = e.clientY - panStartRef.current.mouseY;
      setPan({
        x: panStartRef.current.initialX + dx,
        y: panStartRef.current.initialY + dy,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (isPanningRef.current) {
      isPanningRef.current = false;
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  // ─── Render: Setup Modal ─────────────────────────────────────────────────
  if (sessionPhase === "setup") {
    return (
      <div className="rv-gesture-view-root">
        <GestureSetupModal
          libraryRoot={rootPath}
          mediaItems={mediaItems}
          videos={videos}
          boards={boards}
          allTags={allTags}
          favorites={favorites}
          initialConfig={config}
          onStartSession={handleStartSession}
          onCancel={() => navigate({ view: "BROWSE_LIBRARY" })}
        />
      </div>
    );
  }

  // ─── Render: Summary Modal ───────────────────────────────────────────────
  if (sessionPhase === "summary" && summaryData) {
    return (
      <div className="rv-gesture-view-root">
        <GestureSummaryModal
          summary={summaryData}
          libraryRoot={rootPath}
          onRestartSession={() => handleStartSession(config)}
          onExit={() => navigate({ view: "BROWSE_LIBRARY" })}
          onOpenBoard={(boardId) => navigate({ view: "CANVAS", boardId })}
          onToast={onToast}
        />
      </div>
    );
  }

  // ─── Render: Active Practice View ────────────────────────────────────────
  const mediaUrl = currentPoseItem ? buildMediaUrl(rootPath, currentPoseItem.relativePath) : "";

  const practiceState: GesturePracticeState = {
    currentPoseIndex,
    totalPoses: scheduleSequence.length,
    isPaused,
    isResting,
    timeRemainingSec,
    currentIntervalDurationSec,
    currentStageLabel,
    isFlippedH,
    isFlippedV,
    isGrayscale,
    isHighContrast,
    isInverted,
    gridOverlay,
    totalElapsedSec,
  };

  const activeMediaTransform = [
    isFlippedH ? "scaleX(-1)" : "",
    isFlippedV ? "scaleY(-1)" : "",
    `translate(${pan.x}px, ${pan.y}px)`,
    `scale(${zoom})`,
  ]
    .filter(Boolean)
    .join(" ");

  const activeMediaFilter = [
    isGrayscale ? "grayscale(100%)" : "",
    isHighContrast ? "contrast(165%) brightness(95%)" : "",
    isInverted ? "invert(100%)" : "",
  ]
    .filter(Boolean)
    .join(" ") || undefined;

  return (
    <div
      className="rv-gesture-practice-root"
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Centered Media Content Viewport */}
      <div className="rv-gesture-canvas-area">
        {currentPoseItem?.type === "video" ? (
          <video
            key={currentPoseItem.relativePath}
            src={mediaUrl}
            autoPlay
            muted
            loop
            playsInline
            className="rv-gesture-media-element"
            style={{
              transform: activeMediaTransform,
              filter: activeMediaFilter,
              transformOrigin: "center center",
              transition: "filter 0.15s ease",
            }}
          />
        ) : (
          <img
            key={currentPoseItem?.relativePath}
            src={mediaUrl}
            alt="Practice reference"
            className="rv-gesture-media-element"
            style={{
              transform: activeMediaTransform,
              filter: activeMediaFilter,
              transformOrigin: "center center",
              transition: "filter 0.15s ease",
            }}
            draggable={false}
          />
        )}

        {/* Proportion Grid Overlay */}
        <GestureGridOverlay type={gridOverlay} />
      </div>

      {/* Floating Ambient Heads-Up Display */}
      <GestureHUD
        state={practiceState}
        onTogglePause={() => setIsPaused((prev) => !prev)}
        onNextPose={() => handleNextPose(true)}
        onPrevPose={handlePrevPose}
        onAddSeconds={handleAddSeconds}
        onToggleFlipH={() => setIsFlippedH((prev) => !prev)}
        onToggleFlipV={() => setIsFlippedV((prev) => !prev)}
        onToggleGrayscale={() => setIsGrayscale((prev) => !prev)}
        onToggleHighContrast={() => setIsHighContrast((prev) => !prev)}
        onCycleGridOverlay={() =>
          setGridOverlay((prev) => {
            if (prev === "none") return "thirds";
            if (prev === "thirds") return "golden";
            if (prev === "golden") return "square";
            return "none";
          })
        }
        onToggleFavorite={handleToggleFavorite}
        isFavorite={currentPoseItem ? favorites.has(currentPoseItem.relativePath) : false}
        onAddToBoard={handleAddToActiveBoard}
        onEndSession={handleFinishSession}
        soundEnabled={config.soundEnabled ?? true}
        onToggleSound={() =>
          setConfig((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
        }
        currentTitle={currentPoseItem?.relativePath.split("/").pop()}
        currentTags={currentPoseItem?.tags}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
      />
    </div>
  );
}
