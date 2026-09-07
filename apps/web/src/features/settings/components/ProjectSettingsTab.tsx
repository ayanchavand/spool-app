import React, { FormEvent, useState, useEffect } from "react";
import {
  Folder,
  Loader2,
  Check,
  RefreshCw,
  FolderOpen,
  HardDrive,
  Cpu,
  CheckCircle2,
  AlertTriangle,
  History,
  ExternalLink,
} from "lucide-react";
import { Button, Input, useToast } from "../../../components/ui";
import { ApiError, renameProject, regenerateThumbnails, fetchSystemHealth } from "../../../lib/api";
import { isTauri, revealInFileManager, pickDirectory } from "../../../lib/desktop";
import { useSystemConfig, useUpdateSystemConfig } from "../../../lib/queries";
import type { ProjectInfo, SystemHealthInfo } from "@reference-vault/shared";

interface ProjectSettingsTabProps {
  videoLibraryPath: string;
  activeProject?: ProjectInfo | null;
  onProjectRenamed?: (newProject: ProjectInfo) => void;
}

export function ProjectSettingsTab({
  videoLibraryPath,
  activeProject,
  onProjectRenamed,
}: ProjectSettingsTabProps) {
  const { showToast } = useToast();

  const [projectNameInput, setProjectNameInput] = useState(
    () => activeProject?.name || videoLibraryPath.split("/").pop() || ""
  );
  const [isRenamingProject, setIsRenamingProject] = useState(false);
  const [isRegeneratingThumbnails, setIsRegeneratingThumbnails] = useState(false);
  const [isSwitchingLocation, setIsSwitchingLocation] = useState(false);
  const [systemHealth, setSystemHealth] = useState<SystemHealthInfo | null>(null);

  const isDesktop = isTauri();
  const { data: systemConfig } = useSystemConfig();
  const updateConfigMutation = useUpdateSystemConfig();

  useEffect(() => {
    fetchSystemHealth()
      .then(setSystemHealth)
      .catch((err) => console.warn("Failed to fetch system diagnostics:", err));
  }, []);

  const handleRenameProjectSubmit = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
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
  };

  const handleRegenerateAllThumbnails = async (): Promise<void> => {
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
        message: `Successfully generated new preview covers for ${res.count} video(s).`,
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
  };

  const handleRevealFolder = () => {
    if (videoLibraryPath) {
      revealInFileManager(videoLibraryPath);
    }
  };

  const handleSwitchLibraryFolder = async () => {
    if (!isDesktop) return;
    const selected = await pickDirectory({
      title: "Select Reference Library Root",
      defaultPath: systemConfig?.lastLibraryRoot,
    });
    if (!selected) return;

    setIsSwitchingLocation(true);
    try {
      await updateConfigMutation.mutateAsync({ lastLibraryRoot: selected });
      const folderName = selected.split(/[\/\\]/).filter(Boolean).pop() || selected;
      showToast({
        type: "success",
        title: "📁 Library Root Updated",
        message: `Reference library is now pointing to "${folderName}".`,
      });
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Switch Failed",
        message: err?.message || "Failed to switch library folder.",
      });
    } finally {
      setIsSwitchingLocation(false);
    }
  };

  const handleSelectRecent = async (path: string) => {
    setIsSwitchingLocation(true);
    try {
      await updateConfigMutation.mutateAsync({ lastLibraryRoot: path });
      const folderName = path.split(/[\/\\]/).filter(Boolean).pop() || path;
      showToast({
        type: "success",
        title: "📁 Library Root Switched",
        message: `Switched to "${folderName}".`,
      });
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Switch Failed",
        message: err?.message || "Failed to switch library folder.",
      });
    } finally {
      setIsSwitchingLocation(false);
    }
  };

  const handleRevealLibraryRoot = () => {
    if (systemConfig?.lastLibraryRoot) {
      revealInFileManager(systemConfig.lastLibraryRoot);
    }
  };

  const currentLibraryRoot = systemConfig?.lastLibraryRoot || "";
  const otherRecentLibraries = (systemConfig?.recentLibraries || []).filter(
    (p) => p && p !== currentLibraryRoot
  );

  return (
    <div className="rv-glass p-6 md:p-8 space-y-6 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
            <Folder className="h-5 w-5 text-[var(--accent)]" />
            Project & Library Settings
          </h3>
          <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
            Manage your project name, reference library folder location, and refresh video cover images.
          </p>
        </div>
        {isDesktop && (
          <Button
            type="button"
            variant="secondary"
            onClick={handleRevealFolder}
            className="flex items-center gap-2 text-xs"
          >
            <FolderOpen className="h-4 w-4 text-[var(--accent)]" />
            <span>Open in File Manager</span>
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Project Name Card */}
        <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] flex flex-col justify-between space-y-4">
          <form onSubmit={handleRenameProjectSubmit} className="space-y-4">
            <div className="space-y-2">
              <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
                Project Name
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <Input
                  value={projectNameInput}
                  onChange={(e) => setProjectNameInput(e.target.value)}
                  placeholder="Enter project name..."
                  disabled={isRenamingProject || !videoLibraryPath}
                  className="bg-black/30 border-white/15 focus:border-[var(--accent)] font-medium"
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
                  className="shrink-0 flex items-center justify-center gap-2 shadow-lg shadow-[var(--shadow-glow-sm)] px-5"
                >
                  {isRenamingProject ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-black" />
                      <span>Saving...</span>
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
                Renaming updates your project and refreshes your workspace header.
              </p>
            </div>
          </form>
        </div>

        {/* Video Thumbnails Card */}
        <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] flex flex-col justify-between space-y-4">
          <div className="space-y-1">
            <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
              Refresh Video Cover Images
            </label>
            <p className="text-xs text-[var(--text-tertiary)]">
              Generates fresh cover preview frames for all videos across your library by picking random frames.
            </p>
          </div>
          <div>
            <Button
              type="button"
              variant="secondary"
              disabled={isRegeneratingThumbnails || !videoLibraryPath}
              onClick={handleRegenerateAllThumbnails}
              className="flex items-center gap-2"
            >
              {isRegeneratingThumbnails ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                  <span>Refreshing Covers...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4 text-[var(--accent)]" />
                  <span>Refresh All Video Covers</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Library Storage Location Card */}
      <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-[var(--accent)]" />
            <span className="font-mono text-xs uppercase tracking-wider text-white/80 font-bold">
              {isDesktop ? "Library Folder Location" : "Storage Location"}
            </span>
            {isDesktop ? (
              <span className="font-mono text-[9px] px-2 py-0.5 rounded bg-[var(--accent)]/10 text-[var(--accent)] font-semibold border border-[var(--accent)]/20">
                Native Desktop
              </span>
            ) : (
              <span className="font-mono text-[9px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 font-semibold border border-blue-500/20">
                Connected Server
              </span>
            )}
          </div>

          {isDesktop && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={isSwitchingLocation}
                onClick={handleRevealLibraryRoot}
                className="flex items-center gap-1.5 text-xs py-1.5"
                title="Open library in Windows Explorer / Finder"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Show in Explorer</span>
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={isSwitchingLocation}
                onClick={handleSwitchLibraryFolder}
                className="flex items-center gap-1.5 text-xs py-1.5 shadow-lg shadow-[var(--shadow-glow-sm)]"
              >
                {isSwitchingLocation ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FolderOpen className="h-3.5 w-3.5" />
                )}
                <span>Switch Library Folder…</span>
              </Button>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-black/30 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <span className="text-[10px] font-mono text-white/40 uppercase block">Active Library Folder Path</span>
              <p
                className="text-xs font-mono font-semibold text-white truncate"
                title={currentLibraryRoot || (isDesktop ? "Default Pictures Folder" : "/library")}
              >
                {isDesktop ? (currentLibraryRoot || "Default Pictures/ReferenceVault") : "/library"}
              </p>
            </div>
            {!isDesktop && (
              <span className="text-[11px] text-white/50 shrink-0">
                Connected via local server configuration
              </span>
            )}
          </div>

          {isDesktop && otherRecentLibraries.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-1.5 text-white/60 text-xs font-medium">
                <History className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Recent Library Folders:</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {otherRecentLibraries.map((recentPath) => {
                  const name = recentPath.split(/[\/\\]/).filter(Boolean).pop() || recentPath;
                  return (
                    <div
                      key={recentPath}
                      className="p-2.5 rounded-xl bg-black/20 border border-white/5 flex items-center justify-between gap-2 hover:border-white/15 transition-all"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Folder className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{name}</p>
                          <p className="text-[10px] font-mono text-white/30 truncate" title={recentPath}>
                            {recentPath}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={isSwitchingLocation}
                        onClick={() => handleSelectRecent(recentPath)}
                        className="text-[10px] px-2.5 py-1 h-7 shrink-0"
                      >
                        Switch
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* System Diagnostics Card */}
      {systemHealth && (
        <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[var(--accent)]" />
              <span className="font-mono text-xs uppercase tracking-wider text-white/80 font-bold">
                System & Media Engine Status
              </span>
            </div>
            <span className="text-[11px] font-mono text-white/50">
              v{systemHealth.version} ({systemHealth.platform}/{systemHealth.arch})
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
            <div className="p-3 rounded-xl bg-black/20 border border-white/5 space-y-1">
              <span className="text-white/40 block font-mono text-[10px] uppercase">Video Engine (FFmpeg)</span>
              <div className="flex items-center gap-1.5 font-medium text-white">
                {systemHealth.binaries.ffmpegAvailable ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span className="text-emerald-400">Ready</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                    <span className="text-[var(--accent)]">Not Found</span>
                  </>
                )}
              </div>
              <p className="text-[10px] font-mono text-white/30 truncate" title={systemHealth.binaries.ffmpegPath}>
                {systemHealth.binaries.ffmpegPath}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-black/20 border border-white/5 space-y-1">
              <span className="text-white/40 block font-mono text-[10px] uppercase">Media Inspector (FFprobe)</span>
              <div className="flex items-center gap-1.5 font-medium text-white">
                {systemHealth.binaries.ffprobeAvailable ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span className="text-emerald-400">Ready</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                    <span className="text-[var(--accent)]">Not Found</span>
                  </>
                )}
              </div>
              <p className="text-[10px] font-mono text-white/30 truncate" title={systemHealth.binaries.ffprobePath}>
                {systemHealth.binaries.ffprobePath}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-black/20 border border-white/5 space-y-1">
              <span className="text-white/40 block font-mono text-[10px] uppercase">Library Folder Path</span>
              <div className="flex items-center gap-1.5 font-medium text-white">
                <HardDrive className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                <span className="truncate" title={videoLibraryPath}>{videoLibraryPath || "Default"}</span>
              </div>
              <p className="text-[10px] font-mono text-white/30 truncate" title={systemHealth.configDir}>
                Config: {systemHealth.configDir}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
