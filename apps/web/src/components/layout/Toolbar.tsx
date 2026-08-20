import type { ReactNode } from "react";
import type { ProjectInfo } from "@reference-vault/shared";
import { ProjectSelector } from "../../features/projects/ProjectSelector";
import { ThemeSelector } from "../ui/ThemeSelector";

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
    <header className="rv-toolbar relative z-30 backdrop-blur-[var(--glass-blur-md)] border-b border-[var(--border-subtle)] bg-[var(--surface-1)]/90">
      {/* Brand mark */}
      <div className="rv-toolbar-brand">
        <div className="rv-toolbar-brand-mark" aria-hidden="true">
          <span className="rv-toolbar-brand-mark-inner font-extrabold tracking-tight">RV</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
          <span className="rv-toolbar-brand-name font-bold tracking-tight text-[var(--text-primary)]">
            Reference Vault
          </span>
        </div>
      </div>

      {/* Busy status dot */}
      <span
        className={`rv-toolbar-status-dot ${isBusy ? "rv-toolbar-status-dot-busy" : ""}`}
        aria-label={isBusy ? "Loading" : undefined}
        title={isBusy ? "Scanning library…" : undefined}
        style={{ opacity: isBusy ? 1 : 0.3 }}
      />

      {/* Project selector */}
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

      {/* Breadcrumb */}
      {breadcrumb && (
        <>
          <div className="rv-toolbar-divider" aria-hidden="true" />
          {breadcrumb}
        </>
      )}

      {/* Spacer */}
      <div className="rv-toolbar-spacer" />

      {/* Right-side actions (Theme Picker, search, etc.) */}
      <div className="flex items-center gap-2.5">
        <ThemeSelector variant="toolbar" />
        {actions}
      </div>
    </header>
  );
}
