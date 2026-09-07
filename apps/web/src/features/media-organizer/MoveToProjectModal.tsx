import { useState, useEffect, useMemo } from "react";
import { Dialog } from "../../components/ui/Dialog";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import {
  Folder,
  Search,
  Check,
  Briefcase,
  Layers,
  ArrowRightLeft,
} from "lucide-react";
import { getProjects, type ProjectInfo } from "../../lib/api";

interface MoveToProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentRootPath: string;
  selectedCount: number;
  onConfirmMove: (targetProjectPath: string, targetFolder?: string) => Promise<void>;
}

export function MoveToProjectModal({
  isOpen,
  onClose,
  currentRootPath,
  selectedCount,
  onConfirmMove,
}: MoveToProjectModalProps) {
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProjectPath, setSelectedProjectPath] = useState<string>("");
  const [targetSubfolder, setTargetSubfolder] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    setIsLoading(true);
    setError(null);
    setSelectedProjectPath("");
    setTargetSubfolder("");
    setSearchQuery("");

    getProjects()
      .then((res) => {
        if (!isMounted) return;
        // Filter out the current active project
        const normalizedCurrent = currentRootPath.replace(/\\/g, "/").toLowerCase().trim();
        const otherProjects = (res.projects || []).filter((p) => {
          const normalizedP = p.path.replace(/\\/g, "/").toLowerCase().trim();
          return normalizedP !== normalizedCurrent;
        });
        setProjects(otherProjects);
        if (otherProjects.length > 0) {
          setSelectedProjectPath(otherProjects[0]!.path);
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(err instanceof Error ? err.message : "Failed to load projects list.");
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, currentRootPath]);

  const filteredProjects = useMemo(() => {
    if (!searchQuery.trim()) return projects;
    const q = searchQuery.toLowerCase();
    return projects.filter(
      (p) => p.name.toLowerCase().includes(q) || p.path.toLowerCase().includes(q)
    );
  }, [projects, searchQuery]);

  const selectedProject = useMemo(() => {
    return projects.find((p) => p.path === selectedProjectPath);
  }, [projects, selectedProjectPath]);

  const handleMove = async () => {
    if (!selectedProjectPath) return;

    setIsSubmitting(true);
    try {
      await onConfirmMove(selectedProjectPath, targetSubfolder.trim() || undefined);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      title={`Move ${selectedCount} Item${selectedCount === 1 ? "" : "s"} to Project`}
      maxWidth="560px"
    >
      <div className="flex flex-col space-y-4 py-2">
        <p className="text-xs text-[var(--text-secondary)]">
          Select a destination project to transfer the selected media files along with their tags, ratings, and notes.
        </p>

        {/* Search filter */}
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search projects by name…"
            className="pl-9 text-xs"
          />
        </div>

        {/* Project List */}
        <div className="border border-[var(--border-subtle)] bg-[var(--surface-2)] rounded-xl max-h-64 overflow-y-auto p-1.5 space-y-1.5">
          {isLoading ? (
            <div className="p-8 text-center text-xs text-[var(--text-tertiary)] font-mono animate-pulse">
              Loading projects…
            </div>
          ) : error ? (
            <div className="p-6 text-center text-xs text-red-400 font-mono">
              {error}
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Briefcase size={28} className="mx-auto text-[var(--text-tertiary)] opacity-40" />
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                {projects.length === 0 ? "No other projects available" : "No matching projects found"}
              </p>
              <p className="text-[11px] text-[var(--text-tertiary)] max-w-xs mx-auto">
                {projects.length === 0
                  ? "Create a new project from the top navigation bar to transfer media between them."
                  : "Try a different search query."}
              </p>
            </div>
          ) : (
            filteredProjects.map((p) => {
              const isSelected = selectedProjectPath === p.path;
              return (
                <button
                  key={p.path}
                  type="button"
                  onClick={() => setSelectedProjectPath(p.path)}
                  className={`w-full flex items-center justify-between p-3 rounded-xl text-left text-xs transition-all border ${
                    isSelected
                      ? "bg-[var(--accent)]/10 border-[var(--accent)] text-[var(--text-primary)] shadow-sm ring-1 ring-[var(--accent)]/30"
                      : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] hover:border-[var(--border-subtle)]"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected
                          ? "bg-[var(--accent)] text-[var(--accent-text)] shadow-sm"
                          : "bg-[var(--surface-3)] text-[var(--accent)] border border-white/5"
                      }`}
                    >
                      <Briefcase size={16} />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="font-semibold text-[13px] text-[var(--text-primary)] truncate">
                        {p.name}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-tertiary)] truncate max-w-sm" title={p.path}>
                        {p.path}
                      </span>
                    </div>
                  </div>
                  {isSelected && (
                    <div className="w-5 h-5 rounded-full bg-[var(--accent)] text-[var(--accent-text)] flex items-center justify-center shrink-0 ml-2 shadow-sm">
                      <Check size={12} strokeWidth={3} />
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Optional Target Subfolder */}
        <div className="space-y-1.5 pt-1">
          <label className="text-[11px] font-mono font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
            <Folder size={12} className="text-[var(--accent)]" />
            <span>Target Folder in Project (Optional)</span>
          </label>
          <Input
            value={targetSubfolder}
            onChange={(e) => setTargetSubfolder(e.target.value)}
            placeholder="e.g. concepts/weapons (defaults to root images/videos/gifs)"
            className="text-xs"
          />
          <p className="text-[10px] text-[var(--text-tertiary)] font-mono">
            Leave blank to place in the project's standard category folders.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>

          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleMove}
            disabled={!selectedProjectPath || isSubmitting || projects.length === 0}
            className="flex items-center gap-1.5"
          >
            <ArrowRightLeft size={13} />
            <span>
              {isSubmitting
                ? "Moving Media…"
                : selectedProject
                ? `Move to "${selectedProject.name}"`
                : "Move to Project"}
            </span>
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
