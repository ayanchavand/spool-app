/**
 * Canvas command registry — the single source of truth for every canvas action's
 * label, keyboard binding(s) and availability.
 *
 * Consumers:
 *  - PureRefCanvas keyboard handler  → `findCommandForEvent`
 *  - CanvasShortcutModal cheat sheet → `getShortcutSections`
 *  - Tooltips / context menu labels  → `shortcutLabel`, `withShortcut`
 *  - App command palette (Ctrl+K)    → `paletteCommands`
 *
 * Bindings are matched in array order, so when two commands share a key
 * (e.g. H = flip vs. pan tool) the one listed first wins if its `when` passes.
 */

export type CanvasCommandId =
  // History & clipboard
  | "undo"
  | "redo"
  | "duplicate"
  | "delete"
  | "selectAll"
  // View
  | "zoomIn"
  | "zoomOut"
  | "zoomReset"
  | "frameSelected"
  | "fitAll"
  | "toggleZen"
  | "toggleMinimap"
  | "toggleShortcuts"
  // Working alongside another app (desktop shell) & view-only lock
  | "pinOnTop"
  | "toggleClickThrough"
  | "toggleViewOnly"
  | "togglePanTool"
  | "selectTool"
  // Study tools
  | "focusReference"
  | "compareTwo"
  | "compareOverlay"
  | "toggleBoardGrayscale"
  | "findOnBoard"
  | "exportPng"
  | "copyImage"
  | "findMissingMedia"
  | "playPauseVideo"
  | "toggleAllVideos"
  | "stepFrameBack"
  | "stepFrameForward"
  | "cycleVideoSpeed"
  | "toggleVideoMute"
  | "setLoopIn"
  | "setLoopOut"
  | "clearLoop"
  // Tools & insert
  | "addNote"
  | "addChecklist"
  | "toggleArrowTool"
  | "connectSelected"
  | "toggleEyedropper"
  | "extractPalette"
  // Layout
  | "autoPack"
  | "toggleSnapping"
  | "group"
  | "ungroup"
  | "distributeH"
  | "distributeV"
  | "nudge"
  | "toggleLock"
  | "bringToFront"
  | "sendToBack"
  // Transform & artist checks
  | "toggleCrop"
  | "applyCrop"
  | "resetCrop"
  | "rotateCW"
  | "rotateStepCCW"
  | "rotateStepCW"
  | "rotate90CCW"
  | "rotate90CW"
  | "flipH"
  | "flipV"
  | "toggleGrayscale"
  | "toggleHighContrast"
  | "toggleInvert"
  // Board (palette only)
  | "newBoard"
  | "importPinterest"
  | "practiceBoard"
  | "clearCanvas"
  | "deleteBoard";

export type CanvasCommandSection = "view" | "history" | "insert" | "layout" | "transform" | "study" | "board";

export interface KeyBinding {
  /** Compared against `KeyboardEvent.key` (case-insensitive for letters). */
  key?: string;
  /** Compared against `KeyboardEvent.code` — use for layout-sensitive symbols like brackets. */
  code?: string;
  /** Ctrl on Windows/Linux, ⌘ on macOS. */
  mod?: boolean;
  /** `true` = required, `false`/undefined = must not be held, `"any"` = ignored. */
  shift?: boolean | "any";
  alt?: boolean;
}

export interface CanvasCommandContext {
  selectedCount: number;
  /** Selection contains at least one image/video. */
  selectionHasMedia: boolean;
  /** Exactly one node selected and it is an image/video. */
  singleMediaSelected: boolean;
  isCropping: boolean;
  hasNodes: boolean;
  hasBoard: boolean;
  /** Running inside the Tauri desktop shell (window controls available). */
  isDesktop: boolean;
  /** Board-level view-only lock is on: edits are blocked, navigation is not. */
  viewOnly: boolean;
  /** Exactly one node selected (any type). */
  singleSelected: boolean;
  /** Exactly two image/video nodes selected. */
  twoMediaSelected: boolean;
  /** Selection contains a video node. */
  selectionHasVideo: boolean;
  /** Board contains at least one video node. */
  boardHasVideo: boolean;
  /** Selection contains a video or GIF node (both can play/pause). */
  selectionHasPlayable: boolean;
  /** Board contains at least one video or GIF node. */
  boardHasPlayable: boolean;
  /** An arrow (edge) is selected. */
  edgeSelected: boolean;
}

