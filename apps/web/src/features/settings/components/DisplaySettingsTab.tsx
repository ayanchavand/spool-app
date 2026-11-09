import React, { useState } from "react";
import { useToast } from "../../../components/ui";
import { ThemeSelector } from "../../../components/ui/ThemeSelector";
import { useTheme } from "../../../lib/themeContext";
import {
  showTitleInListKey,
  showTitleInBoardKey,
  focusBlurEnabledKey,
} from "../constants";

export function DisplaySettingsTab() {
  const { showToast } = useToast();
  const { isOledMode, toggleOledMode } = useTheme();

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
