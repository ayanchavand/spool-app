import React, { FormEvent, useState } from "react";
import {
  Loader2,
  FolderOpen,
  HardDrive,
  RefreshCw,
  ExternalLink,
  Usb,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Input, useToast } from "../../../components/ui";
import { ApiError, renameProject, regenerateThumbnails } from "../../../lib/api";
import { isTauri, revealInFileManager, pickDirectory } from "../../../lib/desktop";
import { useVaultNavigate } from "../../../lib/router";
import {
  useSystemConfig,
  useUpdateSystemConfig,
  useDriveStatus,
  useScanDrivesMutation,
  queryKeys,
} from "../../../lib/queries";
import type { ProjectInfo } from "@reference-vault/shared";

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
  const navigate = useVaultNavigate();
  const queryClient = useQueryClient();

  const [projectNameInput, setProjectNameInput] = useState(
    () => activeProject?.name || videoLibraryPath.split("/").pop() || ""
  );
  const [isRenamingProject, setIsRenamingProject] = useState(false);
  const [isRegeneratingThumbnails, setIsRegeneratingThumbnails] = useState(false);
  const [isSwitchingLocation, setIsSwitchingLocation] = useState(false);

  const isDesktop = isTauri();
  const { data: systemConfig } = useSystemConfig();
  const updateConfigMutation = useUpdateSystemConfig();
  const { data: driveStatus } = useDriveStatus();
  const scanDrivesMutation = useScanDrivesMutation();

  const handleJumpToDrive = async (targetPath: string) => {
    setIsSwitchingLocation(true);
    try {
      await updateConfigMutation.mutateAsync({ lastLibraryRoot: targetPath });
      localStorage.setItem("reference-vault.active-project-path", targetPath);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projects }),
        queryClient.invalidateQueries({ queryKey: queryKeys.systemConfig }),
        queryClient.invalidateQueries({ queryKey: queryKeys.driveStatus }),
      ]);
      const folderName = targetPath.split(/[\/\\]/).filter(Boolean).pop() || targetPath;
      showToast({
        type: "success",
        title: "Switched to Drive",
        message: `Library location set to "${folderName}".`,
      });
      navigate({ view: "BROWSE_LIBRARY" });
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Failed to Switch Drive",
        message: err?.message || "Failed to switch library location.",
      });
    } finally {
      setIsSwitchingLocation(false);
    }
  };

  const handleScanDrives = async () => {
    try {
      const res = await scanDrivesMutation.mutateAsync();
      showToast({
        type: "success",
        title: "Drive Scan Complete",
        message: `Found ${res.detectedVaults.length} external vault(s).`,
      });
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Scan Failed",
        message: err?.message || "Failed to scan drives.",
      });
    }
  };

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
        title: "Project Renamed",
        message: `Renamed to "${res.project.name}".`,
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
        title: "Thumbnails Refreshed",
        message: `Generated preview covers for ${res.count} video(s).`,
      });
      window.dispatchEvent(new Event("storage"));
      window.dispatchEvent(new CustomEvent("rv-thumbnails-regenerated"));
    } catch (err) {
      showToast({
        type: "error",
        title: "Refresh Failed",
        message: err instanceof ApiError ? err.message : "Failed to regenerate thumbnails.",
      });
    } finally {
      setIsRegeneratingThumbnails(false);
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
        title: "Library Root Updated",
        message: `Set to "${folderName}".`,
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
        title: "Library Switched",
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
    } else if (videoLibraryPath) {
      revealInFileManager(videoLibraryPath);
    }
  };

  const currentLibraryRoot = systemConfig?.lastLibraryRoot || videoLibraryPath || "";
  const otherRecentLibraries = (systemConfig?.recentLibraries || []).filter(
    (p) => p && p !== currentLibraryRoot
  );

  return (
    <div className="border border-[var(--border-default)] bg-[var(--surface-1)] divide-y divide-[var(--border-subtle)]">
      {/* Project Name Form */}
      <form onSubmit={handleRenameProjectSubmit} className="p-4 space-y-2.5">
        <p className="text-xs font-semibold text-[var(--text-primary)]">Project Name</p>
        <div className="flex gap-2">
          <Input
            value={projectNameInput}
            onChange={(e) => setProjectNameInput(e.target.value)}
            placeholder="Enter project name..."
            disabled={isRenamingProject || !videoLibraryPath}
            className="flex-1 font-mono text-xs bg-[var(--surface-2)] border-[var(--border-default)] focus:border-[var(--accent)] rounded-none h-8"
          />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={
              isRenamingProject ||
              !videoLibraryPath ||
              !projectNameInput.trim() ||
              projectNameInput.trim() === (activeProject?.name || "")
            }
            className="rounded-none h-8 px-4 text-xs font-mono shrink-0 cursor-pointer"
          >
            {isRenamingProject ? (
              <>
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                Saving...
              </>
            ) : (
              "Save Name"
            )}
          </Button>
        </div>
      </form>

      {/* Library Folder Path & Actions */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            Storage Location
          </p>
          <div className="flex items-center gap-1.5">
            {isDesktop && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleRevealLibraryRoot}
                  className="rounded-none h-7 px-2 text-xs font-mono cursor-pointer"
                  title="Reveal in Explorer / Finder"
                >
                  <ExternalLink className="h-3.5 w-3.5 mr-1" />
                  Reveal
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isSwitchingLocation}
                  onClick={handleSwitchLibraryFolder}
                  className="rounded-none h-7 px-2.5 text-xs font-mono cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5 mr-1" />
                  Switch Folder...
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="p-2.5 rounded-none bg-[var(--surface-2)] border border-[var(--border-default)] font-mono text-xs text-[var(--text-secondary)] truncate">
          {currentLibraryRoot || "No folder selected"}
        </div>

        {/* Recent Libraries */}
        {isDesktop && otherRecentLibraries.length > 0 && (
          <div className="pt-2 space-y-1.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-tertiary)] block">
              Recent Folders
            </span>
            <div className="space-y-1">
              {otherRecentLibraries.map((recentPath) => {
                const name = recentPath.split(/[\/\\]/).filter(Boolean).pop() || recentPath;
                return (
                  <div
                    key={recentPath}
                    className="flex items-center justify-between gap-2 p-2 bg-[var(--surface-2)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] transition-colors"
                  >
                    <div className="min-w-0 font-mono">
                      <p className="text-xs text-[var(--text-primary)] truncate">{name}</p>
                      <p className="text-[10px] text-[var(--text-tertiary)] truncate">{recentPath}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSwitchingLocation}
                      onClick={() => handleSelectRecent(recentPath)}
                      className="rounded-none h-6 px-2 text-[10px] font-mono cursor-pointer shrink-0"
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

      {/* Video Thumbnails Refresh */}
      <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            Video Cover Images
          </p>
          <p className="text-xs text-[var(--text-tertiary)]">
            Pick fresh random preview frames for all videos in this library.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={isRegeneratingThumbnails || !videoLibraryPath}
          onClick={handleRegenerateAllThumbnails}
          className="rounded-none h-7 px-3 text-xs font-mono shrink-0 cursor-pointer"
        >
          {isRegeneratingThumbnails ? (
            <>
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin text-[var(--accent)]" />
              Refreshing...
            </>
          ) : (
            "Refresh Covers"
          )}
        </Button>
      </div>

      {/* External Storage / Connected Drives */}
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Usb className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              External Storage & Drives
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={scanDrivesMutation.isPending}
            onClick={handleScanDrives}
            className="rounded-none h-6 px-2 text-[11px] font-mono cursor-pointer"
          >
            {scanDrivesMutation.isPending ? (
              <Loader2 className="h-3 w-3 mr-1 animate-spin" />
            ) : (
              <RefreshCw className="h-3 w-3 mr-1" />
            )}
            Scan Drives
          </Button>
        </div>

        {driveStatus?.connectedDrives && driveStatus.connectedDrives.length > 0 ? (
          <div className="space-y-1.5">
            {driveStatus.connectedDrives.map((drive) => (
              <div
                key={drive.driveRoot}
                className="flex items-center justify-between gap-2 p-2 bg-[var(--surface-2)] border border-[var(--border-subtle)]"
              >
                <div className="min-w-0 font-mono">
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    Drive {drive.driveRoot} {drive.driveLabel ? `(${drive.driveLabel})` : ""}
                  </p>
                  <p className="text-[10px] text-[var(--text-tertiary)] truncate">
                    {drive.hasVault && drive.vaultPath
                      ? `Vault found: ${drive.vaultPath}`
                      : "Ready"}
                  </p>
                </div>
                {drive.hasVault && drive.vaultPath && (
                  <Button
                    type="button"
                    variant={currentLibraryRoot === drive.vaultPath ? "ghost" : "primary"}
                    size="sm"
                    disabled={isSwitchingLocation || currentLibraryRoot === drive.vaultPath}
                    onClick={() => handleJumpToDrive(drive.vaultPath!)}
                    className="rounded-none h-6 px-2.5 text-[10px] font-mono font-semibold shrink-0 cursor-pointer"
                  >
                    {currentLibraryRoot === drive.vaultPath ? "Active" : "Jump to Drive"}
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs font-mono text-[var(--text-tertiary)]">
            No external drives detected.
          </p>
        )}
      </div>
    </div>
  );
}
