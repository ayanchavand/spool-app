import { useState, useRef, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import {
  ClapperboardIcon,
  SparklesIcon,
  LayoutGridIcon,
  FlameIcon,
  FolderTreeIcon,
  TagsIcon,
  UploadIcon,
  ChartPieIcon,
  SettingsIcon,
  SearchIcon,
  ExpandIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
} from "@animateicons/react/lucide";
import { useIconHover } from "@animateicons/react";
import type { ProjectInfo } from "@reference-vault/shared";
import { type Route, useVaultNavigate } from "../../lib/router";
import { ProjectSelector } from "../../features/projects/ProjectSelector";
import { ThemeSelector } from "../ui/ThemeSelector";
import { SpoolIcon } from "../ui/SpoolIcon";
import { motionPhysics } from "../../lib/motionTokens";
import { formatShortcut, getModKey } from "../../lib/utils";
import { toggleFullscreen } from "../../lib/desktop";
import { PenTool } from "lucide-react";
import { useStylusMode } from "../../lib/stylusMode";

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
  icon: React.ComponentType<any>;
  shortcut?: string;
  requiresProject: boolean;
  group: "views" | "studio" | "ingest" | "system";
}

interface NavGroup {
  id: "views" | "studio" | "ingest" | "system";
  label: string;
  items: NavItem[];
}

const navGroups: NavGroup[] = [
  {
    id: "views",
    label: "Views",
    items: [
      {
        label: "Videos",
        view: "BROWSE_LIBRARY",
        icon: ClapperboardIcon,
        shortcut: "⌘1",
        requiresProject: true,
        group: "views",
      },
      {
        label: "Media Wall",
        view: "CLIP_FEED",
        icon: SparklesIcon,
        shortcut: "⌘2",
        requiresProject: true,
        group: "views",
      },
      {
        label: "Canvas",
        view: "CANVAS",
        icon: LayoutGridIcon,
        shortcut: "⌘3",
        requiresProject: true,
        group: "views",
      },
    ],
  },
  {
    id: "studio",
    label: "Studio",
    items: [
      {
        label: "Practice",
        view: "GESTURE_DRAWING",
        icon: FlameIcon,
        shortcut: "⌘4",
        requiresProject: true,
        group: "studio",
      },
      {
        label: "Organize",
        view: "ORGANIZE_MEDIA",
        icon: FolderTreeIcon,
        shortcut: "⌘5",
        requiresProject: true,
        group: "studio",
      },
      {
        label: "Tags",
        view: "BROWSE_TAGS",
        icon: TagsIcon,
        shortcut: "⌘6",
        requiresProject: true,
        group: "studio",
      },
    ],
  },
  {
    id: "ingest",
    label: "Ingest",
    items: [
      {
        label: "Import",
        view: "IMPORT_VIDEO",
        icon: UploadIcon,
        shortcut: "⌘7",
        requiresProject: true,
        group: "ingest",
      },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [
      {
        label: "Stats",
        view: "STATS",
        icon: ChartPieIcon,
        shortcut: "⌘8",
        requiresProject: true,
        group: "system",
      },
      {
        label: "Settings",
        view: "SETTINGS",
        icon: SettingsIcon,
        shortcut: "⌘,",
        requiresProject: false,
        group: "system",
      },
    ],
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
  const { ref: iconRef, triggerProps } = useIconHover({ trigger: "hover" });
  const IconComp = item.icon;

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.98 }}
      transition={motionPhysics.snappy}
      disabled={disabled}
      onClick={onClick}
      {...triggerProps}
      className={`rv-sidebar-item ${active ? "rv-sidebar-item-active" : ""}`}
      aria-current={active ? "page" : undefined}
      aria-label={item.label}
    >
      {/* Active Indicator Accent Pill */}
      {active && (
        <motion.span
          layoutId="sidebarActivePill"
          transition={motionPhysics.snappy}
          className="rv-sidebar-active-pill"
          aria-hidden="true"
        />
      )}

      <div
        className="rv-sidebar-item-icon"
        style={{ color: active ? "var(--accent)" : undefined }}
      >
        <IconComp
          ref={iconRef}
          size={16}
          color="currentColor"
          aria-hidden="true"
        />
      </div>

      {isExpanded ? (
        <span className="rv-sidebar-item-label">{item.label}</span>
      ) : (
        <span className="rv-sidebar-tooltip" role="tooltip">
          <span>{item.label}</span>
          {item.shortcut && (
            <kbd className="rv-sidebar-tooltip-kbd">
              {formatShortcut(item.shortcut)}
            </kbd>
          )}
          {disabled && (
            <span className="text-[9px] text-[var(--accent-warm)] opacity-80">(Requires project)</span>
          )}
        </span>
      )}
    </motion.button>
  );
}

