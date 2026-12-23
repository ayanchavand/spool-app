# Reference Vault (RefVault) — Frontend Feature Catalog

A comprehensive reference catalog of all frontend features, workspaces, user interfaces, interaction models, and creative tool integrations available in **Reference Vault (RefVault)**.

---

## Table of Contents

1. [Application Shell, Navigation & System Features](#1-application-shell-navigation--system-features)
2. [Video Browser & NLE-Style Clip Chopper](#2-video-browser--nle-style-clip-chopper)
3. [Media Wall & Visual Inspiration Feed](#3-media-wall--visual-inspiration-feed)
4. [Media Lightbox & Artist Inspection Suite](#4-media-lightbox--artist-inspection-suite)
5. [PureRef-Style Infinite Moodboard Canvas](#5-pureref-style-infinite-moodboard-canvas)
6. [Gesture Drawing Practice Studio](#6-gesture-drawing-practice-studio)
7. [Media Organizer & Hierarchical File Tree](#7-media-organizer--hierarchical-file-tree)
8. [Tag Browser & 3-State Boolean Discovery Engine](#8-tag-browser--3-state-boolean-discovery-engine)
9. [Media & Video Ingestion Engine](#9-media--video-ingestion-engine)
10. [AI Privacy Shield & Content Sanitization Studio](#10-ai-privacy-shield--content-sanitization-studio)
11. [Multi-Aspect AI Media Sorter](#11-multi-aspect-ai-media-sorter)
12. [Pinterest Board Importer](#12-pinterest-board-importer)
13. [Blender 3D Native DCC Integration Bridge](#13-blender-3d-native-dcc-integration-bridge)
14. [Storage Analytics & Vault Telemetry](#14-storage-analytics--vault-telemetry)
15. [Custom Categories & Schema Management](#15-custom-categories--schema-management)
16. [Studio Themes, Display Settings & Focus Modes](#16-studio-themes-display-settings--focus-modes)
17. [Master Keyboard Shortcuts Reference](#17-master-keyboard-shortcuts-reference)

---

## 1. Application Shell, Navigation & System Features

### Project Workspace Management
- **Multi-Project Vaults**: Seamlessly create, switch, and manage independent project workspaces within the vault library storage path.
- **Active Workspace Switching**: Quick dropdown selector in the sidebar with live item counts and project creation modals.
- **Project Renaming**: Rename workspace directories directly within settings with automatic database re-indexing.
- **First-Run Onboarding**: Dedicated full-screen onboarding experience that guides users through creating their initial workspace folder.

### Global Navigation & Layout Shell
- **Collapsible Sidebar Rail**: Space-efficient navigation rail that expands on hover, providing instant access to all primary tool suites with active tab indicator glide animations.
- **Mobile Bottom Tab Bar**: Mobile-optimized touch tab bar with animated layout indicators for phone and tablet screen sizes.
- **Global Status Bar**: Fixed bottom telemetry bar showing live counts of indexed videos and clips across the active workspace.
- **Dynamic Breadcrumbs**: Interactive breadcrumb navigation across nested folders, sub-clips, and parent views.
- **Global Loading Progress Bar**: Decoupled top progress bar displaying active background mutations and server queries without freezing UI interactions.

### Command Palette (`Cmd + K` / `Ctrl + K`)
- **Fuzzy Search & Quick Jump**: Jump to any view, action, preset, or studio tool with live search.
- **Recent Commands Stack**: Remembers the last 4 invoked commands in local storage for instant execution.
- **Keyboard Shortcuts**: Number shortcuts (`⌘1` through `⌘8`, `⌘,`) for one-press view switching.

### Modular Feature Toggles
- **Custom Studio Modules**: Enable or disable major features (AI Privacy Shield, Gesture Drawing, Blender 3D Bridge, Pinterest Importer) based on workflow needs. Disabling a feature cleanly hides its associated UI elements, action buttons, and badges throughout the entire app.

---

## 2. Video Browser & NLE-Style Clip Chopper

The **Video Browser** organizes long-form reference footage (motion studies, combat choreography, animation turnarounds, animal locomotion, tutorials) and enables sub-frame lossless clip extraction.

### Video List Grid (`VideoList.tsx`)
- **Dynamic Video Hover Preview**: Hovering over any video card initiates dynamic frame scrubbing (`useDynamicThumbnail`), cycling 4 evenly sampled preview frames to inspect motion without opening the full player.
- **Density Controls**: Toggle between **Comfortable (3-column)** and **Compact (4-column)** responsive grid layouts.
- **Fast Video Search**: Real-time title, artist, and tag search triggered with the `/` key.
- **Tag Filter Strip**: Horizontal scrolling tag badges with frequency counts for one-click library filtering.
- **Multi-Factor Sorting**: Sort videos by `Name A→Z`, `Name Z→A`, `Rating ★` (5-star priority), or `Shuffle` (random discovery).
- **Video Card Badges**:
  - Star rating badge (1–5 gold stars).
  - Extracted clip counter badge.
  - "Clips Only" badge for videos whose source file was deleted to conserve disk space while preserving extracted clips.
  - Title and artist overlay with dark gradient legibility scrim.
- **Inline Renaming**: Rename video titles on the fly with instant SQLite and JSON sidecar updates.
- **Keyboard Navigation**: Navigate the video grid with `ArrowLeft`, `ArrowRight`, `Enter`, and `Space`.

### Video Detail & Player Viewport (`VideoDetail.tsx`, `VideoPlayer.tsx`)
- **Hero Video Viewport**:
  - High-performance HTML5 video player with aspect ratio preservation and dynamic viewport scaling.
  - Ambient glow ambilight effect matching the studio theme.
  - Video specs bar: Resolution (4K, 1440p, 1080p, 720p), framerate (FPS), duration, and active clip number.
- **Viewfinder HUD Overlays**:
  - Live Playback State (PLAYING / PAUSED / SPEED).
  - SMPTE Timecode (`HH:MM:SS:FF`) calculated using exact video framerates.
  - Frame Counter (`F# current / total frames`).
- **NLE Transport & Shuttle Controls**:
  - Shuttle Reverse / Slow (`J`): Cycle playback speed backward (1x → 0.5x → 0.25x → 0.1x).
  - Shuttle Pause (`K` / `Space`): Toggle playback.
  - Shuttle Forward / Fast (`L`): Cycle playback speed forward (1x → 2x → 4x).
- **Sub-Frame Stepping**:
  - Precise 1-frame backward (`Comma` / `,`) and 1-frame forward (`Period` / `.`).
  - 5-frame jump backward (`Shift + ,`) and 5-frame jump forward (`Shift + .`).
- **Speed Spectrum Presets**: Direct speed buttons for `0.1x`, `0.25x`, `0.5x`, `0.75x`, `1x`, `1.25x`, `1.5x`, and `2x`.
- **Frame Snapshot Camera Tool (`C` key)**:
  - Captures exact uncompressed frame snapshot at the current playhead timestamp.
  - Visual camera shutter flash animation.
  - Automatically saves the snapshot image into the video's clips folder with toast notification.
- **Picture-in-Picture (`P` key)**: Detaches the reference video into a floating OS Picture-in-Picture window for multi-monitor workflow.
- **Fullscreen Mode (`F` key)**: Immersive distraction-free full-screen playback.
- **Looping & Audio Controls**: Toggle video loop mode and fine-tune audio volume with mute toggle (`M` key).

### Split Plan Editor (`SplitPlanEditor.tsx`)
- **Lossless Stream-Copy Slicing**: Extracts reference clips in milliseconds using FFmpeg stream-copying (`-c copy`) without recompression artifacts or CPU overheating.
- **Sub-Frame In/Out Marking**:
  - Set In-point (`I` key) at playhead.
  - Set Out-point (`O` key) at playhead.
  - Quick marker drop (`M` key).
- **Interactive Draggable Timeline**:
  - Drag In-point handle, Out-point handle, or drag the active selection window across the timeline.
  - Hover timecode tooltip with millisecond precision (`MM:SS.ms`).
- **Audition / Loop Mode (`Space` key)**:
  - Audition the active In/Out selection or any staged clip in an infinite looping playback cycle before saving.
- **Staging Queue Management**:
  - Stage multiple clips in one session (`Enter` key).
  - Inherit tags from parent video automatically or add custom tags per clip.
  - Assign individual star ratings (1–5) and custom notes per clip.
  - Millisecond nudge buttons (`-0.1s`, `+0.1s`) on clip boundaries.
  - Duplicate or delete staged segments.
- **Batch Extraction**: One-click "Create Clips" saves all staged segments to disk and updates `clips.json` sidecars.

### Bottom Clips Shelf & Metadata Drawer
- **YouTube-Style Clips Shelf**: 3-across responsive thumbnail cards showing all extracted motion clips under the main video player.
- **Clip Search & Filter**: Instant search across clip titles, notes, and tags.
- **Slide-Over Metadata Drawer (`MetadataPanel.tsx`)**:
  - Google Maps style auto-completing Artist / Creator dropdown.
  - 5-Star Rating widget.
  - Tag Input with suggestion chip cloud.
  - Dynamic Custom Schema Fields (e.g. shot type, camera angle, character, animation style).
  - Delete Clip / Delete Video options with safety modes ("Delete source video but keep clips" vs "Delete entire video folder").

---

## 3. Media Wall & Visual Inspiration Feed

The **Media Wall (`ClipFeed.tsx`)** is a Pinterest-style masonry feed designed for browsing and searching loose concept art, character references, screenshots, GIFs, and extracted motion clips.

### Grid & Density Modes
- **3 Responsive Density Layouts**:
  - **Compact**: 2 to 7 masonry columns for high-density reference skimming.
  - **Balanced**: 1 to 5 masonry columns for standard reference discovery.
  - **Showcase**: 1 to 3 large columns for detailed artwork study.
- **Feed View Modes**: Switch between multi-column Masonry Grid and single-column Immersive Feed View.

### Dynamic Filtering & Multi-Aspect Search (`FeedFilterBar.tsx`)
- **Media Type Filter**: Filter by `All`, `Images`, `GIFs`, `Videos`, or `Clips`.
- **Starred / Favorites Filter**: Isolate user-favorited inspiration items.
- **Tag Cloud Filter**: Filter by any indexed tag with live item count chips.
- **Custom Schema Attribute Filters**: Filter dynamically by user-defined schema fields (e.g., Artist, Lighting, Shot Type).
- **Live Search (`FeedSearchBar.tsx`)**: Instant filtering by filename, path, tags, notes, and artist.
- **Sort Options**: `Newest First`, `Oldest First`, `Name (A→Z)`, `Name (Z→A)`, `Random Shuffle`.

### Interactive Media Cards (`FeedCard.tsx`)
- **Video Hover-Scrub & Audio Controls**: Videos and clips auto-play smoothly on mouse hover with configurable hover delay; global mute toggle.
- **Quick Action Bar**:
  - Star Favorite toggle (`S` key).
  - Open 10-Style Color Palette Viewer (`P` key).
  - Send to Blender 3D Viewport (`Shift + B`).
  - Open AI Censor Studio.
  - Tag Editor modal.
  - Copy relative path.
- **Instant Deletion with Undo (`Ctrl + Z` / `Cmd + Z`)**:
  - Deleting an item removes it instantly from the feed and queues a 6-second undo toast.
  - Pressing `Ctrl+Z` or clicking "Undo" restores the item and its companion files without re-scanning.

---

## 4. Media Lightbox & Artist Inspection Suite

Opening any image, GIF, or video opens the full-screen **Media Lightbox (`MediaLightbox.tsx`)**, which includes dedicated artist verification and sketching tools.

### Camera Zoom & Infinite Pan
- **Smooth Zoom (100% to 500%)**: Zoom using the mouse wheel or on-screen controls.
- **Canvas Panning**: Left-click and drag to pan across high-resolution image details when zoomed.
- **1:1 Pixel Reset**: Reset zoom and pan with the `0` key.

### Artist Inspection Tools (HUD & Hotkeys)
- **Flip Horizontal (`H` key)**: Instantly mirror the reference to spot anatomical errors and proportion drift.
- **Flip Vertical (`V` key)**: Invert the vertical axis for abstract silhouette evaluation.
- **Grayscale Mode (`G` key)**: Strip color information to evaluate pure tonal values and lighting ratios.
- **High Contrast / Notan Mode (`C` key)**: Boost contrast to 165% to check silhouette readability and two-value Notan design.
- **Invert Colors (`I` key)**: Invert pixel values to inspect negative space and line flow.
- **Proportion Grid Overlays (`O` key)**:
  - **Rule of Thirds**: $3 \times 3$ composition grid.
  - **Golden Ratio**: Phi grid ($1:1.618$) for classic dynamic symmetry analysis.
  - **Square Grid**: Fine grid for accurate proportion transfers.

### Breakdown Sketching & Overlay Canvas (`DrawingCanvas.tsx`, `DrawingToolbar.tsx`)
- **Draw Mode (`D` key)**: Draw directly on top of any reference image to trace line-of-action, rhythm curves, perspective lines, and anatomical landmarks.
- **Drawing Tools**:
  - Pen Tool (`P` key) & Eraser Tool (`E` key).
  - Color picker (Red, Amber, Cyan, Green, Purple, White, Black).
  - Adjustable stroke thickness (2px to 16px).
  - Undo (`Ctrl+Z`) and Redo (`Ctrl+Y` / `Ctrl+Shift+Z`) history.
  - Show / Hide sketch visibility toggle.
  - Clear sketch layer.
- **Persistent Drawings**: Sketch strokes are saved in memory per asset path during the active session.

### 10-Variation Color Palette Generator (`PaletteViewerModal.tsx`)
- Extracts representative color palettes and generates 10 artistic variations:
  1. **Original**: K-Means clustered dominant colors.
  2. **Vibrant**: Boosted saturation and luminous values.
  3. **Muted**: Soft, desaturated neutral tones.
  4. **Pastel**: High-key soft tints for concept painting.
  5. **Dark**: Low-key shadow tones and moody accents.
  6. **Cinematic**: Color grading styles (*Teal & Orange*, *Bleach Bypass*, *Noir & Amber*, *Warm Vintage*, *Neo Noir*).
  7. **Fantasy**: Thematic color palettes (*Enchanted Forest*, *Golden Hour*, *Mystic Twilight*, *Dragon Flame*).
  8. **Cyberpunk**: High-octane neon cyan, magenta, and deep darks.
  9. **Seasonal**: Nature palettes (*Spring*, *Summer*, *Autumn*, *Winter*).
  10. **Color Harmony**: Formal harmonies (*Complementary*, *Analogous*, *Triadic*, *Split Complementary*).
- **Color Formats**: Display and copy in **HEX**, **RGB**, **HSL**, or modern **OKLCH**.
- **Export Options**: Copy all values, Copy CSS Variables (`:root { --color-1: ... }`), or Download structured JSON file.

### Direct Workspace Actions
- **Add to Moodboard Canvas (`B` key)**: Drops the active media item directly onto the active PureRef canvas board.
- **Start Gesture Practice**: Launch a timed figure sketching session seeded with the item's tags.
- **Send to Blender (`Shift + B`)**: Transmits reference directly to the Blender 3D viewport.
- **Censor Studio Toggle**: Open AI Censorship studio or toggle between Original and Censored companion copies.

---

## 5. PureRef-Style Infinite Moodboard Canvas

The **Canvas (`PureRefCanvas.tsx`)** is a GPU-accelerated, infinite 2D spatial workspace designed to replace standalone reference collages.

### Infinite Viewport Navigation
- **Smooth Cursor-Centered Zoom (15% to 400%)**: Smooth scaling focused precisely on mouse cursor coordinates.
- **Pan Navigation**: Middle-mouse drag, `Space + Left-click drag`, or right-click drag.
- **Reset Camera**: One-click reset to 100% zoom centering all nodes.
- **Zen Mode (Borderless)**: Hides sidebars, status bars, and header panels for a full-screen, distraction-free moodboard canvas.
- **Radar Mini-Map (`CanvasMiniMap.tsx`)**: Floating interactive radar map displaying all node footprints and a draggable camera viewport rectangle.

### Mixed Media Node Elements (`CanvasNodeComponent.tsx`)
- **Images**: High-resolution image references with auto aspect ratio preservation.
- **Video Reference Loops**: Fully playable, looping video clips and animations with hover audio controls.
- **Animated GIFs**: Full frame animation playback.
- **Sticky Text Notes**: Rich text cards with adjustable font size, bold (`B`), italic (`I`), text alignment (left, center, right), and 6 background note color presets (Amber, Emerald, Cyan, Purple, Rose, Slate).

### Node Transformations & Visual Adjustments
- **8-Point Interactive Resizing**: Scale elements freely or lock aspect ratio.
- **Interactive Crop Tool (`E` key)**: Inset crop boundaries directly on the canvas using 8-directional drag handles.
- **Rotation**: Rotate nodes in 90° increments clockwise or counter-clockwise.
- **Artist Checks**: Toggle Horizontal Flip (`H`), Vertical Flip (`V`), Grayscale (`Alt+G`), High Contrast (`Alt+C`), and Inverted Colors (`Alt+I`) per individual node.
- **Z-Index Layering**: Bring to Front, Send to Back, and customizable border tints.
- **Position Lock**: Lock node transform to prevent accidental dragging.

### Advanced Layout & Alignment Engine (`canvasLayout.ts`)
- **Auto-Pack / Bin-Packing (`Ctrl + P`)**: Automatically arranges all or selected nodes into a compact, gap-optimized collage layout.
- **Alignment Tools**: Align Left, Align Center X, Align Right, Align Top, Align Center Y, Align Bottom.
- **Distribution Tools**: Distribute Horizontally (`Shift + H`) and Distribute Vertically (`Shift + V`) with equal spacing.
- **Dimension Normalization**: Match Width or Match Height across all selected nodes.

### Magnetic Snapping & Alignment Guides (`canvasSnapping.ts`)
- **Smart Magnetic Guides**: Displays cyan snapping alignment lines when node edges or center axes align with nearby canvas elements.
- **Snapping Toggle**: Toggle magnetic snapping on or off from the header toolbar.

### Color Eyedropper & Palette Extraction (`canvasColorSampling.ts`)
- **Canvas Eyedropper Tool (`I` key)**: Sample exact pixel colors from any image node on the canvas with a live floating magnifier chip.
- **Extract Palette (`Ctrl + Alt + P`)**: Analyzes the selected image and automatically spawns 6 color swatch sticky notes arranged neatly beneath the image.

### Visual Grouping & Hierarchies
- **Box Grouping (`G` key)**: Select multiple nodes and press `G` to wrap them in a titled visual boundary card with custom tint colors.
- **Ungroup (`Shift + G`)**: Disband group boundaries.
- **Synchronized Group Movement**: Dragging a group header translates all child nodes synchronously with zero layout jitter.

### Asset Ingestion on Canvas
- **Clip Drawer Carousel (`ClipDrawer.tsx`)**: Bottom slide-up drawer to search and drag video clips or media files directly into canvas space.
- **OS Desktop Drag-and-Drop**: Drag images, videos, or folders from Windows Explorer, macOS Finder, or Linux file managers directly onto canvas coordinates to upload and place.
- **Browser Tab Drag-and-Drop**: Drag images from web pages directly onto the canvas.
- **Clipboard Paste (`Ctrl + V`)**: Paste images or copied files directly under the mouse cursor.

### Board Management & Cloudless Persistence
- **Multi-Board Switcher (`CanvasHeaderBar.tsx`)**: Create new boards, switch active boards, rename boards, and delete boards.
- **Studio Canvas Themes**: 6 tone themes: *Charcoal*, *Obsidian*, *Pure Black*, *Slate*, *Warm Gray*, and *Blueprint Grid*.
- **Transactional Undo / Redo (`Ctrl + Z` / `Ctrl + Y`)**: Full undo/redo history stack for all moves, transforms, styling, and grouping actions.
- **High-Efficiency Auto-Save**: Debounced auto-save with SHA-256 state fingerprinting and `AbortController` protection to eliminate redundant disk writes.

### Working Alongside Another App (`CanvasWindowControls.tsx`)
The board doubles as a second monitor for the artist's eyes while they work in Blender, Krita or Photoshop.
- **Pin on Top (`Alt + P`, desktop only)**: Keeps the SPOOL window above other apps (uses the Tauri `toggle_always_on_top` command); the header button shows the pinned state.
- **Window Opacity (30-100%, desktop only)**: Header slider fades the entire window (`set_window_opacity`; Windows only for now, other platforms report it as unsupported).
- **Click-Through (`Alt + T`, desktop only)**: The window ignores the mouse so clicks reach the app underneath. A global shortcut (`Ctrl + Alt + Shift + C`, registered with the Tauri global-shortcut plugin) turns it off, and a persistent on-screen hint names it.
- **View-Only Lock (`Alt + L`, all platforms)**: Blocks drag, resize, rotate, crop, delete, text edits, drops and pastes while pan, zoom, selection and focus keep working. It is a UI preference stored in `localStorage`, not in the board file.
- **Compact Chrome**: While pinned, the header, tool rail and selection toolbar slide away until the cursor nears the top edge.

### Study Tools (`CanvasCompareView.tsx`, `CanvasVideoControls.tsx`)
- **Focus a Reference** (double-click, or `F` with one item selected): the camera glides to fit the node and every other node is dimmed. `Esc` returns to the previous viewport.
- **Compare Two** (`C` side by side, `Shift + C` overlay): with two images/videos selected, opens a temporary view with matched heights, or one reference over the other at 50% with a wipe slider. Wheel zoom, drag pan, `Esc` exits; the board is untouched.
- **Video References as Study Material**: hover (or select) a video node for a scrubber, play/pause (`K`), frame step (`,` / `.`, 24 fps), speed (`J`: 0.25x / 0.5x / 1x), mute (`N`) and loop in/out points (`Alt + [` / `Alt + ]`). `Shift + K` pauses or plays every video. `playbackRate`, `loopStart`, `loopEnd`, `paused` and `muted` persist on the node.
- **Board-Wide Grayscale Check** (`Alt + Shift + G`): a view-only value check of the whole board; not saved and not in undo history.

### Library Connection (`useCanvasLibraryIndex.ts`, `CanvasFindBar.tsx`, `CanvasRelinkDialog.tsx`)
- **Node context menu**: *Open in Lightbox* (reuses `MediaLightbox`, cycles through the board's media), *Reveal in Media Organizer* (routes to `/organize?reveal=<path>`, which selects the file; library videos open in the video view) and *Show in File Manager* (desktop only).
- **Hover Info**: resting on a media node for half a second shows filename, tags and rating from the cached library scan queries. Images carry sidecar tags only; ratings exist for library videos and clips.
- **Find on Board (`Ctrl + F`)**: search by filename, tag, note text or palette hex; matches are outlined and `Enter` / `Shift + Enter` cycle the camera through them. Not saved.
- **Relink Missing Media**: the "Media missing" placeholder has a *Relink…* button (pick any library file); the *Find Missing Media…* command probes every reference, matches by unique filename across the library and asks before relinking, as a single undoable step.

### Performance at Scale (`CanvasNodeComponent.tsx`)
- **Level of detail**: images whose on-screen long edge is under ~400 CSS px load the cached `/api/media/thumbnail` (sized `400 x devicePixelRatio`); zooming in loads the full image invisibly on top, and the thumbnail is only dropped after the full image has decoded, so there is no flash. GIFs always use the full file (to keep animating).
- **Video pausing**: video nodes that are culled (unmounted) or scrolled out of the visible area stop decoding and resume when they come back.

### Output (`canvasExport.ts`)
- **Export as PNG (`Ctrl + Shift + E`)**: exports the selection (or the whole board) at 1x or 2x, with or without the canvas background, honoring crop, rotation, flips, grayscale/contrast/invert and opacity. Videos export their current frame. Desktop saves through the native save dialog; the browser downloads the file. Very large boards are scaled down to stay within canvas limits.
- **Copy Selection as Image (`Ctrl + C`)**: copies the selection to the clipboard as a transparent PNG.

---

## 6. Gesture Drawing Practice Studio

The **Practice Studio (`GestureDrawingView.tsx`)** is a dedicated environment for figure drawing, gesture sketching, speed painting, and anatomical studies.

### Figure Class & Timed Schedule Presets (`constants.ts`)
- **30s Quick Warmup**: 10 rapid 30-second poses for hand looseness and line rhythm.
- **Standard 20-Minute Figure Session**: Progressive academic schedule (30s $\times$ 5, 1m $\times$ 5, 2m $\times$ 5).
- **Extended Academic Class**: Complete life drawing session (30s $\times$ 5, 1m $\times$ 5, 2m $\times$ 5, 5m $\times$ 2, 10m $\times$ 1).
- **Deep Study Session**: Long pose session (5m $\times$ 4, 10m $\times$ 2, 20m $\times$ 1).
- **Fixed Interval Mode**: Custom timer mode supporting 15s, 30s, 45s, 60s, 90s, 120s, 300s, or user-defined seconds per pose.

### Session Configuration (`GestureSetupModal.tsx`)
- **Source Selection**:
  - Entire Vault Media Library.
  - Tag-based pools (e.g. `#figure`, `#combat`, `#hands`, `#anatomy`).
  - Specific Moodboard Canvas Boards.
- **Media Type Filtering**: Include Images only, Videos only, or Both.
- **Rest Interval Countdown**: Configurable break periods (5s, 10s, 15s, 30s) between poses to rest hands and prepare the next sheet.
- **Audio Cue Metronome (`useGestureAudio.ts`)**:
  - Sound styles: *Chime*, *Bell*, *Digital Beep*, *Metronome Click*.
  - Warning countdown tick (at 5 seconds remaining) and completion fanfare.
  - Configurable sound volume and mute options.

### Active Practice HUD (`GestureHUD.tsx`)
- **Circular Countdown Timer**: Prominent visual countdown timer with color-shifting progress ring.
- **Transport Controls**: Pause / Resume (`Space`), Skip Next (`Right Arrow`), Previous (`Left Arrow`), and Add +30s Extension (`+` key).
- **Live Visual Checks**: Flip Horizontal (`H`), Flip Vertical (`V`), Grayscale (`G`), High Contrast (`C`), Invert (`I`), and Proportion Grids (`O`).
- **Pose Details**: Displays pose number, active stage label (e.g., "Warmup Poses"), and total elapsed session time.
- **Quick Actions**: Favorite star toggle (`S`), Drop pose to Moodboard Canvas, and Send to Blender 3D (`Shift + B`).

### Post-Session Summary (`GestureSummaryModal.tsx`)
- **Performance Telemetry**: Total session duration, completed poses count, skipped poses count, and breakdown by tag.
- **Pose Timeline**: Interactive thumbnail grid of all practiced poses with individual time spent.
- **"Save Session to Moodboard"**: One-click action that automatically generates a new Canvas board containing all poses from the session for continued study.

---

## 7. Media Organizer & Hierarchical File Tree

The **Media Organizer (`MediaOrganizer.tsx`)** provides a dual-pane file management interface for large reference libraries.

### Hierarchical Folder Tree (`FolderTree.tsx`)
- **Recursive Directory Tree**: Left-hand folder explorer with nested tree lines, folder expand/collapse states, and live file count badges.
- **Folder CRUD Operations**:
  - Create nested subfolders with parent path targeting.
  - Rename folders with atomic database indexing.
  - Drag-and-drop folder re-parenting.
  - Delete folders with safety confirmation dialogs (**Move contents to parent folder** vs **Delete folder and all files permanently**).

### Smart Buckets & Filtering
- **All Media**: View the entire media collection.
- **Unorganized / Root Files**: Isolate loose media files placed at the library root that lack folder categorization.
- **Starred / Favorites**: Quick access to favorited reference assets.
- **Format Filter**: Quick filter by Images, Videos, or GIFs.
- **Strict Privacy Mode**: Toggle showing only AI-censored protected assets.

### Folder Metadata & Banner (`FolderInfoBanner.tsx`, `FolderMetaModal.tsx`)
- **Folder Cover Images**: Assign any image as the visual cover for its folder.
- **Rich Folder Descriptions**: Add markdown notes, client briefs, and reference guidelines to directories.
- **Folder Tags & Categories**: Apply tags and custom schema metadata to entire folders.

### Batch Operations & Drag Ingestion (`BatchActionBar.tsx`)
- **Multi-Select Workflow**: Click, `Ctrl + Click`, `Shift + Click` range selection, and `Ctrl + A` select all.
- **Batch Actions**:
  - Batch Move to Folder (`MoveToFolderModal.tsx`).
  - Batch Move to another Project Workspace (`MoveToProjectModal.tsx`).
  - Batch Delete with 6-second undo toast queue.
  - Batch Send to Blender 3D Viewport.
  - Clean Orphan Metadata Sidecars (`CleanOrphans`).
- **Drag-to-Folder**: Drag selected media cards directly into left-hand tree folders.

---

## 8. Tag Browser & 3-State Boolean Discovery Engine

The **Tag Browser (`TagBrowser.tsx`)** provides multi-dimensional Boolean filtering across thousands of tagged videos, clips, and image assets.

### 3-State Boolean Filter Engine
1. **Neutral (Unselected)**: Tag is not factored into search.
2. **Included (`+tag`)**: Asset **MUST** contain this tag (turns accent colored).
3. **Excluded (`-tag`)**: Asset **MUST NOT** contain this tag (turns red with strike-through). Enables negative queries like `+action +sword -cinematic`.
- **Match Modes**: Switch between **Match ALL (strict AND)** and **Match ANY (broad OR)**.

### Categorized Schema Badges
- Dynamically derives filter badges from configured schema categories (e.g. `Artist`, `Shot Type`, `Lighting`, `Gender`, `Animation Style`).
- Video-level tags and clip-level tags are indexed independently.

### Search Suggestions & Filter Presets
- **Live Keyword Search**: Highlight matching text across tags, notes, and filenames.
- **Filter Presets**: Save complex multi-tag queries and exclusion rules as named presets in local storage for instant retrieval.

### QuickLook Inspection Lightbox
- Pressing on any search result opens an inline preview player supporting frame scrubbing, artist checks (Flip H/V, Grayscale, High Contrast, Invert, Grid Overlay), copy path, and direct jump to the full video detail view.

---

## 9. Media & Video Ingestion Engine

Reference Vault provides multiple frictionless paths to ingest visual assets without vendor lock-in.

### Global Drag & Drop Overlay (`GlobalDragOverlay.tsx`)
- **Viewport Drag Detection**: Dragging files anywhere over the browser window activates full-screen dual drop targets (**Video Reference** vs **Media Asset**).
- **Web Image Drag-and-Drop (`webMediaDrag.ts`)**: Drag images directly from external browser tabs (Google Images, ArtStation, Pinterest) onto the app; RefVault automatically downloads the high-resolution source and saves it to disk.

### Import Studio Modal (`VideoImport.tsx`)
- **Video Reference Ingestion**: Import long-form videos with initial title suggestions, artist credits, tags, notes, ratings, and custom metadata fields.
- **Media Ingestion**: Batch upload images, GIFs, and short clips with destination folder targeting and automatic subfolder creation.
- **Real-Time Upload Telemetry**: Live progress percentage, upload speeds, and format verification.

---

## 10. AI Privacy Shield & Content Sanitization Studio

An embedded local computer vision censorship engine powered by fine-tuned YOLO11 models (`erax-censor-cli`) running on local GPUs (CUDA/NVENC) or CPU.

### 11 Procedural Censorship Shaders (`CensorStyleCustomizer.tsx`)
1. **Gaussian Blur**: Natural feathered blur with adjustable radius (10px–95px) and edge feathering.
2. **Frosted Glass**: Textured icy glass refraction with noise distortion.
3. **Pixel Mosaic (JAV Style)**: Classic pixelated mosaic grid with variable block scale (4px–64px).
4. **Solid Blackout**: Clean opaque blackout rectangles or ellipses with customizable color.
5. **Anime Stamp**: Stylized Japanese manga stamp badge with custom text (e.g., `[CENSORED]`), custom badge background/text colors, and rotation angle.
6. **Vignette Halo**: Deep radial dark shadow halo gradient.
7. **Heart Sticker**: Emoji heart sticker badge with outline toggle.
8. **Sparkle Star**: Golden anime sparkle star with adjustable point count (4–16 points) and aura glow.
9. **Cyber Glitch**: Cyberpunk RGB color channel shift and horizontal scanline slicing.
10. **Manga Halftone**: Comic book dot matrix screentone screening.
11. **Cyber Neon**: Glowing cyan and magenta sci-fi energy shield.

### Image Censor Studio (`CensorModal.tsx`)
- **Interactive Before / After Split Slider**: Swipe slider to inspect coverage and aesthetic quality before committing changes.
- **Anatomical Target Filtering**: Choose specific detection classes (`All Anatomy`, `Nipples / Breasts Only`, `Genitalia Only`, `Buttocks`, `Sexual Acts / Insertions`).
- **Adaptive Chroma Boundary Fitting**: Uses LAB and YCrCb color space contour analysis to fit smooth anatomical ellipses rather than harsh square boxes.
- **Margin & Feather Sliders**: Fine-tune boundary scale, expansion margins, and edge softness.
- **Censor Presets Manager (`censorPresets.ts`)**: Save custom shader and target combinations as reusable presets.
- **Non-Destructive Companion Workflow**: Generates `_censored.png` companion copies sitting right next to the original files, leaving unedited high-res originals 100% untouched.

### Video Censor Studio (`CensorVideoModal.tsx`)
- **Fast Sub-Sample Preview Grid (`VideoSamplePreviewGrid.tsx`)**: Samples 3 to 18 representative frames across the entire video in under 300 milliseconds.
- **Frame-by-Frame Before/After Inspection**: Verify shader coverage across sampled frames before processing long video files.
- **Real-Time Video Processing Telemetry**: Live progress tracking displaying active frame number, total frames, detections count, FPS speed, elapsed time, and remaining ETA.
- **Companion Video Output**: Exports stream-safe `_censored.mp4` video files directly alongside the master video.

---

## 11. Multi-Aspect AI Media Sorter

The **AI Media Sorter (`MediaSorterSection.tsx`)** automatically scans unstructured image reference folders and organizes matching images into categorized subfolders based on fine-grained computer vision detection rules.

### Sorter Rules & Presets
- `breast_only`: Segregates images containing upper anatomy, strictly excluding lower genitalia or sexual acts.
- `breast_and_vagina`: Segregates images containing both upper and lower female anatomy.
- `breast_and_penis`: Segregates images containing upper female anatomy and male anatomy.
- `genitals_only`: Segregates images containing lower anatomy while excluding breasts.
- `sexual_acts`: Segregates multi-person contact and interaction poses.
- `custom`: Custom rule builder allowing users to choose required detection classes, excluded detection classes, and match modes (`exact`, `contains_all`, `contains_any`).

### Scope & Execution
- Configure scan scope to **Root Folder Only**, **All Subfolders Recursively**, or a **Specific Subfolder**.
- Moves matching files atomically and updates SQLite cache databases in seconds.

---

## 12. Pinterest Board Importer

The **Pinterest Importer (`PinterestImportModal.tsx`, `PinterestImportTab.tsx`)** downloads public boards and sections directly into organized vault folders.

### Import Capabilities
- **URL Support**: Accepts full board links (`pinterest.com/username/board-name/`) and shortened pin links (`pin.it/...`).
- **Live Board Preview**: Fetches pin count, sample thumbnail previews, board title, and owner details before downloading.
- **Auto-Canvas Generation**: Option to automatically create a PureRef-style Moodboard Canvas containing all downloaded pins pre-arranged in a clean layout.
- **Target Folder & Tagging**: Select or create target media subfolders and apply batch tags across all imported assets.
- **Quality & Limit Controls**: Maximum pin limit slider (10 to 500 pins) and "Prefer Original Resolution" toggle.
- **Live Progress Monitor**: Download count, download speed, real-time pin thumbnail ticker, and cancellation support.

---

## 13. Blender 3D Native DCC Integration Bridge

Reference Vault connects directly with Blender 4.2+ via its native add-on (`apps/refvault_blender` & `useSendToBlender.ts`).

### Blender Bridge Features
- **One-Click Send from Web**: Click the Blender icon on any video, clip, image, or canvas node to transmit the asset path to the active Blender session.
- **Floating HUD (`Shift + Alt + R`)**: Summon the Reference Vault HUD anywhere inside Blender's 3D viewport.
- **GPU Viewport Hover Preview**: Renders real-time floating reference cards directly inside Blender's OpenGL viewport without creating temporary scene geometry.
- **Instant 3D Plane Setup**: Creates an auto-oriented 3D plane with a connected Principled BSDF texture shader matching the reference's exact aspect ratio.
- **Empty Image Reference**: Instantiates reference as an unrenderable, scalable 3D Empty Image.
- **Camera Background Plate**: Assigns reference directly as the active Camera background plate for precise frame matching.
- **Viewport Snapshot Capture**: Takes an OpenGL viewport capture of current 3D sculpt/model progress and uploads it directly back into Reference Vault.

---

## 14. Storage Analytics & Vault Telemetry

The **Stats Suite (`Stats.tsx`)** provides visual telemetry into disk consumption, format distribution, and library growth.

### Telemetry Dashboards
- **KPI Summary Cards**:
  - Total Storage Used (formatted in GB/MB).
  - Total Video Count and Extracted Clip Count.
  - Total Standalone Media Assets (Images & GIFs).
  - Total Unique Tag Count.
- **Storage Breakdown Gauge**: Stacked color-coded progress bar illustrating exact byte distribution across Videos, Images, GIFs, Thumbnails, and SQLite Metadata.
- **Format Distribution Analysis**: File count and storage allocation grouped by extension (`.mp4`, `.png`, `.jpg`, `.webm`, `.gif`, `.json`).
- **Heavyweight Video Ranking**: Top list of largest video folders by disk consumption with direct navigation jump links.

---

## 15. Custom Categories & Schema Management

The **Custom Categories Manager (`CategoriesSettingsTab.tsx`)** allows users to build personalized metadata schemas tailored to their creative discipline.

### Dynamic Schema Capabilities
- **Scoped Metadata Fields**: Create custom metadata fields specifically for **Videos**, **Clips**, or **Media Folders**.
- **Field Types**: Single-select dropdowns, Multi-select tag chips, Freeform text inputs, and Numeric values.
- **Built-in Discipline Templates (`PRESET_SCHEMAS`)**:
  - **3D Animation & Combat**: Shot types (wide, closeup, tracking), combat styles (sword, martial arts, firearm), tempo, locomotion.
  - **Character Concept & Illustration**: Gender, age group, costume style, lighting mood, anatomy type.
  - **Environment & Level Design**: Biome, architecture era, time of day, weather, camera height.
  - **Creature & Creature Anatomy**: Locomotion mechanics, limb structure, surface texture, scale.
  - **Filmmaking & Cinematography**: Lens focal length, camera motion, aspect ratio, lighting key.
- **Maintenance Actions**: One-click "Refresh All Tags & Categories" to sync folder structures and clean orphan tags.

---

## 16. Studio Themes, Display Settings & Focus Modes

### Studio Color Themes (`themeContext.tsx`, `ThemeSelector.tsx`)
RefVault includes 5 bespoke dark studio themes:
1. **Obsidian Violet**: Deep obsidian purple-black base with electric amethyst and glowing cyan accents.
2. **Cyber Neon**: Deep emerald slate base with high-octane mint-neon and cyber cyan highlights.
3. **Midnight Amber**: Charcoal dark chrome base with warm gold and champagne amber glow.
4. **Crimson Dusk**: Deep ruby dusk base with electric coral and fiery crimson accents.
5. **Titanium Minimal**: Apple-inspired clean titanium charcoal with electric sapphire accents.

### Display & Privacy Tweaks (`DisplaySettingsTab.tsx`)
- **Focus Mode (Global Thumbnail Blur)**: Applies a soft privacy blur to all media thumbnails across library grids until hovered.
- **List & Board Title Displays**: Toggle showing folder titles directly below cards or inside hover overlays.
- **Video Hover-Preview Delay**: Configure hover delay before video cards start playing inline (`Instant`, `200ms`, `400ms`, `800ms`, `1500ms`).

---

## 17. Master Keyboard Shortcuts Reference

### Global Navigation
| Shortcut | Action |
| :--- | :--- |
| `Cmd/Ctrl + K` | Open Command Palette |
| `Cmd/Ctrl + 1` | Go to Videos |
| `Cmd/Ctrl + 2` | Go to Media Wall |
| `Cmd/Ctrl + 3` | Go to Canvas |
| `Cmd/Ctrl + 4` | Go to Gesture Practice Studio |
| `Cmd/Ctrl + 5` | Go to Media Organizer |
| `Cmd/Ctrl + 6` | Go to Tag Browser |
| `Cmd/Ctrl + 7` | Go to Import Video / Media |
| `Cmd/Ctrl + 8` | Go to Storage Stats |
| `Cmd/Ctrl + ,` | Go to Settings |
| `/` | Focus active search bar |
| `Escape` | Dismiss modal, drawer, or clear search |

### Video Player & Clip Chopper
| Shortcut | Action |
| :--- | :--- |
| `Space` / `K` | Toggle Play / Pause |
| `J` | Shuttle Reverse / Slow Down |
| `L` | Shuttle Forward / Speed Up |
| `Left Arrow` / `Right Arrow` | Skip 10 seconds backward / forward |
| `,` (Comma) | Step 1 frame backward |
| `.` (Period) | Step 1 frame forward |
| `Shift + ,` | Step 5 frames backward |
| `Shift + .` | Step 5 frames forward |
| `I` | Mark In-Point at playhead |
| `O` | Mark Out-Point at playhead |
| `M` | Place Quick Marker |
| `Enter` | Stage active In/Out selection as clip |
| `C` | Capture frame snapshot image (when paused) |
| `P` | Toggle Picture-in-Picture window |
| `F` | Toggle Fullscreen |
| `M` | Toggle Audio Mute |

### Media Lightbox & Artist Inspection
| Shortcut | Action |
| :--- | :--- |
| `Left Arrow` / `Right Arrow` | Previous / Next media item |
| `H` | Flip Horizontal |
| `V` | Flip Vertical |
| `G` | Toggle Grayscale mode |
| `C` | Toggle High Contrast (Notan) mode |
| `I` | Invert Colors |
| `O` | Cycle Proportion Grids (Thirds → Golden → Square → Off) |
| `D` | Toggle Breakdown Drawing mode |
| `P` | Open 10-Style Color Palette Viewer |
| `S` | Toggle Favorite Star |
| `B` | Drop asset into active Moodboard Canvas |
| `Shift + B` | Send asset to Blender 3D Viewport |
| `+` / `-` | Zoom In / Zoom Out |
| `0` | Reset Zoom & Pan (100%) |
| `Delete` / `Backspace` | Delete item (with 6s Undo) |

### PureRef Infinite Canvas
| Shortcut | Action |
| :--- | :--- |
| `Space + Left Drag` | Pan Canvas camera |
| `Mouse Wheel` | Zoom Canvas camera centered on cursor |
| `Ctrl/Cmd + P` | Auto-Pack / Bin-Pack selected nodes |
| `Shift + H` / `Shift + V` | Distribute nodes Horizontally / Vertically |
| `G` | Group selected nodes into a visual box |
| `Shift + G` | Ungroup selected group |
| `E` | Crop active node |
| `I` | Open Color Eyedropper tool |
| `Ctrl/Cmd + Alt + P` | Extract 6-color palette as sticky note swatches |
| `H` / `V` | Flip active node Horizontal / Vertical |
| `Alt + G` | Toggle active node Grayscale |
| `Alt + C` | Toggle active node High Contrast |
| `Alt + I` | Toggle active node Invert |
| `Ctrl/Cmd + Z` | Undo canvas action |
| `Ctrl/Cmd + Y` / `Shift + Z` | Redo canvas action |
| `Delete` / `Backspace` | Delete selected nodes |

### Gesture Practice Studio
| Shortcut | Action |
| :--- | :--- |
| `Space` | Pause / Resume timer |
| `Right Arrow` | Skip to Next pose |
| `Left Arrow` | Return to Previous pose |
| `+` | Add +30 seconds extension to active pose |
| `H` / `V` | Flip Horizontal / Vertical |
| `G` | Toggle Grayscale |
| `C` | Toggle High Contrast |
| `I` | Invert Colors |
| `O` | Cycle Proportion Grids |
| `S` | Toggle Favorite Star |
| `Shift + B` | Send current pose to Blender 3D |
