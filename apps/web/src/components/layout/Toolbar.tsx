import type { ReactNode } from "react";
import type { ProjectInfo } from "@reference-vault/shared";
import { ProjectSelector } from "../../features/projects/ProjectSelector";

export interface ToolbarProps {
  isBusy: boolean;
  projects: ProjectInfo[];
  activeProject: ProjectInfo | null;
  onSelectProject: (proj: ProjectInfo) => void;
  onProjectCreated: (proj: ProjectInfo) => void;
  breadcrumb?: ReactNode;
  actions?: ReactNode;
}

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
    <header className="rv-toolbar">
      {/* Brand */}
      <div className="rv-toolbar-brand">
        <span
          className={`rv-toolbar-brand-dot ${isBusy ? "rv-toolbar-brand-dot-pulse" : ""}`}
        />
        <span className="rv-toolbar-brand-name">Reference Vault</span>
      </div>

      {/* Project selector */}
      {projects.length > 0 && (
        <>
          <div className="rv-toolbar-divider" />
          <ProjectSelector
            projects={projects}
            activeProject={activeProject}
            onSelectProject={onSelectProject}
            onProjectCreated={onProjectCreated}
          />
        </>
      )}

      {/* Breadcrumb */}
      {breadcrumb && (
        <>
          <div className="rv-toolbar-divider" />
          {breadcrumb}
        </>
      )}

      {/* Spacer */}
      <div className="rv-toolbar-spacer" />

      {/* Right-side actions */}
      {actions}
    </header>
  );
}
