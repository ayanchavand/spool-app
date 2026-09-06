import { useState, useRef, useEffect } from "react";
import { Palette, Check, Sparkles } from "lucide-react";
import { useTheme, THEME_PRESETS, type ThemeId } from "../../lib/themeContext";

interface ThemeSelectorProps {
  variant?: "toolbar" | "full" | "dropdown";
  showLabel?: boolean;
}

export function ThemeSelector({ variant = "toolbar", showLabel = true }: ThemeSelectorProps) {
  const { theme, setTheme, themeMeta } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  // Auto-close when parent collapses
  useEffect(() => {
    if (!showLabel && variant === "toolbar") {
      setIsOpen(false);
    }
  }, [showLabel, variant]);

  if (variant === "full") {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {THEME_PRESETS.map((preset) => {
          const isActive = preset.id === theme;
          return (
            <button
              key={preset.id}
              onClick={() => setTheme(preset.id as ThemeId)}
              className={`group relative flex flex-col p-4 rounded-xl text-left border transition-all duration-200 cursor-pointer overflow-hidden ${
                isActive
                  ? "bg-[var(--surface-3)] border-[var(--accent)] shadow-[var(--shadow-glow-sm)] ring-1 ring-[var(--accent)]"
                  : "bg-[var(--surface-2)] border-[var(--border-default)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-3)]"
              }`}
            >
              {/* Top Row */}
              <div className="flex items-center justify-between w-full mb-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-4 h-4 rounded-full shadow-sm flex items-center justify-center transition-transform group-hover:scale-110"
                    style={{ background: preset.accentGradient }}
                  />
                  <span className="font-semibold text-sm text-[var(--text-primary)]">
                    {preset.name}
                  </span>
                </div>
                {isActive && (
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-[var(--accent)] text-[var(--accent-text)]">
                    <Check size={12} strokeWidth={3} />
                  </span>
                )}
              </div>

              {/* Color Swatches */}
              <div className="flex items-center gap-1.5 mb-2.5">
                <div
                  className="h-2 rounded-full flex-1 border border-[var(--border-default)]"
                  style={{ background: preset.bgPreview }}
                />
                <div
                  className="h-2 rounded-full flex-2 border border-[var(--border-default)]"
                  style={{ background: preset.accentGradient }}
                />
                <div
                  className="h-2 rounded-full flex-1 border border-[var(--border-default)]"
                  style={{ background: preset.primaryColor }}
                />
              </div>

              <p className="text-xs text-[var(--text-tertiary)] line-clamp-2 leading-relaxed">
                {preset.description}
              </p>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`rv-btn rv-btn-ghost hover:bg-[var(--surface-3)] h-8 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-hover)] transition-all flex items-center justify-center gap-1.5 ${
          showLabel ? "px-2" : "w-8 p-0"
        }`}
        title="Switch Visual Theme"
        aria-label="Switch Visual Theme"
      >
        <div
          className="w-3 h-3 rounded-full shadow-xs ring-1 ring-[var(--border-strong)] transition-transform group-hover:scale-110 flex-shrink-0"
          style={{ background: themeMeta.accentGradient }}
        />
        {showLabel && (
          <>
            <span className="text-[11px] font-medium text-[var(--text-secondary)] truncate max-w-[80px]">
              {themeMeta.name}
            </span>
            <Palette size={12} className="text-[var(--text-tertiary)] flex-shrink-0" />
          </>
        )}
      </button>

      {isOpen && (
        <div
          className="absolute left-0 bottom-full mb-2 w-56 rounded-xl bg-[var(--surface-4)] border border-[var(--border-strong)] shadow-[var(--shadow-xl)] z-[var(--z-dropdown)] p-1.5 backdrop-blur-[var(--glass-blur-lg)]"
          style={{ animation: "rv-slide-down 150ms var(--ease-out)" }}
        >
          <div className="px-3 py-2 border-b border-[var(--border-subtle)] mb-1 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)] flex items-center gap-1.5">
              <Sparkles size={12} className="text-[var(--accent)]" /> Theme Presets
            </span>
          </div>

          <div className="space-y-0.5 max-h-80 overflow-y-auto pr-0.5">
            {THEME_PRESETS.map((preset) => {
              const isActive = preset.id === theme;
              return (
                <button
                  key={preset.id}
                  onClick={() => {
                    setTheme(preset.id as ThemeId);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold border border-[var(--accent-border)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-3.5 h-3.5 rounded-full border border-[var(--border-strong)] shadow-xs flex-shrink-0"
                      style={{ background: preset.accentGradient }}
                    />
                    <span>{preset.name}</span>
                  </div>
                  {isActive && <Check size={14} className="text-[var(--accent-text)]" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
