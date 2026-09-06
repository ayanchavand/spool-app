import type { ReactNode } from "react";
import type { ProjectInfo } from "@reference-vault/shared";
import { ProjectSelector } from "../../features/projects/ProjectSelector";
import { ThemeSelector } from "../ui/ThemeSelector";
import { SpoolIcon } from "../ui/SpoolIcon";

export interface ToolbarProps {
  /** Whether a background scanning or mutation task is in progress */
  isBusy: boolean;
  /** List of loaded project workspaces */
  projects: ProjectInfo[];
  /** Currently active workspace */
  activeProject: ProjectInfo | null;
  /** Callback fired when a project is selected */
  onSelectProject: (proj: ProjectInfo) => void;
  /** Callback fired when a new project is created */
  onProjectCreated: (proj: ProjectInfo) => void;
  /** Contextual breadcrumb navigation elements */
  breadcrumb?: ReactNode;
  /** Right-aligned contextual actions */
  actions?: ReactNode;
}

/**
 * Top header toolbar displaying brand mark, busy status, active project, and navigation breadcrumbs.
 */
export function Toolbar({
  isBusy,
  projects,
  activeProject,
  onSelectProject,
  onProjectCreated,
  breadcrumb,
  actions,
}: ToolbarProps) {
  return (
    <header className="rv-toolbar relative z-30 backdrop-blur-[var(--glass-blur-md)] border-b border-[var(--border-subtle)] bg-[var(--surface-1)]/90">
      <div className="rv-toolbar-brand">
        <SpoolIcon size={24} glow aria-hidden="true" />
        <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
          <span className="rv-toolbar-brand-name font-bold tracking-tight text-[var(--text-primary)]">
            Spool
          </span>
        </div>
      </div>

      <span
        className={`rv-toolbar-status-dot ${isBusy ? "rv-toolbar-status-dot-busy" : ""}`}
        aria-label={isBusy ? "Loading" : undefined}
        title={isBusy ? "Scanning library…" : undefined}
        style={{ opacity: isBusy ? 1 : 0.3 }}
      />

      {projects.length > 0 && (
        <>
          <div className="rv-toolbar-divider" aria-hidden="true" />
          <ProjectSelector
            projects={projects}
            activeProject={activeProject}
            onSelectProject={onSelectProject}
            onProjectCreated={onProjectCreated}
          />
        </>
      )}

      {breadcrumb && (
        <>
          <div className="rv-toolbar-divider" aria-hidden="true" />
          {breadcrumb}
        </>
      )}

      <div className="rv-toolbar-spacer" />

      <div className="flex items-center gap-2.5">
        <ThemeSelector variant="toolbar" />
        {actions}
      </div>
    </header>
  );
}
