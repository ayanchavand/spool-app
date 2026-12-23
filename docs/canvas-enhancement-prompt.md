# Prompt: PureRef canvas — workflow enhancements

You are working on the SPOOL / Reference Vault canvas (`apps/web/src/features/canvas/`, entry `PureRefCanvas.tsx`). Read `CLAUDE.md` and section 5 of `features.md` first.

## Who uses this and why

A reference board is not a place to make things. It is a **second monitor for the artist's eyes while they work in another app** (Blender, Krita, Photoshop, an animation tool). The board's job is to:

1. **Sit next to or on top of the work** without getting in the way.
2. **Let the artist study a reference closely**: zoom into detail, isolate one image, compare two, step through motion frame by frame, check values and proportions.
3. **Stay connected to the library** the reference came from, so the artist can trace it back, retag it, or find more like it.
4. **Stay fast** at 100–300 large references.
5. **Leave the board** as a shareable image when needed (to a client, a team, or a print).

Every change must serve one of those five jobs. Do **not** add general whiteboard/Figma features (shapes, connectors, rich-text documents, comments, collaboration, templates). If a feature can't be tied to a job above, leave it out.

## What already exists (don't rebuild)

Infinite pan/zoom, minimap, zen mode, culling of off-screen nodes, image/video/GIF/text/palette nodes, crop, rotate, flip, grayscale/contrast/invert per node, opacity, lock, z-order, groups (collapsible frames), align/distribute/normalize, auto-pack, snapping, eyedropper, palette extraction, clip drawer, OS/browser drag-drop, paste, URL paste, Pinterest import, Send to Blender, Practice This Board, undo/redo, debounced autosave, a command registry (`canvasCommands.ts`) with shortcuts, a context menu, a selection toolbar and a tool rail. The Tauri shell already has `toggle_always_on_top` / `is_always_on_top` commands (`apps/desktop/src-tauri/src/lib.rs`), but the canvas doesn't use them.

## Gaps to close, in priority order

Before building each item, confirm in the code that it's really missing. If part of it exists, extend that code instead of duplicating it.

### P1. Working-alongside mode (job 1). Desktop only, gated by `isTauri()`.
- **Pin on top**: a canvas header and command (`pinOnTop`) that calls the existing `toggle_always_on_top`. Show its state in the header.
- **Window opacity**: a slider (30–100%) that sets the window's opacity. Add a Tauri command if needed.
- **Click-through**: a toggle that calls `set_ignore_cursor_events`. Because the window then ignores the mouse, it must turn off through a **global shortcut** (register it with the Tauri global-shortcut plugin). Show a persistent on-screen hint that names that shortcut.
- **View-only lock**: a board-level lock that turns off drag, resize, delete and drop but still allows pan, zoom and focus. This prevents accidental edits while the artist is glancing back and forth.
- **Compact chrome**: when pinned, auto-hide the header, tool rail and selection toolbar until the cursor nears the top edge. Reuse zen mode's logic.
- In browser/Docker these controls are hidden. Only view-only lock still works there.

### P2. Study tools (job 2)
- **Focus a reference**: double-click (or `F` with one item selected) animates the camera to fit that node and dims everything else. `Esc` returns to the previous viewport. Use `useEscapeLayer`.
- **Compare two**: with exactly two nodes selected, a command places them side by side, matched in height, in a temporary focus view. The command should also offer an "overlay" mode: one node on top of the other at 50% opacity, with a wipe slider. Nothing changes on the board itself; `Esc` exits.
- **Video references as study material.** Video nodes today are `autoPlay muted loop` with no controls (`CanvasNodeComponent.tsx` ~line 903). Add:
  - per-node play/pause, and a "pause all / play all" command;
  - hover scrubber, plus frame step on `,` / `.` while a video node is selected (assume 24 fps unless metadata says otherwise);
  - playback speed (0.25×, 0.5×, 1×);
  - **loop in/out points** stored on the node, so an animator can loop just the 12 frames that matter;
  - mute/unmute.

  Persist `playbackRate`, `loopStart`, `loopEnd`, `paused` and `muted` on the node.
- Keep artist checks per node. Add one **board-wide grayscale toggle** (a view setting, not saved per node) so the artist can check the values of the whole board at once.

### P3. Library connection (job 3)
- Context-menu items on media nodes: **Open in Lightbox** (reuse `MediaLightbox`), **Reveal in Media Organizer** (navigate through `lib/router.ts`), and **Show in file manager** (desktop only).
- **Hover info**: after a short delay, show filename, tags and rating from the sidecar data, through the existing queries in `lib/queries.ts`. Never block rendering on this.
- **Find on board**: `Ctrl+F` opens a small search by filename or tag. It highlights the matching nodes and cycles the camera through them.
- **Relink missing media**: the "Media missing" placeholder already exists. Add a **Relink…** action that lets the user choose a file from the library. Also add a board-level "Find missing" action that tries to match missing files by filename across the library and asks before relinking. Server paths must go through `isContained`.

### P4. Performance at scale (job 4)
- Images always load the full-resolution `/api/media` URL. Add **level of detail**: when a node's size on screen is below a threshold (about 400 px on its long edge, times devicePixelRatio), use `buildThumbnailUrl` (`/api/media/thumbnail`). Switch to the full image when the user zooms in, with no flash: keep the thumbnail visible until the full image has decoded.
- Pause videos that are culled or far off screen, and resume them when they come back.
- Measure before and after with a board of 200+ large images: time to first paint, and pan/zoom frame rate (Chrome performance panel or a simple rAF frame counter). Report the numbers.

### P5. Output (job 5)
- **Export board or selection as PNG**, at 1×/2× scale, with or without the canvas background, honoring crop, rotation, flips, filters and opacity. Draw to an offscreen `<canvas>`. Videos export their current frame. On desktop, save through the Tauri dialog; in the browser, download the file.
- **Copy selection as image** to the clipboard.

## Constraints

- Every new action goes through the `canvasCommands.ts` registry. That keeps shortcuts, tooltips, the context menu and the shortcut modal in sync. Check that new keys don't clash with existing bindings.
- Every board mutation goes through `useCanvasHistory`, so it can be undone. View-only state (focus, compare, board-wide grayscale, click-through, find highlights) is **not** saved and **not** in history.
- New persisted node fields must be added in **both** `packages/shared/src/types/canvas.ts` and the Go `CanvasNode` struct in `apps/server/pkg/models/types.go`. Go silently drops unknown JSON fields, so a field missing on the Go side is lost on save. Use optional or pointer fields so old boards still load.
- Keep `CanvasNodeComponent`'s memo comparator correct when adding props or fields.
- Browser/Docker mode must degrade cleanly: hide desktop-only controls, never throw.
- Match the existing UI language: the tool rail, selection toolbar and context menu styles. Don't add new top-level panels.
- Ship in phases P1→P5. After each phase run `npm run typecheck` and `cd apps/server && go test ./...` (only compile/type checks during the phases). After the last phase, do one full manual pass in the app.
- Update section 5 of `features.md` for each phase you ship.

## Done means

Each phase is committed separately. Each phase's report lists what changed, which job it serves, and anything left unverified. P4 also reports its before/after numbers.