function SearchExpandedButton({ onClick }: { onClick: () => void }) {
  const { ref: iconRef, triggerProps } = useIconHover({ trigger: "hover" });

  return (
    <button
      type="button"
      className="rv-sidebar-search-btn"
      onClick={onClick}
      {...triggerProps}
      title={`Search vault (${getModKey()}K)`}
      aria-label="Search vault"
    >
      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
        <SearchIcon ref={iconRef} size={13} style={{ color: "var(--accent)" }} />
        <span>Search vault…</span>
      </div>
      <kbd className="rv-sidebar-kbd">{getModKey()}K</kbd>
    </button>
  );
}

function SearchRailButton({ onClick }: { onClick: () => void }) {
  const { ref: iconRef, triggerProps } = useIconHover({ trigger: "hover" });

  return (
    <button
      type="button"
      className="rv-sidebar-rail-btn"
      onClick={onClick}
      {...triggerProps}
      aria-label="Search vault"
    >
      <SearchIcon ref={iconRef} size={15} style={{ color: "var(--accent)" }} />
      <span className="rv-sidebar-tooltip" role="tooltip">
        <span>Search vault</span>
        <kbd className="rv-sidebar-tooltip-kbd">{getModKey()}K</kbd>
      </span>
    </button>
  );
}

function HeaderTogglePinButton({ onClick }: { onClick: () => void }) {
  const { ref: iconRef, triggerProps } = useIconHover({ trigger: "hover" });

  return (
    <button
      type="button"
      onClick={onClick}
      {...triggerProps}
      className="rv-sidebar-toggle-btn"
      title={`Collapse sidebar (${getModKey()}B)`}
      aria-label="Collapse sidebar"
    >
      <PanelLeftCloseIcon ref={iconRef} size={15} />
    </button>
  );
}

function FooterCollapseButton({ onClick }: { onClick: () => void }) {
  const { ref: iconRef, triggerProps } = useIconHover({ trigger: "hover" });

  return (
    <button
      type="button"
      className="rv-icon-btn"
      onClick={onClick}
      {...triggerProps}
      title={`Collapse sidebar (${getModKey()}B)`}
      aria-label="Collapse sidebar"
    >
      <PanelLeftCloseIcon ref={iconRef} size={14} />
    </button>
  );
}

function FooterExpandButton({ onClick }: { onClick: () => void }) {
  const { ref: iconRef, triggerProps } = useIconHover({ trigger: "hover" });

  return (
    <button
      type="button"
      className="rv-sidebar-rail-btn"
      onClick={onClick}
      {...triggerProps}
      aria-label="Expand sidebar"
    >
      <PanelLeftOpenIcon ref={iconRef} size={14} />
      <span className="rv-sidebar-tooltip" role="tooltip">
        <span>Expand sidebar</span>
        <kbd className="rv-sidebar-tooltip-kbd">{getModKey()}B</kbd>
      </span>
    </button>
  );
}

