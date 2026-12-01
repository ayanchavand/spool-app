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
  | "togglePanTool"
  | "selectTool"
  // Tools & insert
  | "addNote"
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

export type CanvasCommandSection = "view" | "history" | "insert" | "layout" | "transform" | "board";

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
}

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
    when: hasSelection,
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
    id: "frameSelected",
    label: "Frame Selected",
    description: "Frame selection (or fit all when nothing is selected)",
    section: "view",
    bindings: [{ key: "f" }],
    when: notCropping,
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
