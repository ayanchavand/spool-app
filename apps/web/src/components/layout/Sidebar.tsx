import { useState, type ReactNode } from "react";
import {
  Library,
  Sparkles,
  Tag,
  Upload,
  Image,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { type Route, navigate } from "../../lib/router";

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
}

const navItems: NavItem[] = [
  { label: "Library",  view: "BROWSE_LIBRARY", icon: Library,  requiresProject: true },
  { label: "Feed",     view: "CLIP_FEED",      icon: Sparkles, requiresProject: true },
  { label: "Tags",     view: "BROWSE_TAGS",    icon: Tag,      requiresProject: true },
  { label: "Import",   view: "IMPORT_VIDEO",   icon: Upload,   requiresProject: true },
  { label: "Media",    view: "BROWSE_MEDIA",   icon: Image,    requiresProject: false },
  { label: "Settings", view: "SETTINGS",       icon: Settings, requiresProject: false },
];

function isActive(activeView: Route["view"], itemView: Route["view"]): boolean {
  if (itemView === "BROWSE_LIBRARY") {
    return activeView === "BROWSE_LIBRARY" || activeView === "VIEW_VIDEO";
  }
  return activeView === itemView;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  activeRoute,
  hasActiveProject,
}: SidebarProps) {
  const [isHovered, setIsHovered] = useState(false);
  const isExpanded = !collapsed || isHovered;

  return (
    <aside
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`rv-sidebar ${
        isExpanded ? "rv-sidebar-expanded" : "rv-sidebar-collapsed"
      } hidden sm:flex transition-all duration-300 ease-out`}
    >
      {/* Toggle button */}
      <div
        style={{ padding: "var(--space-2)" }}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          className="rv-icon-btn"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          style={{ width: "100%" }}
        >
          {collapsed && !isHovered ? (
            <PanelLeftOpen style={{ width: "var(--icon-md)", height: "var(--icon-md)" }} />
          ) : (
            <PanelLeftClose style={{ width: "var(--icon-md)", height: "var(--icon-md)" }} />
          )}
        </button>
      </div>

      {/* Navigation items */}
      <nav
        className="flex flex-col gap-0.5"
        style={{ padding: "0 var(--space-2)", flex: 1 }}
      >
        {navItems.map((item) => {
          const disabled = item.requiresProject && !hasActiveProject;
          const active = isActive(activeRoute.view, item.view);

          return (
            <button
              key={item.label}
              type="button"
              disabled={disabled}
              onClick={() => {
                navigate({ view: item.view } as Route);
              }}
              className={`rv-sidebar-item ${
                active ? "rv-sidebar-item-active" : ""
              }`}
              title={!isExpanded ? item.label : undefined}
              aria-current={active ? "page" : undefined}
            >
              <item.icon className="rv-sidebar-item-icon" />
              <span className="rv-sidebar-item-label">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom spacer */}
      <div style={{ flex: 1 }} />
    </aside>
  );
}
