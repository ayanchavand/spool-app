import { useState } from "react";
import {
  Library,
  Sparkles,
  Tag,
  Upload,
  Settings,
  PieChart,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { type Route, useVaultNavigate } from "../../lib/router";

export interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeRoute: Route;
  hasActiveProject: boolean;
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
  collapsed,
  onToggleCollapse,
  activeRoute,
  hasActiveProject,
}: SidebarProps) {
  const navigate = useVaultNavigate();
  const [isHovered, setIsHovered] = useState(false);
  const isExpanded = !collapsed || isHovered;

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
      {/* Collapse toggle */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: isExpanded ? "space-between" : "center",
          padding: "10px 12px",
          borderBottom: "1px solid var(--border-subtle)",
          minHeight: "var(--toolbar-height)",
          flexShrink: 0,
        }}
      >
        {isExpanded && (
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "9px",
              fontWeight: "var(--weight-semibold)",
              textTransform: "uppercase",
              letterSpacing: "0.14em",
              color: "var(--text-ghost)",
            }}
          >
            Reference Vault
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="rv-icon-btn rv-icon-btn-sm"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          style={{ flexShrink: 0 }}
        >
          {collapsed && !isHovered ? (
            <PanelLeftOpen size={14} />
          ) : (
            <PanelLeftClose size={14} />
          )}
        </button>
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

      {/* Bottom brand mark (collapsed state) */}
      <div
        style={{
          padding: "12px 8px",
          borderTop: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: isExpanded ? "flex-start" : "center",
          gap: "8px",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: "22px",
            height: "22px",
            borderRadius: "var(--radius-sm)",
            background: "var(--gradient-accent)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
          aria-hidden="true"
        >
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "9px",
              fontWeight: "800",
              color: "var(--accent-text)",
              letterSpacing: "-0.02em",
            }}
          >
            RV
          </span>
        </div>
        {isExpanded && (
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "9px",
              color: "var(--text-ghost)",
              textTransform: "uppercase",
              letterSpacing: "0.10em",
              opacity: 0.7,
            }}
          >
            v0.1.0
          </span>
        )}
      </div>
    </aside>
  );
}
