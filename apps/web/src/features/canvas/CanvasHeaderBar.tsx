import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutGrid,
  Plus,
  Trash2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Check,
  Magnet,
  Pipette,
  Undo2,
  Redo2,
  ChevronDown,
  Keyboard,
  Eye,
  Search,
} from "lucide-react";
import type { CanvasBoard, CanvasBoardInfo, CanvasViewport } from "@reference-vault/shared";

export type CanvasTheme = "charcoal" | "oled" | "neutral" | "slate";

export interface CanvasHeaderBarProps {
  boards: CanvasBoardInfo[];
  currentBoard: CanvasBoard | null;
  onSelectBoard: (id: string) => void;
  onCreateBoard: () => void;
  onDeleteBoard: () => void;
  onClearCanvas: () => void;
  onAddTextNote?: () => void;
  onOpenPinterestModal?: () => void;
  onNavigateToPractice?: () => void;
  onAutoPack: () => void;
  isSnappingEnabled: boolean;
  onToggleSnapping: () => void;
  isEyedropperActive: boolean;
  onToggleEyedropper: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  viewport: CanvasViewport;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitSelectedOrAll: () => void;
  onFitAll: () => void;
  isSaving: boolean;
  saveSuccess: boolean;
  isZenMode: boolean;
  onToggleZenMode: () => void;
  onOpenShortcuts: () => void;
  canvasTheme: CanvasTheme;
  onChangeCanvasTheme: (theme: CanvasTheme) => void;
  hasMediaItems: boolean;
}

