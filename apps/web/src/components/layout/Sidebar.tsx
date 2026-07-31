import { useState } from "react";
import {
  Library,
  Sparkles,
  Tag,
  Upload,
  Image,
  Settings,
  PieChart,
  PanelLeftClose,
  PanelLeftOpen,
  FolderOpen,
  SlidersHorizontal,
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
  group: "STUDIO" | "MEDIA & SETTINGS";
  accentVar: string;
  accentBg: string;
}

const navItems: NavItem[] = [
  {
    label: "Library",
    view: "BROWSE_LIBRARY",
    icon: Library,
    requiresProject: true,
    group: "STUDIO",
    accentVar: "var(--accent-amber)",
    accentBg: "var(--accent-amber-muted)",
  },
  {
    label: "Clip Feed",
    view: "CLIP_FEED",
    icon: Sparkles,
    requiresProject: true,
    group: "STUDIO",
    accentVar: "var(--accent-violet)",
    accentBg: "var(--accent-violet-muted)",
  },
  {
    label: "Tags",
    view: "BROWSE_TAGS",
    icon: Tag,
    requiresProject: true,
    group: "STUDIO",
    accentVar: "var(--accent-cyan)",
    accentBg: "var(--accent-cyan-muted)",
  },
  {
    label: "Import",
    view: "IMPORT_VIDEO",
    icon: Upload,
    requiresProject: true,
    group: "STUDIO",
    accentVar: "var(--accent-coral)",
    accentBg: "var(--accent-coral-muted)",
  },
  {
    label: "Stats",
    view: "STATS",
    icon: PieChart,
    requiresProject: true,
    group: "MEDIA & SETTINGS",
    accentVar: "var(--accent-mint)",
    accentBg: "var(--accent-mint-muted)",
  },
  {
    label: "Settings",
    view: "SETTINGS",
    icon: Settings,
    requiresProject: false,
    group: "MEDIA & SETTINGS",
    accentVar: "var(--accent-blue)",
    accentBg: "var(--accent-blue-muted)",
  },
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
  const navigate = useVaultNavigate();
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
      {/* Toggle button header */}
      <div className="p-2.5 flex items-center justify-between border-b border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="rv-icon-btn group w-full flex items-center justify-center p-2 rounded-lg hover:bg-[var(--surface-3)] transition-colors"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed && !isHovered ? (
            <PanelLeftOpen className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-[var(--accent-amber)] transition-colors" />
          ) : (
            <div className="flex items-center justify-between w-full px-1">
              <span className="text-[11px] font-mono text-[var(--text-ghost)] uppercase tracking-wider font-semibold">Navigation</span>
              <PanelLeftClose className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-[var(--accent-amber)] transition-colors" />
            </div>
          )}
        </button>
      </div>

      {/* Navigation items */}
      <nav className="flex flex-col gap-1 px-2.5 pt-3 flex-1 overflow-y-auto no-scrollbar">
        {/* Studio Group Header */}
        {isExpanded && (
          <div className="px-2 pt-1 pb-1.5 text-[10px] font-mono text-[var(--text-ghost)] uppercase tracking-widest flex items-center gap-1.5 opacity-70">
            <FolderOpen size={11} className="text-[var(--accent-amber)]" />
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
              className={`rv-sidebar-item relative group ${
                active ? "rv-sidebar-item-active" : ""
              }`}
              title={!isExpanded ? item.label : undefined}
              aria-current={active ? "page" : undefined}
              style={
                active
                  ? {
                      background: item.accentBg,
                      borderColor: `color-mix(in srgb, ${item.accentVar} 30%, transparent)`,
                    }
                  : undefined
              }
            >
              {/* Active left indicator pill */}
              {active && (
                <span
                  className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full shadow-sm transition-all"
                  style={{
                    backgroundColor: item.accentVar,
                    boxShadow: `0 0 8px ${item.accentVar}`,
                  }}
                />
              )}

              <item.icon
                className="rv-sidebar-item-icon transition-transform duration-200 group-hover:scale-110"
                style={{
                  color: active ? item.accentVar : "var(--text-secondary)",
                }}
              />
              <span
                className="rv-sidebar-item-label font-medium"
                style={{
                  color: active ? "var(--text-primary)" : undefined,
                }}
              >
                {item.label}
              </span>
            </button>
          );
        })}

        {/* Group Separator */}
        <div className="my-2.5 mx-2 border-t border-[var(--border-subtle)]" />

        {/* System & Media Group Header */}
        {isExpanded && (
          <div className="px-2 pt-1 pb-1.5 text-[10px] font-mono text-[var(--text-ghost)] uppercase tracking-widest flex items-center gap-1.5 opacity-70">
            <SlidersHorizontal size={11} className="text-[var(--accent-mint)]" />
            <span>Tools & Media</span>
          </div>
        )}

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
              className={`rv-sidebar-item relative group ${
                active ? "rv-sidebar-item-active" : ""
              }`}
              title={!isExpanded ? item.label : undefined}
              aria-current={active ? "page" : undefined}
              style={
                active
                  ? {
                      background: item.accentBg,
                      borderColor: `color-mix(in srgb, ${item.accentVar} 30%, transparent)`,
                    }
                  : undefined
              }
            >
              {/* Active left indicator pill */}
              {active && (
                <span
                  className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full shadow-sm transition-all"
                  style={{
                    backgroundColor: item.accentVar,
                    boxShadow: `0 0 8px ${item.accentVar}`,
                  }}
                />
              )}

              <item.icon
                className="rv-sidebar-item-icon transition-transform duration-200 group-hover:scale-110"
                style={{
                  color: active ? item.accentVar : "var(--text-secondary)",
                }}
              />
              <span
                className="rv-sidebar-item-label font-medium"
                style={{
                  color: active ? "var(--text-primary)" : undefined,
                }}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Bottom spacer */}
      <div style={{ flex: 1 }} />
    </aside>
  );
}

