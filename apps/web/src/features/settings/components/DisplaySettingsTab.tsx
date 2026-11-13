import React, { useState } from "react";
import { useToast } from "../../../components/ui";
import { ThemeSelector } from "../../../components/ui/ThemeSelector";
import { useTheme, MONO_PROFILES, type MonoProfile } from "../../../lib/themeContext";
import {
  showTitleInListKey,
  showTitleInBoardKey,
  focusBlurEnabledKey,
} from "../constants";

export function DisplaySettingsTab() {
  const { showToast } = useToast();
  const { isOledMode, toggleOledMode, monoMode, setMonoMode, monoProfile, setMonoProfile } = useTheme();

  const [showTitleInList, setShowTitleInList] = useState(
    () => localStorage.getItem(showTitleInListKey) !== "false"
  );
  const [showTitleInBoard, setShowTitleInBoard] = useState(
    () => localStorage.getItem(showTitleInBoardKey) !== "false"
  );
  const [focusBlurEnabled, setFocusBlurEnabled] = useState(
    () => localStorage.getItem(focusBlurEnabledKey) === "true"
  );

  const handleToggleTitleInList = (): void => {
    const next = !showTitleInList;
    setShowTitleInList(next);
    localStorage.setItem(showTitleInListKey, String(next));
    showToast({
      type: "info",
      title: "List View Updated",
      message: next ? "Folder titles enabled in list view." : "Folder titles hidden in list view.",
    });
  };

  const handleToggleTitleInBoard = (): void => {
    const next = !showTitleInBoard;
    setShowTitleInBoard(next);
    localStorage.setItem(showTitleInBoardKey, String(next));
    showToast({
      type: "info",
      title: "Board View Updated",
      message: next ? "Hover titles enabled on cards." : "Hover titles hidden on cards.",
    });
  };

  const handleToggleFocusBlur = (): void => {
    const next = !focusBlurEnabled;
    setFocusBlurEnabled(next);
    localStorage.setItem(focusBlurEnabledKey, String(next));
    window.dispatchEvent(new Event("storage"));
    window.dispatchEvent(new CustomEvent("focus-blur-changed", { detail: next }));
    showToast({
      type: "info",
      title: "Focus Mode Updated",
      message: next ? "Thumbnail blur enabled." : "Thumbnail blur disabled.",
    });
  };

  const handleToggleOled = (): void => {
    const next = !isOledMode;
    toggleOledMode();
    showToast({
      type: "info",
      title: next ? "OLED Mode Enabled" : "OLED Mode Disabled",
      message: next
        ? "Background set to pitch black (#000000)."
        : "Standard theme background restored.",
    });
  };

  const toggles = [
    {
      id: "oled",
      title: "OLED Pitch Black",
      description: "Sets background to pure black (#000000) for OLED screens.",
      enabled: isOledMode,
      onToggle: handleToggleOled,
    },
    {
      id: "list-titles",
      title: "Show Folder Names in List View",
      description: "Display folder name text beneath thumbnails in list layout.",
      enabled: showTitleInList,
      onToggle: handleToggleTitleInList,
    },
    {
      id: "board-titles",
      title: "Show Titles on Board Hover",
      description: "Display overlay titles when hovering reference cards on boards.",
      enabled: showTitleInBoard,
      onToggle: handleToggleTitleInBoard,
    },
    {
      id: "focus-blur",
      title: "Focus Mode (Thumbnail Blur)",
      description: "Blurs thumbnails until hovered for a distraction-free view.",
      enabled: focusBlurEnabled,
      onToggle: handleToggleFocusBlur,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Studio Color Theme */}
      <div className="border border-[var(--border-default)] bg-[var(--surface-1)] p-4 space-y-3">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-[var(--text-primary)]">Color Theme</p>
          <p className="text-xs text-[var(--text-tertiary)]">
            Select a color palette and surface contrast.
          </p>
        </div>
        <ThemeSelector variant="full" />
      </div>

      {/* Monochrome / Grayscale Mode */}
      <div className="border border-[var(--border-default)] bg-[var(--surface-1)] p-4 space-y-3">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-[var(--text-primary)]">Monochrome Mode</p>
          <p className="text-xs text-[var(--text-tertiary)]">
            Desaturates visuals into high-clarity black and white for value studies, silhouette checks, and focus.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => {
              setMonoMode("off");
              showToast({
                type: "info",
                title: "Monochrome Mode: Off",
                message: "Standard full-color experience restored.",
              });
            }}
            className={`flex flex-col p-3 rounded-none border text-left transition-all cursor-pointer ${
              monoMode === "off"
                ? "bg-[var(--surface-3)] border-[var(--accent)] ring-1 ring-[var(--accent)]"
                : "bg-[var(--surface-2)] border-[var(--border-default)] hover:border-[var(--border-hover)]"
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-[var(--text-primary)]">Color (Off)</span>
              {monoMode === "off" && <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />}
            </div>
            <p className="text-[11px] text-[var(--text-tertiary)] leading-relaxed">
              Standard full-color media and interface.
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setMonoMode("media");
              showToast({
                type: "info",
                title: "Monochrome Mode: Media Only",
                message: "Images, videos, and thumbnails set to black & white. UI remains colored.",
              });
            }}
            className={`flex flex-col p-3 rounded-none border text-left transition-all cursor-pointer ${
              monoMode === "media"
                ? "bg-[var(--surface-3)] border-[var(--accent)] ring-1 ring-[var(--accent)]"
                : "bg-[var(--surface-2)] border-[var(--border-default)] hover:border-[var(--border-hover)]"
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-[var(--text-primary)]">Media Only</span>
              {monoMode === "media" && <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />}
            </div>
            <p className="text-[11px] text-[var(--text-tertiary)] leading-relaxed">
              Black & white photos/videos; buttons, tags, and drawing lines stay colored.
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setMonoMode("full");
              showToast({
                type: "info",
                title: "Monochrome Mode: Full Mono",
                message: "Entire interface and all media set to black & white.",
              });
            }}
            className={`flex flex-col p-3 rounded-none border text-left transition-all cursor-pointer ${
              monoMode === "full"
                ? "bg-[var(--surface-3)] border-[var(--accent)] ring-1 ring-[var(--accent)]"
                : "bg-[var(--surface-2)] border-[var(--border-default)] hover:border-[var(--border-hover)]"
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-[var(--text-primary)]">Full Mono</span>
              {monoMode === "full" && <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />}
            </div>
            <p className="text-[11px] text-[var(--text-tertiary)] leading-relaxed">
              Everything in the application is converted to black & white.
            </p>
          </button>
        </div>

        {/* Sensory Tonal & Stimulation Profiles */}
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Sensory Tone & Stimulation Profile
            </p>
            {monoMode === "off" && (
              <span className="text-[10px] text-[var(--text-tertiary)] italic">
                (Activates when Media Only or Full Mono is selected)
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {MONO_PROFILES.map((profile) => {
              const isSelected = monoProfile === profile.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => {
                    setMonoProfile(profile.id);
                    if (monoMode === "off") {
                      setMonoMode("media");
                      showToast({
                        type: "info",
                        title: `${profile.name} (Media Only)`,
                        message: `${profile.sensoryFocus}. Monochrome enabled.`,
                      });
                    } else {
                      showToast({
                        type: "info",
                        title: profile.name,
                        message: profile.sensoryFocus,
                      });
                    }
                  }}
                  className={`flex flex-col p-2.5 rounded-none border text-left transition-all cursor-pointer ${
                    isSelected && monoMode !== "off"
                      ? "bg-[var(--surface-3)] border-[var(--accent)] ring-1 ring-[var(--accent)]"
                      : isSelected
                      ? "bg-[var(--surface-3)] border-[var(--border-strong)]"
                      : "bg-[var(--surface-2)] border-[var(--border-default)] hover:border-[var(--border-hover)]"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {profile.name}
                    </span>
                    {isSelected && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                    )}
                  </div>
                  <span className="text-[10px] text-[var(--accent)] font-medium mb-1">
                    {profile.sensoryFocus}
                  </span>
                  <p className="text-[10px] text-[var(--text-tertiary)] leading-normal">
                    {profile.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Display Options Toggles */}
      <div className="border border-[var(--border-default)] bg-[var(--surface-1)] divide-y divide-[var(--border-subtle)]">
        {toggles.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-4 p-4 hover:bg-[var(--surface-2)] transition-colors"
          >
            <div className="space-y-0.5 min-w-0">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {item.title}
              </span>
              <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
                {item.description}
              </p>
            </div>

            <button
              type="button"
              onClick={item.onToggle}
              aria-pressed={item.enabled}
              aria-label={`Toggle ${item.title}`}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-none border transition-colors duration-150 items-center ${
                item.enabled
                  ? "bg-[var(--accent)] border-[var(--accent)]"
                  : "bg-[var(--surface-3)] border-[var(--border-default)]"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-none transition duration-150 ${
                  item.enabled
                    ? "translate-x-4 bg-[var(--accent-text)]"
                    : "translate-x-0.5 bg-[var(--text-tertiary)]"
                }`}
              />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