/**
 * Commands that stay available while the view-only lock is on: navigation,
 * focus/inspection and window controls. Everything else mutates the board.
 */
export const VIEW_ONLY_ALLOWED: ReadonlySet<CanvasCommandId> = new Set<CanvasCommandId>([
  "selectAll",
  "zoomIn",
  "zoomOut",
  "zoomReset",
  "frameSelected",
  "fitAll",
  "toggleZen",
  "toggleMinimap",
  "toggleShortcuts",
  "pinOnTop",
  "toggleClickThrough",
  "toggleViewOnly",
  "togglePanTool",
  "selectTool",
  "practiceBoard",
  "focusReference",
  "compareTwo",
  "compareOverlay",
  "toggleBoardGrayscale",
  "findOnBoard",
  "exportPng",
  "copyImage",
  "playPauseVideo",
  "toggleAllVideos",
  "stepFrameBack",
  "stepFrameForward",
  "cycleVideoSpeed",
  "toggleVideoMute",
  "setLoopIn",
  "setLoopOut",
  "clearLoop",
]);

export interface CanvasCommandDef {
  id: CanvasCommandId;
  /** Short action label (palette, tooltips, context menu). */
  label: string;
  /** Longer cheat-sheet description; defaults to `label`. */
  description?: string;
  section: CanvasCommandSection;
  bindings?: KeyBinding[];
  /** Overrides the cheat-sheet key chips (e.g. "Arrow Keys"). */
  displayKeys?: string[];
  /** Whether the command is currently applicable. Defaults to always. */
  when?: (ctx: CanvasCommandContext) => boolean;
  /** Hide from the Ctrl+K palette (e.g. nudge, which needs a direction). Default: shown. */
  hideFromPalette?: boolean;
  /** Hide from the cheat sheet (e.g. a second label for a shared key). Default: shown if bound. */
  hideFromCheatSheet?: boolean;
}

const hasSelection = (c: CanvasCommandContext) => c.selectedCount > 0;
const hasMedia = (c: CanvasCommandContext) => c.selectionHasMedia;
const notCropping = (c: CanvasCommandContext) => !c.isCropping;

