import { useState, useEffect, lazy, Suspense, useMemo, useCallback } from "react";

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
  Library,
  Tag,
  Upload,
  Image,
  Settings as SettingsIcon,
  Sparkles,
  Search,
  PieChart,
} from "lucide-react";

// Layout components (Wave 1)
import { Toolbar } from "./components/layout/Toolbar";
import { Sidebar } from "./components/layout/Sidebar";
import { StatusBar } from "./components/layout/StatusBar";
import { Breadcrumb } from "./components/layout/Breadcrumb";
import type { BreadcrumbItem } from "./components/layout/Breadcrumb";

// UI components (Wave 1)
import { LoadingBar } from "./components/ui/LoadingBar";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { ViewSkeleton } from "./components/ui/ViewSkeleton";
import { ToastProvider } from "./components/ui/ToastProvider";

// Command palette (Wave 1)
import { CommandPalette } from "./components/CommandPalette";

// Lazy-loaded feature components
const Settings = lazy(() =>
  import("./features/settings/Settings").then((m) => ({ default: m.Settings }))
);
import { focusBlurEnabledKey } from "./features/settings/Settings";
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
const VideoImport = lazy(() =>
  import("./features/video-import/VideoImport").then((m) => ({ default: m.VideoImport }))
);
const Onboarding = lazy(() =>
  import("./features/onboarding/Onboarding").then((m) => ({ default: m.Onboarding }))
);
const Stats = lazy(() =>
  import("./features/stats/Stats").then((m) => ({ default: m.Stats }))
);

import { ProjectSelector } from "./features/projects/ProjectSelector";
import { ApiError } from "./lib/api";
import { useVaultRoute, useVaultNavigate } from "./lib/router";
import {
  useProjects,
  useScanLibrary,
  useLibraryConfig,
  useVideoDetail,
  useDeleteVideo,
} from "./lib/queries";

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
  view: "BROWSE_LIBRARY" | "CLIP_FEED" | "BROWSE_TAGS" | "IMPORT_VIDEO" | "STATS" | "SETTINGS";
  icon: typeof Library;
  requiresProject: boolean;
}

const mobileTabItems: MobileTabItem[] = [
  { label: "Library",  view: "BROWSE_LIBRARY", icon: Library,      requiresProject: true },
  { label: "Feed",     view: "CLIP_FEED",      icon: Sparkles,     requiresProject: true },
  { label: "Import",   view: "IMPORT_VIDEO",   icon: Upload,       requiresProject: true },
  { label: "Tags",     view: "BROWSE_TAGS",    icon: Tag,          requiresProject: true },
  { label: "Settings", view: "SETTINGS",       icon: SettingsIcon, requiresProject: false },
];

function isMobileTabActive(activeView: string, itemView: string): boolean {
  if (itemView === "BROWSE_LIBRARY") {
    return activeView === "BROWSE_LIBRARY" || activeView === "VIEW_VIDEO";
  }
  return activeView === itemView;
}

// ─── Main App Content Component ──────────────────────────────────────────────

