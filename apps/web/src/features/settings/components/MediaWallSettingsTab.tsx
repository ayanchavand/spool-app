import React, { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button, useToast } from "../../../components/ui";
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

  const [isRescanningMedia, setIsRescanningMedia] = useState(false);

  const handleHoverDelayChange = (newMs: number): void => {
    setHoverDelayMs(newMs);
    try {
      localStorage.setItem(HOVER_DELAY_STORAGE_KEY, String(newMs));
      showToast({
        type: "info",
        title: "Hover Delay Updated",
        message: `Video preview delay set to ${newMs === 0 ? "Instant (0s)" : `${newMs / 1000}s`}.`,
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
        message: `Synced ${mediaCount} media items and ${videoCount} videos.`,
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
    <div className="border border-[var(--border-default)] bg-[var(--surface-1)] divide-y divide-[var(--border-subtle)]">
      {/* Hover Video Playback Delay */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            Hover Video Playback Delay
          </p>
          <span className="font-mono text-[10px] text-[var(--text-tertiary)]">
            {hoverDelayMs === 0 ? "Instant" : `${hoverDelayMs / 1000}s`}
          </span>
        </div>
        <p className="text-xs text-[var(--text-tertiary)]">
          Time before video preview starts playing on mouse hover.
        </p>
        <div className="flex items-center border border-[var(--border-default)] bg-[var(--surface-2)] p-0.5 gap-0.5 flex-wrap">
          {HOVER_DELAY_OPTIONS.map((opt) => {
            const isSelected = hoverDelayMs === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleHoverDelayChange(opt.value)}
                aria-pressed={isSelected}
                className={`flex-1 min-w-[70px] rounded-none px-2 py-1 font-mono text-[11px] transition-colors cursor-pointer text-center ${
                  isSelected
                    ? "bg-[var(--accent)] text-[var(--accent-text)] font-bold"
                    : "text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Rescan Library */}
      <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            Rescan Library Files
          </p>
          <p className="text-xs text-[var(--text-tertiary)]">
            Scan disk folders for newly added or deleted media items.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={isRescanningMedia || !videoLibraryPath}
          onClick={handleForceRescanMedia}
          className="rounded-none h-7 px-3 text-xs font-mono shrink-0 cursor-pointer"
        >
          {isRescanningMedia ? (
            <>
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin text-[var(--accent)]" />
              Scanning...
            </>
          ) : (
            "Rescan Now"
          )}
        </Button>
      </div>
    </div>
  );
}
