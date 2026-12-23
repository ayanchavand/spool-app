import { useState, useEffect, lazy, Suspense, useMemo, useCallback } from "react";
import { motion } from "framer-motion";
import { motionPhysics } from "./lib/motionTokens";

import type {
  ScanLibraryResponse,
  ScannedVideo,
  ScannedClip,
  VideoDetail as VideoDetailType,
  LibraryConfig,
  JsonObject,
  ProjectInfo,
} from "@reference-vault/shared";

import {
  Film,
  Tag,
  Upload,
  Image,
  LayoutGrid,
  Settings as SettingsIcon,
  Sparkles,
  Search,
  PieChart,
  FolderTree,
} from "lucide-react";

// Layout components
import { Sidebar } from "./components/layout/Sidebar";
import { Breadcrumb } from "./components/layout/Breadcrumb";
import type { BreadcrumbItem } from "./components/layout/Breadcrumb";

// UI components
import { LoadingBar } from "./components/ui/LoadingBar";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { ViewSkeleton } from "./components/ui/ViewSkeleton";
import { ToastProvider, useToast } from "./components/ui/ToastProvider";
import { DynamicIsland } from "./components/ui/DynamicIsland";
import { ThemeProvider, useTheme } from "./lib/themeContext";
import { FeaturesProvider } from "./lib/featuresContext";
import { GlobalDragOverlay } from "./features/video-import/GlobalDragOverlay";

import { CommandPalette } from "./components/CommandPalette";

// Lazy-loaded feature components
const Settings = lazy(() =>
  import("./features/settings/Settings").then((m) => ({ default: m.Settings }))
);
const focusBlurEnabledKey = "reference-vault.focus-blur-enabled";
const TagBrowser = lazy(() =>
  import("./features/tag-browser/TagBrowser").then((m) => ({ default: m.TagBrowser }))
);
const VideoList = lazy(() =>
  import("./features/video-browser/VideoList").then((m) => ({ default: m.VideoList }))
);
const VideoDetail = lazy(() =>
  import("./features/video-browser/VideoDetail").then((m) => ({ default: m.VideoDetail }))
);
const ClipFeed = lazy(() =>
  import("./features/clip-feed/ClipFeed").then((m) => ({ default: m.ClipFeed }))
);
const MediaOrganizer = lazy(() =>
  import("./features/media-organizer/MediaOrganizer").then((m) => ({ default: m.MediaOrganizer }))
);
const PureRefCanvas = lazy(() =>
  import("./features/canvas/PureRefCanvas").then((m) => ({ default: m.PureRefCanvas }))
);
const GestureDrawingView = lazy(() =>
  import("./features/gesture-drawing/GestureDrawingView").then((m) => ({
    default: m.GestureDrawingView,
  }))
);
const VideoImport = lazy(() =>
  import("./features/video-import/VideoImport").then((m) => ({ default: m.VideoImport }))
);
const Onboarding = lazy(() =>
  import("./features/onboarding/Onboarding").then((m) => ({ default: m.Onboarding }))
);
const Stats = lazy(() =>
  import("./features/stats/Stats").then((m) => ({ default: m.Stats }))
);
const AnalyzeVideoView = lazy(() =>
  import("./features/video-analyzer/AnalyzeVideoView").then((m) => ({
    default: m.AnalyzeVideoView,
  }))
);

import { useQueryClient } from "@tanstack/react-query";
import { ProjectSelector } from "./features/projects/ProjectSelector";
import { WorkspaceSelector } from "./features/projects/WorkspaceSelector";
import { ApiError, updateSystemConfig } from "./lib/api";
import { toggleFullscreen } from "./lib/desktop";
import { videoFolderForMediaPath } from "./lib/video";
import { samePath } from "./lib/paths";
import { useVaultRoute, useVaultNavigate } from "./lib/router";
import {
  useProjects,
  useScanLibrary,
  useLibraryConfig,
  useVideoDetail,
  useDeleteVideo,
  queryKeys,
} from "./lib/queries";
import { useDriveWatcher } from "./hooks/useDriveWatcher";

const activeProjectStorageKey = "reference-vault.active-project-path";

function extractTags(metadata?: JsonObject): string[] {
  if (!metadata) {
    return [];
  }
  const tags = metadata.tags;
  if (typeof tags === "string") {
    return [tags];
  }
  if (!Array.isArray(tags)) {
    return [];
  }
  return tags.filter((item): item is string => typeof item === "string");
}