export const CANVAS_COMMANDS: CanvasCommandDef[] = [
  // ── History & clipboard ────────────────────────────────────────────────
  {
    id: "redo",
    label: "Redo",
    section: "history",
    bindings: [{ key: "z", mod: true, shift: true }, { key: "y", mod: true }],
  },
  { id: "undo", label: "Undo", section: "history", bindings: [{ key: "z", mod: true }] },
  {
    id: "duplicate",
    label: "Duplicate Selection",
    description: "Duplicate selection (Alt+Drag clones while dragging)",
    section: "history",
    bindings: [{ key: "d", mod: true }],
    when: hasSelection,
  },
  {
    id: "copyImage",
    label: "Copy Selection as Image",
    description: "Copy the selection to the clipboard as a PNG image",
    section: "history",
    bindings: [{ key: "c", mod: true }],
    when: hasSelection,
  },
  {
    id: "exportPng",
    label: "Export as PNG…",
    description: "Export the selection (or whole board) as a PNG image",
    section: "history",
    bindings: [{ key: "e", mod: true, shift: true }],
    when: (c) => c.hasNodes,
  },
  {
    id: "selectAll",
    label: "Select All",
    section: "history",
    bindings: [{ key: "a", mod: true }],
    when: (c) => c.hasNodes,
  },
  {
    id: "delete",
    label: "Delete Selection",
    section: "history",
    bindings: [{ key: "Delete" }, { key: "Backspace" }],
    when: (c) => hasSelection(c) || c.edgeSelected,
  },

  // ── Layout (mod combos first so they win over bare letters) ───────────
  {
    id: "extractPalette",
    label: "Extract Color Palette",
    description: "Extract harmonic color palette card",
    section: "insert",
    bindings: [{ key: "p", mod: true, alt: true }],
    when: (c) => c.singleMediaSelected,
  },
  {
    id: "autoPack",
    label: "Auto-Pack Layout",
    description: "Auto-pack selection (or whole board) neatly",
    section: "layout",
    bindings: [{ key: "p", mod: true }],
    when: (c) => c.hasNodes,
  },
  {
    id: "bringToFront",
    label: "Bring to Front",
    section: "layout",
    bindings: [{ code: "BracketRight", mod: true, shift: true }],
    when: hasSelection,
  },
  {
    id: "sendToBack",
    label: "Send to Back",
    section: "layout",
    bindings: [{ code: "BracketLeft", mod: true, shift: true }],
    when: hasSelection,
  },

  // ── View ───────────────────────────────────────────────────────────────
  {
    id: "pinOnTop",
    label: "Pin Window on Top",
    description: "Keep this window above other apps (desktop)",
    section: "view",
    bindings: [{ key: "p", alt: true }],
    when: (c) => c.isDesktop,
  },
  {
    id: "toggleClickThrough",
    label: "Toggle Click-Through",
    description: "Let mouse clicks pass through the window (desktop; exit with the global shortcut)",
    section: "view",
    bindings: [{ key: "t", alt: true }],
    when: (c) => c.isDesktop,
  },
  {
    id: "toggleViewOnly",
    label: "Toggle View-Only Lock",
    description: "Block edits (drag, resize, delete, drop); pan, zoom and focus still work",
    section: "view",
    bindings: [{ key: "l", alt: true }],
  },
  {
    id: "toggleZen",
    label: "Toggle Zen Mode",
    description: "Toggle Zen mode (hide all chrome)",
    section: "view",
    bindings: [{ key: "Tab" }],
  },
  {
    id: "toggleMinimap",
    label: "Toggle Mini-Map",
    section: "view",
    bindings: [{ key: "m" }],
  },
  {
    id: "toggleShortcuts",
    label: "Keyboard Shortcuts",
    description: "Open this cheat sheet",
    section: "view",
    bindings: [{ key: "?", shift: "any" }],
  },
  {
    id: "zoomIn",
    label: "Zoom In",
    section: "view",
    bindings: [{ key: "=", shift: "any" }, { key: "+", shift: "any" }],
  },
  { id: "zoomOut", label: "Zoom Out", section: "view", bindings: [{ key: "-" }] },
  {
    id: "zoomReset",
    label: "Zoom to 100%",
    section: "view",
    bindings: [{ key: "0" }],
  },
  {
    id: "fitAll",
    label: "Fit All to Screen",
    section: "view",
    bindings: [{ key: "f", shift: true }],
    when: notCropping,
  },
  {
    id: "focusReference",
    label: "Focus Reference",
    description: "Fit one reference and dim the rest (Esc returns)",
    section: "study",
    bindings: [{ key: "f" }],
    when: (c) => c.singleSelected && !c.isCropping,
  },
  {
    id: "frameSelected",
    label: "Frame Selected",
    description: "Frame selection (or fit all when nothing is selected)",
    section: "view",
    bindings: [{ key: "f" }],
    when: notCropping,
  },

  // ── Study tools ────────────────────────────────────────────────────────
  {
    id: "compareTwo",
    label: "Compare Two Side by Side",
    description: "Compare two selected references side by side (Esc exits)",
    section: "study",
    bindings: [{ key: "c" }],
    when: (c) => c.twoMediaSelected,
  },
  {
    id: "compareOverlay",
    label: "Compare Two as Overlay",
    description: "Overlay two selected references at 50% with a wipe slider",
    section: "study",
    bindings: [{ key: "c", shift: true }],
    when: (c) => c.twoMediaSelected,
  },
  {
    id: "toggleBoardGrayscale",
    label: "Board-Wide Grayscale Check",
    description: "Check values of the whole board (view only, not saved)",
    section: "study",
    bindings: [{ key: "g", alt: true, shift: true }],
    when: (c) => c.hasNodes,
  },
  {
    id: "findOnBoard",
    label: "Find on Board",
    description: "Find nodes by filename or tag (Enter cycles matches)",
    section: "study",
    bindings: [{ key: "f", mod: true }],
    when: (c) => c.hasNodes,
  },
  {
    id: "findMissingMedia",
    label: "Find Missing Media…",
    description: "Match missing references to library files by filename",
    section: "board",
    when: (c) => c.hasNodes,
  },
  {
    id: "playPauseVideo",
    label: "Play / Pause Video or GIF",
    section: "study",
    bindings: [{ key: "k" }],
    when: (c) => c.selectionHasPlayable,
  },
  {
    id: "toggleAllVideos",
    label: "Pause / Play All Videos and GIFs",
    section: "study",
    bindings: [{ key: "k", shift: true }],
    when: (c) => c.boardHasPlayable,
  },
  {
    id: "stepFrameBack",
    label: "Step Frame Back",
    description: "Step video back one frame (24 fps unless known)",
    section: "study",
    bindings: [{ key: "," }],
    displayKeys: [",", "."],
    when: (c) => c.selectionHasVideo,
  },
  {
    id: "stepFrameForward",
    label: "Step Frame Forward",
    section: "study",
    bindings: [{ key: "." }],
    hideFromCheatSheet: true,
    when: (c) => c.selectionHasVideo,
  },
  {
    id: "cycleVideoSpeed",
    label: "Cycle Video Speed (0.25x / 0.5x / 1x)",
    section: "study",
    bindings: [{ key: "j" }],
    when: (c) => c.selectionHasVideo,
  },
  {
    id: "toggleVideoMute",
    label: "Mute / Unmute Video",
    section: "study",
    bindings: [{ key: "n" }],
    when: (c) => c.selectionHasVideo,
  },
  {
    id: "setLoopIn",
    label: "Set Loop In-Point",
    description: "Set loop in-point at the playhead",
    section: "study",
    bindings: [{ code: "BracketLeft", alt: true }],
    when: (c) => c.selectionHasVideo,
  },
  {
    id: "setLoopOut",
    label: "Set Loop Out-Point",
    description: "Set loop out-point at the playhead",
    section: "study",
    bindings: [{ code: "BracketRight", alt: true }],
    when: (c) => c.selectionHasVideo,
  },
  {
    id: "clearLoop",
    label: "Clear Loop Points",
    section: "study",
    when: (c) => c.selectionHasVideo,
  },

  // ── Transform & crop (crop-mode keys before their normal meaning) ─────
  {
    id: "applyCrop",
    label: "Apply Crop",
    description: "Apply crop (in crop mode)",
    section: "transform",
    bindings: [{ key: "Enter" }],
    when: (c) => c.isCropping,
    hideFromPalette: true,
  },
  {
    id: "resetCrop",
    label: "Reset Crop",
    description: "Reset crop to full frame (in crop mode)",
    section: "transform",
    bindings: [{ key: "r" }],
    when: (c) => c.isCropping,
  },
  {
    id: "toggleCrop",
    label: "Crop Media",
    description: "Crop & trim mode (drag edges / pan image)",
    section: "transform",
    bindings: [{ key: "e" }],
    when: (c) => c.singleMediaSelected,
  },
  {
    id: "rotateCW",
    label: "Rotate 90° Clockwise",
    section: "transform",
    bindings: [{ key: "r" }],
    when: (c) => hasSelection(c) && notCropping(c),
  },
  {
    id: "rotate90CCW",
    label: "Rotate 90° Counter-Clockwise",
    section: "transform",
    bindings: [{ code: "BracketLeft", shift: true }],
    when: hasSelection,
    hideFromCheatSheet: true,
  },
  {
    id: "rotate90CW",
    label: "Rotate 90° Clockwise (step)",
    section: "transform",
    bindings: [{ code: "BracketRight", shift: true }],
    when: hasSelection,
    hideFromPalette: true,
    hideFromCheatSheet: true,
  },
  {
    id: "rotateStepCCW",
    label: "Rotate 15° Counter-Clockwise",
    description: "Rotate 15° step (Shift: 90°)",
    section: "transform",
    bindings: [{ code: "BracketLeft" }],
    displayKeys: ["[", "]"],
    when: hasSelection,
  },
  {
    id: "rotateStepCW",
    label: "Rotate 15° Clockwise",
    section: "transform",
    bindings: [{ code: "BracketRight" }],
    when: hasSelection,
    hideFromCheatSheet: true,
  },
  {
    id: "distributeH",
    label: "Distribute Horizontally",
    description: "Distribute horizontally (3+ items)",
    section: "layout",
    bindings: [{ key: "h", shift: true }],
    when: (c) => c.selectedCount >= 3,
  },
  {
    id: "distributeV",
    label: "Distribute Vertically",
    description: "Distribute vertically (3+ items)",
    section: "layout",
    bindings: [{ key: "v", shift: true }],
    when: (c) => c.selectedCount >= 3,
  },
  {
    id: "flipH",
    label: "Flip Horizontal",
    description: "Flip horizontal (with media selected)",
    section: "transform",
    bindings: [{ key: "h" }],
    when: hasMedia,
  },
  {
    id: "flipV",
    label: "Flip Vertical",
    description: "Flip vertical (with media selected)",
    section: "transform",
    bindings: [{ key: "v" }],
    when: hasMedia,
  },
  {
    id: "togglePanTool",
    label: "Toggle Hand / Pan Tool",
    description: "Toggle Hand / Pan tool (when no media is selected)",
    section: "view",
    bindings: [{ key: "h" }],
  },
  {
    id: "selectTool",
    label: "Select Tool",
    description: "Select / marquee tool (when no media is selected)",
    section: "view",
    bindings: [{ key: "v" }],
  },
  {
    id: "toggleGrayscale",
    label: "Toggle Grayscale",
    description: "Toggle grayscale value check",
    section: "transform",
    bindings: [{ key: "g", alt: true }],
    when: hasMedia,
  },
  {
    id: "toggleHighContrast",
    label: "Toggle High Contrast",
    description: "Toggle high-contrast value check",
    section: "transform",
    bindings: [{ key: "c", alt: true }],
    when: hasMedia,
  },
  {
    id: "toggleInvert",
    label: "Toggle Invert Colors",
    description: "Toggle invert color check",
    section: "transform",
    bindings: [{ key: "i", alt: true }],
    when: hasMedia,
  },

  // ── Layout & grouping ─────────────────────────────────────────────────
  {
    id: "ungroup",
    label: "Ungroup Selection",
    section: "layout",
    bindings: [{ key: "g", shift: true }],
    when: hasSelection,
  },
  {
    id: "group",
    label: "Group Selection",
    description: "Group selection into a labeled frame",
    section: "layout",
    bindings: [{ key: "g" }],
    when: hasSelection,
  },
  {
    id: "toggleLock",
    label: "Lock / Unlock Selection",
    section: "layout",
    bindings: [{ key: "l" }],
    when: hasSelection,
  },
  {
    id: "toggleSnapping",
    label: "Toggle Magnetic Snapping",
    section: "layout",
    bindings: [{ key: "s" }],
  },
  {
    id: "nudge",
    label: "Nudge Selection",
    description: "Nudge selection 1px (Shift: 10px)",
    section: "layout",
    bindings: [
      { key: "ArrowUp", shift: "any" },
      { key: "ArrowDown", shift: "any" },
      { key: "ArrowLeft", shift: "any" },
      { key: "ArrowRight", shift: "any" },
    ],
    displayKeys: ["Arrow Keys"],
    when: hasSelection,
    hideFromPalette: true,
  },

  // ── Tools & insert ────────────────────────────────────────────────────
  {
    id: "addNote",
    label: "Add Text Note",
    description: "Add a text note at the view center",
    section: "insert",
    bindings: [{ key: "t" }],
    when: (c) => c.hasBoard,
  },
  {
    id: "addChecklist",
    label: "Add Checklist",
    description: "Add a checklist at the view center",
    section: "insert",
    bindings: [{ key: "t", shift: true }],
    when: (c) => c.hasBoard,
  },
  {
    id: "toggleArrowTool",
    label: "Arrow Tool",
    description: "Arrow tool: drag from one item to another to connect them",
    section: "insert",
    bindings: [{ key: "a" }],
    when: (c) => c.hasBoard,
  },
  {
    id: "connectSelected",
    label: "Connect Selected with Arrows",
    description: "Chain-connect the selected items in selection order",
    section: "insert",
    when: (c) => c.selectedCount >= 2,
  },
  {
    id: "toggleEyedropper",
    label: "Color Eyedropper",
    description: "Color eyedropper (sample hex)",
    section: "insert",
    bindings: [{ key: "i" }],
  },

  // ── Board (palette only) ──────────────────────────────────────────────
  { id: "newBoard", label: "New Board…", section: "board" },
  { id: "importPinterest", label: "Import from Pinterest…", section: "board" },
  {
    id: "practiceBoard",
    label: "Practice This Board",
    section: "board",
    when: (c) => c.hasNodes,
  },
  {
    id: "clearCanvas",
    label: "Clear Canvas…",
    section: "board",
    when: (c) => c.hasNodes,
  },
  {
    id: "deleteBoard",
    label: "Delete Board…",
    section: "board",
    when: (c) => c.hasBoard,
  },
];

