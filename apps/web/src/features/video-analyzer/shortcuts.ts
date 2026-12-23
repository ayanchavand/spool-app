/**
 * Single source of truth for analyzer keyboard shortcuts. The keydown dispatcher and the
 * shortcut cheat sheet both read this table, so labels can never drift from behaviour.
 *
 * Bindings follow the browser player (VideoPlayer) and NLE conventions where they overlap:
 * Space play, J/K/L shuttle, ←/→ frame step, F fullscreen, M mute.
 */

export type ShortcutGroup = "Playback" | "Loops" | "Markers" | "Drawing" | "View" | "General";

/** "draw" = only while drawing, "view" = only outside draw mode, "any" = both. */
export type ShortcutMode = "draw" | "view" | "any";

export type AnalyzerShortcutId =
  // General
  | "help"
  | "save"
  | "undo"
  | "redo"
  | "toggleInspector"
  // Playback
  | "playPause"
  | "shuttleReverse"
  | "shuttlePause"
  | "shuttleForward"
  | "stepBack"
  | "stepForward"
  | "stepBack5"
  | "stepForward5"
  | "goStart"
  | "goEnd"
  | "prevMarked"
  | "nextMarked"
  | "quickFlip"
  | "mute"
  // Loops
  | "loopIn"
  | "loopOut"
  | "toggleLoop"
  | "pingPong"
  | "focusLoop"
  | "exitFocus"
  | "sendToBlender"
  // Markers
  | "markKey"
  | "markBreakdown"
  | "markAnticipation"
  | "markContact"
  // Drawing
  | "enterDraw"
  | "exitDraw"
  | "toolPen"
  | "toolLine"
  | "toolArrow"
  | "toolRect"
  | "toolEllipse"
  | "toolEraser"
  | "toolTrack"
  | "toggleOnion"
  | "toggleSketches"
  | "copyDrawingNext"
  // View
  | "fullscreen"
  | "theater"
  | "cleanMode"
  | "resetZoom"
  | "snapshot"
  | "flipH"
  | "flipV"
  | "grayscale"
  | "pinReference"
  | "viewPanel";

export interface ShortcutDef {
  id: AnalyzerShortcutId;
  group: ShortcutGroup;
  label: string;
  /** Human-readable keys for the cheat sheet. */
  keys: string;
  mode: ShortcutMode;
  match: (e: KeyboardEvent) => boolean;
}

const isMod = (e: KeyboardEvent) => e.ctrlKey || e.metaKey;

/** Plain key with no Ctrl/Cmd/Alt; `shift` must match exactly when given. */
function key(k: string, opts: { shift?: boolean } = {}) {
  const wanted = k.toLowerCase();
  return (e: KeyboardEvent) => {
    if (isMod(e) || e.altKey) return false;
    if (opts.shift !== undefined && e.shiftKey !== opts.shift) return false;
    return e.key.toLowerCase() === wanted;
  };
}

/** Matches by physical code (for digit / punctuation keys that change with Shift). */
function code(c: string, opts: { shift?: boolean } = {}) {
  return (e: KeyboardEvent) => {
    if (isMod(e) || e.altKey) return false;
    if (opts.shift !== undefined && e.shiftKey !== opts.shift) return false;
    return e.code === c;
  };
}

function mod(k: string, opts: { shift?: boolean } = {}) {
  const wanted = k.toLowerCase();
  return (e: KeyboardEvent) => {
    if (!isMod(e) || e.altKey) return false;
    if (opts.shift !== undefined && e.shiftKey !== opts.shift) return false;
    return e.key.toLowerCase() === wanted;
  };
}

const any =
  (...matchers: ((e: KeyboardEvent) => boolean)[]) =>
  (e: KeyboardEvent) =>
    matchers.some((m) => m(e));