function FullscreenExpandedButton() {
  const { ref: iconRef, triggerProps } = useIconHover({ trigger: "hover" });

  return (
    <button
      type="button"
      className="rv-icon-btn"
      onClick={() => toggleFullscreen()}
      {...triggerProps}
      title={`Toggle Fullscreen (${getModKey()}F)`}
      aria-label="Toggle Fullscreen"
    >
      <ExpandIcon ref={iconRef} size={14} />
    </button>
  );
}

function FullscreenRailButton() {
  const { ref: iconRef, triggerProps } = useIconHover({ trigger: "hover" });

  return (
    <button
      type="button"
      className="rv-sidebar-rail-btn"
      onClick={() => toggleFullscreen()}
      {...triggerProps}
      aria-label="Toggle Fullscreen"
    >
      <ExpandIcon ref={iconRef} size={14} />
      <span className="rv-sidebar-tooltip" role="tooltip">
        <span>Fullscreen</span>
        <kbd className="rv-sidebar-tooltip-kbd">{getModKey()}F</kbd>
      </span>
    </button>
  );
}

function StylusExpandedButton({
  isStylusMode,
  onToggle,
}: {
  isStylusMode: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`rv-icon-btn ${isStylusMode ? "rv-icon-btn-active rv-stylus-toggle-btn active" : ""}`}
      onClick={onToggle}
      title={isStylusMode ? "Stylus Mode Active (Enlarged targets & gestures)" : "Enable Stylus Mode"}
      aria-label="Toggle Stylus Mode"
      aria-pressed={isStylusMode}
    >
      <PenTool size={14} />
    </button>
  );
}

function StylusRailButton({
  isStylusMode,
  onToggle,
}: {
  isStylusMode: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`rv-sidebar-rail-btn ${isStylusMode ? "rv-icon-btn-active rv-stylus-toggle-btn active" : ""}`}
      onClick={onToggle}
      aria-label="Toggle Stylus Mode"
      aria-pressed={isStylusMode}
    >
      <PenTool size={14} />
      <span className="rv-sidebar-tooltip" role="tooltip">
        <span>Stylus Mode</span>
        <kbd className="rv-sidebar-tooltip-kbd">{isStylusMode ? "ON" : "OFF"}</kbd>
      </span>
    </button>
  );
}

const SIDEBAR_PINNED_KEY = "reference-vault.sidebar-pinned";

