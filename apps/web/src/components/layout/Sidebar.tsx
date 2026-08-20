import { useState } from "react";
import {
  Library,
  Sparkles,
  Tag,
  Upload,
  Settings,
  PieChart,
  LayoutGrid,
  Search,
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
  requiresProject: boolean;
  group: "workspace" | "system";
}

const navItems: NavItem[] = [
  {
    label: "Library",
    view: "BROWSE_LIBRARY",
    icon: Library,
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Clip Feed",
    view: "CLIP_FEED",
    icon: Sparkles,
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Canvas",
    view: "CANVAS",
    icon: LayoutGrid,
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Tags",
    view: "BROWSE_TAGS",
    icon: Tag,
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Import",
    view: "IMPORT_VIDEO",
    icon: Upload,
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Stats",
    view: "STATS",
    icon: PieChart,
    requiresProject: true,
    group: "system",
  },
  {
    label: "Settings",
    view: "SETTINGS",
    icon: Settings,
    requiresProject: false,
    group: "system",
  },
];

function isActive(activeView: Route["view"], itemView: Route["view"]): boolean {
  if (itemView === "BROWSE_LIBRARY") {
    return activeView === "BROWSE_LIBRARY" || activeView === "VIEW_VIDEO";
  }
  return activeView === itemView;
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
      title={!isExpanded ? item.label : undefined}
      aria-current={active ? "page" : undefined}
    >
      {/* Amber active indicator */}
      {active && <span className="rv-sidebar-active-pill" aria-hidden="true" />}

      <item.icon
        className="rv-sidebar-item-icon"
        style={{ color: active ? "var(--accent)" : undefined }}
        aria-hidden="true"
      />
      <span className="rv-sidebar-item-label">{item.label}</span>
    </button>
  );
}

export function Sidebar({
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
  const [isHovered, setIsHovered] = useState(false);
  const isExpanded = isHovered;

  const workspaceItems = navItems.filter((i) => i.group === "workspace");
  const systemItems = navItems.filter((i) => i.group === "system");

  return (
    <aside
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`rv-sidebar ${
        isExpanded ? "rv-sidebar-expanded" : "rv-sidebar-collapsed"
      } hidden sm:flex`}
      style={{ transition: "width var(--duration-slow) var(--ease-smooth)" }}
    >
      {/* Sidebar Header & Brand */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          padding: "12px 10px 8px",
          borderBottom: "1px solid var(--border-subtle)",
          flexShrink: 0,
          gap: "8px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <div
            style={{
              width: "24px",
              height: "24px",
              borderRadius: "var(--radius-sm)",
              background: "var(--gradient-accent)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "10px",
                fontWeight: "800",
                color: "var(--accent-text)",
              }}
            >
              RV
            </span>
          </div>
          {isExpanded && (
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
          )}
          {isBusy && (
            <span
              className="rv-toolbar-status-dot rv-toolbar-status-dot-busy"
              title="Scanning library..."
              style={{ marginLeft: "auto" }}
            />
          )}
        </div>

        {/* Project Selector embedded in Sidebar */}
        {isExpanded && projects.length > 0 && onSelectProject && onProjectCreated && (
          <div style={{ marginTop: "4px", width: "100%" }}>
            <ProjectSelector
              projects={projects}
              activeProject={activeProject}
              onSelectProject={onSelectProject}
              onProjectCreated={onProjectCreated}
            />
          </div>
        )}

        {/* Command Palette Search Trigger Input (Expanded State) */}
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
              marginTop: "4px",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border-subtle)",
              background: "rgba(255, 255, 255, 0.03)",
              color: "var(--text-ghost)",
              fontSize: "11px",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = "var(--border-default)";
              e.currentTarget.style.background = "rgba(255, 255, 255, 0.06)";
              e.currentTarget.style.color = "var(--text-secondary)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "var(--border-subtle)";
              e.currentTarget.style.background = "rgba(255, 255, 255, 0.03)";
              e.currentTarget.style.color = "var(--text-ghost)";
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <Search size={12} />
              <span>Search...</span>
            </div>
            <kbd
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "9px",
                padding: "1px 5px",
                borderRadius: "4px",
                background: "rgba(255, 255, 255, 0.08)",
                border: "1px solid rgba(255, 255, 255, 0.12)",
                color: "var(--text-muted)",
              }}
            >
              ⌘K
            </kbd>
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          overflowY: "auto",
          overflowX: "hidden",
          padding: "12px 8px 8px",
          gap: "1px",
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
            active={isActive(activeRoute.view, item.view)}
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
            Tools
          </div>
        )}

        {systemItems.map((item) => (
          <NavButton
            key={item.label}
            item={item}
            active={isActive(activeRoute.view, item.view)}
            disabled={item.requiresProject && !hasActiveProject}
            isExpanded={isExpanded}
            onClick={() => navigate({ view: item.view } as Route)}
          />
        ))}
      </nav>

      {/* Footer: Theme Selector & Version Tag */}
      <div
        style={{
          padding: "10px 10px",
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
            title="Search command palette (⌘K)"
          >
            <Search size={14} />
          </button>
        )}
        <ThemeSelector variant="toolbar" />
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
