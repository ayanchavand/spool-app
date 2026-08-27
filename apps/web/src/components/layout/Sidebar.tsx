import { useState } from "react";
import {
  Library,
  Sparkles,
  FolderTree,
  Tag,
  Upload,
  Settings,
  PieChart,
  LayoutGrid,
  Search,
  PanelLeftClose,
  PanelLeft,
} from "lucide-react";
import type { ProjectInfo } from "@reference-vault/shared";
import { type Route, useVaultNavigate } from "../../lib/router";
import { ProjectSelector } from "../../features/projects/ProjectSelector";
import { ThemeSelector } from "../ui/ThemeSelector";

export interface SidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  activeRoute: Route;
  hasActiveProject: boolean;
  projects?: ProjectInfo[];
  activeProject?: ProjectInfo | null;
  onSelectProject?: (proj: ProjectInfo) => void;
  onProjectCreated?: (proj: ProjectInfo) => void;
  onOpenCommandPalette?: () => void;
  isBusy?: boolean;
}

interface NavItem {
  label: string;
  view: Route["view"];
  icon: typeof Library;
  shortcut?: string;
  requiresProject: boolean;
  group: "workspace" | "system";
}

const navItems: NavItem[] = [
  {
    label: "Library",
    view: "BROWSE_LIBRARY",
    icon: Library,
    shortcut: "⌘1",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Clip Feed",
    view: "CLIP_FEED",
    icon: Sparkles,
    shortcut: "⌘2",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Organize",
    view: "ORGANIZE_MEDIA",
    icon: FolderTree,
    shortcut: "⌘3",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Canvas",
    view: "CANVAS",
    icon: LayoutGrid,
    shortcut: "⌘4",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Tags",
    view: "BROWSE_TAGS",
    icon: Tag,
    shortcut: "⌘5",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Import",
    view: "IMPORT_VIDEO",
    icon: Upload,
    shortcut: "⌘6",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Stats",
    view: "STATS",
    icon: PieChart,
    shortcut: "⌘7",
    requiresProject: true,
    group: "system",
  },
  {
    label: "Settings",
    view: "SETTINGS",
    icon: Settings,
    shortcut: "⌘,",
    requiresProject: false,
    group: "system",
  },
];

function isActive(activeRoute: Route, itemView: Route["view"]): boolean {
  if (itemView === "BROWSE_LIBRARY") {
    return activeRoute.view === "BROWSE_LIBRARY" || activeRoute.view === "VIEW_VIDEO";
  }
  return activeRoute.view === itemView;
}

function NavButton({
  item,
  active,
  disabled,
  isExpanded,
  onClick,
}: {
  item: NavItem;
  active: boolean;
  disabled: boolean;
  isExpanded: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`rv-sidebar-item ${active ? "rv-sidebar-item-active" : ""}`}
      title={!isExpanded ? `${item.label} (${item.shortcut})` : undefined}
      aria-current={active ? "page" : undefined}
      aria-label={item.label}
    >
      {/* Active Indicator Accent Pill */}
      {active && <span className="rv-sidebar-active-pill" aria-hidden="true" />}

      <item.icon
        className="rv-sidebar-item-icon"
        style={{ color: active ? "var(--accent)" : undefined }}
        aria-hidden="true"
      />
      <span className="rv-sidebar-item-label flex-1">{item.label}</span>
      {isExpanded && item.shortcut && (
        <span
          className="font-mono text-[9px] px-1.5 py-0.5 rounded opacity-40 group-hover:opacity-70 transition-opacity"
          style={{
            background: "rgba(255, 255, 255, 0.06)",
            border: "1px solid var(--border-subtle)",
            color: "var(--text-tertiary)",
          }}
        >
          {item.shortcut}
        </span>
      )}
    </button>
  );
}

