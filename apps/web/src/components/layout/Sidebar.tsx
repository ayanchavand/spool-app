import { useState, useRef } from "react";
import { motion } from "framer-motion";
import {
  Film,
  Sparkles,
  FolderTree,
  Tag,
  Upload,
  Settings,
  PieChart,
  LayoutGrid,
  Search,
  Flame,
  Maximize,
} from "lucide-react";
import type { ProjectInfo } from "@reference-vault/shared";
import { type Route, useVaultNavigate } from "../../lib/router";
import { ProjectSelector } from "../../features/projects/ProjectSelector";
import { ThemeSelector } from "../ui/ThemeSelector";
import { SpoolIcon } from "../ui/SpoolIcon";
import { motionPhysics } from "../../lib/motionTokens";
import { formatShortcut, getModKey } from "../../lib/utils";
import { toggleFullscreen } from "../../lib/desktop";

export interface SidebarProps {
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
  icon: typeof Film;
  shortcut?: string;
  requiresProject: boolean;
  group: "workspace" | "system";
}

const navItems: NavItem[] = [
  {
    label: "Videos",
    view: "BROWSE_LIBRARY",
    icon: Film,
    shortcut: "⌘1",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Media Wall",
    view: "CLIP_FEED",
    icon: Sparkles,
    shortcut: "⌘2",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Canvas",
    view: "CANVAS",
    icon: LayoutGrid,
    shortcut: "⌘3",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Practice",
    view: "GESTURE_DRAWING",
    icon: Flame,
    shortcut: "⌘4",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Organize",
    view: "ORGANIZE_MEDIA",
    icon: FolderTree,
    shortcut: "⌘5",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Tags",
    view: "BROWSE_TAGS",
    icon: Tag,
    shortcut: "⌘6",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Import",
    view: "IMPORT_VIDEO",
    icon: Upload,
    shortcut: "⌘7",
    requiresProject: true,
    group: "workspace",
  },
  {
    label: "Stats",
    view: "STATS",
    icon: PieChart,
    shortcut: "⌘8",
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
    <motion.button
      type="button"
      whileTap={{ scale: 0.98 }}
      transition={motionPhysics.snappy}
      disabled={disabled}
      onClick={onClick}
      className={`rv-sidebar-item ${active ? "rv-sidebar-item-active" : ""}`}
      title={!isExpanded ? `${item.label} (${item.shortcut})` : undefined}
      aria-current={active ? "page" : undefined}
      aria-label={item.label}
    >
      {/* Active Indicator Accent Pill with shared layout animation */}
      {active && (
        <motion.span
          layoutId="sidebarActivePill"
          transition={motionPhysics.snappy}
          className="rv-sidebar-active-pill"
          aria-hidden="true"
        />
      )}

      <item.icon
        className="rv-sidebar-item-icon"
        style={{ color: active ? "var(--accent)" : undefined }}
        aria-hidden="true"
      />
      <span className="rv-sidebar-item-label">{item.label}</span>
      {item.shortcut && (
        <span
          className="rv-sidebar-item-shortcut font-mono text-[9px] px-1.5 py-0.5 rounded opacity-40 group-hover:opacity-70 transition-opacity"
          style={{
            background: "rgba(255, 255, 255, 0.06)",
            border: "1px solid var(--border-subtle)",
            color: "var(--text-tertiary)",
          }}
        >
          {formatShortcut(item.shortcut)}
        </span>
      )}
    </motion.button>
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
  const [isHovered, setIsHovered] = useState(false);
  const asideRef = useRef<HTMLElement>(null);
  const navigate = useVaultNavigate();
  const isExpanded = isHovered;

  const workspaceItems = navItems.filter((i) => i.group === "workspace");
  const systemItems = navItems.filter((i) => i.group === "system");

  return (
    <aside
      ref={asideRef}
      className="rv-sidebar-rail hidden sm:flex"
      aria-label="Sidebar Navigation"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        if (asideRef.current?.contains(document.activeElement)) {
          (document.activeElement as HTMLElement)?.blur();
        }
      }}
    >
      <div
        className={`rv-sidebar ${
          isExpanded ? "rv-sidebar-expanded" : "rv-sidebar-collapsed"
        }`}
        style={{
          userSelect: "none",
        }}
      >
        <div className="rv-sidebar-header">
        <div className="rv-sidebar-brand">
          <SpoolIcon size={26} glow />
          <div className="rv-sidebar-brand-text rv-sidebar-expanded-only">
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
              Spool
            </span>
          </div>
        </div>

        {projects.length > 0 && onSelectProject && onProjectCreated && (
          <div
            className="rv-sidebar-expanded-only"
            style={{ width: "100%" }}
          >
            <ProjectSelector
              projects={projects}
              activeProject={activeProject}
              onSelectProject={onSelectProject}
              onProjectCreated={onProjectCreated}
            />
          </div>
        )}

        {onOpenCommandPalette && (
          <button
            type="button"
            className="rv-sidebar-expanded-only"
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
              {getModKey()}K
            </kbd>
          </button>
        )}
      </div>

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
        <div
          className="rv-sidebar-section"
          style={{ marginBottom: "4px", paddingLeft: "4px" }}
        >
          Workspace
        </div>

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

        <div
          style={{
            height: "1px",
            background: "var(--border-subtle)",
            margin: "8px 4px",
          }}
          role="separator"
        />

        <div
          className="rv-sidebar-section"
          style={{ marginBottom: "4px", paddingLeft: "4px" }}
        >
          System
        </div>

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

      <div className="rv-sidebar-footer">
        {onOpenCommandPalette && (
          <button
            type="button"
            className="rv-icon-btn rv-sidebar-collapsed-only"
            onClick={onOpenCommandPalette}
            title={`Command palette (${getModKey()}K)`}
            aria-label="Command palette"
          >
            <Search size={14} />
          </button>
        )}
        <button
          type="button"
          className="rv-icon-btn"
          onClick={() => toggleFullscreen()}
          title={`Toggle Fullscreen (${getModKey()}F)`}
          aria-label="Toggle Fullscreen"
        >
          <Maximize size={14} />
        </button>
        <ThemeSelector variant="toolbar" showLabel={isExpanded} />
        <span
          className="rv-sidebar-expanded-only"
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: "9px",
            color: "var(--text-ghost)",
            letterSpacing: "0.08em",
          }}
        >
          v0.1.0
        </span>
      </div>
      </div>
    </aside>
  );
}