export function Sidebar({
  activeRoute,
  hasActiveProject,
  projects = [],
  activeProject = null,
  onSelectProject,
  onProjectCreated,
  onOpenCommandPalette,
  isBusy: _isBusy,
}: SidebarProps) {
  const { isStylusMode, toggleStylusMode } = useStylusMode();
  const [isPinned, setIsPinned] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_PINNED_KEY);
      return saved !== null ? saved === "true" : true;
    } catch {
      return true;
    }
  });

  const [isHovered, setIsHovered] = useState(false);
  const asideRef = useRef<HTMLElement>(null);
  const navigate = useVaultNavigate();

  const togglePin = useCallback(() => {
    setIsPinned((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_PINNED_KEY, String(next));
      } catch {}
      return next;
    });
  }, []);

  // Keyboard shortcut: Mod+B to toggle sidebar pin/collapse
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && (e.key === "b" || e.key === "B")) {
        const activeEl = document.activeElement;
        const isInput =
          activeEl instanceof HTMLInputElement ||
          activeEl instanceof HTMLTextAreaElement ||
          (activeEl as HTMLElement)?.isContentEditable;
        if (!isInput) {
          e.preventDefault();
          togglePin();
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [togglePin]);

  const isExpanded = isPinned || isHovered;
  const isFloating = !isPinned && isHovered;

  return (
    <aside
      ref={asideRef}
      className={`rv-sidebar-rail hidden sm:flex ${
        isPinned ? "rv-sidebar-rail-pinned" : "rv-sidebar-rail-collapsed"
      }`}
      aria-label="Sidebar Navigation"
      onMouseEnter={() => {
        if (!isPinned) setIsHovered(true);
      }}
      onMouseLeave={() => {
        if (!isPinned) {
          setIsHovered(false);
          if (asideRef.current?.contains(document.activeElement)) {
            (document.activeElement as HTMLElement)?.blur();
          }
        }
      }}
    >
      <div
        className={`rv-sidebar ${
          isExpanded ? "rv-sidebar-expanded" : "rv-sidebar-collapsed"
        } ${isPinned ? "rv-sidebar-pinned" : ""} ${
          isFloating ? "rv-sidebar-floating" : ""
        }`}
        style={{ userSelect: "none" }}
      >
        {/* Header Region */}
        <div className="rv-sidebar-header">
          {/* Top Brand + Pin Toggle Row */}
          <div className="rv-sidebar-brand-row">
            <div className="rv-sidebar-brand">
              <SpoolIcon size={24} glow />
              {isExpanded && (
                <div className="rv-sidebar-brand-text">
                  <span className="rv-sidebar-brand-name">Spool</span>
                  <span className="rv-sidebar-brand-badge">STUDIO</span>
                </div>
              )}
            </div>

            {isExpanded && (
              <HeaderTogglePinButton onClick={togglePin} />
            )}
          </div>

          {/* Project Workspace Selector Row */}
          {projects.length > 0 && onSelectProject && onProjectCreated && (
            <div className="rv-sidebar-project-container">
              <ProjectSelector
                projects={projects}
                activeProject={activeProject}
                onSelectProject={onSelectProject}
                onProjectCreated={onProjectCreated}
                compact={!isExpanded}
              />
            </div>
          )}

          {/* Search Trigger Row */}
          {onOpenCommandPalette && (
            isExpanded ? (
              <SearchExpandedButton onClick={onOpenCommandPalette} />
            ) : (
              <SearchRailButton onClick={onOpenCommandPalette} />
            )
          )}
        </div>

        {/* Navigation Region */}
        <nav
          className="rv-sidebar-nav"
          aria-label="Main navigation"
        >
          {navGroups.map((group, groupIdx) => {
            const isLastGroup = groupIdx === navGroups.length - 1;
            const isSystemGroup = group.id === "system";

            return (
              <div
                key={group.id}
                className={`rv-sidebar-group rv-sidebar-group-${group.id} ${
                  isSystemGroup ? "mt-auto" : ""
                }`}
              >
                {/* Separator before System in expanded mode */}
                {isSystemGroup && (
                  <div className="rv-sidebar-divider" role="separator" />
                )}

                {/* Nav Buttons in group */}
                <div className="rv-sidebar-group-items">
                  {group.items.map((item) => (
                    <NavButton
                      key={item.label}
                      item={item}
                      active={isActive(activeRoute, item.view)}
                      disabled={item.requiresProject && !hasActiveProject}
                      isExpanded={isExpanded}
                      onClick={() => navigate({ view: item.view } as Route)}
                    />
                  ))}
                </div>

                {/* Subtle micro-divider between groups in collapsed rail mode */}
                {!isExpanded && !isLastGroup && group.id !== "ingest" && (
                  <div className="rv-sidebar-rail-divider" role="separator" />
                )}
              </div>
            );
          })}
        </nav>

        {/* Footer Region */}
        <div className="rv-sidebar-footer">
          {isExpanded ? (
            <>
              <div className="flex items-center gap-1.5">
                <FooterCollapseButton onClick={togglePin} />
                <FullscreenExpandedButton />
                <StylusExpandedButton isStylusMode={isStylusMode} onToggle={toggleStylusMode} />
              </div>

              <div className="flex items-center gap-2">
                <ThemeSelector variant="toolbar" showLabel={false} />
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
              </div>
            </>
          ) : (
            <>
              <div className="relative">
                <ThemeSelector variant="toolbar" showLabel={false} />
              </div>
              <StylusRailButton isStylusMode={isStylusMode} onToggle={toggleStylusMode} />
              <FullscreenRailButton />
              <FooterExpandButton onClick={togglePin} />
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