// ─── Mobile Tab Bar ──────────────────────────────────────────────────────────

interface MobileTabItem {
  label: string;
  view: "BROWSE_LIBRARY" | "CLIP_FEED" | "ORGANIZE_MEDIA" | "CANVAS" | "BROWSE_TAGS" | "IMPORT_VIDEO" | "STATS" | "SETTINGS";
  icon: typeof Film;
  requiresProject: boolean;
}

const mobileTabItems: MobileTabItem[] = [
  { label: "Videos",     view: "BROWSE_LIBRARY", icon: Film,         requiresProject: true },
  { label: "Media Wall", view: "CLIP_FEED",      icon: Sparkles,     requiresProject: true },
  { label: "Organize",   view: "ORGANIZE_MEDIA", icon: FolderTree,   requiresProject: true },
  { label: "Canvas",     view: "CANVAS",         icon: LayoutGrid,   requiresProject: true },
  { label: "Tags",       view: "BROWSE_TAGS",    icon: Tag,          requiresProject: true },
  { label: "Import",     view: "IMPORT_VIDEO",   icon: Upload,       requiresProject: true },
  { label: "Settings",   view: "SETTINGS",       icon: SettingsIcon, requiresProject: false },
];

function isMobileTabActive(activeView: string, itemView: string): boolean {
  if (itemView === "BROWSE_LIBRARY") {
    return activeView === "BROWSE_LIBRARY" || activeView === "VIEW_VIDEO";
  }
  return activeView === itemView;
}

// ─── Main App Content Component ──────────────────────────────────────────────

