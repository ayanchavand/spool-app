import { useState, useMemo } from "react";
import {
  Timer,
  Play,
  Library,
  Tag,
  LayoutGrid,
  FolderTree,
  Star,
  Film,
  Image as ImageIcon,
  Volume2,
  VolumeX,
  Sparkles,
  Layers,
  ChevronRight,
  Flame,
  Check,
  RotateCcw,
} from "lucide-react";
import type {
  CanvasBoardInfo,
  ScannedMediaItem,
  ScannedVideo,
} from "@reference-vault/shared";
import {
  FIXED_INTERVAL_OPTIONS,
  POSE_COUNT_OPTIONS,
  FIGURE_CLASS_PRESETS,
  DEFAULT_SESSION_CONFIG,
} from "./constants";
import type { GestureSessionConfig, GestureSourceType, GestureTimerMode } from "./types";

interface GestureSetupModalProps {
  libraryRoot: string;
  mediaItems: ScannedMediaItem[];
  videos: ScannedVideo[];
  boards: CanvasBoardInfo[];
  allTags: string[];
  initialConfig?: Partial<GestureSessionConfig>;
  onStartSession: (config: GestureSessionConfig) => void;
  onCancel: () => void;
}

export function GestureSetupModal({
  libraryRoot,
  mediaItems,
  videos,
  boards,
  allTags,
  initialConfig,
  onStartSession,
  onCancel,
}: GestureSetupModalProps) {
  const [config, setConfig] = useState<GestureSessionConfig>(() => ({
    ...DEFAULT_SESSION_CONFIG,
    ...initialConfig,
  }));

  const [tagSearchQuery, setTagSearchQuery] = useState("");

  // Filter available tags for tag picker
  const filteredTags = useMemo(() => {
    if (!tagSearchQuery.trim()) return allTags.slice(0, 30);
    const q = tagSearchQuery.toLowerCase().trim();
    return allTags.filter((t) => t.toLowerCase().includes(q)).slice(0, 30);
  }, [allTags, tagSearchQuery]);

  // Compute matched reference item count
  const matchingCount = useMemo(() => {
    let poolCount = 0;
    const includeImages = config.mediaTypes?.includes("image") ?? true;
    const includeVideos = config.mediaTypes?.includes("video") ?? true;

    if (config.sourceType === "all") {
      if (includeImages) poolCount += mediaItems.filter((i) => i.type === "image" || i.type === "gif").length;
      if (includeVideos) poolCount += mediaItems.filter((i) => i.type === "video").length + videos.length;
    } else if (config.sourceType === "tags") {
      const selected = config.selectedTags || [];
      if (selected.length === 0) return 0;

      const matchMode = config.tagMatchMode || "any";
      const matchesTags = (tags: string[]) => {
        if (matchMode === "all") return selected.every((t) => tags.includes(t));
        return selected.some((t) => tags.includes(t));
      };

      if (includeImages) {
        poolCount += mediaItems.filter(
          (i) => (i.type === "image" || i.type === "gif") && matchesTags(i.tags || [])
        ).length;
      }
      if (includeVideos) {
        poolCount += mediaItems.filter(
          (i) => i.type === "video" && matchesTags(i.tags || [])
        ).length;
      }
    } else if (config.sourceType === "board") {
      const b = boards.find((item) => item.id === config.boardId);
      poolCount = b ? b.nodeCount : 0;
    } else if (config.sourceType === "favorites") {
      try {
        const saved = localStorage.getItem("rv_clip_feed_favorites");
        const favs: string[] = saved ? JSON.parse(saved) : [];
        poolCount = favs.length;
      } catch {
        poolCount = 0;
      }
    }

    return poolCount;
  }, [config, mediaItems, videos, boards]);

  const handleToggleTag = (tag: string) => {
    setConfig((prev) => {
      const current = prev.selectedTags || [];
      const updated = current.includes(tag)
        ? current.filter((t) => t !== tag)
        : [...current, tag];
      return { ...prev, selectedTags: updated };
    });
  };

  const handleStart = () => {
    onStartSession(config);
  };

  return (
    <div className="rv-gesture-setup-backdrop">
      <div className="rv-gesture-setup-dialog">
        {/* Modal Header */}
        <div className="rv-setup-header">
          <div className="rv-setup-title-row">
            <div className="rv-setup-icon-box">
              <Flame size={22} className="rv-accent-flame" />
            </div>
            <div>
              <h2 className="rv-setup-title">Timed Gesture Drawing Studio</h2>
              <p className="rv-setup-subtitle">
                Warm up, train observational proportions, and build daily drawing speed.
              </p>
            </div>
          </div>
        </div>

        {/* Modal Body */}
        <div className="rv-setup-body">
          {/* 1. Reference Source Selection */}
          <div className="rv-setup-section">
            <label className="rv-setup-section-label">
              <span className="rv-step-num">1</span>
              <span>Reference Pool Source</span>
            </label>

            {/* Source Type Pills */}
            <div className="rv-setup-pills-row">
              <button
                type="button"
                className={`rv-setup-source-pill ${config.sourceType === "all" ? "rv-pill-active" : ""}`}
                onClick={() => setConfig((prev) => ({ ...prev, sourceType: "all" }))}
              >
                <Library size={14} /> All Vault Media
              </button>

              <button
                type="button"
                className={`rv-setup-source-pill ${config.sourceType === "tags" ? "rv-pill-active" : ""}`}
                onClick={() => setConfig((prev) => ({ ...prev, sourceType: "tags" }))}
              >
                <Tag size={14} /> By Tags ({config.selectedTags?.length || 0})
              </button>

              <button
                type="button"
                className={`rv-setup-source-pill ${config.sourceType === "board" ? "rv-pill-active" : ""}`}
                onClick={() =>
                  setConfig((prev) => ({
                    ...prev,
                    sourceType: "board",
                    boardId: prev.boardId || boards[0]?.id,
                  }))
                }
                disabled={boards.length === 0}
              >
                <LayoutGrid size={14} /> Moodboard Canvas
              </button>

              <button
                type="button"
                className={`rv-setup-source-pill ${config.sourceType === "favorites" ? "rv-pill-active" : ""}`}
                onClick={() => setConfig((prev) => ({ ...prev, sourceType: "favorites" }))}
              >
                <Star size={14} /> Starred Favorites
              </button>
            </div>

            {/* Source Details Picker */}
            {config.sourceType === "tags" && (
              <div className="rv-setup-subpanel">
                <div className="rv-setup-tag-header">
                  <input
                    type="text"
                    placeholder="Search tags (e.g. anatomy, action, hands)..."
                    value={tagSearchQuery}
                    onChange={(e) => setTagSearchQuery(e.target.value)}
                    className="rv-setup-search-input"
                  />
                  <div className="rv-setup-match-mode">
                    <span>Match:</span>
                    <button
                      type="button"
                      className={`rv-match-btn ${config.tagMatchMode === "any" ? "rv-match-active" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, tagMatchMode: "any" }))}
                    >
                      Any Tag
                    </button>
                    <button
                      type="button"
                      className={`rv-match-btn ${config.tagMatchMode === "all" ? "rv-match-active" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, tagMatchMode: "all" }))}
                    >
                      All Tags
                    </button>
                  </div>
                </div>

                <div className="rv-setup-tags-cloud">
                  {filteredTags.map((tag) => {
                    const isSelected = (config.selectedTags || []).includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        className={`rv-tag-chip ${isSelected ? "rv-tag-chip-selected" : ""}`}
                        onClick={() => handleToggleTag(tag)}
                      >
                        #{tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {config.sourceType === "board" && (
              <div className="rv-setup-subpanel">
                <label className="rv-subpanel-label">Select Moodboard:</label>
                <select
                  value={config.boardId || ""}
                  onChange={(e) => setConfig((prev) => ({ ...prev, boardId: e.target.value }))}
                  className="rv-setup-select"
                >
                  {boards.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.nodeCount} items)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* 2. Timer & Workout Mode */}
          <div className="rv-setup-section">
            <label className="rv-setup-section-label">
              <span className="rv-step-num">2</span>
              <span>Timer & Workout Format</span>
            </label>

            {/* Mode Switcher */}
            <div className="rv-mode-tabs">
              <button
                type="button"
                className={`rv-mode-tab ${config.timerMode === "fixed" ? "rv-mode-tab-active" : ""}`}
                onClick={() => setConfig((prev) => ({ ...prev, timerMode: "fixed" }))}
              >
                <Timer size={15} /> Fixed Interval (e.g. 30s / 1m / 5m)
              </button>

              <button
                type="button"
                className={`rv-mode-tab ${config.timerMode === "schedule" ? "rv-mode-tab-active" : ""}`}
                onClick={() => setConfig((prev) => ({ ...prev, timerMode: "schedule" }))}
              >
                <Sparkles size={15} /> Figure Class Schedules (Escalating)
              </button>
            </div>

            {config.timerMode === "fixed" ? (
              <div className="rv-fixed-options-panel">
                <div className="rv-options-row">
                  <span className="rv-options-label">Interval Duration:</span>
                  <div className="rv-options-grid">
                    {FIXED_INTERVAL_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`rv-opt-pill ${config.fixedIntervalSec === opt.value ? "rv-opt-active" : ""}`}
                        onClick={() => setConfig((prev) => ({ ...prev, fixedIntervalSec: opt.value }))}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rv-options-row">
                  <span className="rv-options-label">Session Target:</span>
                  <div className="rv-options-grid">
                    {POSE_COUNT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`rv-opt-pill ${config.totalPoseCount === opt.value ? "rv-opt-active" : ""}`}
                        onClick={() => setConfig((prev) => ({ ...prev, totalPoseCount: opt.value }))}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rv-schedule-cards-grid">
                {FIGURE_CLASS_PRESETS.map((preset) => {
                  const isSelected = config.schedulePresetId === preset.id;
                  return (
                    <div
                      key={preset.id}
                      className={`rv-schedule-card ${isSelected ? "rv-schedule-active" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, schedulePresetId: preset.id }))}
                    >
                      <div className="rv-schedule-card-header">
                        <span className="rv-schedule-name">{preset.name}</span>
                        <span className="rv-schedule-time">{Math.round(preset.totalEstimatedSec / 60)} mins</span>
                      </div>
                      <p className="rv-schedule-desc">{preset.description}</p>
                      <div className="rv-schedule-steps-list">
                        {preset.steps.map((st, idx) => (
                          <span key={idx} className="rv-step-pill">
                            {st.count} × {st.durationSec < 60 ? `${st.durationSec}s` : `${st.durationSec / 60}m`}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Session Modifiers & Tools */}
          <div className="rv-setup-section">
            <label className="rv-setup-section-label">
              <span className="rv-step-num">3</span>
              <span>Practice Modifiers & Cues</span>
            </label>

            <div className="rv-modifiers-grid">
              {/* Auto-flip */}
              <label className="rv-modifier-toggle">
                <input
                  type="checkbox"
                  checked={config.autoFlip || false}
                  onChange={(e) => setConfig((prev) => ({ ...prev, autoFlip: e.target.checked }))}
                />
                <span className="rv-toggle-slider" />
                <div className="rv-modifier-info">
                  <span className="rv-mod-title">Auto-Flip Random References</span>
                  <span className="rv-mod-desc">50% chance to mirror horizontally — breaks muscle memory bias.</span>
                </div>
              </label>

              {/* Auto-grayscale */}
              <label className="rv-modifier-toggle">
                <input
                  type="checkbox"
                  checked={config.autoGrayscale || false}
                  onChange={(e) => setConfig((prev) => ({ ...prev, autoGrayscale: e.target.checked }))}
                />
                <span className="rv-toggle-slider" />
                <div className="rv-modifier-info">
                  <span className="rv-mod-title">Auto-Grayscale References</span>
                  <span className="rv-mod-desc">Desaturate images to focus exclusively on shape and value contrast.</span>
                </div>
              </label>

              {/* Sound Cues */}
              <label className="rv-modifier-toggle">
                <input
                  type="checkbox"
                  checked={config.soundEnabled ?? true}
                  onChange={(e) => setConfig((prev) => ({ ...prev, soundEnabled: e.target.checked }))}
                />
                <span className="rv-toggle-slider" />
                <div className="rv-modifier-info">
                  <span className="rv-mod-title">Audio Chimes & Ticks</span>
                  <span className="rv-mod-desc">Synthesized harmonic chime at interval end + 5s countdown ticks.</span>
                </div>
              </label>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="rv-setup-footer">
          <div className="rv-setup-footer-left">
            <span className="rv-matching-badge">
              <span className="rv-matching-dot" />
              <strong>{matchingCount}</strong> references ready in pool
            </span>
          </div>

          <div className="rv-setup-footer-right">
            <button
              type="button"
              className="rv-btn rv-btn-secondary"
              onClick={onCancel}
            >
              Cancel
            </button>

            <button
              type="button"
              className="rv-btn rv-btn-accent rv-btn-start"
              onClick={handleStart}
              disabled={matchingCount === 0}
            >
              <Play size={16} fill="currentColor" /> Start Practice Studio
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