export function Sidebar({
  collapsed = false,
  onToggleCollapse,
  activeRoute,
  hasActiveProject,
  projects = [],
  activeProject = null,
  onSelectProject,
  onProjectCreated,
  onOpenCommandPalette,
  isBusy,
}: SidebarProps) {
  const navigate = useVaultNavigate();
  const isExpanded = !collapsed;

  const workspaceItems = navItems.filter((i) => i.group === "workspace");
  const systemItems = navItems.filter((i) => i.group === "system");

  return (
    <aside
      className={`rv-sidebar ${
        isExpanded ? "rv-sidebar-expanded" : "rv-sidebar-collapsed"
      } hidden sm:flex`}
      style={{
        transition: "width var(--duration-slow) var(--ease-smooth)",
        userSelect: "none",
      }}
      aria-label="Sidebar Navigation"
    >
      {/* Sidebar Header & Brand */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          padding: isExpanded ? "12px 12px 8px" : "12px 8px 8px",
          borderBottom: "1px solid var(--border-subtle)",
          flexShrink: 0,
          gap: "8px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: isExpanded ? "space-between" : "center", gap: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
            <div
              style={{
                width: "26px",
                height: "26px",
                borderRadius: "var(--radius-sm)",
                background: "var(--gradient-accent)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                boxShadow: "var(--shadow-glow-sm)",
              }}
            >
              <span
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "11px",
                  fontWeight: "800",
                  color: "var(--accent-text)",
                  letterSpacing: "-0.02em",
                }}
              >
                RV
              </span>
            </div>
            {isExpanded && (
              <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "11px",
                    fontWeight: "var(--weight-bold)",
                    color: "var(--text-primary)",
                    letterSpacing: "0.02em",
                    whiteSpace: "nowrap",
                  }}
                >
                  Reference Vault
                </span>
              </div>
            )}
          </div>

          {/* Toggle Sidebar Button */}
          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="rv-icon-btn rv-icon-btn-sm text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              title={isExpanded ? "Collapse Sidebar (⌘\\)" : "Expand Sidebar (⌘\\)"}
              aria-label={isExpanded ? "Collapse Sidebar" : "Expand Sidebar"}
            >
              {isExpanded ? <PanelLeftClose size={13} /> : <PanelLeft size={13} />}
            </button>
          )}
        </div>

        {/* Project Selector in Expanded Mode */}
        {isExpanded && projects.length > 0 && onSelectProject && onProjectCreated && (
          <div style={{ marginTop: "2px", width: "100%" }}>
            <ProjectSelector
              projects={projects}
              activeProject={activeProject}
              onSelectProject={onSelectProject}
              onProjectCreated={onProjectCreated}
            />
          </div>
        )}

        {/* Command Palette Trigger */}
        {isExpanded && onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              padding: "6px 10px",
              marginTop: "2px",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border-default)",
              background: "var(--surface-2)",
              color: "var(--text-tertiary)",
              fontSize: "11px",
              cursor: "pointer",
              transition: "all var(--duration-fast) var(--ease-smooth)",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = "var(--border-hover)";
              e.currentTarget.style.background = "var(--surface-3)";
              e.currentTarget.style.color = "var(--text-primary)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "var(--border-default)";
              e.currentTarget.style.background = "var(--surface-2)";
              e.currentTarget.style.color = "var(--text-tertiary)";
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <Search size={12} style={{ color: "var(--accent)" }} />
              <span>Search vault…</span>
            </div>
            <kbd
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "9px",
                padding: "1px 5px",
                borderRadius: "var(--radius-xs)",
                background: "var(--surface-4)",
                border: "1px solid var(--border-default)",
                color: "var(--text-ghost)",
              }}
            >
              ⌘K
            </kbd>
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          overflowY: "auto",
          overflowX: "hidden",
          padding: "10px 8px 8px",
          gap: "2px",
        }}
        aria-label="Main navigation"
      >
        {/* Workspace group */}
        {isExpanded && (
          <div
            className="rv-sidebar-section"
            style={{ marginBottom: "4px", paddingLeft: "4px" }}
          >
            Workspace
          </div>
        )}

        {workspaceItems.map((item) => (
          <NavButton
            key={item.label}
            item={item}
            active={isActive(activeRoute, item.view)}
            disabled={item.requiresProject && !hasActiveProject}
            isExpanded={isExpanded}
            onClick={() => navigate({ view: item.view } as Route)}
          />
        ))}

        {/* Divider */}
        <div
          style={{
            height: "1px",
            background: "var(--border-subtle)",
            margin: "8px 4px",
          }}
          role="separator"
        />

        {/* System group */}
        {isExpanded && (
          <div
            className="rv-sidebar-section"
            style={{ marginBottom: "4px", paddingLeft: "4px" }}
          >
            System
          </div>
        )}

        {systemItems.map((item) => (
          <NavButton
            key={item.label}
            item={item}
            active={isActive(activeRoute, item.view)}
            disabled={item.requiresProject && !hasActiveProject}
            isExpanded={isExpanded}
            onClick={() => navigate({ view: item.view } as Route)}
          />
        ))}
      </nav>

      {/* Footer: Theme Selector & Version Tag */}
      <div
        style={{
          padding: "8px 10px",
          borderTop: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: isExpanded ? "space-between" : "center",
          flexDirection: isExpanded ? "row" : "column",
          gap: "8px",
          flexShrink: 0,
        }}
      >
        {!isExpanded && onOpenCommandPalette && (
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm"
            onClick={onOpenCommandPalette}
            title="Command palette (⌘K)"
            aria-label="Command palette"
          >
            <Search size={13} />
          </button>
        )}
        <ThemeSelector variant="toolbar" showLabel={isExpanded} />
        {isExpanded && (
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "9px",
              color: "var(--text-ghost)",
              letterSpacing: "0.08em",
            }}
          >
            v0.1.0
          </span>
        )}
      </div>
    </aside>
  );
}

