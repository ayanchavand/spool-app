# Spool — Blender Integration Extension & Add-on (`spool-blender`)

A native Blender 4.2+ / 5.x extension and add-on for **Spool**. Access your self-hosted reference library (videos, clips, images, GIFs) directly inside Blender's 3D Viewport, Image Editor, and Video Sequence Editor with real-time bridge support.

---

## Features

- **Live Real-Time Bridge**: Receive references sent with one click from Spool directly into Blender without downloading or alt-tabbing.
- **Custom Server Connection**: Connect to local or remote Spool instances (e.g. `http://localhost:4320`, `http://192.168.1.100:4320`, or remote Tailscale / custom domains).
- **Search & Filter**: Real-time media search directly from Blender's N-panel sidebar.
- **Native Blender Insertion Modes**:
  - **Direct Reference Image (Empty)**: Spawns an Empty object with image display aligned to current view without material node clutter.
  - **3D Textured Plane**: Spawns a 3D mesh plane matching media aspect ratio with material texture / video shader.
  - **Camera Background**: Attaches video/image directly as background reference to active camera.
  - **Image Editor**: Opens reference directly in Blender's Image Editor space (auto-splits workspace if needed).
- **Video Analyzer Handoff**: Analyzed videos arrive at the framerate you planned in, with every pose marker as a timeline marker on the same frame. The scene framerate follows (turn off with **Auto-Sync Video FPS** in the add-on preferences). Sending another analyzed video replaces the markers from the previous one; your own markers stay.
- **Bi-Directional Viewport Capture**: One-click viewport snapshot operator to save current 3D Viewport state back to Spool with custom title, tags, and notes.
- **Pie Menu (`Shift + Alt + R`)**: Quick access menu in 3D Viewport for search refresh, connection testing, and viewport capture.

---

## Installation

### Method A: Blender Extension (Blender 4.2+ & 5.x)
1. Zip the `apps/blender-addon` folder or run `python3 scripts/build_blender_addon.py`.
2. In Blender, go to **Edit > Preferences > Extensions**.
3. Click the drop-down menu in the upper right and select **Install from Disk...**.
4. Choose `spool.zip` (or `reference_vault.zip`).

### Method B: Legacy Add-on Installation
1. Package `apps/blender-addon` into `spool_blender.zip` (or `refvault_blender.zip`).
2. Open Blender -> **Edit > Preferences > Add-ons > Install...**.
3. Enable **Spool Integration**.

---

## Configuration

1. In Blender, open **Preferences > Add-ons > Spool Integration**.
2. Set your **Server URL** (Default: `http://localhost:4320`).
3. Set your preferred **Default Import Mode** (`Direct Reference Image`, `3D Plane`, `Camera Background`, `Image Editor`).

---

## Usage

1. Open the 3D Viewport and press `N` to open the Sidebar.
2. Select the **Spool** tab.
3. Click **Test Connection** to connect to your running Spool instance.
4. Browse or type in your search query and click **Refresh**.
5. Click **Import** on any reference item to load it into Blender, or use "Send to Blender" from Spool!
6. Press `Shift + Alt + R` anywhere in the 3D Viewport to bring up the Spool Quick Pie Menu.

