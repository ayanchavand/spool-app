import { useState } from "react";
import { motion } from "framer-motion";
import {
  LayoutGrid,
  Plus,
  Trash2,
  ZoomIn,
  ZoomOut,
  Undo2,
  Redo2,
  ChevronDown,
  Keyboard,
  Search,
  StickyNote,
  ListChecks,
  Pin,
  Timer,
  Layers,
  SlidersHorizontal,
  Maximize2,
  Scan,
  Eraser,
  ClipboardPaste,
} from "lucide-react";
import type { CanvasBoard, CanvasBoardInfo } from "@reference-vault/shared";
import { useLiveViewport, type CanvasNavMode, type ViewportStore } from "./useCanvasViewport";
import { shortcutLabel, withShortcut } from "./canvasCommands";
import { CanvasWindowControls, type CanvasWindowControlsProps } from "./CanvasWindowControls";
import {
  CanvasDropdown,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  focusFirstItem,
} from "./CanvasMenu";

export type CanvasTheme = "charcoal" | "oled" | "neutral" | "slate";

export const CANVAS_THEME_OPTIONS: { id: CanvasTheme; label: string; bg: string }[] = [
  { id: "charcoal", label: "Studio Charcoal", bg: "#14151b" },
  { id: "oled", label: "OLED Black", bg: "#000000" },
  { id: "neutral", label: "Mid-Grey", bg: "#242731" },
  { id: "slate", label: "Slate Deep", bg: "#131722" },
];

export interface CanvasHeaderBarProps {
  boards: CanvasBoardInfo[];
  currentBoard: CanvasBoard | null;
  onSelectBoard: (id: string) => void;
  onCreateBoard: () => void;
  onDeleteBoard: () => void;
  onClearCanvas: () => void;
  // Add menu
  onAddTextNote: () => void;
  onAddChecklist: () => void;
  onOpenPinterestModal: () => void;
  onNavigateToPractice: () => void;
  onOpenMediaDrawer: () => void;
  hasMediaItems: boolean;
  // History
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  // Camera (live store: the zoom readout follows every frame without re-rendering the canvas)
  viewportStore: ViewportStore;
  zoomBounds: { min: number; max: number };
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitSelectedOrAll: () => void;
  onFitAll: () => void;
  // View toggles
  onAutoPack: () => void;
  isSnappingEnabled: boolean;
  onToggleSnapping: () => void;
  isMiniMapOpen: boolean;
  onToggleMiniMap: () => void;
  isZenMode: boolean;
  onToggleZenMode: () => void;
  canvasTheme: CanvasTheme;
  onChangeCanvasTheme: (theme: CanvasTheme) => void;
  navMode: CanvasNavMode;
  onChangeNavMode: (mode: CanvasNavMode) => void;
  onOpenShortcuts: () => void;
  // Save state
  isSaving: boolean;
  saveSuccess: boolean;
  /** The latest save failed; changes are not on disk yet (retrying). */
  saveError?: boolean;
  /** Compact chrome: slide the header out of view (pinned window, cursor away from the top edge). */
  chromeHidden?: boolean;
  /** Working-alongside controls (pin, opacity, click-through, view-only lock). */
  windowControls: CanvasWindowControlsProps;
}

/**
 * Slim top bar: board switcher (+ board management), history, Add menu,
 * zoom stepper, View menu, shortcuts. Tools live in the left rail; selection
 * actions in the floating selection toolbar.
 */
