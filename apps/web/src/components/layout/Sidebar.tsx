import { useState } from "react";
import {
  Library,
  Sparkles,
  Tag,
  Upload,
  Image,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  FolderOpen,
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
  group: "STUDIO" | "MEDIA & SETTINGS";
}

const navItems: NavItem[] = [
  { label: "Library",  view: "BROWSE_LIBRARY", icon: Library,  requiresProject: true,  group: "STUDIO" },
  { label: "Feed",     view: "CLIP_FEED",      icon: Sparkles, requiresProject: true,  group: "STUDIO" },
  { label: "Tags",     view: "BROWSE_TAGS",    icon: Tag,      requiresProject: true,  group: "STUDIO" },
  { label: "Import",   view: "IMPORT_VIDEO",   icon: Upload,   requiresProject: true,  group: "STUDIO" },
  { label: "Media",    view: "BROWSE_MEDIA",   icon: Image,    requiresProject: false, group: "MEDIA & SETTINGS" },
  { label: "Settings", view: "SETTINGS",       icon: Settings, requiresProject: false, group: "MEDIA & SETTINGS" },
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

  const studioItems = navItems.filter((i) => i.group === "STUDIO");
  const otherItems = navItems.filter((i) => i.group === "MEDIA & SETTINGS");

  return (
    <aside
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`rv-sidebar ${
        isExpanded ? "rv-sidebar-expanded" : "rv-sidebar-collapsed"
      } hidden sm:flex transition-all duration-300 ease-out`}
    >
      {/* Toggle button */}
      <div style={{ padding: "var(--space-2-5)" }}>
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
      <nav className="flex flex-col gap-1 px-2.5 flex-1 overflow-y-auto no-scrollbar">
        {/* Studio Group Header */}
        {isExpanded && (
          <div className="px-2 pt-2 pb-1 text-[var(--text-caption)] font-mono text-[var(--text-ghost)] uppercase tracking-widest flex items-center gap-1.5 opacity-80">
            <FolderOpen size={12} />
            <span>Workspace</span>
          </div>
        )}

        {studioItems.map((item) => {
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
              <item.icon className={`rv-sidebar-item-icon ${active ? "text-[var(--accent-amber)]" : ""}`} />
              <span className="rv-sidebar-item-label">{item.label}</span>
            </button>
          );
        })}

        {/* Separator */}
        <div className="my-2 border-t border-[var(--border-subtle)]" />

        {/* Other Items */}
        {otherItems.map((item) => {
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
              <item.icon className={`rv-sidebar-item-icon ${active ? "text-[var(--accent-amber)]" : ""}`} />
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