const COMMANDS_BY_ID = new Map(CANVAS_COMMANDS.map((c) => [c.id, c]));

export function getCanvasCommand(id: CanvasCommandId): CanvasCommandDef {
  const cmd = COMMANDS_BY_ID.get(id);
  if (!cmd) throw new Error(`Unknown canvas command: ${id}`);
  return cmd;
}

// ── Matching ───────────────────────────────────────────────────────────────

function isMac(): boolean {
  return typeof navigator !== "undefined" && /Mac|iPod|iPhone|iPad/.test(navigator.userAgent);
}

export function matchesBinding(e: KeyboardEvent, b: KeyBinding): boolean {
  const mod = e.ctrlKey || e.metaKey;
  if (Boolean(b.mod) !== mod) return false;
  if (Boolean(b.alt) !== e.altKey) return false;
  if (b.shift !== "any" && Boolean(b.shift) !== e.shiftKey) return false;

  if (b.code) return e.code === b.code;
  if (!b.key) return false;

  if (b.key.length === 1 && /[a-z]/i.test(b.key)) {
    // Letters: compare case-insensitively; with Alt held (macOS Option rewrites e.key)
    // fall back to the physical key code.
    if (e.key.toLowerCase() === b.key.toLowerCase()) return true;
    return e.altKey && e.code === `Key${b.key.toUpperCase()}`;
  }
  return e.key === b.key;
}