export function CanvasHeaderBar(props: CanvasHeaderBarProps) {
  const {
    canUndo,
    canRedo,
    onUndo,
    onRedo,
    isZenMode,
    onOpenShortcuts,
    chromeHidden,
    windowControls,
  } = props;
  const hidden = isZenMode || Boolean(chromeHidden);

  return (
    <motion.header
      className="rv-canvas-floating-header"
      initial={{ opacity: 0, x: "-50%", y: -16 }}
      animate={{
        opacity: hidden ? 0 : 1,
        y: hidden ? -52 : 0,
        x: "-50%",
        pointerEvents: hidden ? "none" : "auto",
      }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="rv-canvas-header-pill" role="toolbar" aria-label="Canvas workspace toolbar">
        <BoardMenu {...props} />

        <div className="rv-header-divider" />

        <div className="rv-bar-segment">
          <button
            type="button"
            className="rv-bar-btn rv-bar-btn-icon"
            onClick={onUndo}
            disabled={!canUndo}
            title={withShortcut("Undo", "undo")}
            aria-label="Undo"
          >
            <Undo2 size={13} />
          </button>
          <button
            type="button"
            className="rv-bar-btn rv-bar-btn-icon"
            onClick={onRedo}
            disabled={!canRedo}
            title={withShortcut("Redo", "redo")}
            aria-label="Redo"
          >
            <Redo2 size={13} />
          </button>
        </div>

        <div className="rv-header-divider" />

        <AddMenu {...props} />

        <div className="rv-header-divider" />

        <div className="rv-bar-segment">
          <ZoomStepper {...props} />
          <ViewMenu {...props} />
        </div>

        <div className="rv-header-divider" />

        <CanvasWindowControls {...windowControls} />

        <div className="rv-header-divider" />

        <button
          type="button"
          className="rv-bar-btn rv-bar-btn-icon"
          title={`Keyboard Shortcuts (${shortcutLabel("toggleShortcuts")}) • All commands: Ctrl+K`}
          aria-label="Keyboard shortcuts"
          onClick={onOpenShortcuts}
        >
          <Keyboard size={13} />
        </button>
      </div>
    </motion.header>
  );
}

// ── Zoom stepper (subscribes to the live camera) ────────────────────────────

function ZoomStepper({ viewportStore, zoomBounds, onZoomIn, onZoomOut, onResetZoom }: CanvasHeaderBarProps) {
  const { zoom } = useLiveViewport(viewportStore);
  const pct = Math.round(zoom * 100);
  return (
    <div className="rv-bar-stepper">
      <button
        type="button"
        className="rv-bar-btn rv-bar-btn-icon"
        title={withShortcut("Zoom Out", "zoomOut")}
        aria-label="Zoom out"
        onClick={onZoomOut}
        disabled={zoom <= zoomBounds.min + 0.001}
      >
        <ZoomOut size={12} />
      </button>
      <button
        type="button"
        className="rv-zoom-display-btn font-mono"
        title={withShortcut("Reset to 100%", "zoomReset")}
        aria-label={`Zoom ${pct}%, reset to 100%`}
        onClick={onResetZoom}
      >
        {pct}%
      </button>
      <button
        type="button"
        className="rv-bar-btn rv-bar-btn-icon"
        title={withShortcut("Zoom In", "zoomIn")}
        aria-label="Zoom in"
        onClick={onZoomIn}
        disabled={zoom >= zoomBounds.max - 0.001}
      >
        <ZoomIn size={12} />
      </button>
    </div>
  );
}

// ── Board switcher & management ──────────────────────────────────────────

function BoardMenu({
  boards,
  currentBoard,
  onSelectBoard,
  onCreateBoard,
  onDeleteBoard,
  onClearCanvas,
  isSaving,
  saveSuccess,
  saveError,
}: CanvasHeaderBarProps) {
  const [search, setSearch] = useState("");
  const filtered = boards.filter((b) => b.name.toLowerCase().includes(search.toLowerCase()));
  const syncText = isSaving
    ? "Saving…"
    : saveError
      ? "Not saved — retrying"
      : saveSuccess
        ? "Saved"
        : "Synced";
  const nodeCount = currentBoard?.nodes.length || 0;

  return (
    <CanvasDropdown
      label="Boards"
      width={264}
      manageFocus={boards.length <= 4}
      trigger={({ open, triggerProps }) => (
        <button
          type="button"
          {...triggerProps}
          className={`rv-canvas-board-pill-btn ${open ? "rv-bar-btn-open" : ""}`}
          title={`Switch or manage boards • ${syncText}`}
        >
          <span
            className={`rv-board-sync-dot ${
              isSaving ? "rv-board-sync-saving" : saveError ? "rv-board-sync-error" : "rv-board-sync-synced"
            }`}
            aria-label={syncText}
          />
          <span className="rv-board-name-truncate">{currentBoard?.name || "Main Board"}</span>
          <span className="rv-board-count-badge font-mono">{nodeCount}</span>
          <ChevronDown size={12} className={`rv-board-chevron ${open ? "rotate-180" : ""}`} />
        </button>
      )}
    >
      {(close) => (
        <>
          <MenuLabel aside={<span className="font-mono">{syncText}</span>}>
            Boards ({boards.length})
          </MenuLabel>
          {boards.length > 4 && (
            <div className="rv-board-search-wrapper">
              <Search size={12} className="text-[var(--text-tertiary)] shrink-0" />
              <input
                autoFocus
                type="text"
                className="rv-board-search-input"
                placeholder="Filter boards…"
                aria-label="Filter boards"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    close();
                  } else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    focusFirstItem(e.currentTarget.closest('[role="menu"]') as HTMLElement | null);
                  }
                }}
              />
            </div>
          )}
          <div className="rv-cmenu-scroll">
            {filtered.map((b) => (
              <MenuItem
                key={b.id}
                checked={b.id === currentBoard?.id}
                radio
                label={
                  <span className="rv-cmenu-board-row">
                    <span className="truncate">{b.name}</span>
                    <span className="rv-cmenu-board-count font-mono">{b.nodeCount}</span>
                  </span>
                }
                onSelect={() => {
                  onSelectBoard(b.id);
                  close();
                }}
              />
            ))}
            {filtered.length === 0 && <div className="rv-cmenu-empty">No boards match</div>}
          </div>
          <MenuSeparator />
          <MenuItem
            icon={<Plus size={13} />}
            label="New Board…"
            onSelect={() => {
              close();
              onCreateBoard();
            }}
          />
          <MenuSeparator />
          <MenuItem
            icon={<Eraser size={13} />}
            label="Clear Canvas…"
            danger
            disabled={nodeCount === 0}
            onSelect={() => {
              close();
              onClearCanvas();
            }}
          />
          <MenuItem
            icon={<Trash2 size={13} />}
            label="Delete Board…"
            danger
            disabled={!currentBoard}
            onSelect={() => {
              close();
              onDeleteBoard();
            }}
          />
        </>
      )}
    </CanvasDropdown>
  );
}