function AppContent() {
  const [activeProject, setActiveProject] = useState<ProjectInfo | null>(null);
  const activeRootPath = activeProject ? activeProject.path : null;

  const activeRoute = useVaultRoute(activeRootPath !== null);
  const navigate = useVaultNavigate();

  // ─── TanStack Query Hooks ──────────────────────────────────────────────────

  const projectsQuery = useProjects();
  const projects = useMemo(() => projectsQuery.data?.projects ?? [], [projectsQuery.data]);

  const scanQuery = useScanLibrary(activeRootPath);
  const scanResult = scanQuery.data ?? null;

  const configQuery = useLibraryConfig(activeRootPath);
  const libraryConfig = useMemo(() => configQuery.data ?? { fields: [] }, [configQuery.data]);

  const activeVideoPath = activeRoute.view === "VIEW_VIDEO" ? activeRoute.path : null;
  const videoDetailQuery = useVideoDetail(activeRootPath, activeVideoPath);
  const videoDetail = videoDetailQuery.data?.video ?? null;

  const deleteVideoMutation = useDeleteVideo(activeRootPath);

  // Sidebar + Command Palette state
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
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

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (!isInputFocused || commandPaletteOpen) {
          e.preventDefault();
          setCommandPaletteOpen((prev) => !prev);
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        if (!isInputFocused) {
          e.preventDefault();
          setSidebarCollapsed((prev) => !prev);
        }
      }
    }
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [commandPaletteOpen]);

  // ─── Project Selection ────────────────────────────────────────────────────

  useEffect(() => {
    if (projectsQuery.isSuccess && !activeProject) {
      if (projects.length === 0) {
        navigate({ view: "SELECT_LIBRARY" });
      } else {
        const savedPath = window.localStorage.getItem(activeProjectStorageKey);
        const matched = projects.find((p: ProjectInfo) => p.path === savedPath) || projects[0]!;
        setActiveProject(matched);
        window.localStorage.setItem(activeProjectStorageKey, matched.path);
      }
    }
  }, [projectsQuery.isSuccess, projects, activeProject, navigate]);

  const handleSelectProject = useCallback(
    (proj: ProjectInfo) => {
      setActiveProject(proj);
      window.localStorage.setItem(activeProjectStorageKey, proj.path);
      navigate({ view: "BROWSE_LIBRARY" });
    },
    [navigate]
  );

  const handleProjectCreated = useCallback(
    (newProj: ProjectInfo) => {
      handleSelectProject(newProj);
    },
    [handleSelectProject]
  );

  const handleRescanLibrary = useCallback(() => {
    scanQuery.refetch();
  }, [scanQuery]);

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
        { label: "Library", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: videoName },
      ];
    }

    if (activeRoute.view === "CLIP_FEED") {
      return [
        { label: "Library", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Clip Feed" },
      ];
    }

    if (activeRoute.view === "BROWSE_TAGS") {
      return [
        { label: "Library", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Tag Browser" },
      ];
    }

    if (activeRoute.view === "IMPORT_VIDEO") {
      return [
        { label: "Library", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Import Video" },
      ];
    }

    if (activeRoute.view === "STATS") {
      return [
        { label: "Library", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Storage Stats" },
      ];
    }

    if (activeRoute.view === "SETTINGS") {
      return [
        { label: "Library", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
        { label: "Settings" },
      ];
    }

    return [];
  }, [activeRoute.view, videoDetail, navigate]);

  // ─── Render: Onboarding (fullscreen, no shell) ───────────────────────────

  if (activeRoute.view === "SELECT_LIBRARY" || (!activeProject && !isBusy)) {
    return (
      <main className="rv-app-onboarding">
        <Suspense fallback={<ViewSkeleton view="SELECT_LIBRARY" />}>
          <Onboarding onComplete={handleProjectCreated} />
        </Suspense>
      </main>
    );
  }

  // ─── Render: Main App Shell ───────────────────────────────────────────────

  return (
    <div className={`rv-app-shell ${focusBlurEnabled ? "rv-focus-blur-enabled" : ""}`}>
      {/* Global loading bar */}
      <LoadingBar visible={isBusy} />

      {/* Toolbar (top bar) */}
      <Toolbar
        isBusy={isBusy}
        projects={projects}
        activeProject={activeProject}
        onSelectProject={handleSelectProject}
        onProjectCreated={handleProjectCreated}
        breadcrumb={breadcrumbItems.length > 0 ? <Breadcrumb items={breadcrumbItems} /> : undefined}
        actions={
          <button
            type="button"
            className="rv-cmdk-trigger hidden sm:flex"
            onClick={() => setCommandPaletteOpen(true)}
          >
            <Search style={{ width: "var(--icon-sm)", height: "var(--icon-sm)" }} />
            <span>Search…</span>
            <kbd>⌘K</kbd>
          </button>
        }
      />

      {/* Body: Sidebar + Main Content */}
      <div className="rv-app-body">
        {/* Sidebar (desktop only — hidden on mobile via CSS class) */}
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          activeRoute={activeRoute}
          hasActiveProject={!!activeRootPath}
        />

        {/* Main content area wrapped with Error Boundary */}
        <main className="rv-app-main">
          <ErrorBoundary fallbackTitle="Error loading view">
            <Suspense fallback={<ViewSkeleton view={activeRoute.view} />}>

              {activeRoute.view === "BROWSE_LIBRARY" && scanResult && (
                <div className="rv-view-enter">
                  <VideoList
                    rootPath={activeRootPath!}
                    videos={scanResult.videos || []}
                    totalVideos={(scanResult.videos || []).length}
                    onSelectVideo={handleSelectVideo}
                    isLoading={scanQuery.isLoading}
                    openingVideoPath={videoDetailQuery.isFetching ? activeVideoPath : null}
                    error={scanQuery.error ? (scanQuery.error as Error).message : null}
                    libraryConfig={libraryConfig}
                    onRescan={handleRescanLibrary}
                  />
                </div>
              )}

              {activeRoute.view === "CLIP_FEED" && (
                <div className="rv-view-enter">
                  <ClipFeed rootPath={activeRootPath!} />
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
                    onUpdateVideoDetail={() => {
                      videoDetailQuery.refetch();
                      scanQuery.refetch();
                    }}
                    onDeleteVideo={async () => {
                      if (videoDetail) {
                        await deleteVideoMutation.mutateAsync({
                          rootPath: activeRootPath!,
                          videoRelativePath: videoDetail.relativePath,
                        });
                        navigate({ view: "BROWSE_LIBRARY" });
                      }
                    }}
                    libraryConfig={libraryConfig}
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
                    libraryConfig={libraryConfig}
                    onUpdateLibraryConfig={() => {
                      configQuery.refetch();
                    }}
                  />
                </div>
              )}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {/* Status Bar (desktop only — hidden on mobile via CSS class) */}
      <StatusBar
        videoCount={scanResult?.videos?.length ?? 0}
        clipCount={totalClips}
      />

      {/* Mobile Bottom Tab Bar */}
      <nav className="rv-mobile-tabbar sm:hidden">
        {mobileTabItems.map((item) => {
          const isDisabled = item.requiresProject && !activeRootPath;
          const active = isMobileTabActive(activeRoute.view, item.view);

          return (
            <button
              key={item.label}
              type="button"
              disabled={isDisabled}
              onClick={() => navigate({ view: item.view })}
              className={`rv-mobile-tab ${active ? "rv-mobile-tab-active" : ""}`}
            >
              <item.icon className="rv-mobile-tab-icon" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Command Palette */}
      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
      />
    </div>
  );
}

// ─── Exported Root App Component ──────────────────────────────────────────────

export function App() {
  return (
    <ErrorBoundary fallbackTitle="Application Error">
      <ToastProvider>
        <AppContent />
      </ToastProvider>
    </ErrorBoundary>
  );
}