/** First command whose binding matches the event and whose `when` passes. */
export function findCommandForEvent(
  e: KeyboardEvent,
  ctx: CanvasCommandContext
): CanvasCommandDef | undefined {
  for (const cmd of CANVAS_COMMANDS) {
    if (!cmd.bindings) continue;
    if (!cmd.bindings.some((b) => matchesBinding(e, b))) continue;
    if (cmd.when && !cmd.when(ctx)) continue;
    return cmd;
  }
  return undefined;
}

// ── Display ────────────────────────────────────────────────────────────────

const CODE_LABELS: Record<string, string> = {
  BracketLeft: "[",
  BracketRight: "]",
};

const KEY_LABELS: Record<string, string> = {
  Delete: "Del",
  Backspace: "Backspace",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Enter: "Enter",
  Tab: "Tab",
};

/** Key chips for one binding, e.g. `["Ctrl", "Shift", "Z"]`. */
export function bindingKeys(b: KeyBinding): string[] {
  const keys: string[] = [];
  if (b.mod) keys.push(isMac() ? "⌘" : "Ctrl");
  if (b.alt) keys.push(isMac() ? "⌥" : "Alt");
  if (b.shift === true) keys.push("Shift");
  const main = b.code
    ? CODE_LABELS[b.code] ?? b.code
    : b.key
      ? KEY_LABELS[b.key] ?? (b.key.length === 1 ? b.key.toUpperCase() : b.key)
      : "";
  if (main) keys.push(main);
  return keys;
}

