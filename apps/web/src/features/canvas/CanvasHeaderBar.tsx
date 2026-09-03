import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutGrid,
  Plus,
  Trash2,
  FileText,
  Timer,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Save,
  Check,
  Magnet,
  Pipette,
  Undo2,
  Redo2,
  ChevronDown,
  Keyboard,
  Eye,
  Search,
  Sliders,
  Sparkles,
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
  onAddTextNote: () => void;
  onOpenPinterestModal: () => void;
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
  onAddTextNote,
  onOpenPinterestModal,
  onNavigateToPractice,
  onAutoPack,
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
  onFitAll,
  isSaving,
  saveSuccess,
  isZenMode,
  onToggleZenMode,
  onOpenShortcuts,
  canvasTheme,
  onChangeCanvasTheme,
  hasMediaItems,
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

  return (
    <motion.header
      className="rv-canvas-floating-header"
      initial={{ opacity: 0, x: "-50%", y: -20 }}
      animate={{
        opacity: isZenMode ? 0 : 1,
        y: isZenMode ? -54 : 0,
        x: "-50%",
        pointerEvents: isZenMode ? "none" : "auto",
      }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="rv-canvas-header-pill">
        {/* Left Segment: Board Switcher Popover */}
        <div className="relative" ref={boardMenuRef}>
          <button
            type="button"
            className="rv-canvas-board-pill-btn"
            onClick={() => setBoardMenuOpen((prev) => !prev)}
            title="Switch or Manage Boards"
          >
            <LayoutGrid size={14} className="text-amber-400 shrink-0" />
            <span className="rv-board-name-truncate font-semibold text-zinc-100">
              {currentBoard?.name || "Main Board"}
            </span>
            <span className="rv-board-count-badge">
              {currentBoard?.nodes.length || 0}
            </span>
            <ChevronDown
              size={13}
              className={`text-zinc-400 transition-transform duration-150 ${
                boardMenuOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          <AnimatePresence>
            {boardMenuOpen && (
              <motion.div
                className="rv-canvas-board-popover"
                initial={{ opacity: 0, scale: 0.95, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 4 }}
                transition={{ duration: 0.12 }}
              >
                {boards.length > 4 && (
                  <div className="rv-board-search-wrapper">
                    <Search size={13} className="text-zinc-400 shrink-0" />
                    <input
                      autoFocus
                      type="text"
                      className="rv-board-search-input"
                      placeholder="Search boards..."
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
                          <LayoutGrid size={13} className={isSelected ? "text-amber-400" : "text-zinc-400"} />
                          <span className="truncate">{b.name}</span>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400">
                          {b.nodeCount} items
                        </span>
                        {isSelected && <Check size={13} className="text-amber-400 shrink-0 ml-1.5" />}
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
                    <Plus size={13} />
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
                    <Trash2 size={13} />
                    <span>Delete Board</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="rv-header-divider" />

        {/* History Undo / Redo */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={14} className={!canUndo ? "opacity-30" : "text-zinc-200"} />
          </button>
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
          >
            <Redo2 size={14} className={!canRedo ? "opacity-30" : "text-zinc-200"} />
          </button>
        </div>

        <div className="rv-header-divider" />

        {/* Action Controls: Add Note, Pinterest, Practice */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="rv-btn rv-btn-sm rv-btn-secondary"
            onClick={onAddTextNote}
            title="Add Sticky Note at Screen Center"
          >
            <FileText size={13} className="text-amber-400" />
            <span>Note</span>
          </button>

          <button
            type="button"
            className="rv-btn rv-btn-sm rv-btn-secondary"
            onClick={onOpenPinterestModal}
            title="Import public Pinterest board or pin folder"
          >
            <span style={{ color: "#E60023", fontWeight: 800, fontSize: "13px", lineHeight: 1 }}>P</span>
            <span>Pinterest</span>
          </button>

          {hasMediaItems && onNavigateToPractice && (
            <button
              type="button"
              className="rv-btn rv-btn-sm rv-btn-accent"
              style={{
                background: "linear-gradient(135deg, var(--accent) 0%, #f97316 100%)",
                color: "#ffffff",
                border: "none",
              }}
              onClick={onNavigateToPractice}
              title="Start Timed Gesture Practice with references from this board"
            >
              <Timer size={13} />
              <span>Practice</span>
            </button>
          )}
        </div>

        <div className="rv-header-divider" />

        {/* Layout, Magnetic Snapping & Eyedropper */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="rv-btn rv-btn-sm rv-btn-secondary"
            title="Auto-Pack Layout (Ctrl+P)"
            onClick={onAutoPack}
          >
            <LayoutGrid size={13} className="text-amber-400" />
            <span>Auto-Pack</span>
          </button>

          <button
            type="button"
            className={`rv-icon-btn rv-icon-btn-sm ${isSnappingEnabled ? "rv-btn-active" : ""}`}
            title={`Magnetic Snapping (S): ${isSnappingEnabled ? "ON" : "OFF"}`}
            onClick={onToggleSnapping}
          >
            <Magnet size={14} className={isSnappingEnabled ? "text-cyan-400" : ""} />
          </button>

          <button
            type="button"
            className={`rv-icon-btn rv-icon-btn-sm ${isEyedropperActive ? "rv-btn-active" : ""}`}
            title={`Color Eyedropper (I): ${isEyedropperActive ? "ACTIVE" : "READY"}`}
            onClick={onToggleEyedropper}
          >
            <Pipette size={14} className={isEyedropperActive ? "text-amber-400" : ""} />
          </button>
        </div>

        <div className="rv-header-divider" />

        {/* Camera Controls & Zoom */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm"
            title="Zoom Out"
            onClick={onZoomOut}
          >
            <ZoomOut size={13} />
          </button>
          <button
            type="button"
            className="rv-zoom-display-btn"
            title="Reset to 100% Zoom"
            onClick={onResetZoom}
          >
            {Math.round(viewport.zoom * 100)}%
          </button>
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm"
            title="Zoom In"
            onClick={onZoomIn}
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm"
            title="Frame Selected (F) / Fit All (Shift+F)"
            onClick={onFitSelectedOrAll}
          >
            <Maximize2 size={13} />
          </button>
        </div>

        <div className="rv-header-divider" />

        {/* Theme, Zen Mode, Cheatsheet & Clear */}
        <div className="flex items-center gap-1">
          {/* Canvas Tone Switcher */}
          <div className="relative" ref={themeMenuRef}>
            <button
              type="button"
              className="rv-icon-btn rv-icon-btn-sm"
              title="Canvas Tone Theme"
              onClick={() => setThemeMenuOpen((p) => !p)}
            >
              <div
                className="w-3.5 h-3.5 rounded-full border border-white/20 shadow-sm"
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
                  initial={{ opacity: 0, scale: 0.94, y: 6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.94, y: 4 }}
                  transition={{ duration: 0.12 }}
                >
                  <span className="text-[10px] font-mono text-zinc-400 px-2 py-1 block">Canvas Tone</span>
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
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: t.bg }} />
                      <span className="text-xs">{t.label}</span>
                      {canvasTheme === t.id && <Check size={12} className="text-amber-400 ml-auto" />}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Zen / Fullscreen Mode */}
          <button
            type="button"
            className={`rv-icon-btn rv-icon-btn-sm ${isZenMode ? "rv-btn-active" : ""}`}
            title="Zen Mode: Borderless Reference Canvas (Tab)"
            onClick={onToggleZenMode}
          >
            <Eye size={14} className={isZenMode ? "text-amber-400" : ""} />
          </button>

          {/* Keyboard Shortcuts Cheat Sheet */}
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm"
            title="Keyboard Shortcuts Cheat Sheet (?)"
            onClick={onOpenShortcuts}
          >
            <Keyboard size={14} />
          </button>

          {/* Clear Canvas */}
          <button
            type="button"
            className="rv-icon-btn rv-icon-btn-sm rv-danger-hover"
            title="Clear canvas items"
            onClick={onClearCanvas}
          >
            <Trash2 size={13} />
          </button>
        </div>

        <div className="rv-header-divider" />

        {/* Autosave Status Indicator */}
        <div className="rv-autosave-indicator">
          <AnimatePresence mode="wait">
            {isSaving ? (
              <motion.div
                key="saving"
                className="flex items-center gap-1.5 text-[11px] font-mono text-amber-300"
                initial={{ opacity: 0, y: -2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 2 }}
              >
                <div className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                <span>Saving...</span>
              </motion.div>
            ) : saveSuccess ? (
              <motion.div
                key="saved"
                className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-400"
                initial={{ opacity: 0, y: -2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 2 }}
              >
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>Saved</span>
              </motion.div>
            ) : (
              <motion.div
                key="idle"
                className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-400"
                initial={{ opacity: 0, y: -2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 2 }}
              >
                <div className="w-1.5 h-1.5 rounded-full bg-zinc-500/60" />
                <span>Auto-saved</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.header>
  );
}
