import React, { FormEvent, useState } from "react";
import { Folder, Loader2, Check, RefreshCw } from "lucide-react";
import { Button, Input, useToast } from "../../../components/ui";
import { ApiError, renameProject, regenerateThumbnails } from "../../../lib/api";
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

  const [projectNameInput, setProjectNameInput] = useState(
    () => activeProject?.name || videoLibraryPath.split("/").pop() || ""
  );
  const [isRenamingProject, setIsRenamingProject] = useState(false);
  const [isRegeneratingThumbnails, setIsRegeneratingThumbnails] = useState(false);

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

  return (
    <div className="rv-glass p-6 md:p-8 space-y-6 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
            <Folder className="h-5 w-5 text-amber-400" />
            Project Details & Maintenance
          </h3>
          <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
            Rename active project workspace and regenerate video cover preview images.
          </p>
        </div>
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
                Renaming updates your project and refreshes your workspace headers.
              </p>
            </div>
          </form>
        </div>

        {/* Video Thumbnails Card */}
        <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] flex flex-col justify-between space-y-4">
          <div className="space-y-1">
            <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
              Regenerate Video Cover Thumbnails
            </label>
            <p className="text-xs text-[var(--text-tertiary)]">
              Regenerates video cover preview images across your project using randomized frame timestamps.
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
                  <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                  <span>Regenerating Thumbnails...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4 text-amber-400" />
                  <span>Regenerate All Video Covers</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
