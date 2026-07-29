import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  Library,
  Sparkles,
  Tag,
  Upload,
  Image,
  Settings,
  Search,
  ArrowRight,
} from "lucide-react";
import { type Route, navigate } from "../lib/router";

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface CommandItem {
  id: string;
  label: string;
  icon: typeof Library;
  shortcut?: string;
  group: string;
  action: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<CommandItem[]>(() => [
    {
      id: "nav-library",
      label: "Go to Library",
      icon: Library,
      shortcut: "⌘1",
      group: "Navigation",
      action: () => { navigate({ view: "BROWSE_LIBRARY" }); onClose(); },
    },
    {
      id: "nav-feed",
      label: "Go to Feed",
      icon: Sparkles,
      shortcut: "⌘2",
      group: "Navigation",
      action: () => { navigate({ view: "CLIP_FEED" }); onClose(); },
    },
    {
      id: "nav-tags",
      label: "Go to Tags",
      icon: Tag,
      shortcut: "⌘3",
      group: "Navigation",
      action: () => { navigate({ view: "BROWSE_TAGS" }); onClose(); },
    },
    {
      id: "nav-import",
      label: "Import Video",
      icon: Upload,
      shortcut: "⌘4",
      group: "Navigation",
      action: () => { navigate({ view: "IMPORT_VIDEO" }); onClose(); },
    },
    {
      id: "nav-media",
      label: "Go to Media",
      icon: Image,
      shortcut: "⌘5",
      group: "Navigation",
      action: () => { navigate({ view: "BROWSE_MEDIA" }); onClose(); },
    },
    {
      id: "nav-settings",
      label: "Go to Settings",
      icon: Settings,
      shortcut: "⌘,",
      group: "Navigation",
      action: () => { navigate({ view: "SETTINGS" }); onClose(); },
    },
  ], [onClose]);

  const filtered = useMemo(() => {
    if (!query.trim()) return items;
    const q = query.toLowerCase();
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [query, items]);

  // Reset on open
  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      // Focus input after portal renders
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [open]);

  // Clamp active index when filtered list changes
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
        setActiveIndex((prev) => (prev + 1) % filtered.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
        return;
      }
      if (e.key === "Enter" && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].action();
        return;
      }
    },
    [filtered, activeIndex, onClose]
  );

  if (!open) return null;

  // Group items for display
  const groups = new Map<string, CommandItem[]>();
  for (const item of filtered) {
    const existing = groups.get(item.group) || [];
    existing.push(item);
    groups.set(item.group, existing);
  }

  let flatIndex = 0;

  return createPortal(
    <>
      {/* Backdrop */}
      <div className="rv-command-backdrop" onClick={onClose} />

      {/* Container */}
      <div className="rv-command-container" onKeyDown={handleKeyDown}>
        {/* Search input */}
        <div className="flex items-center" style={{ padding: "0 var(--space-4)" }}>
          <Search
            style={{
              width: "var(--icon-md)",
              height: "var(--icon-md)",
              color: "var(--text-ghost)",
              flexShrink: 0,
            }}
          />
          <input
            ref={inputRef}
            type="text"
            className="rv-command-input"
            placeholder="Search commands…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </div>

        {/* Results */}
        <div className="rv-command-list">
          {filtered.length === 0 && (
            <div
              style={{
                padding: "var(--space-6) var(--space-4)",
                textAlign: "center",
                color: "var(--text-ghost)",
                fontSize: "var(--text-body)",
              }}
            >
              No results found
            </div>
          )}
          {Array.from(groups.entries()).map(([group, groupItems]) => (
            <div key={group}>
              <div className="rv-command-group-label">{group}</div>
              {groupItems.map((item) => {
                const idx = flatIndex++;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`rv-command-item ${isActive ? "rv-command-item-active" : ""}`}
                    onClick={item.action}
                    onMouseEnter={() => setActiveIndex(idx)}
                    style={{ width: "100%", border: "none", textAlign: "left" }}
                  >
                    <item.icon className="rv-command-item-icon" />
                    <span>{item.label}</span>
                    {item.shortcut && (
                      <span className="rv-command-shortcut">{item.shortcut}</span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </>,
    document.body
  );
}
