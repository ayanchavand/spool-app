# Reference Vault - Blender Addon (`refvault-blender`)

A native Blender 4.2+ / 5.x extension and addon for **Reference Vault**. Access your self-hosted reference library (videos, clips, images, GIFs) directly inside Blender's 3D Viewport, Image Editor, and Video Sequence Editor.

---

## Features

- **Custom Server Connection**: Connect to local or remote Reference Vault instances (e.g. `http://localhost:4310`, `http://192.168.1.100:4310`, or remote Tailscale / custom domains).
- **Search & Filter**: Real-time media search directly from Blender's N-panel sidebar.
- **Native Blender Insertion Modes**:
  - **3D Textured Plane**: Spawns a 3D mesh plane matching media aspect ratio with material texture / video shader.
  - **Empty Image**: Spawns an Empty object with image display aligned to current view.
  - **Camera Background**: Attaches video/image directly as background reference to active camera.
  - **Image Editor**: Opens reference directly in Blender's Image Editor space.
- **Bi-Directional Viewport Capture**: One-click viewport snapshot operator to save current 3D Viewport state back to Reference Vault with custom title, tags, and notes.
- **Pie Menu (`Shift + Alt + R`)**: Quick access menu in 3D Viewport for search refresh, connection testing, and viewport capture.

---

## Installation

### Method A: Blender Extension (Blender 4.2+ & 5.x)
1. Zip the `apps/blender-addon` folder or install directly via Blender Extensions.
2. In Blender, go to **Edit > Preferences > Extensions**.
3. Click the drop-down menu in the upper right and select **Install from Disk...**.
4. Choose the zipped package or folder.

### Method B: Legacy Addon Installation
1. Zip `apps/blender-addon` into `refvault_blender.zip`.
2. Open Blender -> **Edit > Preferences > Add-ons > Install...**.
3. Enable **Reference Vault Integration**.

---

## Configuration

1. In Blender, open **Preferences > Add-ons > Reference Vault Integration**.
2. Set your **Server URL** (Default: `http://localhost:4310`).
3. Set your preferred **Default Import Mode** (`3D Plane`, `Empty Image`, `Camera Background`, `Image Editor`).

---

## Usage

1. Open the 3D Viewport and press `N` to open the Sidebar.
2. Select the **RefVault** tab.
3. Click **Test Connection** to connect to your running Reference Vault instance.
4. Type in your search query and click **Refresh**.
5. Click **Import** on any reference item to load it into Blender!
6. Press `Shift + Alt + R` anywhere in the 3D Viewport to bring up the Quick Pie Menu.
