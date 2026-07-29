import { useState, useEffect, lazy, Suspense, useMemo, useCallback } from "react";

import type {
  ScanLibraryResponse,
  ScannedVideo,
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
  RefreshCw,
  Sparkles,
  Search,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

// Layout components (Wave 1)
import { Toolbar } from "./components/layout/Toolbar";
import { Sidebar } from "./components/layout/Sidebar";
import { StatusBar } from "./components/layout/StatusBar";
import { Breadcrumb } from "./components/layout/Breadcrumb";
import type { BreadcrumbItem } from "./components/layout/Breadcrumb";

// UI components (Wave 1)
import { LoadingBar } from "./components/ui/LoadingBar";

// Command palette (Wave 1)
import { CommandPalette } from "./components/CommandPalette";

// Lazy-loaded feature components
const Settings = lazy(() =>
  import("./features/settings/Settings").then((m) => ({ default: m.Settings }))
);
const TagBrowser = lazy(() =>
  import("./features/tag-browser/TagBrowser").then((m) => ({ default: m.TagBrowser }))
);
const VideoList = lazy(() =>
  import("./features/video-browser/VideoList").then((m) => ({ default: m.VideoList }))
);
const VideoDetail = lazy(() =>
  import("./features/video-browser/VideoDetail").then((m) => ({ default: m.VideoDetail }))
);
const MediaBrowser = lazy(() =>
  import("./features/media-browser/MediaBrowser").then((m) => ({ default: m.MediaBrowser }))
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

import { ProjectSelector } from "./features/projects/ProjectSelector";
import { scanLibrary, getVideoDetail, ApiError, getLibraryConfig, getProjects } from "./lib/api";
import { useHashRouter, navigate } from "./lib/router";

const activeProjectStorageKey = "reference-vault.active-project-path";

// How many videos to show per page in the browse view.
const VIDEOS_PER_PAGE = 6;

function shuffleVideos(videos: ScannedVideo[]): ScannedVideo[] {
  const shuffled = [...videos];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  return shuffled;
}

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
  view: "BROWSE_LIBRARY" | "CLIP_FEED" | "BROWSE_TAGS" | "IMPORT_VIDEO" | "BROWSE_MEDIA" | "SETTINGS";
  icon: typeof Library;
  requiresProject: boolean;
}

const mobileTabItems: MobileTabItem[] = [
  { label: "Library",  view: "BROWSE_LIBRARY", icon: Library,      requiresProject: true },
  { label: "Feed",     view: "CLIP_FEED",      icon: Sparkles,     requiresProject: true },
  { label: "Tags",     view: "BROWSE_TAGS",    icon: Tag,          requiresProject: true },
  { label: "Import",   view: "IMPORT_VIDEO",   icon: Upload,       requiresProject: true },
  { label: "Media",    view: "BROWSE_MEDIA",   icon: Image,        requiresProject: false },
  { label: "Settings", view: "SETTINGS",       icon: SettingsIcon, requiresProject: false },
];

function isMobileTabActive(activeView: string, itemView: string): boolean {
  if (itemView === "BROWSE_LIBRARY") {
    return activeView === "BROWSE_LIBRARY" || activeView === "VIEW_VIDEO";
  }
  return activeView === itemView;
}

// ─── Pagination (kept for now; Wave 3 will remove it) ────────────────────────

interface VideoListPaginationProps {
  currentPage: number;
  totalPages: number;
  totalVideos?: number;
  onPrevPage: () => void;
  onNextPage: () => void;
}

function VideoListPagination({
  currentPage,
  totalPages,
  totalVideos,
  onPrevPage,
  onNextPage,
}: VideoListPaginationProps) {
  if (totalPages <= 1) {
    return null;
  }

  return (
    <div className="mt-8 flex items-center justify-center gap-4">
      <button
        type="button"
        onClick={onPrevPage}
        disabled={currentPage === 1}
        className="rv-btn rv-btn-secondary flex items-center gap-1.5"
        style={{ fontSize: "var(--text-label)", fontFamily: "var(--font-mono)", textTransform: "uppercase", letterSpacing: "var(--tracking-wider)" }}
      >
        <ChevronLeft style={{ width: "var(--icon-sm)", height: "var(--icon-sm)" }} />
        Prev
      </button>
      <span
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: "var(--text-label)",
          textTransform: "uppercase",
          letterSpacing: "var(--tracking-wider)",
          color: "var(--text-ghost)",
        }}
      >
        Page {currentPage} of {totalPages}
        {totalVideos !== undefined && (
          <span style={{ marginLeft: "var(--space-1)", color: "var(--text-tertiary)" }}>
            ({totalVideos} total videos)
          </span>
        )}
      </span>
      <button
        type="button"
        onClick={onNextPage}
        disabled={currentPage === totalPages}
        className="rv-btn rv-btn-secondary flex items-center gap-1.5"
        style={{ fontSize: "var(--text-label)", fontFamily: "var(--font-mono)", textTransform: "uppercase", letterSpacing: "var(--tracking-wider)" }}
      >
        Next
        <ChevronRight style={{ width: "var(--icon-sm)", height: "var(--icon-sm)" }} />
      </button>
    </div>
  );
}

