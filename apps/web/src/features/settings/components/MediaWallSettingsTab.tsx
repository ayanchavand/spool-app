import React, { useState } from "react";
import { Play, Info, RefreshCw, Loader2 } from "lucide-react";
import { Button, Badge, useToast } from "../../../components/ui";
import { scanMedia, scanLibrary } from "../../../lib/api";
import { HOVER_DELAY_STORAGE_KEY, DEFAULT_HOVER_DELAY_MS } from "../../clip-feed/types";
import { HOVER_DELAY_OPTIONS } from "../constants";

interface MediaWallSettingsTabProps {
  videoLibraryPath: string;
}

export function MediaWallSettingsTab({ videoLibraryPath }: MediaWallSettingsTabProps) {
  const { showToast } = useToast();

  const [hoverDelayMs, setHoverDelayMs] = useState<number>(() => {
    try {
      const stored = localStorage.getItem(HOVER_DELAY_STORAGE_KEY);
      if (stored) {
        const parsed = parseInt(stored, 10);
        if (!isNaN(parsed) && parsed >= 0) return parsed;
      }
    } catch {}
    return DEFAULT_HOVER_DELAY_MS;
  });

  const [hoverPreviewing, setHoverPreviewing] = useState(false);
  const [hoverStreamStarted, setHoverStreamStarted] = useState(false);
  const [isRescanningMedia, setIsRescanningMedia] = useState(false);

  const handleHoverDelayChange = (newMs: number): void => {
    setHoverDelayMs(newMs);
    try {
      localStorage.setItem(HOVER_DELAY_STORAGE_KEY, String(newMs));
      showToast({
        type: "info",
        title: "Hover Delay Updated",
        message: `Video preview hover delay set to ${newMs === 0 ? "Instant (0s)" : `${newMs / 1000}s`}.`,
      });
    } catch {}
  };

  const handleForceRescanMedia = async (): Promise<void> => {
    if (!videoLibraryPath) return;
    setIsRescanningMedia(true);
    try {
      const [mediaRes, libRes] = await Promise.all([
        scanMedia(videoLibraryPath, { force: true }),
        scanLibrary(videoLibraryPath, { force: true }),
      ]);
      const mediaCount = (mediaRes?.items || []).length;
      const videoCount = (libRes?.videos || []).length;
      showToast({
        type: "success",
        title: "Library Rescanned",
        message: `Synced ${mediaCount} media items and ${videoCount} videos. Refreshed library files.`,
      });
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Rescan Failed",
        message: err?.message || "Failed to rescan media library.",
      });
    } finally {
      setIsRescanningMedia(false);
    }
  };

  return (
    <div className="rv-glass p-6 md:p-8 space-y-6 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
      <div className="border-b border-white/10 pb-5">
        <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
          <Play className="h-5 w-5 text-[var(--accent)]" />
          Media Wall & Playback Preferences
        </h3>
        <p className="mt-1 text-xs text-[var(--text-tertiary)] max-w-xl">
          Adjust hover preview delays and interactive preview behaviors for the media wall and library feeds.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Hover Delay Setting Card */}
        <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] flex flex-col justify-between space-y-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-white flex items-center gap-2">
                Video Hover-Preview Delay
              </p>
              <Badge variant="accent" className="font-mono text-[9px]">
                {hoverDelayMs === 0
                  ? "Instant (0s)"
                  : `${hoverDelayMs / 1000} second${hoverDelayMs > 1000 ? "s" : ""}`}
              </Badge>
            </div>
            <p className="text-xs text-[var(--text-tertiary)]">
              Controls how long you must hover over a media grid card before the video stream initializes.
            </p>
          </div>

          {/* Option Selector Buttons */}
          <div className="flex items-center rounded-2xl border border-white/[0.08] bg-white/[0.02] p-1.5 gap-1.5 flex-wrap">
            {HOVER_DELAY_OPTIONS.map((opt) => {
              const isSelected = hoverDelayMs === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleHoverDelayChange(opt.value)}
                  aria-pressed={isSelected}
                  className={`flex-1 min-w-[90px] rounded-xl px-3 py-2 font-mono text-xs transition-all ${
                    isSelected
                      ? "bg-[var(--accent)] text-[var(--accent-text)] font-semibold shadow-md"
                      : "text-white/60 hover:text-white hover:bg-white/[0.05]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Hover Test Zone Card */}
        <div className="p-5 rounded-2xl border border-white/10 bg-black/40 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)] font-bold flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5" />
              Interactive Hover Test Box
            </span>
            <span className="text-[10px] font-mono text-white/40">
              Delay: <strong className="text-[var(--accent)]">{hoverDelayMs}ms</strong>
            </span>
          </div>

          <div
            onMouseEnter={() => {
              setHoverPreviewing(true);
              setHoverStreamStarted(false);
              if (hoverDelayMs === 0) {
                setHoverStreamStarted(true);
              } else {
                const timer = setTimeout(() => {
                  setHoverStreamStarted(true);
                }, hoverDelayMs);
                (window as any).__testHoverTimer = timer;
              }
            }}
            onMouseLeave={() => {
              setHoverPreviewing(false);
              setHoverStreamStarted(false);
              if ((window as any).__testHoverTimer) {
                clearTimeout((window as any).__testHoverTimer);
              }
            }}
            className="relative h-24 w-full rounded-xl border border-dashed border-white/20 bg-surface-2 flex items-center justify-center cursor-pointer overflow-hidden transition-all hover:border-[var(--accent)]"
          >
            {hoverStreamStarted ? (
              <div className="flex items-center gap-2 text-emerald-400 font-mono text-xs animate-pulse">
                <Play className="h-4 w-4 fill-emerald-400" />
                <span>Stream Activated! (Video playing)</span>
              </div>
            ) : hoverPreviewing ? (
              <div className="space-y-1 text-center">
                <span className="text-xs font-mono text-[var(--accent)]">
                  Waiting {hoverDelayMs / 1000}s hover threshold...
                </span>
                <div className="w-36 h-1.5 rounded-full bg-white/10 mx-auto overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent)] transition-all ease-linear"
                    style={{
                      width: hoverPreviewing ? "100%" : "0%",
                      transitionDuration: `${hoverDelayMs}ms`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <span className="text-xs font-mono text-white/40">
                Hover over this box to test hover preview response
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Rescan & Refresh Files */}
      <div className="border-t border-white/10 pt-5 space-y-3">
        <div className="space-y-1">
          <label className="font-mono text-xs uppercase tracking-wider text-white/70 font-semibold block">
            Rescan Library & Refresh Files
          </label>
          <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
            Performs an immediate scan of your project folders to discover newly added media and remove deleted files from your library.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={isRescanningMedia || !videoLibraryPath}
          onClick={handleForceRescanMedia}
          className="flex items-center gap-2 cursor-pointer"
        >
          {isRescanningMedia ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
              <span>Scanning Folders...</span>
            </>
          ) : (
            <>
              <RefreshCw className="h-4 w-4 text-cyan-400" />
              <span>Rescan Library</span>
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
