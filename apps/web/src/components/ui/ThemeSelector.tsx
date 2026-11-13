import { useState, useRef, useEffect } from "react";
import { Palette, Check, Sparkles, SunMoon } from "lucide-react";
import { useTheme, THEME_PRESETS, MONO_PROFILES, type ThemeId, type MonoProfile } from "../../lib/themeContext";

interface ThemeSelectorProps {
  /** "inline" renders just the preset list + monochrome controls, for embedding in another menu. */
  variant?: "toolbar" | "full" | "dropdown" | "inline";
  showLabel?: boolean;
}

export function ThemeSelector({ variant = "toolbar", showLabel = true }: ThemeSelectorProps) {
  const { theme, setTheme, themeMeta, monoMode, setMonoMode, monoProfile, setMonoProfile } = useTheme();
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
              className={`group relative flex flex-col p-4 rounded-none text-left border transition-all duration-200 cursor-pointer overflow-hidden ${
                isActive
                  ? "bg-[var(--surface-3)] border-[var(--accent)] ring-1 ring-[var(--accent)]"
                  : "bg-[var(--surface-2)] border-[var(--border-default)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-3)]"
              }`}
            >
              {/* Top Row */}
              <div className="flex items-center justify-between w-full mb-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-4 h-4 rounded-none border border-[var(--border-default)] shadow-xs flex items-center justify-center transition-transform group-hover:scale-105"
                    style={{ background: preset.accentGradient }}
                  />
                  <span className="font-semibold text-sm text-[var(--text-primary)]">
                    {preset.name}
                  </span>
                </div>
                {isActive && (
                  <span className="flex items-center justify-center w-5 h-5 rounded-none bg-[var(--accent)] text-[var(--accent-text)]">
                    <Check size={12} strokeWidth={3} />
                  </span>
                )}
              </div>

              {/* Color Swatches */}
              <div className="flex items-center gap-1.5 mb-2.5">
                <div
                  className="h-2 rounded-none flex-1 border border-[var(--border-default)]"
                  style={{ background: preset.bgPreview }}
                />
                <div
                  className="h-2 rounded-none flex-2 border border-[var(--border-default)]"
                  style={{ background: preset.accentGradient }}
                />
                <div
                  className="h-2 rounded-none flex-1 border border-[var(--border-default)]"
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

  const panelContent = (
    <>
      <div className="space-y-0.5 max-h-56 overflow-y-auto pr-0.5">
        {THEME_PRESETS.map((preset) => {
          const isActive = preset.id === theme;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setTheme(preset.id as ThemeId);
                if (variant !== "inline") setIsOpen(false);
              }}
              aria-pressed={isActive}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-none text-left text-xs transition-colors cursor-pointer ${
                isActive
                  ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold border border-[var(--accent-border)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)]"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className="w-3.5 h-3.5 rounded-none border border-[var(--border-strong)] shadow-xs flex-shrink-0"
                  style={{ background: preset.accentGradient }}
                />
                <span>{preset.name}</span>
              </div>
              {isActive && <Check size={14} className="text-[var(--accent-text)]" />}
            </button>
          );
        })}
      </div>

      {/* Monochrome Mode Section */}
      <div className="pt-2 mt-2 border-t border-[var(--border-subtle)]">
        <div className="px-3 py-1 flex items-center justify-between mb-1">
          <span className="text-[11px] font-medium text-[var(--text-tertiary)] flex items-center gap-1.5">
            <SunMoon size={12} className="text-[var(--text-tertiary)]" /> Monochrome
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1 px-1">
          {(["off", "media", "full"] as const).map((m) => {
            const isSelected = monoMode === m;
            const label = m === "off" ? "Off" : m === "media" ? "Media" : "Full";
            return (
              <button
                key={m}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setMonoMode(m);
                }}
                className={`py-1 text-center rounded-none text-[11px] font-medium transition-colors cursor-pointer border ${
                  isSelected
                    ? "bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent-border)] font-bold shadow-xs"
                    : "bg-[var(--surface-3)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {monoMode !== "off" && (
          <div className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)]">
            <div className="px-1 text-[10px] font-medium text-[var(--text-tertiary)] mb-1 flex items-center justify-between">
              <span>Tone profile</span>
              <span className="text-[10px] text-[var(--accent)] font-medium">
                {MONO_PROFILES.find((p) => p.id === monoProfile)?.shortName}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1 px-1">
              {MONO_PROFILES.map((p) => {
                const isSelected = monoProfile === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={`${p.name} — ${p.description}`}
                    aria-pressed={isSelected}
                    onClick={() => setMonoProfile(p.id)}
                    className={`py-1 text-center rounded-none text-[10px] font-medium transition-colors cursor-pointer border ${
                      isSelected
                        ? "bg-[var(--accent)] text-[var(--accent-text)] border-[var(--accent-border)] font-bold shadow-xs"
                        : "bg-[var(--surface-3)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)]"
                    }`}
                  >
                    {p.shortName}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </>
  );

  if (variant === "inline") {
    return <div className="flex flex-col">{panelContent}</div>;
  }

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`rv-btn rv-btn-ghost hover:bg-[var(--surface-3)] h-8 rounded-none border border-[var(--border-subtle)] hover:border-[var(--border-hover)] transition-all flex items-center justify-center gap-1.5 ${
          showLabel ? "px-2" : "w-8 p-0"
        }`}
        title="Switch Visual Theme"
        aria-label="Switch Visual Theme"
      >
        <div
          className="w-3 h-3 rounded-none shadow-xs border border-[var(--border-strong)] transition-transform group-hover:scale-105 flex-shrink-0"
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
          className="absolute left-0 bottom-full mb-2 w-56 rounded-none bg-[var(--surface-4)] border border-[var(--border-strong)] shadow-[var(--shadow-xl)] z-[var(--z-dropdown)] p-1.5"
          style={{ animation: "rv-slide-down 150ms var(--ease-out)" }}
        >
          <div className="px-3 py-2 border-b border-[var(--border-subtle)] mb-1 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)] flex items-center gap-1.5">
              <Sparkles size={12} className="text-[var(--accent)]" /> Theme Presets
            </span>
          </div>

          {panelContent}
        </div>
      )}
    </div>
  );
}