// ── Add menu ────────────────────────────────────────────────────────────────

function AddMenu({
  onAddTextNote,
  onAddChecklist,
  onOpenPinterestModal,
  onNavigateToPractice,
  onOpenMediaDrawer,
  hasMediaItems,
}: CanvasHeaderBarProps) {
  return (
    <CanvasDropdown
      label="Add to board"
      width={236}
      trigger={({ open, triggerProps }) => (
        <button
          type="button"
          {...triggerProps}
          className={`rv-bar-btn ${open ? "rv-bar-btn-open" : ""}`}
          title="Add notes and references"
        >
          <Plus size={13} />
          <span>Add</span>
          <ChevronDown size={11} className={open ? "rotate-180" : ""} />
        </button>
      )}
    >
      {(close) => (
        <>
          <MenuItem
            icon={<StickyNote size={13} />}
            label="Text Note"
            shortcut={shortcutLabel("addNote")}
            onSelect={() => {
              close();
              onAddTextNote();
            }}
          />
          <MenuItem
            icon={<ListChecks size={13} />}
            label="Checklist"
            shortcut={shortcutLabel("addChecklist")}
            onSelect={() => {
              close();
              onAddChecklist();
            }}
          />
          <MenuItem
            icon={<Layers size={13} />}
            label="From Media Library…"
            onSelect={() => {
              close();
              onOpenMediaDrawer();
            }}
          />
          <MenuItem
            icon={<Pin size={13} />}
            label="Import from Pinterest…"
            onSelect={() => {
              close();
              onOpenPinterestModal();
            }}
          />
          <div className="rv-cmenu-hint" role="presentation">
            <ClipboardPaste size={12} aria-hidden="true" />
            <span>Paste images or text anywhere with Ctrl+V, or drop files onto the canvas.</span>
          </div>
          <MenuSeparator />
          <MenuItem
            icon={<Timer size={13} />}
            label="Practice This Board"
            disabled={!hasMediaItems}
            title={hasMediaItems ? undefined : "Add images to this board to practice with it"}
            onSelect={() => {
              close();
              onNavigateToPractice();
            }}
          />
        </>
      )}
    </CanvasDropdown>
  );
}

// ── View menu ───────────────────────────────────────────────────────────────