function AppContent() {
  const { showToast } = useToast();
  const { cycleMonoMode } = useTheme();
  const [activeProject, setActiveProject] = useState<ProjectInfo | null>(null);
  const activeRootPath = activeProject ? activeProject.path : null;

  const activeRoute = useVaultRoute(activeRootPath !== null);
  const navigate = useVaultNavigate();

  // ─── TanStack Query Hooks ──────────────────────────────────────────────────

  const projectsQuery = useProjects();
  const projects = useMemo(() => projectsQuery.data?.projects ?? [], [projectsQuery.data]);
  const lastProject = projectsQuery.data?.lastProject;
  const isWorkspaceOffline = projectsQuery.data?.offline ?? false;

  const scanQuery = useScanLibrary(activeRootPath);
  const scanResult = scanQuery.data ?? null;

  const configQuery = useLibraryConfig(activeRootPath);
  const libraryConfig = useMemo(() => configQuery.data ?? { fields: [] }, [configQuery.data]);

  const activeVideoPath = activeRoute.view === "VIEW_VIDEO" ? activeRoute.path : null;
  const videoDetailQuery = useVideoDetail(activeRootPath, activeVideoPath);
  const videoDetail = videoDetailQuery.data?.video ?? null;

  const deleteVideoMutation = useDeleteVideo(activeRootPath);

  // Command Palette state
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  // Global Focus Blur Mode
  const [focusBlurEnabled, setFocusBlurEnabled] = useState(
    () => localStorage.getItem(focusBlurEnabledKey) === "true"
  );

  useEffect(() => {
    function updateFocusBlur() {
      const enabled = localStorage.getItem(focusBlurEnabledKey) === "true";
      setFocusBlurEnabled(enabled);
      if (enabled) {
        document.documentElement.classList.add("rv-focus-blur-enabled");
      } else {
        document.documentElement.classList.remove("rv-focus-blur-enabled");
      }
    }

    updateFocusBlur();
    window.addEventListener("storage", updateFocusBlur);
    window.addEventListener("focus-blur-changed", updateFocusBlur);
    return () => {
      window.removeEventListener("storage", updateFocusBlur);
      window.removeEventListener("focus-blur-changed", updateFocusBlur);
    };
  }, []);

  const globalTags = useMemo(() => {
    if (!scanResult || !Array.isArray(scanResult.videos)) return [];
    const set = new Set<string>();
    scanResult.videos.forEach((v: ScannedVideo) => {
      extractTags(v.metadata).forEach((t) => set.add(t));
      if (Array.isArray(v.clips)) {
        v.clips.forEach((c: ScannedClip) => {
          extractTags(c.metadata).forEach((t) => set.add(t));
        });
      }
    });
    return Array.from(set).sort();
  }, [scanResult?.videos]);

  const globalArtists = useMemo(() => {
    if (!scanResult || !Array.isArray(scanResult.videos)) return [];
    const set = new Set<string>();
    scanResult.videos.forEach((v: ScannedVideo) => {
      const a = v.metadata?.artist;
      if (typeof a === "string" && a.trim()) set.add(a.trim());
      if (Array.isArray(v.clips)) {
        v.clips.forEach((c: ScannedClip) => {
          const ca = c.metadata?.artist;
          if (typeof ca === "string" && ca.trim()) set.add(ca.trim());
        });
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scanResult?.videos]);

  // ─── Cmd+K & Global Shortcuts (Input-Guarded) ─────────────────────────────

  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      const activeEl = document.activeElement;
      const isInputFocused =
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT" ||
          (activeEl as HTMLElement).isContentEditable);

      // Global Fullscreen Shortcut (Ctrl+F / ⌘F or F11)
      if (
        e.key === "F11" ||
        ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f" && !e.shiftKey && !e.altKey)
      ) {
        if (!isInputFocused || e.key === "F11") {
          e.preventDefault();
          toggleFullscreen();
        }
        return;
      }

      // Global Monochrome Mode Toggle (Ctrl+Shift+M / ⌘⇧M)
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "m"
      ) {
        if (!isInputFocused) {
          e.preventDefault();
          const next = cycleMonoMode();
          if (next === "media") {
            showToast({
              type: "info",
              title: "Monochrome Mode",
              message: "Media Only (B&W media, colored UI)",
            });
          } else if (next === "full") {
            showToast({
              type: "info",
              title: "Monochrome Mode",
              message: "Full Mono (Entire app B&W)",
            });
          } else {
            showToast({
              type: "info",
              title: "Monochrome Mode",
              message: "Off (Full color restored)",
            });
          }
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (!isInputFocused || commandPaletteOpen) {
          e.preventDefault();
          setCommandPaletteOpen((prev) => !prev);
        }
        return;
      }

      // Fast Navigation Shortcuts (⌘1..⌘8, ⌘,)
      if ((e.metaKey || e.ctrlKey) && !isInputFocused) {
        if (e.key === "1") {
          e.preventDefault();
          navigate({ view: "BROWSE_LIBRARY" });
        } else if (e.key === "2") {
          e.preventDefault();
          navigate({ view: "CLIP_FEED" });
        } else if (e.key === "3") {
          e.preventDefault();
          navigate({ view: "CANVAS" });
        } else if (e.key === "4") {
          e.preventDefault();
          navigate({ view: "GESTURE_DRAWING" });
        } else if (e.key === "5") {
          e.preventDefault();
          navigate({ view: "ORGANIZE_MEDIA" });
        } else if (e.key === "6") {
          e.preventDefault();
          navigate({ view: "BROWSE_TAGS" });
        } else if (e.key === "7") {
          e.preventDefault();
          navigate({ view: "IMPORT_VIDEO" });
        } else if (e.key === "8") {
          e.preventDefault();
          navigate({ view: "STATS" });
        } else if (e.key === ",") {
          e.preventDefault();
          navigate({ view: "SETTINGS" });
        }
      }
    }
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [commandPaletteOpen, navigate, cycleMonoMode, showToast]);

  // ─── Project Selection ────────────────────────────────────────────────────

  const queryClient = useQueryClient();

  useEffect(() => {
    if (!projectsQuery.isSuccess) return;
    if (projects.length === 0) {
      // The workspace (drive) has no projects: drop a project that belongs
      // to the previous workspace and offer to create one here.
      if (activeProject) setActiveProject(null);
      navigate({ view: "SELECT_LIBRARY" });
      return;
    }
    if (activeProject && projects.some((p: ProjectInfo) => samePath(p.path, activeProject.path))) return;

    // Reopen what was open last in this workspace: this window's choice, else
    // the server's (which follows a drive that changed letter), else the first.
    const find = (path?: string | null) =>
      path ? projects.find((p: ProjectInfo) => samePath(p.path, path)) : undefined;
    const matched =
      find(window.localStorage.getItem(activeProjectStorageKey)) ?? find(lastProject) ?? projects[0]!;
    setActiveProject(matched);
    if (activeRoute.view === "SELECT_LIBRARY") navigate({ view: "BROWSE_LIBRARY" });

    // While the drive is unplugged this project only stands in for the real
    // one. Saving it would lose the place to return to when the drive is back.
    if (isWorkspaceOffline) return;
    window.localStorage.setItem(activeProjectStorageKey, matched.path);
    // Keep the server's active project in the selected workspace.
    updateSystemConfig({ activeProject: matched.path }).catch((err) =>
      console.warn("Could not save active project:", err)
    );
  }, [projectsQuery.isSuccess, projects, lastProject, isWorkspaceOffline, activeProject, activeRoute.view, navigate]);

  const handleSelectProject = useCallback(
    (proj: ProjectInfo) => {
      setActiveProject(proj);
      window.localStorage.setItem(activeProjectStorageKey, proj.path);
      navigate({ view: "BROWSE_LIBRARY" });
      // Keep the server's activeProject (recents, drive watcher) in step.
      // Fire-and-forget: the local switch never waits on it, and only the
      // config query is refreshed (not the project list).
      updateSystemConfig({ activeProject: proj.path })
        .then(() => queryClient.invalidateQueries({ queryKey: queryKeys.systemConfig }))
        .catch((err) => console.warn("Could not save active project:", err));
    },
    [navigate, queryClient]
  );

  // ─── External Drive Watcher ────────────────────────────────────────────────
  const {
    islandPayload,
    isIslandOpen,
    openProjectFromIsland,
    createProjectFromIsland,
    dismissIsland,
  } = useDriveWatcher({ onSelectProject: handleSelectProject });


  const handleProjectCreated = useCallback(
    async (newProj: ProjectInfo) => {
      // 1. Immediately inject the new project into query cache so projects.length > 0 immediately
      queryClient.setQueryData(queryKeys.projects, (old: any) => {
        const existing = old?.projects || [];
        const exists = existing.some((p: ProjectInfo) => p.path === newProj.path);
        const updated = exists ? existing : [...existing, newProj];
        return { ...old, projects: updated };
      });

      // 2. Set active project and navigate to Browse Library
      handleSelectProject(newProj);

      // 3. Invalidate projects and system-config queries
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projects }),
        queryClient.invalidateQueries({ queryKey: queryKeys.systemConfig }),
      ]);
    },
    [handleSelectProject, queryClient]
  );

  const handleProjectRenamed = useCallback(
    (newProj: ProjectInfo) => {
      setActiveProject(newProj);
      window.localStorage.setItem(activeProjectStorageKey, newProj.path);
      projectsQuery.refetch();
    },
    [projectsQuery]
  );

  const handleRescanLibrary = useCallback(async () => {
    try {
      const result = await scanQuery.refetch();
      if (result.data) {
        const videoCount = result.data.videos?.length ?? 0;
        const totalClips = (result.data.videos || []).reduce(
          (sum: number, v: ScannedVideo) => sum + (Array.isArray(v.clips) ? v.clips.length : 0),
          0
        );
        showToast({
          type: "success",
          title: "Library Rescanned",
          message: `Found ${videoCount} video${videoCount === 1 ? "" : "s"} and ${totalClips} clip${totalClips === 1 ? "" : "s"}.`,
          duration: 4000,
        });
      } else if (result.error) {
        showToast({
          type: "error",
          title: "Scan Failed",
          message: result.error instanceof Error ? result.error.message : "Failed to scan library directory.",
          duration: 5000,
        });
      }
    } catch (err) {
      showToast({
        type: "error",
        title: "Scan Failed",
        message: err instanceof Error ? err.message : "An unexpected error occurred during library scan.",
        duration: 5000,
      });
    }
  }, [scanQuery, showToast]);

  const handleSelectVideo = useCallback(
    (video: ScannedVideo): void => {
      navigate({ view: "VIEW_VIDEO", path: video.relativePath });
    },
    [navigate]
  );

  // Decoupled busy indicator: only show progress bar on initial load or mutations
  const isBusy =
    projectsQuery.isLoading ||
    (scanQuery.isLoading && !scanResult) ||
    (videoDetailQuery.isLoading && !videoDetail) ||
    deleteVideoMutation.isPending;

  // ─── Computed values for layout ───────────────────────────────────────────

  const totalClips = useMemo(() => {
    if (!scanResult || !Array.isArray(scanResult.videos)) return 0;
    return scanResult.videos.reduce(
      (sum: number, v: ScannedVideo) => sum + (Array.isArray(v.clips) ? v.clips.length : 0),
      0
    );
  }, [scanResult?.videos]);

  const breadcrumbItems = useMemo<BreadcrumbItem[]>(() => {
    if (activeRoute.view === "VIEW_VIDEO") {
      const videoName = videoDetail
        ? (videoDetail.metadata?.title as string | undefined) ||
          videoDetail.relativePath.split("/").pop() ||
          "Video"
        : "Loading…";

      return [
        { label: "Videos", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: videoName },
      ];
    }

    if (activeRoute.view === "ANALYZE_VIDEO") {
      const videoName = activeRoute.mediaPath.split("/").pop() || "Video";
      return [
        { label: "Videos", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: videoName, onClick: () => navigate({ view: "VIEW_VIDEO", path: videoFolderForMediaPath(activeRoute.mediaPath) ?? activeRoute.mediaPath }) },
        { label: "Analyzer Studio" },
      ];
    }

    if (activeRoute.view === "CANVAS") {
      return [
        { label: "Videos", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Moodboard Canvas" },
      ];
    }

    if (activeRoute.view === "GESTURE_DRAWING") {
      return [
        { label: "Videos", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Gesture Practice Studio" },
      ];
    }

    if (activeRoute.view === "CLIP_FEED") {
      return [
        { label: "Videos", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Media Wall" },
      ];
    }

    if (activeRoute.view === "ORGANIZE_MEDIA") {
      return [
        { label: "Videos", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Media Organizer" },
      ];
    }

    if (activeRoute.view === "BROWSE_TAGS") {
      return [
        { label: "Videos", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Tag Browser" },
      ];
    }

    if (activeRoute.view === "IMPORT_VIDEO") {
      return [
        { label: "Videos", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Import Video" },
      ];
    }

    if (activeRoute.view === "STATS") {
      return [
        { label: "Videos", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Storage Stats" },
      ];
    }

    if (activeRoute.view === "SETTINGS") {
      return [
        { label: "Videos", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Settings" },
      ];
    }

    return [];
  }, [activeRoute.view, videoDetail, navigate]);

  // ─── Render: Onboarding (fullscreen, no shell) ───────────────────────────

  if (activeRoute.view === "SELECT_LIBRARY" || (!activeProject && !isBusy)) {
    return (
      <main className="rv-app-onboarding">
        <div style={{ position: "fixed", top: 12, left: 12, width: 220, zIndex: 50 }}>
          <WorkspaceSelector />
        </div>
        <DynamicIsland
          payload={islandPayload}
          isOpen={isIslandOpen}
          onOpenProject={openProjectFromIsland}
          onCreateProject={createProjectFromIsland}
          onDismiss={dismissIsland}
        />
        <Suspense fallback={<ViewSkeleton view="SELECT_LIBRARY" />}>
          {/* Keyed by workspace: switching drives must also switch the suggested folder. */}
          <Onboarding key={projectsQuery.data?.libraryRoot} onComplete={handleProjectCreated} />
        </Suspense>
      </main>
    );
  }

  // ─── Render: Main App Shell ───────────────────────────────────────────────

  return (
    <div
      className={focusBlurEnabled ? "rv-focus-blur-enabled" : ""}
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        width: "100vw",
        overflow: "hidden",
        background: "var(--surface-0)",
        color: "var(--text-primary)",
        fontFamily: "var(--font-sans)",
      }}
    >
      <DynamicIsland
        payload={islandPayload}
        isOpen={isIslandOpen}
        onOpenProject={openProjectFromIsland}
        onCreateProject={createProjectFromIsland}
        onDismiss={dismissIsland}
      />
      <LoadingBar visible={isBusy} />


      <div style={{ display: "flex", flex: 1, minHeight: 0, overflow: "hidden" }}>
        <Sidebar
          activeRoute={activeRoute}
          hasActiveProject={!!activeRootPath}
          projects={projects}
          activeProject={activeProject}
          onSelectProject={handleSelectProject}
          onProjectCreated={handleProjectCreated}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          isBusy={isBusy}
        />

        <main
          style={{
            flex: 1,
            minWidth: 0,
            overflowY: activeRoute.view === "CANVAS" || activeRoute.view === "GESTURE_DRAWING" || activeRoute.view === "ANALYZE_VIDEO" ? "hidden" : "auto",
            overflowX: "hidden",
            padding: activeRoute.view === "CANVAS" || activeRoute.view === "GESTURE_DRAWING" || activeRoute.view === "ANALYZE_VIDEO" ? 0 : "var(--space-5) var(--space-6) var(--space-10)",
            background: "var(--surface-0)",
          }}
        >
          <ErrorBoundary fallbackTitle="Error loading view">
            <Suspense fallback={<ViewSkeleton view={activeRoute.view} />}>

              {activeRoute.view === "BROWSE_LIBRARY" && scanResult && (
                <div className="rv-view-enter">
                  <VideoList
                    rootPath={activeRootPath!}
                    videos={scanResult.videos || []}
                    totalVideos={(scanResult.videos || []).length}
                    onSelectVideo={handleSelectVideo}
                    isLoading={scanQuery.isLoading || scanQuery.isFetching}
                    openingVideoPath={videoDetailQuery.isFetching ? activeVideoPath : null}
                    error={scanQuery.error ? (scanQuery.error as Error).message : null}
                    libraryConfig={libraryConfig}
                    onRescan={handleRescanLibrary}
                    onRefresh={() => scanQuery.refetch()}
                  />
                </div>
              )}

              {activeRoute.view === "CLIP_FEED" && activeRootPath && (
                <div className="rv-view-enter">
                  <ClipFeed rootPath={activeRootPath} />
                </div>
              )}

              {activeRoute.view === "ORGANIZE_MEDIA" && activeRootPath && (
                <div className="rv-view-enter">
                  <MediaOrganizer rootPath={activeRootPath} libraryConfig={libraryConfig} />
                </div>
              )}

              {activeRoute.view === "CANVAS" && activeRootPath && (
                <div className="rv-view-enter" style={{ height: "100%", width: "100%" }}>
                  <PureRefCanvas
                    libraryRoot={activeRootPath}
                    videos={scanResult?.videos || []}
                    boardIdParam={activeRoute.boardId}
                    onToast={(msg, type) => {
                      showToast({
                        title: type === "error" ? "Error" : "Canvas",
                        message: msg,
                        type: type || "info",
                        duration: type === "error" ? 5000 : 2500,
                      });
                    }}
                  />
                </div>
              )}

              {activeRoute.view === "GESTURE_DRAWING" && activeRootPath && (
                <div className="rv-view-enter" style={{ height: "100%", width: "100%" }}>
                  <GestureDrawingView
                    rootPath={activeRootPath}
                    initialTag={activeRoute.tag}
                    initialBoardId={activeRoute.boardId}
                    initialMode={activeRoute.mode}
                    onToast={(msg, type) => {
                      showToast({
                        title: type === "error" ? "Error" : "Practice Studio",
                        message: msg,
                        type: type || "info",
                        duration: 3500,
                      });
                    }}
                  />
                </div>
              )}

              {activeRoute.view === "IMPORT_VIDEO" && (
                <div className="rv-view-enter">
                  <VideoImport
                    rootPath={activeRootPath!}
                    libraryConfig={libraryConfig}
                    onImportSuccess={async () => {
                      await scanQuery.refetch();
                      navigate({ view: "BROWSE_LIBRARY" });
                    }}
                    onBack={() => {
                      navigate({ view: "BROWSE_LIBRARY" });
                    }}
                  />
                </div>
              )}

              {activeRoute.view === "BROWSE_TAGS" && scanResult && (
                <div className="rv-view-enter">
                  <TagBrowser
                    rootPath={activeRootPath!}
                    videos={scanResult.videos || []}
                    onSelectVideo={handleSelectVideo}
                    libraryConfig={libraryConfig}
                  />
                </div>
              )}

              {activeRoute.view === "VIEW_VIDEO" && videoDetail && (
                <div className="rv-view-enter">
                  <VideoDetail
                    rootPath={activeRootPath!}
                    video={videoDetail}
                    globalTags={globalTags}
                    globalArtists={globalArtists}
                    onUpdateVideoDetail={() => {
                      videoDetailQuery.refetch();
                      scanQuery.refetch();
                    }}
                    onDeleteVideo={async () => {
                      if (videoDetail) {
                        const targetPath = videoDetail.relativePath;
                        await deleteVideoMutation.mutateAsync({
                          rootPath: activeRootPath!,
                          videoRelativePath: targetPath,
                        });
                        queryClient.removeQueries({
                          queryKey: queryKeys.videoDetail(activeRootPath, targetPath),
                        });
                        await scanQuery.refetch();
                        navigate({ view: "BROWSE_LIBRARY" });
                      }
                    }}
                    libraryConfig={libraryConfig}
                  />
                </div>
              )}

              {activeRoute.view === "ANALYZE_VIDEO" && activeRootPath && (
                <div className="rv-view-enter" style={{ height: "100%", width: "100%", overflowY: "auto" }}>
                  <AnalyzeVideoView
                    rootPath={activeRootPath}
                    mediaPath={activeRoute.mediaPath}
                    initialTime={activeRoute.initialTime}
                    initialFps={activeRoute.framerate}
                    backView={activeRoute.backView}
                    onBack={() => {
                      if (activeRoute.backView === "VIEW_VIDEO") {
                        navigate({ view: "VIEW_VIDEO", path: videoFolderForMediaPath(activeRoute.mediaPath) ?? activeRoute.mediaPath });
                      } else if (activeRoute.backView === "CLIP_FEED") {
                        navigate({ view: "CLIP_FEED" });
                      } else {
                        navigate({ view: "BROWSE_LIBRARY" });
                      }
                    }}
                  />
                </div>
              )}

              {activeRoute.view === "STATS" && (
                <div className="rv-view-enter">
                  <Stats rootPath={activeRootPath!} />
                </div>
              )}

              {activeRoute.view === "SETTINGS" && (
                <div className="rv-view-enter">
                  <Settings
                    videoLibraryPath={activeRootPath ?? ""}
                    activeProject={activeProject}
                    libraryConfig={libraryConfig}
                    onUpdateLibraryConfig={() => {
                      configQuery.refetch();
                    }}
                    onProjectRenamed={handleProjectRenamed}
                    onSelectProject={handleSelectProject}
                  />
                </div>
              )}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <nav className="rv-mobile-tabbar sm:hidden" aria-label="Main navigation">
        {mobileTabItems.map((item) => {
          const isDisabled = item.requiresProject && !activeRootPath;
          const active = isMobileTabActive(activeRoute.view, item.view);

          return (
            <motion.button
              key={item.label}
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={motionPhysics.snappy}
              disabled={isDisabled}
              onClick={() => navigate({ view: item.view })}
              className={`rv-mobile-tab ${active ? "rv-mobile-tab-active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              {/* Active indicator line with shared layout glide */}
              {active && (
                <motion.span
                  layoutId="mobileActiveTabIndicator"
                  transition={motionPhysics.snappy}
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    top: 0,
                    left: "25%",
                    right: "25%",
                    height: "2px",
                    borderRadius: "0",
                    background: "var(--accent)",
                  }}
                />
              )}
              <item.icon className="rv-mobile-tab-icon" aria-hidden="true" />
              <span style={{ fontSize: "10px", fontWeight: active ? 600 : 400 }}>
                {item.label}
              </span>
            </motion.button>
          );
        })}
      </nav>

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
      />

      {/* Global Drag & Drop Overlay (disabled on Infinite Canvas so canvas drag-and-drop handles drops directly) */}
      {activeRootPath && (
        <GlobalDragOverlay
          rootPath={activeRootPath}
          libraryConfig={libraryConfig}
          disabled={activeRoute.view === "CANVAS" || activeRoute.view === "IMPORT_VIDEO"}
          onImportSuccess={async () => {
            await scanQuery.refetch();
            configQuery.refetch();
            showToast({
              type: "success",
              title: "🎉 Item Added to Library!",
              message: "Your dragged media file has been successfully added and updated in your vault.",
              duration: 5000,
            });
          }}
        />
      )}
    </div>
  );
}

// ─── Exported Root App Component ──────────────────────────────────────────────

export function App() {
  return (
    <ErrorBoundary fallbackTitle="Application Error">
      <ThemeProvider>
        <FeaturesProvider>
          <ToastProvider>
            <div className="rv-ambient-mesh" aria-hidden="true" />
            <AppContent />
          </ToastProvider>
        </FeaturesProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}