export const ANALYZER_SHORTCUTS: ShortcutDef[] = [
  // ── General ──
  { id: "help", group: "General", label: "Keyboard shortcuts", keys: "?", mode: "any", match: (e) => e.key === "?" },
  { id: "save", group: "General", label: "Save annotations", keys: "Ctrl+S", mode: "any", match: mod("s") },
  { id: "undo", group: "General", label: "Undo stroke", keys: "Ctrl+Z", mode: "any", match: mod("z", { shift: false }) },
  { id: "redo", group: "General", label: "Redo stroke", keys: "Ctrl+Shift+Z / Ctrl+Y", mode: "any", match: any(mod("z", { shift: true }), mod("y")) },
  { id: "toggleInspector", group: "General", label: "Show / hide Inspector", keys: "N", mode: "view", match: key("n", { shift: false }) },

  // ── Playback ──
  { id: "playPause", group: "Playback", label: "Play / pause", keys: "Space", mode: "view", match: (e) => !isMod(e) && !e.shiftKey && e.code === "Space" },
  { id: "shuttleReverse", group: "Playback", label: "Play reverse / slower", keys: "J", mode: "view", match: key("j", { shift: false }) },
  { id: "shuttlePause", group: "Playback", label: "Pause (reset speed)", keys: "K", mode: "view", match: key("k", { shift: false }) },
  { id: "shuttleForward", group: "Playback", label: "Play forward / faster", keys: "L", mode: "view", match: key("l", { shift: false }) },
  { id: "stepBack", group: "Playback", label: "Previous frame", keys: "← / ,", mode: "any", match: any(key("arrowleft", { shift: false }), code("Comma", { shift: false })) },
  { id: "stepForward", group: "Playback", label: "Next frame", keys: "→ / .", mode: "any", match: any(key("arrowright", { shift: false }), code("Period", { shift: false })) },
  { id: "stepBack5", group: "Playback", label: "Back 5 frames", keys: "Shift+← / Shift+,", mode: "any", match: any(key("arrowleft", { shift: true }), code("Comma", { shift: true })) },
  { id: "stepForward5", group: "Playback", label: "Forward 5 frames", keys: "Shift+→ / Shift+.", mode: "any", match: any(key("arrowright", { shift: true }), code("Period", { shift: true })) },
  { id: "goStart", group: "Playback", label: "Go to start (of loop)", keys: "Home", mode: "any", match: key("home") },
  { id: "goEnd", group: "Playback", label: "Go to end (of loop)", keys: "End", mode: "any", match: key("end") },
  { id: "prevMarked", group: "Playback", label: "Previous marked frame", keys: "[", mode: "any", match: code("BracketLeft") },
  { id: "nextMarked", group: "Playback", label: "Next marked frame", keys: "]", mode: "any", match: code("BracketRight") },
  { id: "quickFlip", group: "Playback", label: "Quick-flip to last marked frame", keys: "\\", mode: "any", match: code("Backslash") },
  { id: "mute", group: "Playback", label: "Mute / unmute", keys: "M", mode: "view", match: key("m", { shift: false }) },

  // ── Loops ──
  { id: "loopIn", group: "Loops", label: "Set loop in", keys: "I", mode: "view", match: key("i", { shift: false }) },
  { id: "loopOut", group: "Loops", label: "Set loop out", keys: "O", mode: "view", match: key("o", { shift: false }) },
  { id: "toggleLoop", group: "Loops", label: "Toggle loop", keys: "R", mode: "view", match: key("r", { shift: false }) },
  { id: "pingPong", group: "Loops", label: "Ping-pong (yo-yo) loop", keys: "Shift+R", mode: "any", match: key("r", { shift: true }) },
  { id: "focusLoop", group: "Loops", label: "Zoom timeline to loop", keys: "Shift+L", mode: "any", match: key("l", { shift: true }) },
  { id: "exitFocus", group: "Loops", label: "Exit loop zoom / clean mode", keys: "Esc", mode: "view", match: key("escape") },
  { id: "sendToBlender", group: "Loops", label: "Send loop to Blender", keys: "Shift+B", mode: "any", match: key("b", { shift: true }) },

  // ── Markers ──
  { id: "markKey", group: "Markers", label: "Mark key", keys: "1", mode: "any", match: code("Digit1", { shift: false }) },
  { id: "markBreakdown", group: "Markers", label: "Mark breakdown", keys: "2", mode: "any", match: code("Digit2", { shift: false }) },
  { id: "markAnticipation", group: "Markers", label: "Mark anticipation", keys: "3", mode: "any", match: code("Digit3", { shift: false }) },
  { id: "markContact", group: "Markers", label: "Mark contact", keys: "4", mode: "any", match: code("Digit4", { shift: false }) },

  // ── Drawing ──
  { id: "enterDraw", group: "Drawing", label: "Enter draw mode", keys: "D", mode: "view", match: key("d", { shift: false }) },
  { id: "exitDraw", group: "Drawing", label: "Exit draw mode", keys: "D / Esc", mode: "draw", match: any(key("d", { shift: false }), key("escape")) },
  { id: "toolPen", group: "Drawing", label: "Pen", keys: "P / B", mode: "draw", match: any(key("p", { shift: false }), key("b", { shift: false })) },
  { id: "toolLine", group: "Drawing", label: "Line", keys: "L", mode: "draw", match: key("l", { shift: false }) },
  { id: "toolArrow", group: "Drawing", label: "Arrow", keys: "A", mode: "draw", match: key("a", { shift: false }) },
  { id: "toolRect", group: "Drawing", label: "Rectangle", keys: "R", mode: "draw", match: key("r", { shift: false }) },
  { id: "toolEllipse", group: "Drawing", label: "Ellipse", keys: "O", mode: "draw", match: key("o", { shift: false }) },
  { id: "toolEraser", group: "Drawing", label: "Eraser", keys: "E", mode: "draw", match: key("e", { shift: false }) },
  { id: "toolTrack", group: "Drawing", label: "Motion track (click a point per frame)", keys: "X", mode: "draw", match: key("x", { shift: false }) },
  { id: "toggleOnion", group: "Drawing", label: "Toggle onion skin", keys: "S", mode: "draw", match: key("s", { shift: false }) },
  { id: "toggleSketches", group: "Drawing", label: "Show / hide sketches", keys: "V", mode: "draw", match: key("v", { shift: false }) },
  { id: "copyDrawingNext", group: "Drawing", label: "Copy drawing to next frame", keys: "Ctrl+D", mode: "any", match: mod("d", { shift: false }) },

  // ── View ──
  { id: "fullscreen", group: "View", label: "Fullscreen", keys: "F", mode: "view", match: key("f", { shift: false }) },
  { id: "theater", group: "View", label: "Theater mode", keys: "T", mode: "view", match: key("t", { shift: false }) },
  { id: "cleanMode", group: "View", label: "Clean / contemplate mode", keys: "Z", mode: "view", match: key("z", { shift: false }) },
  { id: "resetZoom", group: "View", label: "Reset zoom & pan", keys: "0", mode: "any", match: code("Digit0", { shift: false }) },
  { id: "snapshot", group: "View", label: "Capture frame to library", keys: "C", mode: "view", match: key("c", { shift: false }) },
  { id: "flipH", group: "View", label: "Mirror horizontally", keys: "H", mode: "view", match: key("h", { shift: false }) },
  { id: "flipV", group: "View", label: "Flip vertically", keys: "Shift+H", mode: "view", match: key("h", { shift: true }) },
  { id: "grayscale", group: "View", label: "Value (grayscale) view", keys: "Shift+G", mode: "any", match: key("g", { shift: true }) },
  { id: "pinReference", group: "View", label: "Pin / unpin reference frame", keys: "Shift+P", mode: "any", match: key("p", { shift: true }) },
  { id: "viewPanel", group: "View", label: "Open View settings", keys: "G", mode: "view", match: key("g", { shift: false }) },
];

export const SHORTCUT_GROUP_ORDER: ShortcutGroup[] = ["Playback", "Loops", "Markers", "Drawing", "View", "General"];

/** Cheat-sheet lookup: "Play / pause (Space)". */
export function shortcutHint(id: AnalyzerShortcutId): string {
  const def = ANALYZER_SHORTCUTS.find((s) => s.id === id);
  return def ? def.keys : "";
}

/** Finds the first shortcut matching the event for the current mode. */
export function matchShortcut(e: KeyboardEvent, isDrawMode: boolean): ShortcutDef | undefined {
  // Draw-mode bindings win over view bindings that share a key (R, L, O, D...).
  const modeOrder: ShortcutMode[] = isDrawMode ? ["draw", "any"] : ["view", "any"];
  for (const mode of modeOrder) {
    const hit = ANALYZER_SHORTCUTS.find((s) => s.mode === mode && s.match(e));
    if (hit) return hit;
  }
  return undefined;
}