/** Primary shortcut as text, e.g. "Ctrl+Shift+Z"; empty string when unbound. */
export function shortcutLabel(id: CanvasCommandId): string {
  const cmd = COMMANDS_BY_ID.get(id);
  if (!cmd) return "";
  if (cmd.displayKeys) return cmd.displayKeys.join(" / ");
  const first = cmd.bindings?.[0];
  return first ? bindingKeys(first).join("+") : "";
}

/** `"Label (Shortcut)"`, or just the label when the command is unbound. */
export function withShortcut(label: string, id: CanvasCommandId): string {
  const s = shortcutLabel(id);
  return s ? `${label} (${s})` : label;
}

// ── Cheat sheet ────────────────────────────────────────────────────────────

export interface ShortcutRow {
  keys: string[];
  description: string;
}

export interface ShortcutSectionData {
  section: CanvasCommandSection | "pointer";
  title: string;
  items: ShortcutRow[];
}

const SECTION_TITLES: Record<CanvasCommandSection | "pointer", string> = {
  pointer: "Mouse & Touch",
  view: "Navigation & View",
  history: "History & Clipboard",
  insert: "Tools & Insert",
  layout: "Layout & Grouping",
  transform: "Transforms & Artist Checks",
  study: "Study Tools",
  board: "Board",
};

