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
import { WorkspaceSelector } from "../../features/projects/WorkspaceSelector";
import { ThemeSelector } from "../ui/ThemeSelector";
import { SpoolIcon } from "../ui/SpoolIcon";
import { motionPhysics } from "../../lib/motionTokens";
import { formatShortcut, getModKey } from "../../lib/utils";
import { toggleFullscreen } from "../../lib/desktop";
import { Headphones, PenTool } from "lucide-react";
import { useAudioOnlyMode } from "../../lib/audioOnlyMode";
import { useStylusMode } from "../../lib/stylusMode";
import { useTheme } from "../../lib/themeContext";

// Hover-to-open delay for the unpinned drawer, so a pen or mouse passing the
// screen edge doesn't pop it open.
const HOVER_OPEN_DELAY_MS = 250;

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

/**
 * One footer button for rarely-changed display settings: theme, monochrome,
 * stylus mode, fullscreen, plus the app version.
 */
function DisplayMenu({
  isExpanded,
  isStylusMode,
  onToggleStylus,
}: {
  isExpanded: boolean;
  isStylusMode: boolean;
  onToggleStylus: () => void;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { themeMeta } = useTheme();
  const { isAudioOnly, toggleAudioOnly } = useAudioOnlyMode();

  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const swatch = (
    <span
      className="h-3.5 w-3.5 shrink-0 rounded-[3px] border border-[var(--border-strong)]"
      style={{ background: themeMeta.accentGradient }}
      aria-hidden="true"
    />
  );

  return (
    <div className="relative" ref={menuRef}>
      {isExpanded ? (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-haspopup="dialog"
          aria-expanded={open}
          title="Display settings"
          className={`flex h-8 items-center gap-2 rounded-[var(--radius-md)] px-2.5 text-[12px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
            open
              ? "bg-[var(--surface-3)] text-[var(--text-primary)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
          }`}
        >
          {swatch}
          <span>Display</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label="Display settings"
          className="rv-sidebar-rail-btn"
        >
          {swatch}
          {!open && (
            <span className="rv-sidebar-tooltip" role="tooltip">
              <span>Display</span>
            </span>
          )}
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label="Display settings"
          className={`absolute z-[var(--z-dropdown)] w-64 rounded-none border border-[var(--border-strong)] bg-[var(--surface-4)] p-1.5 shadow-[var(--shadow-xl)] ${
            isExpanded ? "bottom-full left-0 mb-2" : "left-full bottom-0 ml-4"
          }`}
          style={{ animation: "rv-slide-down 150ms var(--ease-out)" }}
        >
          <div className="px-3 pb-1.5 pt-1 text-[11px] font-medium text-[var(--text-tertiary)]">Theme</div>
          <ThemeSelector variant="inline" />

          <div className="my-1.5 h-px bg-[var(--border-subtle)]" />

          <button
            type="button"
            role="switch"
            aria-checked={isStylusMode}
            onClick={onToggleStylus}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--surface-3)] cursor-pointer"
          >
            <PenTool size={14} className="text-[var(--text-secondary)]" />
            <span className="flex flex-1 flex-col">
              <span>Stylus mode</span>
              <span className="text-[10px] text-[var(--text-tertiary)]">Larger targets and pen gestures</span>
            </span>
            <span
              className={`relative h-4 w-7 shrink-0 rounded-full transition-colors ${
                isStylusMode ? "bg-[var(--accent)]" : "bg-[var(--surface-1)] border border-[var(--border-default)]"
              }`}
              aria-hidden="true"
            >
              <span
                className={`absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-white shadow transition-all ${
                  isStylusMode ? "left-3.5" : "left-0.5"
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={isAudioOnly}
            onClick={toggleAudioOnly}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--surface-3)] cursor-pointer"
          >
            <Headphones size={14} className="text-[var(--text-secondary)]" />
            <span className="flex flex-1 flex-col">
              <span>Audio only</span>
              <span className="text-[10px] text-[var(--text-tertiary)]">Hide all visuals, keep sound</span>
            </span>
            <span
              className={`relative h-4 w-7 shrink-0 rounded-full transition-colors ${
                isAudioOnly ? "bg-[var(--accent)]" : "bg-[var(--surface-1)] border border-[var(--border-default)]"
              }`}
              aria-hidden="true"
            >
              <span
                className={`absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-white shadow transition-all ${
                  isAudioOnly ? "left-3.5" : "left-0.5"
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              toggleFullscreen();
            }}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--surface-3)] cursor-pointer"
          >
            <ExpandIcon size={14} className="text-[var(--text-secondary)]" />
            <span className="flex-1">Fullscreen</span>
            <kbd className="font-mono text-[11px] text-[var(--text-tertiary)]">{getModKey()}F</kbd>
          </button>

          <div className="mt-1.5 border-t border-[var(--border-subtle)] px-3 pt-2 pb-1 font-mono text-[10px] text-[var(--text-tertiary)]">
            Spool v0.1.0
          </div>
        </div>
      )}
    </div>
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
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const asideRef = useRef<HTMLElement>(null);
  const navigate = useVaultNavigate();

  const cancelHoverOpen = useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  useEffect(() => cancelHoverOpen, [cancelHoverOpen]);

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
        if (isPinned) return;
        cancelHoverOpen();
        hoverTimerRef.current = setTimeout(() => setIsHovered(true), HOVER_OPEN_DELAY_MS);
      }}
      // A quick click on a rail icon acts on it directly instead of opening the drawer.
      onPointerDownCapture={() => {
        if (!isPinned && !isHovered) cancelHoverOpen();
      }}
      onMouseLeave={() => {
        cancelHoverOpen();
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

          </div>

          <div className="rv-sidebar-project-container">
            <WorkspaceSelector compact={!isExpanded} />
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
          {/* The collapse/expand toggle sits bottom-left in both states */}
          {isExpanded ? (
            <>
              <FooterCollapseButton onClick={togglePin} />
              <DisplayMenu
                isExpanded
                isStylusMode={isStylusMode}
                onToggleStylus={toggleStylusMode}
              />
            </>
          ) : (
            <>
              <DisplayMenu
                isExpanded={false}
                isStylusMode={isStylusMode}
                onToggleStylus={toggleStylusMode}
              />
              <FooterExpandButton onClick={togglePin} />
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
