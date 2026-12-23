# Reference Vault (Spool) — UI Map & Layout Architecture Specification

> **Audience**: UI/UX Designers, Product Designers, Design Systems Engineers  
> **Purpose**: Complete layout blueprint, view hierarchy, interaction specification, and design token inventory for designing and refining the application layout.  
> **Product Version**: v0.2.0 (Desktop & Web / Docker)  
> **Design Theme**: Spool Creative Workspace (Default: Obsidian Violet)

---

## Table of Contents

1. [Executive Summary & Product Vision](#1-executive-summary--product-vision)
2. [Global Information Architecture & Sitemap](#2-global-information-architecture--sitemap)
3. [Global App Shell & Persistent Layout Chrome](#3-global-app-shell--persistent-layout-chrome)
4. [Screen-by-Screen Detailed UI Map](#4-screen-by-screen-detailed-ui-map)
   - [View 0: Onboarding & First-Run Setup](#view-0-onboarding--first-run-setup-select_library)
   - [View 1: Video Library Grid](#view-1-video-library-grid-browse_library)
   - [View 2: Video Detail & NLE Clip Studio](#view-2-video-detail--nle-clip-studio-view_video)
   - [View 3: Media Wall & Inspiration Feed](#view-3-media-wall--inspiration-feed-clip_feed)
   - [View 4: Media Lightbox & Artist Inspection Suite](#view-4-media-lightbox--artist-inspection-suite)
   - [View 5: PureRef-Style Infinite Moodboard Canvas](#view-5-pureref-style-infinite-moodboard-canvas-canvas)
   - [View 6: Gesture Drawing Practice Studio](#view-6-gesture-drawing-practice-studio-gesture_drawing)
   - [View 7: Media Organizer & Hierarchical File Tree](#view-7-media-organizer--hierarchical-file-tree-organize_media)
   - [View 8: Tag Browser & 3-State Boolean Filter Engine](#view-8-tag-browser--3-state-boolean-filter-engine-browse_tags)
   - [View 9: Media & Video Ingestion Studio](#view-9-media--video-ingestion-studio-import_video)
   - [View 10: Video Analyzer & Annotation Studio](#view-10-video-analyzer--annotation-studio-analyze_video)
   - [View 11: Storage Statistics & Telemetry](#view-11-storage-statistics--telemetry-stats)
   - [View 12: Application Settings & Schema Configuration](#view-12-application-settings--schema-configuration-settings)
5. [Global Modals, Floating Toolbars & Drawer Inventory](#5-global-modals-floating-toolbars--drawer-inventory)
6. [Design System & Token Inventory](#6-design-system--token-inventory)
7. [User Workflows & Journey Blueprints](#7-user-workflows--journey-blueprints)
8. [Ergonomic Recommendations & Designer Briefing Notes](#8-ergonomic-recommendations--designer-briefing-notes)

---

## 1. Executive Summary & Product Vision

### 1.1 What is Reference Vault (Spool)?
**Reference Vault** (branded as **Spool** in the application shell) is a local, high-performance, self-hosted visual reference management studio built specifically for visual artists, 2D/3D animators, filmmakers, concept artists, and game developers.

Unlike cloud-dependent subscription services (Pinterest, Eagle, Milanote), Reference Vault is **offline-first**, storing all assets in regular local directories with plain human-readable JSON metadata sidecars. It provides tools specialized for visual reference:
- **Lossless sub-frame video slicing** (cutting 3-second motion references out of 30-minute videos without re-encoding).
- **Infinite 2D spatial moodboards** (a native PureRef alternative with pan/zoom, sticky notes, crop, and asset drawers).
- **Figure drawing practice studio** (timed gesture sessions with metronomes, pose intervals, and proportion grids).
- **Animation video analysis studio** (frame-by-frame onion-skinning, action line tracing, and keyframe bookmarks).
- **Direct DCC integration** (one-click "Send to Blender 3D Viewport" via local WebSocket bridge).

### 1.2 Target User Personas
1. **Character & Creature Animators**: Collect hundreds of gigs of live-action locomotion, animal reference, and fight choreography; scrub frame-by-frame, trace arcs of motion, slice loopable clips.
2. **Concept Artists & Illustrators**: Hoard thousands of moodboard images, color palettes, and anatomy studies; need distraction-free infinite canvases, value-checking tools (grayscale, high contrast, flip horizontal), and quick palette extraction.
3. **Storyboard Artists & Filmmakers**: Catalog camera movements, lighting set-ups, aspect ratios, and lens types using custom schema tags.

### 1.3 Key UX Principles
- **Content First, Chrome Second**: Maximize screen real-estate for visual reference. Toolbars float, sidebars collapse to narrow rails, and zen modes strip away all chrome.
- **Microsecond Response & Zero Friction**: Every critical tool has single-key shortcuts (`H` to flip, `G` for grayscale, `C` to crop/camera, `I` / `O` to mark In/Out, `Space` to audition).
- **Visual Legibility in Low Light**: Dark studio themes reduce eye strain during 10-hour painting/animation sessions under calibrated monitor environments.

---

## 2. Global Information Architecture & Sitemap

```mermaid
graph TD
    App[App Shell] --> Onboarding[Onboarding / First-Run Setup]
    App --> Sidebar[Sidebar Rail & Mobile TabBar]
    App --> CmdK[Command Palette Cmd+K]
    App --> DragOverlay[Global Drag-and-Drop Ingestion]
    
    Sidebar --> V1[Videos / Library Grid]
    Sidebar --> V2[Media Wall / Masonry Feed]
    Sidebar --> V3[Infinite Moodboard Canvas]
    Sidebar --> V4[Gesture Drawing Practice]
    Sidebar --> V5[Media File Organizer]
    Sidebar --> V6[Tag Browser Engine]
    Sidebar --> V7[Media & Video Import]
    Sidebar --> V8[Storage Statistics]
    Sidebar --> V9[Settings & Schemas]
    
    V1 --> VD[Video Detail & NLE Player]
    VD --> VA[Video Analyzer Studio]
    VD --> SP[Split Plan Clip Chopper]
    VD --> MP[Metadata Slide-Over Drawer]
    
    V2 --> ML[Media Lightbox Inspection]
    ML --> DC[Sketching Breakdown Canvas]
    ML --> PV[10-Variation Palette Generator]
    
    V3 --> CD[Clip & Media Drawer]
    V3 --> MM[Radar Mini-Map]
    V3 --> CM[Canvas Context Menu]
    
    V4 --> GS[Setup Modal]
    V4 --> GH[Active Practice HUD]
    V4 --> GU[Session Summary Modal]
    
    V5 --> FT[Hierarchical Folder Tree]
    V5 --> BA[Batch Multi-Select Action Bar]
    V5 --> FM[Folder Metadata Modal]
```

### 2.1 Route & View Matrix

| View Key | Route View Constant | Shortcut | Project Required? | Core Component | Primary Purpose |
|---|---|---|---|---|---|
| `SELECT_LIBRARY` | `"SELECT_LIBRARY"` | — | No | `Onboarding.tsx` | Initial library folder path & first workspace creation |
| `BROWSE_LIBRARY` | `"BROWSE_LIBRARY"` | `⌘1` | Yes | `VideoList.tsx` | High-density grid of long-form video reference assets |
| `VIEW_VIDEO` | `"VIEW_VIDEO"` | — | Yes | `VideoDetail.tsx` | Hero NLE player, sub-frame trimmer, clips shelf & drawer |
| `CLIP_FEED` | `"CLIP_FEED"` | `⌘2` | Yes | `ClipFeed.tsx` | Masonry inspiration feed for concept art, GIFs & clips |
| `CANVAS` | `"CANVAS"` | `⌘3` | Yes | `PureRefCanvas.tsx` | Infinite 2D spatial canvas moodboard (PureRef alternative) |
| `GESTURE_DRAWING` | `"GESTURE_DRAWING"` | `⌘4` | Yes | `GestureDrawingView.tsx` | Timed figure drawing studio with metronome & HUD |
| `ORGANIZE_MEDIA` | `"ORGANIZE_MEDIA"` | `⌘5` | Yes | `MediaOrganizer.tsx` | Dual-pane tree file explorer, batch mover & folder metadata |
| `BROWSE_TAGS` | `"BROWSE_TAGS"` | `⌘6` | Yes | `TagBrowser.tsx` | 3-state Boolean (`+tag`, `-tag`) tag discovery search |
| `IMPORT_VIDEO` | `"IMPORT_VIDEO"` | `⌘7` | Yes | `VideoImport.tsx` | Multi-mode ingestion: Video, Media files, Pinterest crawl |
| `ANALYZE_VIDEO` | `"ANALYZE_VIDEO"` | — | Yes | `AnalyzeVideoView.tsx` | Frame-by-frame animator drawing & onion-skinning studio |
| `STATS` | `"STATS"` | `⌘8` | Yes | `Stats.tsx` | Storage consumption meter, telemetry & category distribution |
| `SETTINGS` | `"SETTINGS"` | `⌘,` | No | `Settings.tsx` | Feature toggles, project rename, themes, custom schemas |

---

## 3. Global App Shell & Persistent Layout Chrome

The application shell frames all views with consistent navigation, status telemetry, and global keyboard shortcuts.

```
+---------------------------------------------------------------------------------------------------+
|  [Top Loading Bar: 2px accent progress indicator (when busy)]                                     |
+----+----------------------------------------------------------------------------------------------+
|    |  [Breadcrumbs: Videos > Parkour Jump > Analyzer Studio]             [Cmd+K Search] [Theme]    |
| S  +----------------------------------------------------------------------------------------------+
| I  |                                                                                              |
| D  |                                                                                              |
| E  |                                  MAIN VIEW CONTAINER                                         |
| B  |              (Responsive flex-1 viewport with view-specific scroll/canvas mode)              |
| A  |                                                                                              |
| R  |                                                                                              |
|    +----------------------------------------------------------------------------------------------+
|    |  [Status Bar: 14 Videos | 58 Clips | Blender Connected (pulse) | ⌘K Command Palette]         |
+----+----------------------------------------------------------------------------------------------+
|    |  [Mobile TabBar (sm:hidden): Videos | Wall | Canvas | Practice | Organize | Tags | Settings] |
+----+----------------------------------------------------------------------------------------------+
```

### 3.1 Collapsible Sidebar Rail (`Sidebar.tsx`)
- **Desktop Dimensions**: Collapsed width = `60px` (icon rail); Expanded width on mouse hover = `236px`.
- **Header Zone**:
  - **Spool Brand Mark**: Glowing vector spool icon + text label.
  - **Project Workspace Selector (`ProjectSelector.tsx`)**: Dropdown displaying active project folder name, chevron, and modal trigger for creating new workspace folders.
  - **Quick Search Pill**: Triggers Command Palette (`⌘K` shortcut badge).
- **Navigation Groups**:
  - **Workspace Group**:
    - Videos (`BROWSE_LIBRARY` — `⌘1`)
    - Media Wall (`CLIP_FEED` — `⌘2`)
    - Canvas (`CANVAS` — `⌘3`)
    - Practice (`GESTURE_DRAWING` — `⌘4`)
    - Organize (`ORGANIZE_MEDIA` — `⌘5`)
    - Tags (`BROWSE_TAGS` — `⌘6`)
    - Import (`IMPORT_VIDEO` — `⌘7`)
  - **Separator Line** (`1px` subtle border)
  - **System Group**:
    - Stats (`STATS` — `⌘8`)
    - Settings (`SETTINGS` — `⌘,`)
- **Footer Zone**:
  - Fullscreen toggle button (`⌘F`).
  - Theme selector dropdown pill.
  - Version indicator badge (`v0.1.0`).
- **Interactive Micro-Interactions**:
  - Active route indicated by an animated glide accent pill (`layoutId="sidebarActivePill"`).
  - Hovering over nav items displays keyboard shortcut pill (`⌘1`–`⌘8`).

### 3.2 Global Status Bar (`StatusBar.tsx`)
- **Placement**: Fixed at bottom of desktop viewport, height = `30px`, font = JetBrains Mono `10px`.
- **Items (Left to Right)**:
  - Video count counter (e.g., `42 videos`).
  - Extracted clips counter (e.g., `188 clips`).
  - **Blender DCC Status Badge**: Live WebSocket polling indicator (`Blender Connected` with emerald pulse dot vs `Blender Idle`).
  - Right: Quick hint pill `[⌘K] Command palette`.

### 3.3 Command Palette (`CommandPalette.tsx`)
- **Trigger**: `Cmd+K` / `Ctrl+K` globally, or search icon in sidebar.
- **Structure**: Modal overlay with backdrop blur (`blur(32px)`), search input with search icon and clear button, categorized commands:
  - **Recent**: Last 4 executed commands saved in local storage.
  - **Navigation**: Instant jump to all views (`⌘1`–`⌘8`, `⌘,`).
  - **Practice & Study**: Quick launch presets (10-min warmup, 25-min croquis).
  - **Actions**: Fullscreen toggle, Pinterest import, clean orphan files.
  - **Desktop Native (Tauri)**: Switch storage library root folder, Reveal library in OS file explorer.
- **Keyboard Navigation**: `ArrowUp`, `ArrowDown`, `Enter` to execute, `Escape` to close.

### 3.4 Global Drag & Drop Overlay (`GlobalDragOverlay.tsx`)
- **Behavior**: Listens to window drag events. When files or web images are dragged over the window, a full-screen frosted glass overlay appears with dual drop zones:
  - Left Target: **Drop to Video Library** (Creates video package).
  - Right Target: **Drop to Media Wall** (Imports images/GIFs/clips into media folder).
- **Disabled On**: Infinite Canvas (`CANVAS`), where dragging directly drops items at world $(x, y)$ coordinates.

---

## 4. Screen-by-Screen Detailed UI Map

---

### View 0: Onboarding & First-Run Setup (`SELECT_LIBRARY`)

#### Purpose
Guides new users through selecting their local storage directory and creating their first project workspace folder.

#### Layout Blueprint & Wireframe
```
+-----------------------------------------------------------------------+
|                       (Subtle Radial Ambient Glow)                     |
|                                                                       |
|                          [Spool Glowing Icon]                         |
|                     REFERENCE VAULT / SETUP YOUR LIBRARY               |
|                                                                       |
|   +---------------------------------------------------------------+   |
|   |  Choose where your library will be stored on your computer,   |   |
|   |  and name your first workspace project.                       |   |
|   |                                                               |   |
|   |  LIBRARY STORAGE FOLDER                         [Native Folder|   |
|   |  [ [HardDrive] C:/Users/Artist/Pictures/RefVault  [Browse...] ]|   |
|   |                                                               |   |
|   |  FIRST PROJECT WORKSPACE NAME                                 |   |
|   |  [ [Folder] Animation Reference                             ] |   |
|   |                                                               |   |
|   |  [ Create Workspace & Open Vault  -->                       ] |   |
|   +---------------------------------------------------------------+   |
|                                                                       |
|   +-------------------+ +-------------------+ +-------------------+   |
|   | [Film] Video Ref  | | [Cut] Frame Snaps | | [Tag] Custom Meta |   |
|   | Motion study home | | Sub-frame trimmer | | Rate, tag & notes |   |
|   +-------------------+ +-------------------+ +-------------------+   |
+-----------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
- **Ambient Canvas**: Dot grid pattern background with soft amber radial glow.
- **Card Container**: `580px` max-width centered card with 24px border radius (`--radius-2xl`) and deep box-shadow.
- **Folder Location Input**:
  - Text input with monospace font displaying selected native storage path.
  - "Browse…" button (triggers native OS folder dialog via Tauri `pickDirectory`).
- **Project Name Input**: Text input initialized to `"Default"`.
- **Submit Button**: High-contrast primary CTA with hover glow and right arrow icon.
- **Feature Pillars**: 4 value-prop feature cards showcasing core application capabilities.

---

### View 1: Video Library Grid (`BROWSE_LIBRARY`)

#### Purpose
The primary catalog for long-form motion reference videos, choreography, athletic clips, and tutorials.

#### Layout Blueprint & Wireframe
```
+---------------------------------------------------------------------------------------------+
| Videos  42 videos           [Search videos... (/)] [Sort: Name A-Z v] [3-Col|4-Col] [Rescan]|
+---------------------------------------------------------------------------------------------+
| [All]  [#combat 12]  [#parkour 8]  [#walk-cycle 7]  [#sword 5]  [#camera 4]  [#dance 3]         |
+---------------------------------------------------------------------------------------------+
| +-------------------------+ +-------------------------+ +-------------------------+         |
| | [★ 5]       [4 clips]   | |             [12 clips]  | | [★ 4]       [Clips Only]|         |
| |                         | |                         | |                         |         |
| |   (Dynamic Hover Scrub  | |                         | |                         |         |
| |      4-Frame Preview)   | |                         | |                         |         |
| | [> Play Hover Scrim]    | |                         | |                         |         |
| | Parkour Wall Run        | | Sword Fight Scene 02    | | Female Walk Turnaround  |         |
| | by Storror Team         | | by Action Studio        | | by Animator Guild       |         |
| +-------------------------+ +-------------------------+ +-------------------------+         |
| +-------------------------+ +-------------------------+ +-------------------------+         |
| | ...                     | | ...                     | | ...                     |         |
+---------------------------------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
1. **Header & Control Bar**:
   - **View Title & Counter**: Title `"Videos"` + font-mono counter (`42 videos`).
   - **Search Input**: Real-time filtering by title, artist, and tags. Keyboard hotkey `/` focuses input; `Escape` clears.
   - **Sort Dropdown**: Options for `Name A→Z`, `Name Z→A`, `Rating ★` (5-star priority), `Shuffle` (random discovery).
   - **Density Toggle**: Toggle between **Comfortable (3-column)** and **Compact (4-column)** grid layouts.
   - **Rescan Button**: Manual library re-index button with spinning sync animation.
2. **Tag Filter Strip**:
   - Horizontally scrolling pills showing `All` + top 16 indexed tags with frequency counts.
3. **Video Thumbnail Card (`VideoThumbnailCard`)**:
   - **Aspect Ratio**: Locked 16:9 ratio with `--radius-card` rounded corners.
   - **Dynamic Hover Scrubbing (`useDynamicThumbnail`)**: When hovered, cycles 4 evenly sampled preview frames in sequence to inspect movement without opening the video.
   - **Hover Overlay**: Dark scrim with centered glowing play button.
   - **Top Left Badge**: Star rating pill (`★ 5`).
   - **Top Right Badge**: Extracted clips count (`4 clips`) + rose badge `"· Clips Only"` if master footage was deleted to conserve disk space.
   - **Bottom Scrim Overlay**: High-legibility gradient with bold title and `"by <Artist>"` attribution.
4. **Context Modals**:
   - **Rename Video Modal (`Dialog.tsx`)**: Modal to rename title without altering physical disk files.
5. **Keyboard Support**: `ArrowLeft` / `ArrowRight` to navigate cards, `Enter` to open, `/` to search.

---

### View 2: Video Detail & NLE Clip Studio (`VIEW_VIDEO`)

#### Purpose
High-precision video playback, sub-frame motion study, and lossless clip trimming suite.

#### Layout Blueprint & Wireframe
```
+----------------------------------------------------------------------------------------------------+
| [<] Parkour Jump 01 [Pencil]  [Play Main] [Analyze Video] [Send to Blender] [Copy Path] [Details]  |
|     [Main Source Video] [★ 5/5] [Storror] [1920x1080] [60.0 fps] [04:22] [8 Clips] [#jump] [#run]  |
+----------------------------------------------------------------------------------------------------+
| +------------------------------------------------------------------------------------------------+ |
| |                                                                                                | |
| |                                   HERO VIDEO PLAYER VIEWPORT                                   | |
| |                                   (Aspect Ratio Preserved)                                     | |
| |                                                                                                | |
| +------------------------------------------------------------------------------------------------+ |
| | [|<] [<] [Play/Pause] [>] [>|]  00:01:23:14 (F 2004/6280) [Speed: 1x v] [===O===] [Cam] [Pip] [F]| |
+----------------------------------------------------------------------------------------------------+
| v CREATE CLIPS TRIMMING STUDIO (SplitPlanEditor)                                      [Close Trimmer]
| +------------------------------------------------------------------------------------------------+ |
| | In: 00:01:12.40 [Mark In (I)]    Out: 00:01:18.20 [Mark Out (O)]    Duration: 5.80s  [Audition]| |
| | [===============[======ACTIVE SELECTION DRAG WINDOW======]===================================] | |
| | Tags: [#parkour] [#vault]   Rating: [★ ★ ★ ★ ★]   Notes: [Clean cat pass touchdown           ] | |
| | [Queue Clip (Enter)]   Staged: 3 clips   [ Save & Cut All Clips (FFmpeg Stream Copy) ]         | |
+----------------------------------------------------------------------------------------------------+
| CLIPS (8)                                                      [Filter clips...] [Create Clips]     |
| +-------------------------+ +-------------------------+ +-------------------------+                |
| | [Clip 1]        00:04.2 | | [Clip 2]        00:06.1 | | [Clip 3]        00:03.8 |                |
| | Cat Leap Vault          | | Wall Run Touchdown      | | Roll Out Recovery       |                |
| | [★ 5] [#jump] [#vault]  | | [★ 4] [#wall] [#stride] | | [★ 5] [#roll] [#landing]|                |
| +-------------------------+ +-------------------------+ +-------------------------+                |
+----------------------------------------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
1. **Header & Navigation Strip**:
   - Back button (`<`) returning to Video List.
   - Inline Title Editor: Double-click or pencil icon turns title into text input with Save/Cancel buttons.
   - Quick Action Suite:
     - **Play Main Video**: Toggles playback between master footage and active isolated clip.
     - **Analyze Video**: Opens frame-by-frame annotation studio at current playhead timestamp.
     - **Send to Blender**: Transmits active video file to local Blender 3D viewport.
     - **Copy Path**: Copies relative filepath to clipboard with 2s checkmark confirmation.
     - **New Cover**: Regenerates cover thumbnail from a random timestamp.
     - **Edit Details**: Toggles the right-hand slide-over metadata drawer.
   - Meta Specs Badges: Stream state (live emerald dot), rating, artist, resolution, fps, duration, clips count, and tag chips.
2. **Hero Video Player Viewport (`VideoPlayer.tsx`)**:
   - Aspect ratio preservation container with theme ambient glow.
   - "Main Video Unavailable" fallback screen with prompt to play extracted clips.
   - **Viewfinder HUD Overlays**:
     - SMPTE Timecode (`HH:MM:SS:FF`) calculated using exact framerate.
     - Frame Counter (`F# current / total frames`).
     - Resolution and FPS pill (`4K · 60fps`).
   - **Transport & Shuttle Controls**:
     - Sub-frame 1-frame stepping backward (`,`) and forward (`.`).
     - 5-frame stepping backward (`Shift+,`) and forward (`Shift+.`).
     - Shuttle reverse/slow (`J`), pause (`K`/`Space`), forward/fast (`L`).
     - Speed presets dropdown: `0.1x`, `0.25x`, `0.5x`, `0.75x`, `1x`, `1.25x`, `1.5x`, `2x`.
     - Timeline scrubber with buffered time ranges display.
     - Audio volume slider & Mute button (`M`).
     - Frame Snapshot Camera tool (`C`): Captures uncompressed PNG frame with visual shutter flash animation.
     - Picture-in-Picture (`P`) and Fullscreen (`F`).
     - Keyboard shortcuts cheat sheet (`?`).
3. **Split Plan Clip Chopper (`SplitPlanEditor.tsx`)**:
   - Slices footage losslessly via FFmpeg stream-copying without quality degradation.
   - Draggable In-handle (`I`), Out-handle (`O`), and selection time window.
   - Audition Loop Mode (`Space`): Plays active segment in continuous loop.
   - Metadata staging: Tags input, 5-star rating, notes.
   - Staging queue: View, audition, reorder, duplicate, or delete staged clips.
   - "Save & Cut Clips" batch execution button.
4. **Bottom Clips Shelf**:
   - 3-column responsive grid displaying all extracted clips.
   - `ClipCard`: Active selection ring, duration badge, title, rating, and tag pills.
5. **Slide-Over Metadata Drawer (`MetadataPanel.tsx`)**:
   - Slides from right screen edge (`max-w-lg`).
   - Title, Artist autocomplete combobox (Google Maps style), Star Rating, Tag input chips, Notes textarea, Custom dynamic schema fields, Delete operations.

---

### View 3: Media Wall & Inspiration Feed (`CLIP_FEED`)

#### Purpose
Masonry visual inspiration wall for concept art, character references, screenshots, GIFs, and extracted motion clips.

#### Layout Blueprint & Wireframe
```
+-----------------------------------------------------------------------------------------------+
| Media Wall  1,240 items           [Search assets... (/)]  [All|Videos|Clips|Images|GIFs] [★]  |
+-----------------------------------------------------------------------------------------------+
| [#cyberpunk] [#lighting] [#anatomy] [#environment] [#costume]  [Sort: Newest v] [Density: 3 v]|
+-----------------------------------------------------------------------------------------------+
| +--------------------+ +--------------------+ +--------------------+ +--------------------+  |
| | [Image Node]       | | [Video Clip Node]  | | [Tall Concept Art] | | [GIF Animation]    |  |
| |                    | | (Auto-plays hover) | |                    | | (Loops)            |  |
| |                    | | [★] [Palette] [3D] | |                    | |                    |  |
| | [★] [Palette] [3D] | | [Tag Editor] [Del] | |                    | |                    |  |
| | Neon Street Alley  | | Sword Parry 01     | | Cyborg Mech Armor  | | Running Cat Cycle  |  |
| | [#cyber] [#env]    | | [#fight] [#sword]  | | [#character] [#sci]| | [#cat] [#walk]     |  |
| +--------------------+ +--------------------+ +--------------------+ +--------------------+  |
| +--------------------+ +--------------------+ +--------------------+ +--------------------+  |
| | ...                | | ...                | | ...                | | ...                |  |
+-----------------------------------------------------------------------------------------------+
|                                [Load More / Infinite Scroll Intersection]                     |
+-----------------------------------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
1. **Header & Filter Bar (`FeedFilterBar.tsx`)**:
   - Type filter pills: `All`, `Videos`, `Clips`, `Images`, `GIFs`.
   - Favorites filter toggle (`★` button).
   - Dynamic tag cloud chips with item count badges.
   - Attribute filter dropdowns (based on custom schema categories).
   - Sort dropdown: `Newest First`, `Oldest First`, `Name (A→Z)`, `Name (Z→A)`, `Random Shuffle`.
   - Density selector:
     - **Compact**: 2–7 masonry columns (dense skimming).
     - **Balanced**: 1–5 masonry columns (standard discovery).
     - **Showcase**: 1–3 large masonry columns (detailed study).
   - View mode switcher: Masonry Grid vs Immersive Single-Column Feed.
2. **Media Card (`FeedCard.tsx`)**:
   - Automatic aspect ratio preservation with CSS columns.
   - Dynamic hover scrubbing & audio unmute for video clips.
   - Quick Action Hover Toolbar:
     - Star favorite toggle (`S`).
     - 10-Style Color Palette generator (`P`).
     - Send to Blender 3D Viewport (`Shift+B`).
     - Tag Editor modal trigger.
     - Copy relative path.
     - Delete item (with 6-second undo toast).
   - Click card -> opens full Media Lightbox.
3. **Scroll Engine**:
   - Infinite scroll triggered via `IntersectionObserver`.
   - Floating "Scroll to top" button when scrolled down $>400\text{px}$.

---

### View 4: Media Lightbox & Artist Inspection Suite

#### Purpose
Full-screen high-resolution inspection suite equipped with visual artist diagnostic tools and drawing overlay.

#### Layout Blueprint & Wireframe
```
+-----------------------------------------------------------------------------------------------+
| [<- Prev]                                                                        [Next ->] [X]|
|                                                                                               |
|     TOP HUD: [Zoom: 140%] [Reset 0] [Flip H] [Flip V] [Grayscale] [Notan] [Invert] [Grid v]   |
|                                                                                               |
|                          +---------------------------------------+                            |
|                          |                                       |                            |
|                          |                                       |                            |
|                          |         HIGH-RESOLUTION ASSET         |                            |
|                          |            (Pan & Zoomable)           |                            |
|                          |                                       |                            |
|                          |   [Optional Drawing Overlay Layer]    |                            |
|                          |                                       |                            |
|                          +---------------------------------------+                            |
|                                                                                               |
|     DRAW TOOLBAR (When Active): [Pen] [Eraser] [Colors: R A C G P W B] [Size: 4px] [Undo] [Clear]
|                                                                                               |
|     BOTTOM ACTIONS: [★ Star] [Drop to Canvas (B)] [Gesture Practice] [Palette (P)] [Blender]  |
+-----------------------------------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
1. **Zoom & Pan Navigation**:
   - Smooth mouse wheel zoom (100% to 500%).
   - Left-click and drag panning across high-res details.
   - `0` key resets to 1:1 fit.
2. **Artist Diagnostic Suite (HUD & Hotkeys)**:
   - **Flip Horizontal (`H`)**: Spot anatomical proportion drift.
   - **Flip Vertical (`V`)**: Evaluate abstract composition silhouettes.
   - **Grayscale (`G`)**: Strip chroma to check pure lighting values.
   - **High Contrast / Notan (`C`)**: Boost contrast to 165% to verify 2-value silhouette readability.
   - **Invert Colors (`I`)**: Reverse values to evaluate negative space shapes.
   - **Proportion Grids (`O`)**: Rule of Thirds ($3\times3$), Golden Ratio ($\Phi$), Square Grid.
3. **Breakdown Sketching Overlay (`DrawingCanvas.tsx`)**:
   - Toggle Draw Mode (`D` key).
   - Draw action lines, anatomical rhythms, and perspective grids directly over reference.
   - Pen tool, Eraser tool, 7 color presets, stroke thickness slider (2px–16px), Undo (`Ctrl+Z`), Redo (`Ctrl+Y`), Clear.
4. **10-Variation Color Palette Generator (`PaletteViewerModal.tsx`)**:
   - K-Means color clustering generating 10 palettes: Original, Vibrant, Muted, Pastel, Dark, Cinematic, Fantasy, Cyberpunk, Seasonal, Color Harmony.
   - Color code copy: HEX, RGB, HSL, OKLCH, CSS Variables, JSON download.
5. **Direct Actions**:
   - Drop into Moodboard Canvas (`B`).
   - Start Gesture Practice seeded with this asset.
   - Send to Blender (`Shift+B`).

---

### View 5: PureRef-Style Infinite Moodboard Canvas (`CANVAS`)

#### Purpose
Infinite 2D spatial canvas replacing standalone collage software (PureRef). Enables arranging reference images, animated GIFs, looping videos, sticky text notes, and color swatches.

#### Layout Blueprint & Wireframe
```
+-----------------------------------------------------------------------------------------------+
| [Board: Main Character v] [Sticky Note] [Auto-Pack] [Snap: ON] [Pipette] [Theme v] [Zen] [?]  |
+-----------------------------------------------------------------------------------------------+
|                                                                                               |
|    +-------------------+    +---------------------------+        +-------------------+        |
|    | [Image Node]      |    | [Looping Video Node]      |        | [Amber Note Node] |        |
|    | (Crop / Flip / R) |    | (Hover sound control)     |        | Facial anatomy    |        |
|    |                   |    |                           |        | landmarks check   |        |
|    +-------------------+    +---------------------------+        +-------------------+        |
|                                                                                               |
|         +-------------------------------------------------------+                             |
|         | [Group Box: Armor Details]                             |                             |
|         | +--------------------+     +--------------------+     |                             |
|         | | Gauntlet Specular  |     | Shoulder Pauldron  |     |   [Radar Mini-Map]          |
|         | +--------------------+     +--------------------+     |   +---------------+         |
|         +-------------------------------------------------------+   | [.]  [..] [x] |         |
|                                                                     +---------------+         |
+-----------------------------------------------------------------------------------------------+
| ^ CLIP & MEDIA DRAWER (188 items)                      [Search drawer...] [All|Clips|Wall]    |
| [Thumb 1]  [Thumb 2]  [Thumb 3]  [Thumb 4]  [Thumb 5]  [Thumb 6]  [Thumb 7]  [Thumb 8]        |
+-----------------------------------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
1. **Floating Header Bar (`CanvasHeaderBar.tsx`)**:
   - **Board Switcher**: Dropdown to search, switch, create, or delete boards.
   - **Quick Actions**:
     - Add Sticky Text Note (`N` / `T`).
     - Auto-Pack Layout (`Ctrl+P`): Bin-packs nodes into compact collage.
     - Magnetic Snapping Toggle (Magnet icon).
     - Color Eyedropper (`I`): Samples colors from canvas pixels.
     - Pinterest Import modal trigger.
     - Practice Studio launcher.
   - **Canvas Theme Selector**: Studio Charcoal, OLED Pure Black, 18% Mid-Grey, Slate Deep.
   - **History**: Undo (`Ctrl+Z`), Redo (`Ctrl+Shift+Z`).
   - **Zoom Controls**: Zoom In (`+`), Zoom Out (`-`), Reset 100%, Fit Selected/All (`F`).
   - **Zen Mode**: Hides all toolbars and status bars for edge-to-edge canvas.
   - **Keyboard Shortcuts Cheat Sheet** (`?`).
2. **Mixed Media Canvas Nodes (`CanvasNodeComponent.tsx`)**:
   - Supported node types: Images, Videos (interactive playback & hover sound), Animated GIFs, Sticky Notes (6 color presets, markdown formatting, font sizes).
   - 8-point interactive corner/edge scaling.
   - Interactive Crop Tool (`C` / `E`).
   - 90° Clockwise/Counter-clockwise Rotation (`R` / `Shift+R`).
   - Visual checks: Flip H/V, Grayscale (`Alt+G`), High Contrast (`Alt+C`), Invert (`Alt+I`).
   - Box Grouping (`G`): Wraps multiple nodes in a labeled boundary box with shared translation.
   - Z-Index layering: Bring to Front, Send to Back.
   - Transform Lock.
3. **Right-Click Context Menu (`CanvasContextMenu.tsx`)**:
   - Node-specific: Visual checks, crop, rotate, extract palette swatches, lock, send to Blender, delete.
   - Canvas-specific: Add note, auto-pack, align (left/center/right/top/middle/bottom), distribute (H/V), normalize dimensions (match width/height), fit view, clear board.
4. **Radar Mini-Map (`CanvasMiniMap.tsx`)**:
   - Collapsible floating radar at bottom-right showing all node positions and draggable camera viewport rectangle.
5. **Slide-Up Clip Drawer (`ClipDrawer.tsx`)**:
   - Bottom drawer allowing users to search videos, extracted clips, and media images, and drag them directly onto canvas coordinates.

---

### View 6: Gesture Drawing Practice Studio (`GESTURE_DRAWING`)

#### Purpose
Timed figure drawing, croquis practice, and speed painting studio equipped with academic schedule presets, countdown metronomes, and session summaries.

#### Layout Blueprint & Wireframe
```
+-----------------------------------------------------------------------------------------------+
| [< Exit Studio]   Pose 4 / 15: Warmup 30s Poses   Elapsed: 02:45           [Grids v] [Checks v]
+-----------------------------------------------------------------------------------------------+
|                                                                                               |
|                               +-------------------------------+                               |
|                               |                               |                               |
|                               |                               |                               |
|                               |       ACTIVE POSE MODEL       |                               |
|                               |     (Pan & Zoom Supported)    |                               |
|                               |                               |                               |
|                               +-------------------------------+                               |
|                                                                                               |
|               +---------------------------------------------------------------+               |
|               | [|< Prev]  [Pause/Resume (Space)]  [Next >|]  [+30s Extend]   |               |
|               |           (Circular Countdown Timer Ring: 00:22)              |               |
|               | [Flip H]  [Grayscale]  [Notan]  [Thirds Grid]  [★ Fav]  [3D]  |               |
|               +---------------------------------------------------------------+               |
+-----------------------------------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
1. **Setup Phase Modal (`GestureSetupModal.tsx`)**:
   - **Academic Schedule Presets**:
     - *Quick 10-Minute Warmup* (10 $\times$ 30s poses).
     - *25-Minute Classic Croquis* (30s $\times$ 5, 1m $\times$ 5, 2m $\times$ 5).
     - *Extended Academic Class* (up to 10m poses).
     - *Deep Study Session* (20m poses).
     - *Fixed Interval*: Custom seconds per pose (15s to 300s).
   - **Source Pool**: Entire Vault, Specific Tag subsets (e.g. `#figure`, `#combat`), or Canvas Boards.
   - **Media Filter**: Images only, Videos only, or Both.
   - **Rest Breaks**: Configurable interval pauses (5s, 10s, 15s) between poses.
   - **Audio Cue System (`useGestureAudio.ts`)**: Chime, Bell, Beep, Metronome Click; 5-second warning tick.
2. **Active Practice HUD (`GestureHUD.tsx`)**:
   - Circular countdown timer with dynamic color shift (green → amber → rose).
   - Pose sequence progress counter (`Pose 4 / 15`) and stage label.
   - Transport: Previous (`Left Arrow`), Pause/Resume (`Space`), Skip Next (`Right Arrow`), Add +30s Extension (`+`).
   - Artist diagnostic checks: Flip H/V, Grayscale, High Contrast, Invert, Proportion Grids (Thirds, Golden Ratio, Square).
   - Star favorite toggle (`S`), Drop pose to Canvas, Send to Blender (`Shift+B`).
   - Rest screen: Frosted rest card counting down until the next pose begins.
3. **Session Summary Modal (`GestureSummaryModal.tsx`)**:
   - Performance metrics: Completed poses count, skipped poses count, total session time.
   - Pose history timeline grid showing thumbnail and duration spent on each pose.
   - CTA **"Save Session to Moodboard"**: Generates a new PureRef canvas board containing all practiced poses.

---

### View 7: Media Organizer & Hierarchical File Tree (`ORGANIZE_MEDIA`)

#### Purpose
Dual-pane file management interface for organizing large reference collections, batch sorting, and folder categorization.

#### Layout Blueprint & Wireframe
```
+-----------------------------------------------------------------------------------------------+
| Organize  1,420 items           [Search files...]  [All|Images|Videos|GIFs]  [Grid|List]  [+] |
+-----------------------------------------------------------------------------------------------+
| FOLDER TREE (Left 280px)      | MEDIA EXPLORER (Right Area)                                   |
| +---------------------------+ | +-----------------------------------------------------------+ |
| | [Bucket: All Media (1420)]| | | Banner: Characters / Cyberpunk Reference (Cover Image)    | |
| | [Bucket: Root Loose (14)] | | | Markdown description: "Focus on hard-surface cyberware"   | |
| | [Bucket: Starred (86)]    | | +-----------------------------------------------------------+ |
| |                           | |                                                               |
| | v Characters (840)        | | [x] Select All   Sort: [Name A-Z v]   View: [Grid v]          |
| |   > Anatomy (210)         | | +---------------+ +---------------+ +---------------+         |
| |   v Cyberpunk (320)       | | | [x] [Image]   | | [x] [Image]   | | [ ] [GIF]     |         |
| |       Streetwear (90)     | | | Cyber Cop 01  | | Mech Arm Spec | | Neon HUD Loop |         |
| |       Cyborgs (230)       | | | 2.4 MB        | | 4.1 MB        | | 8.2 MB        |         |
| |   > Fantasy (310)         | | +---------------+ +---------------+ +---------------+         |
| | > Environments (420)      | |                                                               |
| | > Weapons & Props (160)   | |                                                               |
+-----------------------------+-----------------------------------------------------------------+
| [FLOATING BATCH ACTION BAR: 2 items selected | [Move to Folder] [Move to Project] [Send 3D] [Del]|
+-----------------------------------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
1. **Hierarchical Folder Tree (`FolderTree.tsx`)**:
   - Smart Buckets: All Media, Root Unorganized files, Starred / Favorites.
   - Nested directory tree with expand/collapse arrows, folder icons, and item count badges.
   - Folder operations: Create subfolder, Rename folder, Delete folder (options to move contents to parent vs permanent delete).
   - Drag-and-drop target: Drag media cards directly into tree folders.
2. **Folder Information Banner (`FolderInfoBanner.tsx`)**:
   - Displays folder cover image, rich markdown description, and assigned folder tags.
   - "Edit Folder Info" modal trigger (`FolderMetaModal.tsx`).
3. **Media Explorer Panel**:
   - Filter by media type (All, Images, Videos, GIFs).
   - Sort by Name (A-Z, Z-A) and File Size (Ascending, Descending).
   - View mode toggle: Responsive Grid vs Virtualized Table List (`useVirtualizer`).
4. **Floating Batch Action Bar (`BatchActionBar.tsx`)**:
   - Appears when 1+ items are selected via checkbox or range-select (`Shift+Click`).
   - Actions: Move to Folder (`MoveToFolderModal.tsx`), Move to Another Project Workspace (`MoveToProjectModal.tsx`), Send to Blender, Bulk Delete (with undo toast).

---

### View 8: Tag Browser & 3-State Boolean Filter Engine (`BROWSE_TAGS`)

#### Purpose
Advanced Boolean discovery engine enabling complex queries (`+tag` inclusion AND `-tag` exclusion) across indexed videos and clips.

#### Layout Blueprint & Wireframe
```
+-----------------------------------------------------------------------------------------------+
| Tag Browser                     [Search tags or attributes...]        Mode: [Match ALL | Match ANY]
+-----------------------------------------------------------------------------------------------+
| PRESETS: [Saved: Action Sword v] [Save Current]  |  TAG SORT: [Frequency v]                   |
+-----------------------------------------------------------------------------------------------+
| DERIVED SCHEMA CATEGORIES:                                                                    |
| [All Tags]  [Artist]  [Shot Type]  [Lighting]  [Animation Style]  [Camera Angle]              |
|                                                                                               |
| TAG CLOUD:                                                                                    |
| [+combat (42)]  [+sword (28)]  [-cinematic (14)]  [parkour (19)]  [walk (15)]  [turnaround (8)] |
| (Click to include '+', Alt-Click to exclude '-', Click again to reset)                        |
+-----------------------------------------------------------------------------------------------+
| RESULTS: 18 Matches Found                                            Sort: [Clips First v]    |
| +-------------------------+ +-------------------------+ +-------------------------+           |
| | [Clip] Jump Slash 02    | | [Clip] Dual Katana Combo| | [Video] Sword Choreography|           |
| | Video: Wuxia Action     | | Video: Ninja Fight      | | 12 Clips Inside         |           |
| | [+combat] [+sword]      | | [+combat] [+sword]      | | [+combat] [+sword]      |           |
| +-------------------------+ +-------------------------+ +-------------------------+           |
+-----------------------------------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
1. **3-State Boolean Engine**:
   - **Neutral (Gray)**: Not factored into query.
   - **Included (`+tag`, Accent Green/Violet)**: Asset **MUST** contain this tag.
   - **Excluded (`-tag`, Red Strikethrough)**: Asset **MUST NOT** contain this tag (e.g., find sword fights that are *not* cinematic slow-motion).
   - **Match Mode Toggle**: Match ALL (strict `AND`) vs Match ANY (broad `OR`).
2. **Schema Category Tabs**:
   - Derives tag groups dynamically from custom library configuration schema fields.
3. **Filter Presets Manager**:
   - Save multi-tag query configurations as named presets in local storage for one-click reuse.
4. **Results Grid**:
   - Displays matching Main Videos and Extracted Clips.
   - QuickLook inspection lightbox on click.
   - Quick action to launch Gesture Practice Studio seeded with the active search results.

---

### View 9: Media & Video Ingestion Studio (`IMPORT_VIDEO`)

#### Purpose
Unified ingestion center for importing long-form video files, batch image media, and crawling public Pinterest boards.

#### Layout Blueprint & Wireframe
```
+-----------------------------------------------------------------------------------------------+
| [< Back to Videos]   IMPORT TO VAULT                                                          |
|                      [Tab: Long Video Reference] [Tab: Media Files] [Tab: Pinterest Import]   |
+-----------------------------------------------------------------------------------------------+
| +-------------------------------------------------------------------------------------------+ |
| |                                 DRAG & DROP IMPORT ZONE                                   | |
| |                      Drop video files or click to browse from disk                        | |
| |                                  [Browse Video Files]                                     | |
| +-------------------------------------------------------------------------------------------+ |
|                                                                                               |
| METADATA SPECIFICATIONS (Applied to import):                                                  |
| Title:        [ Parkour Jump Compilation                                                    ] |
| Artist:       [ Storror Team                                                                ] |
| Tags:         [ [#parkour] [#jump] [#flips]                                               + ] |
| Star Rating:  [ ★ ★ ★ ★ ☆ ]                                                                 |
| Notes:        [ High-quality natural light reference for athletic locomotion               ] |
| Custom Fields:[ Camera: Wide Angle v ]  [ Style: Live Action v ]                              |
|                                                                                               |
| [ Start Import & Build Reference Vault Package ]                                              |
+-----------------------------------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
1. **Mode 1: Long Video Reference (`video`)**:
   - Video file dropzone (`.mp4`, `.mov`, `.webm`, `.mkv`).
   - Metadata inputs: Title auto-suggested from filename, Artist autocomplete, Tag chips input, 5-Star rating, Notes textarea, Custom schema fields.
   - Creates structured directory: `videos/<Title>/main.mp4`, `metadata.json`, `clips.json`.
2. **Mode 2: Media Assets (`media`)**:
   - Multi-file dropzone for images, GIFs, and short clips.
   - Destination folder dropdown (select existing media subfolder or enter new subfolder name).
   - Batch tags applied to all uploaded assets.
3. **Mode 3: Pinterest Board Importer (`pinterest`)**:
   - Public board link input (`pinterest.com/...` or `pin.it/...`).
   - Live board inspection preview (board name, pin count, thumbnail preview strip).
   - Max pin count limit slider (10 to 500 pins).
   - "Auto-Create Moodboard Canvas" checkbox (arranges all downloaded pins on a new canvas board).

---

### View 10: Video Analyzer & Annotation Studio (`ANALYZE_VIDEO`)

#### Purpose
Frame-by-frame animation breakdown studio for sketching lines of action, keyframe bookmarks, and onion-skinning overlays.

#### Layout Blueprint & Wireframe
```
+-----------------------------------------------------------------------------------------------+
| [< Back]  Analyzing: Fight_Kick_Turnaround.mp4  [FPS: 24 v]  [Theater] [Fullscreen] [Save Work]|
+-----------------------------------------------------------------------------------------------+
|                                                                                               |
|                         +-------------------------------------------+                         |
|                         |                                           |                         |
|                         |          HERO VIDEO VIEWPORT              |                         |
|                         |    +---------------------------------+    |                         |
|                         |    | SYNCHRONIZED DRAWING CANVAS     |    |                         |
|                         |    | (Action lines, arcs of motion,  |    |                         |
|                         |    |  onion skin previous/next frames|    |                         |
|                         |    +---------------------------------+    |                         |
|                         |                                           |                         |
|                         +-------------------------------------------+                         |
|                                                                                               |
| DRAW TOOLBAR: [Pen] [Pencil] [Arrow] [Arc Line] [Eraser] [Colors: R C Y W] [Size: 4px] [Undo] |
| ONION SKIN:   [x] Enable  Prev: [Rose 1f v]  Next: [Cyan 1f v]  Opacity: [===O=== 35%]        |
+-----------------------------------------------------------------------------------------------+
| TIMELINE: [|< Prev Keyframe] [Play/Pause] [Next Keyframe >|]  Frame 048 / 120 (00:02.00)      |
| [===================|====*========*========*===============================================] |
|                     (Keyframe Markers * with attached sketches & notes)                       |
+-----------------------------------------------------------------------------------------------+
| v KEYFRAMES DRAWER (3 Bookmarks)                                              [Open Drawer]   |
| [F# 12: Anticipation]        [F# 48: Contact Point]        [F# 84: Follow-Through]            |
+-----------------------------------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
1. **Header Controls**:
   - Framerate selector presets (`24 fps`, `30 fps`, `60 fps`, or custom).
   - Theater mode & Fullscreen mode toggles.
   - Save Annotations button (persists sketches to `annotations.json`).
2. **Synchronized Video Drawing Canvas (`VideoDrawingCanvas.tsx`)**:
   - HTML5 video playback synchronized with an HTML5 drawing canvas overlay.
   - Drawing tools: Pen, Pencil, Marker, Straight Line, Directional Arrow, Arc / Motion Line, Eraser.
   - Color picker & stroke thickness slider (2px–16px).
   - Undo/Redo history stack.
3. **Onion Skinning Engine**:
   - Customizable previous frame color (default: Rose `#f43f5e`) and next frame color (default: Cyan `#06b6d4`).
   - Opacity slider (10% to 80%).
   - Range setting (1 to 3 frames backward and forward).
4. **Timeline (`AnalysisTimeline.tsx`, parts in `video-analyzer/timeline/`)**:
   - Playback row: previous/next mark, frame step, play, current frame, framerate, Key/Breakdown buttons, speed, holds, snapshot.
   - Dope sheet (`TimelineTracks.tsx`): a frame ruler, a lane for marks (one shape per pose type, a bar underneath when the frame has a sketch) and a lane for loops (overlapping loops get their own row). Drag to scrub by whole frames; wheel zooms at the pointer, Shift+wheel pans. Click a loop to switch it on or off; drag the active one to move it, or its ends to trim it.
   - Loop and zoom row: In/Out, loop, back-and-forth, saved loops (rename, delete), send the loop to Blender, and a miniature of the whole video (`TimelineNavigator.tsx`) whose box is the visible part. `F` zooms to the loop, `Esc` shows everything.
5. **Keyframes Drawer (`KeyframesDrawer.tsx`)**:
   - Side drawer cataloging all annotated frames with thumbnail previews and artist notes. Clicking jumps playhead to that frame.

---

### View 11: Storage Statistics & Telemetry (`STATS`)

#### Purpose
Visual storage consumption audit, media type breakdown, and library health analytics.

#### Layout Blueprint & Wireframe
```
+-----------------------------------------------------------------------------------------------+
| Library Statistics     C:/Users/Artist/Pictures/ReferenceVault                      [Refresh] |
+-----------------------------------------------------------------------------------------------+
| STORAGE CONSUMPTION METER (Total: 48.6 GB)                                                    |
| [======= Videos 68% =======][== Clips 14% ==][= Images 12% =][ GIFs 4% ][ Thumbs ][ Meta ]   |
+-----------------------------------------------------------------------------------------------+
| +-------------------+ +-------------------+ +-------------------+ +-------------------+       |
| | Total Videos      | | Extracted Clips   | | Media Wall Items  | | Indexed Tags      |       |
| | 42 Videos         | | 188 Clips         | | 1,240 Assets      | | 94 Unique Tags    |       |
| +-------------------+ +-------------------+ +-------------------+ +-------------------+       |
+-----------------------------------------------------------------------------------------------+
| CATEGORY BREAKDOWN:                                                                           |
| +-----------------------------+ +-----------------------------+ +---------------------------+ |
| | Videos                      | | Extracted Clips             | | Images & Concept Art      | |
| | 33.2 GB (68.3%)             | | 6.8 GB (14.0%)              | | 5.8 GB (11.9%)            | |
| | 42 files                    | | 188 files                   | | 1,020 files               | |
| +-----------------------------+ +-----------------------------+ +---------------------------+ |
+-----------------------------------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
1. **Multi-Segmented Storage Bar**:
   - Proportional colored segments for Videos (accent), Clips (cyan), Images (mint), GIFs (pink), Thumbnails, and Metadata sidecars.
2. **Metric Summary Cards**:
   - Total Storage, Total Videos, Extracted Clips, Media Items, Unique Tags.
3. **Category Breakdown Grid**:
   - Card per media category showing formatted bytes (`GB`/`MB`), file counts, and percentage of vault.

---

### View 12: Application Settings & Schema Configuration (`SETTINGS`)

#### Purpose
Configuration center for studio modules, custom metadata taxonomy, display settings, and workspace preferences.

#### Layout Blueprint & Wireframe
```
+-----------------------------------------------------------------------------------------------+
| Preferences & Settings                  [Search settings... (/)]                              |
+-----------------------------------------------------------------------------------------------+
| TABS: [All Settings] [1. Creative Tools] [2. Project] [3. Tags & Schema] [4. Display] [5. Feed]|
+-----------------------------------------------------------------------------------------------+
| TAB 3: TAGS & CUSTOM SCHEMA BUILDER                                                           |
| Define custom metadata fields for videos, clips, and folders.                                 |
|                                                                                               |
| PRESET SCHEMAS: [Load: 2D/3D Animator] [Load: Filmmaker / DoP] [Load: Concept Artist]         |
|                                                                                               |
| CURRENT FIELDS (5):                                                          [+ Add Field]    |
| +-------------------------------------------------------------------------------------------+ |
| | Field Name       Target      Type         Options                         Actions         | |
| | Shot Type        Clip        Select       [Close-up, Wide, Medium, Macro] [Edit] [Delete] | |
| | Camera Angle     Video/Clip  Select       [Eye Level, Low, High, Dutch]   [Edit] [Delete] | |
| | Lighting Mood    All         Multi-Select [Golden Hour, Rim Light, Noir]  [Edit] [Delete] | |
| | Character Name   All         Text         —                               [Edit] [Delete] | |
| +-------------------------------------------------------------------------------------------+ |
+-----------------------------------------------------------------------------------------------+
```

#### UI Elements & Data Specifications
1. **Tab 1: Creative Tools Modules (`FeaturesSettingsTab.tsx`)**:
   - Modular feature toggles: AI Privacy Shield, Gesture Drawing Studio, Blender 3D Bridge, Pinterest Importer. Disabling cleanly hides buttons across the entire app.
2. **Tab 2: Project & Storage (`ProjectSettingsTab.tsx`)**:
   - Workspace display name editor, physical folder location display, Cover Thumbnail batch regenerator, Orphan metadata sidecar cleaner.
3. **Tab 3: Custom Tags & Schema Builder (`CategoriesSettingsTab.tsx`)**:
   - Preset schemas: *2D/3D Animator* (Action type, Body part, Turnaround), *Filmmaker/DoP* (Shot size, Lens, Lighting), *Concept Artist* (Environment, Architecture, Mood).
   - Custom Field Creator: Name, Target (Video, Clip, Folder), Type (`text`, `number`, `select`, `boolean`, `multiselect`), Choice options list.
4. **Tab 4: Appearance & Display (`DisplaySettingsTab.tsx`)**:
   - Theme Selector (7 color presets).
   - "Show titles in board cards" toggle.
   - **Global Focus Blur Mode**: Blurs all background UI when hovering over specific items (ADHD-friendly focus mode).
5. **Tab 5: Media Wall & Playback (`MediaWallSettingsTab.tsx`)**:
   - Hover scrub delay slider (immediate vs 200ms delay), default audio mute on hover.

---

## 5. Global Modals, Floating Toolbars & Drawer Inventory

| Modal / Overlay Component | File Location | Trigger / Entry Point | Key Functionality |
|---|---|---|---|
| **Command Palette** | `CommandPalette.tsx` | `⌘K` / `Ctrl+K` | Global search, jump to view, shortcuts, desktop folder switch |
| **Global Drag Overlay** | `GlobalDragOverlay.tsx` | Dragging files over window | Dual drop targets: Ingest as Video vs Ingest as Media Wall file |
| **Media Lightbox** | `MediaLightbox.tsx` | Clicking any Media Wall card | 500% zoom, pan, flip, grayscale, notan, drawing layer, palette |
| **10-Style Palette Viewer** | `PaletteViewerModal.tsx` | `P` key / palette icon | Extracts 10 palette variations with OKLCH, HEX, RGB, CSS export |
| **Split Plan Chopper** | `SplitPlanEditor.tsx` | "Create Clips" in Video Detail | Sub-frame In/Out trimming, audition loop, batch FFmpeg slicing |
| **Video Metadata Drawer** | `MetadataPanel.tsx` | "Edit Details" button | Slide-over drawer for ratings, tags, artist autocomplete, custom fields |
| **Canvas Clip Drawer** | `ClipDrawer.tsx` | Slide-up tab on Canvas | Browse library assets and drag them directly into canvas space |
| **Canvas Radar Mini-Map** | `CanvasMiniMap.tsx` | Bottom-right canvas radar | Visual minimap of all canvas cards with draggable camera frustum |
| **Canvas Context Menu** | `CanvasContextMenu.tsx` | Right-click on Canvas | Contextual actions: flip, crop, rotate, lock, pack, extract swatches |
| **Canvas Shortcuts Modal** | `CanvasShortcutModal.tsx` | `?` key on Canvas | Complete keyboard hotkey reference for canvas manipulation |
| **Gesture Setup Modal** | `GestureSetupModal.tsx` | Opening Practice Studio | Select workout preset, tag pool, intervals, and audio chimes |
| **Gesture HUD** | `GestureHUD.tsx` | Active drawing session | Circular countdown ring, transport, checks, favorites |
| **Gesture Summary Modal** | `GestureSummaryModal.tsx` | Practice session finish | Session telemetry, pose grid, "Save Session to Canvas" button |
| **Batch Action Bar** | `BatchActionBar.tsx` | Multi-selecting media files | Floating bottom bar: Move to folder, Move to project, Blender, Delete |
| **Move to Folder Modal** | `MoveToFolderModal.tsx` | Batch bar action | Interactive folder tree selector for relocating assets |
| **Move to Project Modal** | `MoveToProjectModal.tsx` | Batch bar action | Move assets across independent project workspaces |
| **Folder Metadata Modal** | `FolderMetaModal.tsx` | Organizer folder header | Assign folder cover image, markdown description, folder tags |
| **Pinterest Import Modal** | `PinterestImportModal.tsx` | Import tab / Canvas button | Public board crawler with pin limit slider and auto-canvas creation |
| **Toast Notification Stack** | `ToastProvider.tsx` | System actions & deletes | Floating notifications with progress bars and 6s "Undo" buttons |

---

## 6. Design System & Token Inventory

Reference Vault uses a centralized design token architecture (`design-tokens.css`).

### 6.1 Spacing Scale (8px Base Grid)
| Token | Value | Primary Usage |
|---|---|---|
| `--space-1` | `4px` | Badge padding, micro gaps |
| `--space-2` | `8px` | Icon button margins, chip spacing |
| `--space-3` | `12px` | Input internal padding, dropdown gaps |
| `--space-4` | `16px` | Card internal padding, toolbar padding |
| `--space-5` | `20px` | Section margins |
| `--space-6` | `24px` | Modal body padding, grid gap |
| `--space-8` | `32px` | Page container padding |
| `--space-10` | `40px` | Hero container spacing |

### 6.2 Border Radius Scale
| Token | Value | Target Components |
|---|---|---|
| `--radius-xs` | `4px` | Badges, timecode kbd shortcuts |
| `--radius-sm` | `6px` | Tag chips, small icon buttons |
| `--radius-md` | `9px` | Standard buttons, input fields |
| `--radius-lg` | `12px` | Dropdown menus, tooltips |
| `--radius-card`| `14px` | Video cards, media cards |
| `--radius-xl` | `16px` | Floating HUD toolbars, drawer containers |
| `--radius-dialog`| `20px`| Modals, dialog boxes |
| `--radius-2xl`| `24px` | Onboarding panels, hero viewports |
| `--radius-full`| `9999px`| Circular buttons, pill tabs |

### 6.3 Typography Scale
- **Display & Interface Font**: `Plus Jakarta Sans`, `Inter`, sans-serif.
- **Data & Timecode Font**: `JetBrains Mono`, `Fira Code`, monospace.

| Token | Size | Weight | Line Height | Usage |
|---|---|---|---|---|
| `--text-hero` | `40px` (`2.5rem`) | `800` (Extrabold) | `1.15` | Onboarding display titles |
| `--text-display` | `30px` (`1.875rem`) | `700` (Bold) | `1.15` | Primary screen titles |
| `--text-heading` | `22px` (`1.375rem`) | `700` (Bold) | `1.3` | Section headers |
| `--text-title` | `17px` (`1.0625rem`)| `600` (Semibold) | `1.3` | Card titles, modal headers |
| `--text-body` | `15px` (`0.9375rem`)| `400` (Regular) | `1.65` | Standard interface copy |
| `--text-body-sm` | `13.5px` (`0.84rem`)| `400` / `500` | `1.5` | Secondary descriptions |
| `--text-label` | `12px` (`0.75rem`) | `600` (Semibold) | `1.3` | Form field labels |
| `--text-caption` | `11px` (`0.6875rem`)| `500` (Medium) | `1.3` | Status telemetry, badges |
| `--text-micro` | `10px` (`0.625rem`)| `600` (Monospace) | `1` | Keyboard shortcuts, SMPTE frames |

### 6.4 Theme Presets Palette

The application includes 7 built-in themes defined via CSS variables:

| Theme ID | Display Name | Background (`--surface-0`) | Surface (`--surface-2`) | Primary Accent (`--accent`) | Accent Glow Gradient |
|---|---|---|---|---|---|
| `obsidian-violet` *(Default)* | **Obsidian Violet** | `#0B0C16` | `#16182C` | `#8B5CF6` (Amethyst) | `#A855F7` → `#6366F1` → `#06B6D4` |
| `cyber-neon` | **Cyber Neon** | `#091210` | `#122420` | `#10B981` (Emerald) | `#34D399` → `#059669` → `#06B6D4` |
| `midnight-amber` | **Midnight Amber** | `#0F0F12` | `#1D1C22` | `#F59E0B` (Amber) | `#FBBF24` → `#F59E0B` → `#D97706` |
| `crimson-dusk` | **Crimson Dusk** | `#120A0E` | `#24141C` | `#F43F5E` (Ruby) | `#FB7185` → `#E11D48` → `#FF6B00` |
| `titanium-minimal` | **Titanium Minimal**| `#111318` | `#1D212A` | `#3B82F6` (Sapphire) | `#60A5FA` → `#2563EB` |
| `monochrome-dark` | **Monochrome Dark** | `#000000` | `#18181B` | `#FFFFFF` (Silver) | `#FFFFFF` → `#D4D4D8` |
| `monochrome-light` | **Monochrome Light**| `#FFFFFF` | `#F4F4F5` | `#000000` (Black) | `#000000` → `#3F3F46` |

### 6.5 Z-Index Layering Hierarchy
```
--z-base:              0   (Background mesh & canvas space)
--z-dropdown:        100   (Dropdown menus, comboboxes)
--z-sticky:          200   (Header strips, fixed status bar)
--z-overlay:         300   (Backdrop scrims, mini-maps)
--z-modal:           400   (Dialog boxes, setup modals)
--z-toast:           500   (Floating toast notification stack)
--z-tooltip:         600   (HUD tooltips, timecode hovers)
--z-command-palette: 700   (Global Cmd+K command palette)
```

---

## 7. User Workflows & Journey Blueprints

### Workflow A: Ingesting & Slicing Motion Reference
1. **Import**: User drags a 20-minute parkour video into the window $\rightarrow$ Global Drag Overlay appears $\rightarrow$ Drops onto "Video Reference".
2. **Metadata Setup**: Enters Title `"Parkour Rooftop 2026"`, Artist `"Storror"`, Tags `#parkour`, `#jump`.
3. **Open NLE Suite**: Clicks video card in Video List $\rightarrow$ Lands in `VideoDetail`.
4. **Scrub & Mark**: Scrubs timeline with `J/K/L` shuttle keys $\rightarrow$ Steps frame-by-frame with `,` and `.` $\rightarrow$ Presses `I` to mark In-point $\rightarrow$ Presses `O` to mark Out-point.
5. **Audition**: Presses `Space` to loop the selection and verify motion smoothness.
6. **Queue & Cut**: Presses `Enter` to stage clip $\rightarrow$ Clicks "Save & Cut All Clips" $\rightarrow$ Backend FFmpeg stream-copies the clip in 200ms without quality loss.
7. **Result**: New clip immediately appears in bottom clips shelf and Media Wall.

### Workflow B: Building an Infinite Spatial Moodboard (PureRef Replacement)
1. **Open Canvas**: Presses `⌘3` to open `PureRefCanvas`.
2. **Create Board**: Clicks board dropdown $\rightarrow$ "New Board" $\rightarrow$ Names it `"Cyberpunk Mech Concept"`.
3. **Populate References**:
   - Opens bottom Clip Drawer $\rightarrow$ Searches `#mech` $\rightarrow$ Drags 4 image cards onto canvas coordinates.
   - Drags 2 images directly from Windows Explorer / macOS Finder onto canvas space.
4. **Refine & Organize**:
   - Selects 3 images $\rightarrow$ Presses `G` to wrap in a visual Group boundary named `"Armor Details"`.
   - Selects an image with proportion drift $\rightarrow$ Right-clicks $\rightarrow$ Selects "Flip Horizontal (`Alt+H`)".
   - Presses `N` to spawn a yellow sticky text note: `"Focus on high-contrast specular highlights"`.
5. **Palette Extraction**: Right-clicks character art $\rightarrow$ "Extract Palette" $\rightarrow$ Spawns 6 color swatch notes beneath the artwork.
6. **Zen Study Mode**: Presses `Zen` icon $\rightarrow$ All application toolbars vanish for edge-to-edge spatial moodboarding.

### Workflow C: Timed Figure Drawing Practice Workout
1. **Launch Studio**: Presses `⌘4` to open `GestureDrawingView`.
2. **Select Workout**: Picks preset `"25-Minute Classic Croquis Session"`.
3. **Set Pool**: Selects tag `#figure` and sets 5-second rest breaks with chime sound metronome.
4. **Active Practice**:
   - Pose 1 appears (30 seconds countdown ring).
   - Artist presses `G` for grayscale to study value ratios.
   - At 5 seconds remaining, metronome plays warning ticks $\rightarrow$ Chime rings on completion.
   - Rest screen appears for 5 seconds $\rightarrow$ Pose 2 begins automatically.
5. **Summary**: Upon session completion, summary modal displays all 15 poses practiced and total drawing time.
6. **Continue in Moodboard**: Clicks "Save Session to Moodboard" $\rightarrow$ Automatically generates a new Canvas board containing all 15 poses for further study.

### Workflow D: DCC Studio Pipeline (Sending Reference to Blender 3D)
1. **Pre-requisite**: Blender addon running locally in Blender viewport (Status bar displays emerald `Blender Connected` indicator).
2. **Action**: Artist browsing Media Wall finds a sword turnaround clip $\rightarrow$ Presses `Shift+B` on the card.
3. **Result**: Local WebSocket bridge immediately sends asset filepath to Blender $\rightarrow$ Reference video automatically loads as an image/video plane inside the Blender 3D viewport.

---

## 8. Ergonomic Recommendations & Designer Briefing Notes

### 8.1 Key UX Opportunities for Layout Design
1. **Split Plan Chopper Ergonomics**:
   - *Current State*: The SplitPlanEditor currently expands inline below the video player, pushing the bottom clips shelf down.
   - *Design Opportunity*: Explore a unified NLE layout where the timeline scrubber itself integrates In/Out markers directly on the primary player bar, reducing layout jumps when opening the trimmer.
2. **Metadata Drawer vs Sticky Inspector**:
   - *Current State*: Video and clip metadata lives inside a slide-over drawer triggered by "Edit Details".
   - *Design Opportunity*: On ultra-wide desktop monitors ($>1920\text{px}$), consider allowing the drawer to dock as a persistent right-hand inspector panel, similar to DaVinci Resolve or Figma.
3. **Canvas Floating Chrome Density**:
   - *Current State*: PureRefCanvas has a top floating header bar, a bottom slide-up drawer, and a bottom-right mini-map.
   - *Design Opportunity*: Ensure floating elements do not collide on smaller laptop screens ($1366\times768$). Provide clear collapse states for all three floating overlays.
4. **Mobile & Tablet Touch Ergonomics**:
   - *Current State*: Mobile relies on `rv-mobile-tabbar` at bottom.
   - *Design Opportunity*: In Media Lightbox and Practice Studio on tablets (iPad Pro), ensure touch gestures (two-finger pinch to zoom, two-finger tap to undo, three-finger tap to flip horizontal) feel native.

---

*Document compiled from full codebase review of `apps/web/src` and `@reference-vault/shared`.*