/** Pointer gestures aren't commands but belong on the cheat sheet. */
const POINTER_ROWS: ShortcutRow[] = [
  { keys: ["RMB", "Drag"], description: "Pan canvas" },
  { keys: ["Space", "Drag"], description: "Pan canvas" },
  { keys: ["Wheel"], description: "Zoom at cursor" },
  { keys: ["2-Finger"], description: "Pan and pinch-to-zoom" },
  { keys: ["Alt", "Drag"], description: "Clone & drag duplicate" },
  { keys: ["Shift", "Click"], description: "Add to / remove from selection" },
  { keys: ["Ctrl", "V"], description: "Paste image / text at cursor" },
];

export function getShortcutSections(): ShortcutSectionData[] {
  const order: (CanvasCommandSection | "pointer")[] = [
    "view",
    "pointer",
    "history",
    "insert",
    "layout",
    "transform",
    "study",
  ];
  return order.map((section) => {
    if (section === "pointer") {
      return { section, title: SECTION_TITLES.pointer, items: POINTER_ROWS };
    }
    const items: ShortcutRow[] = [];
    for (const cmd of CANVAS_COMMANDS) {
      if (cmd.section !== section || cmd.hideFromCheatSheet || !cmd.bindings?.length) continue;
      if (cmd.displayKeys) {
        items.push({ keys: cmd.displayKeys, description: cmd.description ?? cmd.label });
        continue;
      }
      const first = cmd.bindings[0];
      if (!first) continue;
      items.push({ keys: bindingKeys(first), description: cmd.description ?? cmd.label });
    }
    return { section, title: SECTION_TITLES[section], items };
  });
}

export function sectionTitle(section: CanvasCommandSection): string {
  return SECTION_TITLES[section];
}

/** Commands to list in the Ctrl+K palette for the current canvas state. */
export function paletteCommands(ctx: CanvasCommandContext): CanvasCommandDef[] {
  return CANVAS_COMMANDS.filter((c) => !c.hideFromPalette && (!c.when || c.when(ctx)));
}
