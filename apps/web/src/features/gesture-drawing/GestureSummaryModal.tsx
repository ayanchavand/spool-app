import { useState } from "react";
import {
  Trophy,
  Clock,
  CheckCircle2,
  LayoutGrid,
  RotateCcw,
  X,
  Sparkles,
  ArrowRight,
  ExternalLink,
  Flame,
} from "lucide-react";
import type { CanvasBoard, CanvasNode } from "@reference-vault/shared";
import { saveBoard } from "../../lib/api";
import { buildMediaUrl } from "../clip-feed/utils";
import type { GestureSessionSummary } from "./types";

interface GestureSummaryModalProps {
  summary: GestureSessionSummary;
  libraryRoot: string;
  onRestartSession: () => void;
  onExit: () => void;
  onOpenBoard?: (boardId: string) => void;
  onToast?: (message: string, type?: "success" | "error" | "info") => void;
}

export function GestureSummaryModal({
  summary,
  libraryRoot,
  onRestartSession,
  onExit,
  onOpenBoard,
  onToast,
}: GestureSummaryModalProps) {
  const [isCreatingBoard, setIsCreatingBoard] = useState(false);

  const formatDuration = (totalSec: number) => {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    if (m === 0) return `${s}s`;
    return `${m}m ${s}s`;
  };

  const avgSecPerPose = summary.completedPosesCount > 0
    ? Math.round(summary.totalDurationSec / summary.completedPosesCount)
    : 0;

  // Handle "Create Moodboard from Session"
  const handleCreateMoodboard = async () => {
    if (summary.records.length === 0) return;
    setIsCreatingBoard(true);

    try {
      const now = new Date();
      const dateStr = now.toLocaleDateString(undefined, { month: "short", day: "numeric" });
      const boardId = `gesture_${Date.now()}`;
      const boardTitle = `Gesture Practice — ${dateStr} (${summary.records.length} Poses)`;

      // Arrange nodes in an orderly 4-column grid layout
      const cols = 4;
      const cardWidth = 420;
      const cardHeight = 300;
      const gap = 40;

      const nodes: CanvasNode[] = summary.records.map((rec, index) => {
        const row = Math.floor(index / cols);
        const col = index % cols;
        const x = col * (cardWidth + gap);
        const y = row * (cardHeight + gap);

        return {
          id: `node-${Date.now()}-${index}`,
          type: rec.item.type === "video" ? "video" : "image",
          relativePath: rec.item.relativePath,
          x,
          y,
          width: cardWidth,
          height: cardHeight,
          zIndex: index + 1,
        };
      });

      const newBoard: CanvasBoard = {
        id: boardId,
        name: boardTitle,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        viewport: { x: 40, y: 40, zoom: 0.85 },
        nodes,
      };

      await saveBoard(libraryRoot, newBoard);
      onToast?.(`Created Moodboard "${boardTitle}"!`, "success");

      if (onOpenBoard) {
        onOpenBoard(boardId);
      }
    } catch (err: any) {
      onToast?.("Failed to create moodboard from session.", "error");
    } finally {
      setIsCreatingBoard(false);
    }
  };

  return (
    <div className="rv-gesture-summary-backdrop">
      <div className="rv-gesture-summary-dialog">
        {/* Header */}
        <div className="rv-summary-header">
          <div className="rv-summary-badge">
            <Flame size={16} className="rv-flame-icon" />
            <span>Workout Finished</span>
          </div>
          <h2 className="rv-summary-title">Awesome Drawing Session!</h2>
          <p className="rv-summary-subtitle">
            Consistent timed drills build muscle memory, speed, and sharp visual observation.
          </p>
        </div>

        {/* Stats Strip */}
        <div className="rv-summary-stats-grid">
          <div className="rv-summary-stat-card">
            <Clock size={20} className="rv-stat-icon rv-accent-icon" />
            <div className="rv-stat-value">{formatDuration(summary.totalDurationSec)}</div>
            <div className="rv-stat-label">Total Time Drawn</div>
          </div>

          <div className="rv-summary-stat-card">
            <CheckCircle2 size={20} className="rv-stat-icon rv-emerald-icon" />
            <div className="rv-stat-value">{summary.completedPosesCount}</div>
            <div className="rv-stat-label">Poses Completed</div>
          </div>

          <div className="rv-summary-stat-card">
            <Sparkles size={20} className="rv-stat-icon text-[var(--accent)]" />
            <div className="rv-stat-value">{formatDuration(avgSecPerPose)}</div>
            <div className="rv-stat-label">Avg Pace / Pose</div>
          </div>
        </div>

        {/* Pose Gallery Mosaic */}
        <div className="rv-summary-gallery-section">
          <div className="rv-summary-gallery-header">
            <h3>Drawn References ({summary.records.length})</h3>
            <span>Click any item to inspect</span>
          </div>

          <div className="rv-summary-mosaic-grid">
            {summary.records.map((rec, i) => {
              const url = buildMediaUrl(libraryRoot, rec.item.relativePath);
              return (
                <div key={`${rec.item.id}-${i}`} className="rv-summary-thumb-card">
                  {rec.item.type === "video" ? (
                    <video src={url} muted className="rv-summary-thumb-img" />
                  ) : (
                    <img src={url} alt={`Pose ${i + 1}`} className="rv-summary-thumb-img" />
                  )}
                  <div className="rv-summary-thumb-overlay">
                    <span className="rv-thumb-pose-num">#{i + 1}</span>
                    <span className="rv-thumb-time">{formatDuration(rec.timeSpentSec)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Action Buttons */}
        <div className="rv-summary-footer">
          <div className="rv-summary-left-actions">
            <button
              type="button"
              className="rv-btn rv-btn-secondary"
              onClick={onRestartSession}
            >
              <RotateCcw size={16} /> Practice Again
            </button>
          </div>

          <div className="rv-summary-right-actions">
            <button
              type="button"
              className="rv-btn rv-btn-secondary"
              onClick={onExit}
            >
              Back to Library
            </button>

            <button
              type="button"
              className="rv-btn rv-btn-accent rv-btn-highlight"
              onClick={handleCreateMoodboard}
              disabled={isCreatingBoard || summary.records.length === 0}
            >
              <LayoutGrid size={16} />
              {isCreatingBoard ? "Building Board..." : "Create Moodboard from Session"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