export function CanvasHeaderBar({
  boards,
  currentBoard,
  onSelectBoard,
  onCreateBoard,
  onDeleteBoard,
  onClearCanvas,
  isSnappingEnabled,
  onToggleSnapping,
  isEyedropperActive,
  onToggleEyedropper,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  viewport,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitSelectedOrAll,
  isSaving,
  saveSuccess,
  isZenMode,
  onToggleZenMode,
  onOpenShortcuts,
  canvasTheme,
  onChangeCanvasTheme,
}: CanvasHeaderBarProps) {
  const [boardMenuOpen, setBoardMenuOpen] = useState(false);
  const [boardSearch, setBoardSearch] = useState("");
  const boardMenuRef = useRef<HTMLDivElement>(null);

  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);

  // Close menus on outside click
  useEffect(() => {
    function handlePointerDownOutside(e: PointerEvent) {
      if (boardMenuRef.current && !boardMenuRef.current.contains(e.target as Node)) {
        setBoardMenuOpen(false);
      }
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    }
    window.addEventListener("pointerdown", handlePointerDownOutside);
    return () => window.removeEventListener("pointerdown", handlePointerDownOutside);
  }, []);

  const filteredBoards = boards.filter((b) =>
    b.name.toLowerCase().includes(boardSearch.toLowerCase())
  );

  const themeOptions: { id: CanvasTheme; label: string; bg: string }[] = [
    { id: "charcoal", label: "Studio Charcoal", bg: "#14151b" },
    { id: "oled", label: "OLED Pure Black", bg: "#000000" },
    { id: "neutral", label: "18% Mid-Grey", bg: "#363840" },
    { id: "slate", label: "Slate Deep", bg: "#171b26" },
  ];

  const syncTooltip = isSaving
    ? "Saving board layout..."
    : saveSuccess
    ? "All changes saved"
    : "Board auto-saved";

  return (
    <motion.header
      className="rv-canvas-floating-header"
      initial={{ opacity: 0, x: "-50%", y: -16 }}
      animate={{
        opacity: isZenMode ? 0 : 1,
        y: isZenMode ? -52 : 0,
        x: "-50%",
        pointerEvents: isZenMode ? "none" : "auto",
      }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="rv-canvas-header-pill" role="toolbar" aria-label="Canvas workspace toolbar">
        {/* Segment 1: Board Switcher + Integrated Sync Status */}
        <div className="relative" ref={boardMenuRef}>
          <button
            type="button"
            className={`rv-canvas-board-pill-btn ${boardMenuOpen ? "rv-bar-btn-open" : ""}`}
            onClick={() => setBoardMenuOpen((prev) => !prev)}
            title={`Switch or Manage Boards • ${syncTooltip}`}
            aria-expanded={boardMenuOpen}
          >
            <span
              className={`rv-board-sync-dot ${
                isSaving ? "rv-board-sync-saving" : "rv-board-sync-synced"
              }`}
              title={syncTooltip}
            />
            <span className="rv-board-name-truncate">
              {currentBoard?.name || "Main Board"}
            </span>
            <span className="rv-board-count-badge font-mono">
              {currentBoard?.nodes.length || 0}
            </span>
            <ChevronDown
              size={12}
              className={`rv-board-chevron ${boardMenuOpen ? "rotate-180" : ""}`}
            />
          </button>

          <AnimatePresence>
            {boardMenuOpen && (
              <motion.div
                className="rv-canvas-board-popover"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 4 }}
                transition={{ duration: 0.12 }}
              >
                <div className="rv-popover-section-header">
                  <span>Moodboards ({boards.length})</span>
                  <span className="rv-popover-sync-label font-mono">
                    {isSaving ? "Saving…" : saveSuccess ? "Saved" : "Synced"}
                  </span>
                </div>

                {boards.length > 4 && (
                  <div className="rv-board-search-wrapper">
                    <Search size={12} className="text-[var(--text-tertiary)] shrink-0" />
                    <input
                      autoFocus
                      type="text"
                      className="rv-board-search-input"
                      placeholder="Filter boards..."
                      value={boardSearch}
                      onChange={(e) => setBoardSearch(e.target.value)}
                    />
                  </div>
                )}

                <div className="rv-board-popover-list">
                  {filteredBoards.map((b) => {
                    const isSelected = b.id === currentBoard?.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        className={`rv-board-popover-item ${
                          isSelected ? "rv-board-item-selected" : ""
                        }`}
                        onClick={() => {
                          onSelectBoard(b.id);
                          setBoardMenuOpen(false);
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <LayoutGrid
                            size={12}
                            className={isSelected ? "text-[var(--accent)]" : "text-[var(--text-tertiary)]"}
                          />
                          <span className="truncate">{b.name}</span>
                        </div>
                        <span className="text-[10px] font-mono text-[var(--text-tertiary)]">
                          {b.nodeCount}
                        </span>
                        {isSelected && <Check size={12} className="text-[var(--accent)] shrink-0 ml-1" />}
                      </button>
                    );
                  })}
                </div>

                <div className="rv-board-popover-footer">
                  <button
                    type="button"
                    className="rv-board-action-btn rv-action-new"
                    onClick={() => {
                      setBoardMenuOpen(false);
                      onCreateBoard();
                    }}
                  >
                    <Plus size={12} />
                    <span>New Board</span>
                  </button>
                  <button
                    type="button"
                    className="rv-board-action-btn rv-action-delete"
                    onClick={() => {
                      setBoardMenuOpen(false);
                      onDeleteBoard();
                    }}
                    title="Delete current board"
                  >
                    <Trash2 size={12} />
                    <span>Delete</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="rv-header-divider" />

        {/* Segment 2: History Undo / Redo */}
        <div className="rv-bar-segment">
          <button
            type="button"
            className="rv-bar-btn rv-bar-btn-icon"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 size={13} />
          </button>
          <button
            type="button"
            className="rv-bar-btn rv-bar-btn-icon"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
          >
            <Redo2 size={13} />
          </button>
        </div>

        <div className="rv-header-divider" />

        {/* Segment 3: Magnetic Snapping & Eyedropper */}
        <div className="rv-bar-segment">
          <button
            type="button"
            className={`rv-bar-btn rv-bar-btn-icon ${isSnappingEnabled ? "rv-bar-btn-active" : ""}`}
            title={`Magnetic Snapping (S): ${isSnappingEnabled ? "ON" : "OFF"}`}
            aria-pressed={isSnappingEnabled}
            onClick={onToggleSnapping}
          >
            <Magnet size={13} />
          </button>

          <button
            type="button"
            className={`rv-bar-btn rv-bar-btn-icon ${isEyedropperActive ? "rv-bar-btn-active" : ""}`}
            title={`Color Eyedropper (I): ${isEyedropperActive ? "ACTIVE" : "READY"}`}
            aria-pressed={isEyedropperActive}
            onClick={onToggleEyedropper}
          >
            <Pipette size={13} />
          </button>
        </div>

        <div className="rv-header-divider" />

        {/* Segment 4: Camera & Viewport Stepper */}
        <div className="rv-bar-segment">
          <div className="rv-bar-stepper">
            <button
              type="button"
              className="rv-bar-btn rv-bar-btn-icon"
              title="Zoom Out"
              aria-label="Zoom Out"
              onClick={onZoomOut}
            >
              <ZoomOut size={12} />
            </button>
            <button
              type="button"
              className="rv-zoom-display-btn font-mono"
              title="Reset to 100% Zoom"
              onClick={onResetZoom}
            >
              {Math.round(viewport.zoom * 100)}%
            </button>
            <button
              type="button"
              className="rv-bar-btn rv-bar-btn-icon"
              title="Zoom In"
              aria-label="Zoom In"
              onClick={onZoomIn}
            >
              <ZoomIn size={12} />
            </button>
          </div>

          <button
            type="button"
            className="rv-bar-btn rv-bar-btn-icon"
            title="Frame Selected (F) / Fit All (Shift+F)"
            aria-label="Frame Selected or Fit All"
            onClick={onFitSelectedOrAll}
          >
            <Maximize2 size={13} />
          </button>
        </div>

        <div className="rv-header-divider" />

        {/* Segment 5: Workspace Tone, Zen Mode, Shortcuts & Clear */}
        <div className="rv-bar-segment">
          {/* Canvas Tone Switcher */}
          <div className="relative" ref={themeMenuRef}>
            <button
              type="button"
              className={`rv-bar-btn rv-bar-btn-icon ${themeMenuOpen ? "rv-bar-btn-open" : ""}`}
              title="Canvas Background Tone"
              aria-label="Canvas Background Tone"
              aria-expanded={themeMenuOpen}
              onClick={() => setThemeMenuOpen((p) => !p)}
            >
              <span
                className="rv-tone-swatch-indicator"
                style={{
                  backgroundColor:
                    themeOptions.find((t) => t.id === canvasTheme)?.bg || "#14151b",
                }}
              />
            </button>
            <AnimatePresence>
              {themeMenuOpen && (
                <motion.div
                  className="rv-theme-popover"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ duration: 0.12 }}
                >
                  <div className="rv-popover-section-header">
                    <span>Canvas Surface</span>
                  </div>
                  {themeOptions.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`rv-theme-item ${canvasTheme === t.id ? "rv-theme-selected" : ""}`}
                      onClick={() => {
                        onChangeCanvasTheme(t.id);
                        setThemeMenuOpen(false);
                      }}
                    >
                      <span
                        className="rv-tone-swatch-indicator"
                        style={{ backgroundColor: t.bg }}
                      />
                      <span className="text-xs font-medium">{t.label}</span>
                      {canvasTheme === t.id && (
                        <Check size={12} className="text-[var(--accent)] ml-auto" />
                      )}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Zen / Fullscreen Mode */}
          <button
            type="button"
            className={`rv-bar-btn rv-bar-btn-icon ${isZenMode ? "rv-bar-btn-active" : ""}`}
            title="Zen Mode: Borderless Reference Canvas (Tab)"
            aria-label="Toggle Zen Mode"
            aria-pressed={isZenMode}
            onClick={onToggleZenMode}
          >
            <Eye size={13} />
          </button>

          {/* Keyboard Shortcuts Cheat Sheet */}
          <button
            type="button"
            className="rv-bar-btn rv-bar-btn-icon"
            title="Keyboard Shortcuts Cheat Sheet (?)"
            aria-label="Keyboard Shortcuts"
            onClick={onOpenShortcuts}
          >
            <Keyboard size={13} />
          </button>

          {/* Clear Canvas */}
          <button
            type="button"
            className="rv-bar-btn rv-bar-btn-icon rv-bar-btn-danger"
            title="Clear all canvas items"
            aria-label="Clear canvas"
            onClick={onClearCanvas}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </motion.header>
  );
}