// ─── App Component ───────────────────────────────────────────────────────────

export function App() {
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectInfo | null>(null);
  const activeRootPath = activeProject ? activeProject.path : null;

  const activeRoute = useHashRouter(activeRootPath !== null);
  const [scanResult, setScanResult] = useState<ScanLibraryResponse | null>(null);
  const [selectedVideo, setSelectedVideo] = useState<ScannedVideo | null>(null);
  const [videoDetail, setVideoDetail] = useState<VideoDetailType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [openingVideoPath, setOpeningVideoPath] = useState<string | null>(null);
  const [videoPage, setVideoPage] = useState(1);
  const [libraryConfig, setLibraryConfig] = useState<LibraryConfig>({ fields: [] });

  // Sidebar + Command Palette state
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  const globalTags = useMemo(() => {
    if (!scanResult) return [];
    const set = new Set<string>();
    scanResult.videos.forEach((v) => {
      extractTags(v.metadata).forEach((t) => set.add(t));
      v.clips.forEach((c) => {
        extractTags(c.metadata).forEach((t) => set.add(t));
      });
    });
    return Array.from(set).sort();
  }, [scanResult?.videos]);

  // ─── Cmd+K global shortcut ────────────────────────────────────────────────

  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      // Cmd+K or Ctrl+K opens the command palette
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
      // Cmd+\ or Ctrl+\ toggles sidebar
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  // ─── Data loading ─────────────────────────────────────────────────────────

  const loadProjectData = useCallback(async (projPath: string) => {
    setError(null);
    setIsLoading(true);
    try {
      const [scanRes, configRes] = await Promise.all([
        scanLibrary(projPath),
        getLibraryConfig({ rootPath: projPath }).catch(() => ({ config: { fields: [] } })),
      ]);
      setScanResult({
        ...scanRes,
        videos: shuffleVideos(scanRes.videos),
      });
      setLibraryConfig(configRes.config);
      setVideoPage(1);
    } catch (cause) {
      const message =
        cause instanceof ApiError
          ? cause.message
          : "The library could not be scanned.";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Fetch projects on mount
  useEffect(() => {
    setIsLoading(true);
    getProjects()
      .then((res) => {
        setProjects(res.projects);
        if (res.projects.length === 0) {
          setActiveProject(null);
          navigate({ view: "SELECT_LIBRARY" });
        } else {
          const savedPath = window.localStorage.getItem(activeProjectStorageKey);
          const matched = res.projects.find((p) => p.path === savedPath) || res.projects[0]!;
          setActiveProject(matched);
          window.localStorage.setItem(activeProjectStorageKey, matched.path);
          loadProjectData(matched.path);
        }
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "Failed to load projects.");
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [loadProjectData]);

  const handleSelectProject = useCallback((proj: ProjectInfo) => {
    setActiveProject(proj);
    window.localStorage.setItem(activeProjectStorageKey, proj.path);
    setScanResult(null);
    setSelectedVideo(null);
    setVideoDetail(null);
    setError(null);
    loadProjectData(proj.path);
    navigate({ view: "BROWSE_LIBRARY" });
  }, [loadProjectData]);

  const handleProjectCreated = useCallback((newProj: ProjectInfo) => {
    setProjects((prev) => {
      if (prev.some((p) => p.path === newProj.path)) return prev;
      return [...prev, newProj];
    });
    handleSelectProject(newProj);
  }, [handleSelectProject]);

  // Fetch video details when activeRoute is VIEW_VIDEO
  useEffect(() => {
    if (activeRoute.view === "VIEW_VIDEO" && activeRootPath) {
      const path = activeRoute.path;

      // If scanResult is not yet loaded for activeRootPath or project is switching, wait for scanResult
      if (!scanResult || scanResult.rootPath !== activeRootPath) {
        return;
      }

      // If the video path doesn't exist in the scanned videos for this project, navigate back to browse
      if (!scanResult.videos.some((v) => v.relativePath === path)) {
        navigate({ view: "BROWSE_LIBRARY" });
        return;
      }

      if (!videoDetail || videoDetail.relativePath !== path) {
        setVideoDetail(null);
        setError(null);
        setOpeningVideoPath(path);

        getVideoDetail({
          rootPath: activeRootPath,
          videoRelativePath: path,
        })
          .then((result) => {
            setVideoDetail(result.video);
          })
          .catch((cause) => {
            const message =
              cause instanceof ApiError
                ? cause.message
                : "The video details could not be loaded.";
            setError(message);
            navigate({ view: "BROWSE_LIBRARY" });
          })
          .finally(() => {
            setOpeningVideoPath(null);
          });
      }
    }
  }, [activeRoute, activeRootPath, scanResult, videoDetail]);

  const handleRescanLibrary = useCallback(async (): Promise<void> => {
    if (!activeRootPath) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await scanLibrary(activeRootPath);
      setScanResult({
        ...result,
        videos: shuffleVideos(result.videos),
      });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Failed to scan library.");
    } finally {
      setIsLoading(false);
    }
  }, [activeRootPath]);

  const handleSelectVideo = useCallback((video: ScannedVideo): void => {
    setSelectedVideo(video);
    navigate({ view: "VIEW_VIDEO", path: video.relativePath });
  }, []);

  function handleUpdateVideoDetail(updatedVideo: VideoDetailType): void {
    setVideoDetail(updatedVideo);

    if (scanResult) {
      const updatedVideos = scanResult.videos.map((v) => {
        if (v.relativePath === updatedVideo.relativePath) {
          return {
            ...v,
            metadata: updatedVideo.metadata,
            clipsMetadataPath: updatedVideo.clipsMetadataPath || `${updatedVideo.relativePath}/clips.json`,
            clips: updatedVideo.clips.map((c) => ({
              mediaPath: c.mediaPath,
              metadataPath: c.metadataPath,
            })),
          };
        }
        return v;
      });
      setScanResult({
        ...scanResult,
        videos: updatedVideos,
      });
    }
  }

  function handlePrevVideoPage(): void {
    setVideoPage((page) => Math.max(1, page - 1));
  }

  function handleNextVideoPage(): void {
    if (!scanResult) return;
    const totalPages = Math.max(1, Math.ceil(scanResult.videos.length / VIDEOS_PER_PAGE));
    setVideoPage((page) => Math.min(totalPages, page + 1));
  }

  const isBusy = isLoading || openingVideoPath !== null;

  const totalVideoPages = scanResult
    ? Math.max(1, Math.ceil(scanResult.videos.length / VIDEOS_PER_PAGE))
    : 1;
  const clampedVideoPage = Math.min(videoPage, totalVideoPages);
  const paginatedVideos = scanResult
    ? scanResult.videos.slice(
        (clampedVideoPage - 1) * VIDEOS_PER_PAGE,
        clampedVideoPage * VIDEOS_PER_PAGE,
      )
    : [];

  // ─── Computed values for layout ───────────────────────────────────────────

  const totalClips = useMemo(() => {
    if (!scanResult) return 0;
    return scanResult.videos.reduce((sum, v) => sum + v.clips.length, 0);
  }, [scanResult]);

  // Breadcrumb for video detail view
  const breadcrumbItems = useMemo<BreadcrumbItem[]>(() => {
    if (activeRoute.view !== "VIEW_VIDEO") return [];

    const videoName = videoDetail
      ? (videoDetail.metadata?.title as string | undefined) ||
        videoDetail.relativePath.split("/").pop() ||
        "Video"
      : "Loading…";

    return [
      { label: "Library", onClick: () => navigate({ view: "BROWSE_LIBRARY" }) },
      { label: videoName },
    ];
  }, [activeRoute.view, videoDetail]);

  // ─── Render: Onboarding (fullscreen, no shell) ───────────────────────────

  if (activeRoute.view === "SELECT_LIBRARY" || (!activeProject && !isLoading)) {
    return (
      <main className="rv-app-onboarding">
        <Suspense fallback={<div className="rv-app-loading">Loading…</div>}>
          <Onboarding onComplete={handleProjectCreated} />
        </Suspense>
      </main>
    );
  }

  // ─── Render: Main App Shell ───────────────────────────────────────────────

  return (
    <div className="rv-app-shell">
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

        {/* Main content area */}
        <main className="rv-app-main">
          <Suspense fallback={<div className="rv-app-loading">Loading view…</div>}>

            {activeRoute.view === "BROWSE_LIBRARY" && scanResult && (
              <div className="rv-view-enter">
                <VideoList
                  rootPath={activeRootPath!}
                  videos={paginatedVideos}
                  totalVideos={scanResult.videos.length}
                  onSelectVideo={handleSelectVideo}
                  isLoading={isLoading}
                  openingVideoPath={openingVideoPath}
                  error={error}
                  libraryConfig={libraryConfig}
                  onRescan={handleRescanLibrary}
                />
                <VideoListPagination
                  currentPage={clampedVideoPage}
                  totalPages={totalVideoPages}
                  totalVideos={scanResult.videos.length}
                  onPrevPage={handlePrevVideoPage}
                  onNextPage={handleNextVideoPage}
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
                    setIsLoading(true);
                    try {
                      const result = await scanLibrary(activeRootPath!);
                      setScanResult({
                        ...result,
                        videos: shuffleVideos(result.videos),
                      });
                      setVideoPage(1);
                      navigate({ view: "BROWSE_LIBRARY" });
                    } catch (cause) {
                      setError(cause instanceof ApiError ? cause.message : "Failed to scan library.");
                      navigate({ view: "BROWSE_LIBRARY" });
                    } finally {
                      setIsLoading(false);
                    }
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
                  videos={scanResult.videos}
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
                  onUpdateVideoDetail={handleUpdateVideoDetail}
                  onDeleteVideo={async () => {
                    setIsLoading(true);
                    setSelectedVideo(null);
                    setVideoDetail(null);
                    try {
                      const result = await scanLibrary(activeRootPath!);
                      setScanResult({
                        ...result,
                        videos: shuffleVideos(result.videos),
                      });
                      setVideoPage(1);
                      navigate({ view: "BROWSE_LIBRARY" });
                    } catch (cause) {
                      setError(cause instanceof ApiError ? cause.message : "Failed to scan library.");
                      navigate({ view: "BROWSE_LIBRARY" });
                    } finally {
                      setIsLoading(false);
                    }
                  }}
                  libraryConfig={libraryConfig}
                />
              </div>
            )}

            {activeRoute.view === "BROWSE_MEDIA" && (
              <div className="rv-view-enter" style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
                <MediaBrowser rootPath={activeRootPath!} onGoToSettings={() => navigate({ view: "SETTINGS" })} />
              </div>
            )}

            {activeRoute.view === "SETTINGS" && (
              <div className="rv-view-enter">
                <Settings
                  videoLibraryPath={activeRootPath ?? ""}
                  libraryConfig={libraryConfig}
                  onUpdateLibraryConfig={setLibraryConfig}
                />
              </div>
            )}
          </Suspense>
        </main>
      </div>

      {/* Status Bar (desktop only — hidden on mobile via CSS class) */}
      <StatusBar
        videoCount={scanResult?.videos.length}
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