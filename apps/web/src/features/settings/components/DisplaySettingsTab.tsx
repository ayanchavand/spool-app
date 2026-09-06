import React, { useState } from "react";
import {
  Eye,
  Palette,
  LayoutList,
  Kanban,
  EyeOff,
  Zap,
} from "lucide-react";
import { Badge, useToast } from "../../../components/ui";
import { ThemeSelector } from "../../../components/ui/ThemeSelector";
import {
  showTitleInListKey,
  showTitleInBoardKey,
  focusBlurEnabledKey,
} from "../constants";

export function DisplaySettingsTab() {
  const { showToast } = useToast();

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
      title: "List View Preference Updated",
      message: next ? "Folder titles enabled in List view." : "Folder titles hidden in List view.",
    });
  };

  const handleToggleTitleInBoard = (): void => {
    const next = !showTitleInBoard;
    setShowTitleInBoard(next);
    localStorage.setItem(showTitleInBoardKey, String(next));
    showToast({
      type: "info",
      title: "Board View Preference Updated",
      message: next ? "Hover overlay titles enabled in Board view." : "Overlay titles hidden in Board view.",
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
      message: next ? "Media thumbnail blur activated." : "Media thumbnail blur disabled.",
    });
  };

  return (
    <div className="rv-glass p-6 md:p-8 space-y-6 rounded-3xl border border-[var(--border-default)] shadow-2xl backdrop-blur-2xl">
      <div className="border-b border-[var(--border-subtle)] pb-5">
        <h3 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2.5">
          <Eye className="h-5 w-5 text-[var(--accent)]" />
          Display & Visual Preferences
        </h3>
        <p className="mt-1 text-xs text-[var(--text-tertiary)] max-w-xl">
          Customize visual density, theme color presets, thumbnail blur modes, and title overlays across library views.
        </p>
      </div>

      {/* Visual Theme Presets Section */}
      <div className="space-y-3 pb-6 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-[var(--accent)]" />
          <h4 className="text-sm font-bold text-[var(--text-primary)]">Visual Theme & Color Preset</h4>
        </div>
        <p className="text-xs text-[var(--text-tertiary)]">
          Choose your studio aesthetic theme. Presets dynamically adjust primary accents, surface contrast, glass layers, and tag colors.
        </p>
        <ThemeSelector variant="full" />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Setting Switches Controls */}
        <div className="lg:col-span-3 space-y-4">
          {/* Setting 1: List View Titles */}
          <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] transition">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <LayoutList className="h-4 w-4 text-[var(--accent)]" />
                <p className="text-xs font-bold text-[var(--text-primary)]">Show Title in List View</p>
              </div>
              <p className="text-xs text-[var(--text-tertiary)]">
                Display video folder title directly underneath thumbnail in the compact list view.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleTitleInList}
              aria-pressed={showTitleInList}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                showTitleInList ? "bg-[var(--accent)]" : "bg-[var(--surface-4)]"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--accent-text)] shadow-lg ring-0 transition duration-200 ease-in-out ${
                  showTitleInList ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Setting 2: Board View Titles */}
          <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] transition">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <Kanban className="h-4 w-4 text-[var(--accent)]" />
                <p className="text-xs font-bold text-[var(--text-primary)]">Show Title in Board View</p>
              </div>
              <p className="text-xs text-[var(--text-tertiary)]">
                Display video folder title in hover overlay cards on Kanban & Board grids.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleTitleInBoard}
              aria-pressed={showTitleInBoard}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                showTitleInBoard ? "bg-[var(--accent)]" : "bg-[var(--surface-4)]"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--accent-text)] shadow-lg ring-0 transition duration-200 ease-in-out ${
                  showTitleInBoard ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Setting 3: Focus Mode (Blur) */}
          <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-2)] hover:bg-[var(--surface-3)] transition">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <EyeOff className="h-4 w-4 text-[var(--accent)]" />
                <p className="text-xs font-bold text-[var(--text-primary)]">Focus Mode (Blur Media Thumbnails)</p>
              </div>
              <p className="text-xs text-[var(--text-tertiary)]">
                Blurs all video & clip thumbnails across the application until hovered to minimize visual distraction during tagging.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleFocusBlur}
              aria-pressed={focusBlurEnabled}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                focusBlurEnabled ? "bg-[var(--accent)]" : "bg-[var(--surface-4)]"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--accent-text)] shadow-lg ring-0 transition duration-200 ease-in-out ${
                  focusBlurEnabled ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </div>

        {/* Live Interactive Preview Card Mockup */}
        <div className="lg:col-span-2 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-1)] p-4 space-y-3 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)] font-bold flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5" />
              Live Preview Mockup
            </span>
            <Badge variant="default" className="text-[9px] font-mono">
              Real-time
            </Badge>
          </div>

          {/* Simulated Card Component */}
          <div className="group relative overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--surface-2)] p-3 space-y-2">
            {/* Media Container with Focus Mode Effect */}
            <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-[var(--surface-3)] flex items-center justify-center">
              <div
                className={`absolute inset-0 bg-cover bg-center transition-all duration-300 ${
                  focusBlurEnabled
                    ? "blur-md scale-105 opacity-60 group-hover:blur-none group-hover:scale-100 group-hover:opacity-100"
                    : ""
                }`}
                style={{
                  background: "var(--gradient-accent)",
                }}
              />
              {focusBlurEnabled && (
                <div className="relative z-10 flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-mono text-white backdrop-blur-md group-hover:opacity-0 transition-opacity">
                  <EyeOff className="h-3 w-3" />
                  <span>Focus Blur Active</span>
                </div>
              )}
              {showTitleInBoard && (
                <div className="absolute bottom-2 left-2 right-2 rounded-md bg-black/80 p-1.5 backdrop-blur-md border border-white/10 opacity-0 group-hover:opacity-100 transition-opacity">
                  <p className="text-[10px] font-bold text-white truncate">Board View Hover Title</p>
                </div>
              )}
            </div>

            {/* Card Title Label (List Mode) */}
            {showTitleInList ? (
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--text-primary)] truncate">Cyberpunk Street Walk</span>
                <Badge variant="accent" className="text-[9px] font-mono">
                  4K
                </Badge>
              </div>
            ) : (
              <div className="py-1 text-center border border-dashed border-[var(--border-default)] rounded text-[10px] font-mono text-[var(--text-tertiary)] italic">
                Title hidden in List view
              </div>
            )}
          </div>

          <p className="text-[10px] text-[var(--text-tertiary)] text-center font-mono">
            Hover over the mockup above to test Focus Blur & Board overlay behavior!
          </p>
        </div>
      </div>
    </div>
  );
}
