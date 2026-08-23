import { useState, useRef, useEffect } from "react";
import type { ProjectInfo } from "@reference-vault/shared";
import { Folder, ChevronDown, Plus, Check, Loader2, Sparkles, X } from "lucide-react";
import { createProject } from "../../lib/api";

interface ProjectSelectorProps {
  projects: ProjectInfo[];
  activeProject: ProjectInfo | null;
  onSelectProject: (project: ProjectInfo) => void;
  onProjectCreated: (project: ProjectInfo) => void;
}

export function ProjectSelector({
  projects,
  activeProject,
  onSelectProject,
  onProjectCreated,
}: ProjectSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjectName.trim()) return;

    setIsCreating(true);
    setError(null);
    try {
      const res = await createProject(newProjectName.trim());
      onProjectCreated(res.project);
      setNewProjectName("");
      setIsModalOpen(false);
      setIsOpen(false);
    } catch (err: any) {
      setError(err?.message || "Failed to create project");
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <div className="relative w-full text-left" ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between w-full gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] shadow-xs transition-all hover:bg-[var(--surface-3)] hover:border-[var(--border-hover)] active:scale-[0.98]"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Folder className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
          <span className="truncate font-medium text-[11px] text-[var(--text-primary)]">
            {activeProject ? activeProject.name : "Select Project"}
          </span>
        </div>
        <ChevronDown className={`h-3 w-3 text-[var(--text-tertiary)] shrink-0 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div
          className="absolute left-0 mt-1.5 w-full min-w-[220px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-3)] p-1.5 shadow-[var(--shadow-xl)] backdrop-blur-[var(--glass-blur-lg)] z-[var(--z-dropdown)]"
          style={{ animation: "rv-slide-down 150ms var(--ease-out)" }}
          role="listbox"
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-[var(--border-subtle)] mb-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-ghost)]">
              Projects ({projects.length})
            </span>
            <span className="font-mono text-[9px] uppercase tracking-widest text-[var(--accent)] font-semibold">
              /library
            </span>
          </div>

          <div className="max-h-56 overflow-y-auto space-y-0.5 pr-0.5">
            {projects.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-[var(--text-ghost)]">
                No projects found
              </div>
            ) : (
              projects.map((proj) => {
                const isActive = activeProject?.path === proj.path;
                return (
                  <button
                    key={proj.path}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onClick={() => {
                      onSelectProject(proj);
                      setIsOpen(false);
                    }}
                    className={`flex items-center justify-between w-full rounded-lg px-2.5 py-1.5 text-xs text-left transition-all ${
                      isActive
                        ? "bg-[var(--accent-muted)] text-[var(--accent-text)] font-semibold border border-[var(--accent-border)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Folder className={`h-3.5 w-3.5 shrink-0 ${isActive ? "text-[var(--accent)]" : "text-[var(--text-tertiary)]"}`} />
                      <span className="truncate">{proj.name}</span>
                    </div>
                    {isActive && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent)] ml-2" />}
                  </button>
                );
              })
            )}
          </div>

          {/* Action Footer */}
          <div className="pt-1.5 border-t border-[var(--border-subtle)] mt-1">
            <button
              type="button"
              onClick={() => {
                setIsModalOpen(true);
                setIsOpen(false);
              }}
              className="flex items-center justify-center gap-1.5 w-full rounded-lg bg-[var(--surface-4)] border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-all hover:bg-[var(--accent-muted)] hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
            >
              <Plus className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>New Project</span>
            </button>
          </div>
        </div>
      )}

      {/* Create Project Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-black/75 backdrop-blur-[var(--glass-blur-md)] p-4 animate-[rv-fade-in_0.2s_ease-out]">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-4)] p-6 shadow-2xl space-y-5 animate-[rv-scale-in_0.2s_var(--ease-spring)]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-muted)] text-[var(--accent)]">
                  <Sparkles className="h-4 w-4" />
                </div>
                <h3 className="text-base font-bold text-[var(--text-primary)]">Create New Project</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rv-icon-btn rv-icon-btn-sm"
                aria-label="Close modal"
              >
                <X size={14} />
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-tertiary)]">
                  Project Name
                </label>
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="e.g. Character Animation, Environment Ref…"
                  autoFocus
                  className="rv-input"
                />
                <p className="text-[11px] text-[var(--text-ghost)] pl-1">
                  Will be created under <code className="text-[var(--accent)] font-mono">/library/{newProjectName ? newProjectName.trim().toLowerCase().replace(/\s+/g, '-') : "name"}</code> with video &amp; media folders auto-initialized.
                </p>
              </div>

              {error && (
                <p className="rv-error-banner text-xs">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rv-btn rv-btn-ghost rv-btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating || !newProjectName.trim()}
                  className="rv-btn rv-btn-primary rv-btn-sm"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Creating…</span>
                    </>
                  ) : (
                    "Create Project"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

