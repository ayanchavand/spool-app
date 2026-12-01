import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Film,
  Library,
  Sparkles,
  Tag,
  Upload,
  Image,
  LayoutGrid,
  Settings,
  PieChart,
  Search,
  Command,
  Clock,
  CornerDownLeft,
  Flame,
  Timer,
  FolderTree,
  DownloadCloud,
  FolderOpen,
  ExternalLink,
  HardDrive,
  Maximize,
  Contrast,
} from "lucide-react";
import { type Route, useVaultNavigate } from "../lib/router";
import { isTauri, pickDirectory, revealInFileManager, toggleFullscreen } from "../lib/desktop";
import { useSystemConfig, useUpdateSystemConfig } from "../lib/queries";
import { useToast } from "./ui/ToastProvider";
import { useTheme, MONO_PROFILES, type MonoProfile } from "../lib/themeContext";
import { modalOverlayVariants, modalContentVariants, motionPhysics } from "../lib/motionTokens";
import { formatShortcut } from "../lib/utils";
import { useContextCommands } from "../lib/contextCommands";

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface CommandItem {
  id: string;
  label: string;
  icon: typeof Film;
  shortcut?: string;
  group: string;
  accentVar: string;
  action: () => void;
}

const RECENT_KEY = "reference-vault.recent-commands";

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const navigate = useVaultNavigate();
  const { showToast } = useToast();
  const { monoMode, setMonoMode, cycleMonoMode, monoProfile, setMonoProfile } = useTheme();
  const isDesktop = isTauri();
  const { data: systemConfig } = useSystemConfig();
  const updateConfigMutation = useUpdateSystemConfig();
  const contextCommands = useContextCommands();

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(RECENT_KEY);
      return saved ? JSON.parse(saved) : ["nav-library", "nav-feed", "nav-practice"];
    } catch {
      return ["nav-library", "nav-feed", "nav-practice"];
    }
  });
  const inputRef = useRef<HTMLInputElement>(null);

  const executeCommand = useCallback((item: CommandItem) => {
    setRecentIds((prev) => {
      const updated = [item.id, ...prev.filter((id) => id !== item.id)].slice(0, 4);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
      } catch {
        // Safe to ignore: recent commands cache failure does not impede command execution
      }
      return updated;
    });
    item.action();
  }, []);

  // Commands contributed by the currently mounted view (e.g. canvas), listed first.
  const contextItems = useMemo<CommandItem[]>(
    () =>
      contextCommands
        .filter((c) => c.enabled !== false)
        .map((c) => ({
          id: `ctx-${c.id}`,
          label: c.label,
          icon: LayoutGrid,
          shortcut: c.shortcut,
          group: c.group,
          accentVar: "var(--accent-emerald)",
          action: () => {
            onClose();
            c.run();
          },
        })),
    [contextCommands, onClose]
  );

  const staticItems = useMemo<CommandItem[]>(() => [
    {
      id: "nav-library",
      label: "Go to Videos",
      icon: Film,
      shortcut: "⌘1",
      group: "Navigation",
      accentVar: "var(--accent)",
      action: () => { navigate({ view: "BROWSE_LIBRARY" }); onClose(); },
    },
    {
      id: "nav-feed",
      label: "Go to Media Wall",
      icon: Sparkles,
      shortcut: "⌘2",
      group: "Navigation",
      accentVar: "var(--accent-cyan)",
      action: () => { navigate({ view: "CLIP_FEED" }); onClose(); },
    },
    {
      id: "nav-canvas",
      label: "Open Moodboard Canvas",
      icon: LayoutGrid,
      shortcut: "⌘3",
      group: "Workspace",
      accentVar: "var(--accent-emerald)",
      action: () => { navigate({ view: "CANVAS" }); onClose(); },
    },
    {
      id: "nav-practice",
      label: "Start Gesture Drawing Practice Studio",
      icon: Flame,
      shortcut: "⌘4",
      group: "Practice & Study",
      accentVar: "#f97316",
      action: () => { navigate({ view: "GESTURE_DRAWING" }); onClose(); },
    },
    {
      id: "action-warmup",
      label: "Quick 10-Minute Warmup Workout",
      icon: Timer,
      group: "Practice & Study",
      accentVar: "#f97316",
      action: () => { navigate({ view: "GESTURE_DRAWING", mode: "warmup-10m" }); onClose(); },
    },
    {
      id: "action-croquis",
      label: "25-Minute Classic Croquis Session",
      icon: Timer,
      group: "Practice & Study",
      accentVar: "#f97316",
      action: () => { navigate({ view: "GESTURE_DRAWING", mode: "standard-croquis-25m" }); onClose(); },
    },
    {
      id: "nav-organize",
      label: "Media File Organizer & Folders",
      icon: FolderTree,
      shortcut: "⌘5",
      group: "Workspace",
      accentVar: "var(--accent)",
      action: () => { navigate({ view: "ORGANIZE_MEDIA" }); onClose(); },
    },
    {
      id: "nav-tags",
      label: "Browse by Tags & Categories",
      icon: Tag,
      shortcut: "⌘6",
      group: "Navigation",
      accentVar: "var(--accent-cyan)",
      action: () => { navigate({ view: "BROWSE_TAGS" }); onClose(); },
    },
    {
      id: "nav-import",
      label: "Import Video Reference or Media",
      icon: Upload,
      shortcut: "⌘7",
      group: "Actions",
      accentVar: "var(--accent)",
      action: () => { navigate({ view: "IMPORT_VIDEO" }); onClose(); },
    },
    {
      id: "action-pinterest-import",
      label: "Import Public Pinterest Board by Link",
      icon: DownloadCloud,
      group: "Actions",
      accentVar: "#E60023",
      action: () => { navigate({ view: "IMPORT_VIDEO" }); onClose(); },
    },
    {
      id: "nav-stats",
      label: "Library & Storage Statistics",
      icon: PieChart,
      shortcut: "⌘8",
      group: "Analytics",
      accentVar: "var(--accent-emerald)",
      action: () => { navigate({ view: "STATS" }); onClose(); },
    },
    {
      id: "nav-settings",
      label: "Preferences & Vault Settings",
      icon: Settings,
      shortcut: "⌘,",
      group: "Preferences",
      accentVar: "var(--accent)",
      action: () => { navigate({ view: "SETTINGS" }); onClose(); },
    },
    {
      id: "action-mono-cycle",
      label: `Toggle Monochrome Mode (Current: ${monoMode === "full" ? "Full Mono" : monoMode === "media" ? "Media Only" : "Off"})`,
      icon: Contrast,
      shortcut: "⌘⇧M",
      group: "Preferences",
      accentVar: "var(--accent)",
      action: () => {
        onClose();
        const next = cycleMonoMode();
        if (next === "media") {
          showToast({
            type: "info",
            title: "Monochrome Mode",
            message: "Media Only (B&W media, colored UI)",
          });
        } else if (next === "full") {
          showToast({
            type: "info",
            title: "Monochrome Mode",
            message: "Full Mono (Entire app B&W)",
          });
        } else {
          showToast({
            type: "info",
            title: "Monochrome Mode",
            message: "Off (Full color restored)",
          });
        }
      },
    },
    {
      id: "action-mono-media",
      label: "Monochrome: Media Only (B&W Media, Colored UI)",
      icon: Contrast,
      group: "Preferences",
      accentVar: "var(--accent-cyan)",
      action: () => {
        onClose();
        setMonoMode("media");
        showToast({
          type: "info",
          title: "Monochrome Mode",
          message: "Media Only enabled",
        });
      },
    },
    {
      id: "action-mono-full",
      label: "Monochrome: Full Mono (Everything B&W)",
      icon: Contrast,
      group: "Preferences",
      accentVar: "#94a3b8",
      action: () => {
        onClose();
        setMonoMode("full");
        showToast({
          type: "info",
          title: "Monochrome Mode",
          message: "Full Mono enabled",
        });
      },
    },
    {
      id: "action-mono-off",
      label: "Monochrome: Turn Off (Full Color)",
      icon: Contrast,
      group: "Preferences",
      accentVar: "var(--accent-emerald)",
      action: () => {
        onClose();
        setMonoMode("off");
        showToast({
          type: "info",
          title: "Monochrome Mode",
          message: "Full color restored",
        });
      },
    },
    ...MONO_PROFILES.map((p) => ({
      id: `action-mono-profile-${p.id}`,
      label: `Monochrome Tone: ${p.name} ${monoProfile === p.id ? "(Active)" : `(${p.shortName})`}`,
      icon: Contrast,
      group: "Preferences",
      accentVar: "var(--accent)",
      action: () => {
        onClose();
        setMonoProfile(p.id);
        if (monoMode === "off") {
          setMonoMode("media");
          showToast({
            type: "info",
            title: `${p.name} (Media Only)`,
            message: `${p.sensoryFocus}. Monochrome enabled.`,
          });
        } else {
          showToast({
            type: "info",
            title: p.name,
            message: p.sensoryFocus,
          });
        }
      },
    })),
    {
      id: "action-fullscreen",
      label: "Toggle Fullscreen Mode",
      icon: Maximize,
      shortcut: "⌘F",
      group: "Workspace",
      accentVar: "var(--accent-cyan)",
      action: () => {
        onClose();
        toggleFullscreen();
      },
    },
    {
      id: "action-simulate-drive",
      label: "Simulate External Drive Connection (Apple Dynamic Island Demo)",
      icon: HardDrive,
      group: "External Drives",
      accentVar: "#10b981",
      action: () => {
        onClose();
        if (typeof (window as any).__refvault_simulate_drive === "function") {
          (window as any).__refvault_simulate_drive();
        } else {
          window.dispatchEvent(new CustomEvent("refvault:simulate-drive"));
        }
      },
    },
    {
      id: "action-simulate-empty-drive",
      label: "Simulate External Drive (No Vault Found)",
      icon: HardDrive,
      group: "External Drives",
      accentVar: "#f59e0b",
      action: () => {
        onClose();
        const eventData = {
          type: "drive_connected",
          drive: "F:/",
          driveLabel: "Kingston USB",
          vault: null,
          projects: [],
        };
        if (typeof (window as any).__refvault_simulate_drive === "function") {
          (window as any).__refvault_simulate_drive(eventData);
        } else {
          window.dispatchEvent(new CustomEvent("refvault:simulate-drive", { detail: eventData }));
        }
      },
    },
    ...(isDesktop
      ? [
          {
            id: "desktop-switch-library",
            label: "Switch Reference Library Folder…",
            icon: FolderOpen,
            group: "Desktop",
            accentVar: "var(--accent)",
            action: async () => {
              onClose();
              const selected = await pickDirectory({
                title: "Select Reference Library Root",
                defaultPath: systemConfig?.lastLibraryRoot,
              });
              if (selected) {
                try {
                  await updateConfigMutation.mutateAsync({ lastLibraryRoot: selected });
                  const folderName = selected.split(/[\/\\]/).filter(Boolean).pop() || selected;
                  showToast({
                    type: "success",
                    title: "📁 Library Root Updated",
                    message: `Reference library is now pointing to "${folderName}".`,
                  });
                } catch (err: any) {
                  showToast({
                    type: "error",
                    title: "Switch Failed",
                    message: err?.message || "Failed to switch library folder.",
                  });
                }
              }
            },
          },
          {
            id: "desktop-reveal-library",
            label: "Open Reference Library in File Manager",
            icon: ExternalLink,
            group: "Desktop",
            accentVar: "var(--accent-cyan)",
            action: () => {
              onClose();
              if (systemConfig?.lastLibraryRoot) {
                revealInFileManager(systemConfig.lastLibraryRoot);
              }
            },
          },
        ]
      : []),
  ], [navigate, onClose, isDesktop, systemConfig?.lastLibraryRoot, updateConfigMutation, showToast, monoMode, setMonoMode, cycleMonoMode, monoProfile, setMonoProfile]);

  const items = useMemo(() => [...contextItems, ...staticItems], [contextItems, staticItems]);

  const filtered = useMemo(() => {
    if (!query.trim()) {
      // Create Recent group if query is empty
      const recents = recentIds
        .map((id) => items.find((it) => it.id === id))
        .filter((it): it is CommandItem => Boolean(it))
        .map((it) => ({ ...it, group: "Recent" }));

      // Non-recent items remain in their original groups
      return [...recents, ...items];
    }

    const q = query.toLowerCase();
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [query, items, recentIds]);

  // Reset on open
  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [open]);

  // Clamp active index
  useEffect(() => {
    setActiveIndex((prev) => Math.min(prev, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  // Keyboard navigation
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + filtered.length) % Math.max(1, filtered.length));
        return;
      }
      if (e.key === "Enter" && filtered[activeIndex]) {
        e.preventDefault();
        executeCommand(filtered[activeIndex]);
        return;
      }
    },
    [filtered, activeIndex, onClose, executeCommand]
  );

  // Group items preserving order
  const groupOrder: string[] = [];
  const groups = new Map<string, CommandItem[]>();
  for (const item of filtered) {
    if (!groups.has(item.group)) {
      groupOrder.push(item.group);
      groups.set(item.group, []);
    }
    groups.get(item.group)!.push(item);
  }

  let flatIndex = 0;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="command-backdrop"
          className="rv-command-backdrop"
          variants={modalOverlayVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          onClick={onClose}
        >
          <motion.div
            className="rv-command-container shadow-2xl"
            variants={modalContentVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            role="dialog"
            aria-modal="true"
            aria-label="Command Palette"
          >
            <div className="flex items-center gap-3 px-5 py-1 border-b border-[var(--border-default)] bg-[var(--surface-2)]">
              <Search className="w-5 h-5 text-[var(--accent)] shrink-0 animate-pulse" />
              <input
                ref={inputRef}
                type="text"
                className="rv-command-input font-medium text-lg"
                placeholder="Type a command or search workspace..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              <kbd className="hidden sm:inline-flex items-center gap-1 font-mono text-xs px-2 py-0.5 rounded-none bg-[var(--surface-4)] border border-[var(--border-default)] text-[var(--text-tertiary)]">
                ESC
              </kbd>
            </div>

            <div className="rv-command-list p-2 max-h-[380px] overflow-y-auto">
              {filtered.length === 0 && (
                <div className="py-12 text-center text-[var(--text-ghost)] text-sm font-mono flex flex-col items-center gap-2">
                  <Search className="w-8 h-8 opacity-40 text-[var(--accent)]" />
                  <span>No matching commands found</span>
                </div>
              )}
              {groupOrder.map((group) => {
                const groupItems = groups.get(group) || [];
                const isRecentGroup = group === "Recent";

                return (
                  <div key={group} className="mb-2">
                    <div className="rv-command-group-label flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-mono text-[var(--text-ghost)] uppercase tracking-wider">
                      {isRecentGroup ? (
                        <Clock size={11} className="text-[var(--accent)]" />
                      ) : (
                        <Command size={11} className="text-[var(--accent)]" />
                      )}
                      <span>{group}</span>
                    </div>
                    {groupItems.map((item) => {
                      const idx = flatIndex++;
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={`${group}-${item.id}-${idx}`}
                          type="button"
                          className="rv-command-item relative group flex items-center gap-3 px-3.5 py-2.5 rounded-none text-left transition-colors"
                          onClick={() => executeCommand(item)}
                          onMouseEnter={() => setActiveIndex(idx)}
                          style={{
                            width: "100%",
                            border: "none",
                            background: "transparent",
                          }}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="commandActiveHighlight"
                              transition={motionPhysics.snappy}
                              className="absolute inset-0 rounded-none pointer-events-none"
                              style={{
                                background: `color-mix(in srgb, ${item.accentVar} 12%, var(--surface-3))`,
                                border: `1px solid color-mix(in srgb, ${item.accentVar} 32%, var(--border-default))`,
                              }}
                            />
                          )}
                          <item.icon
                            className="rv-command-item-icon relative z-10 w-4 h-4 transition-transform group-hover:scale-105"
                            style={{
                              color: isActive ? item.accentVar : "var(--text-secondary)",
                            }}
                          />
                          <span
                            className="relative z-10 font-medium text-sm flex-1"
                            style={{
                              color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
                            }}
                          >
                            {item.label}
                          </span>
                          {item.shortcut && (
                            <span className="relative z-10 rv-command-shortcut font-mono text-xs px-1.5 py-0.5 rounded-none bg-[var(--surface-3)] border border-[var(--border-subtle)] text-[var(--text-tertiary)]">
                              {formatShortcut(item.shortcut)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between px-4 py-2 bg-[var(--surface-1)] border-t border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-ghost)]">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <kbd className="px-1 py-0.5 rounded-none bg-[var(--surface-3)] border border-[var(--border-default)]">↑</kbd>
                  <kbd className="px-1 py-0.5 rounded-none bg-[var(--surface-3)] border border-[var(--border-default)]">↓</kbd>
                  <span>Navigate</span>
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded-none bg-[var(--surface-3)] border border-[var(--border-default)] flex items-center gap-0.5">
                    <CornerDownLeft size={10} />
                  </kbd>
                  <span>Select</span>
                </span>
              </div>
              <span className="text-[var(--accent)] font-medium">Spool</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