function ViewMenu({
  onFitSelectedOrAll,
  onFitAll,
  onResetZoom,
  onAutoPack,
  isSnappingEnabled,
  onToggleSnapping,
  isMiniMapOpen,
  onToggleMiniMap,
  isZenMode,
  onToggleZenMode,
  canvasTheme,
  onChangeCanvasTheme,
  navMode,
  onChangeNavMode,
  currentBoard,
}: CanvasHeaderBarProps) {
  const hasNodes = (currentBoard?.nodes.length || 0) > 0;
  const activeTone = CANVAS_THEME_OPTIONS.find((t) => t.id === canvasTheme);

  return (
    <CanvasDropdown
      label="View options"
      align="end"
      width={252}
      trigger={({ open, triggerProps }) => (
        <button
          type="button"
          {...triggerProps}
          className={`rv-bar-btn ${open ? "rv-bar-btn-open" : ""}`}
          title="View, snapping and canvas surface"
        >
          <SlidersHorizontal size={13} />
          <span>View</span>
          <ChevronDown size={11} className={open ? "rotate-180" : ""} />
        </button>
      )}
    >
      {(close) => (
        <>
          <MenuLabel>Camera</MenuLabel>
          <MenuItem
            icon={<Scan size={13} />}
            label="Frame Selection"
            shortcut={shortcutLabel("frameSelected")}
            onSelect={() => {
              close();
              onFitSelectedOrAll();
            }}
          />
          <MenuItem
            icon={<Maximize2 size={13} />}
            label="Fit All"
            shortcut={shortcutLabel("fitAll")}
            onSelect={() => {
              close();
              onFitAll();
            }}
          />
          <MenuItem
            icon={<span className="rv-cmenu-glyph font-mono">1:1</span>}
            label="Zoom to 100%"
            shortcut={shortcutLabel("zoomReset")}
            onSelect={() => {
              close();
              onResetZoom();
            }}
          />
          <MenuSeparator />
          <MenuLabel>Layout</MenuLabel>
          <MenuItem
            icon={<LayoutGrid size={13} />}
            label="Auto-Pack Board"
            shortcut={shortcutLabel("autoPack")}
            disabled={!hasNodes}
            onSelect={() => {
              close();
              onAutoPack();
            }}
          />
          <MenuItem
            label="Magnetic Snapping"
            shortcut={shortcutLabel("toggleSnapping")}
            checked={isSnappingEnabled}
            onSelect={onToggleSnapping}
          />
          <MenuSeparator />
          <MenuLabel>Interface</MenuLabel>
          <MenuItem
            label="Mini-Map"
            shortcut={shortcutLabel("toggleMinimap")}
            checked={isMiniMapOpen}
            onSelect={onToggleMiniMap}
          />
          <MenuItem
            label="Zen Mode"
            shortcut={shortcutLabel("toggleZen")}
            checked={isZenMode}
            onSelect={() => {
              close();
              onToggleZenMode();
            }}
          />
          <MenuSeparator />
          <MenuLabel>Navigation</MenuLabel>
          <MenuItem
            label="Mouse — wheel zooms"
            radio
            checked={navMode === "mouse"}
            title="Wheel zooms at the cursor • Shift+wheel pans sideways • right-drag or Space+drag pans"
            onSelect={() => onChangeNavMode("mouse")}
          />
          <MenuItem
            label="Trackpad — scroll pans"
            radio
            checked={navMode === "trackpad"}
            title="Two-finger scroll pans • pinch zooms at the cursor"
            onSelect={() => onChangeNavMode("trackpad")}
          />
          <MenuSeparator />
          <MenuLabel aside={activeTone?.label}>Canvas Surface</MenuLabel>
          <div className="rv-cmenu-swatches" role="group" aria-label="Canvas surface tone">
            {CANVAS_THEME_OPTIONS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="menuitemradio"
                aria-checked={canvasTheme === t.id}
                tabIndex={-1}
                className={`rv-cmenu-swatch ${canvasTheme === t.id ? "rv-cmenu-swatch-active" : ""}`}
                title={t.label}
                aria-label={t.label}
                onClick={() => onChangeCanvasTheme(t.id)}
              >
                <span style={{ backgroundColor: t.bg }} />
              </button>
            ))}
          </div>
        </>
      )}
    </CanvasDropdown>
  );
}
