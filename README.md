<p align="center">
  <img src="apps/web/public/spool-icon.svg" alt="" width="96">
</p>

<h1 align="center">Reference Vault</h1>

<p align="center">
  <strong>A reference manager workspace for artists.</strong><br>
  Collect, find, study, and draw from your reference in one place, on your own computer.
</p>

<p align="center">
  <img src="docs/screenshots/canvas.webp" alt="A canvas board with grouped paintings, sculpture, and costumes, plus two video clips, a note, a checklist, and a color palette">
</p>

Reference Vault (the desktop app is called **SPOOL**) is a home for everything you look at while you make things: videos, clips, images, GIFs, and moodboards. It's for animators, illustrators, 3D and concept artists, filmmakers, and anyone else who hoards visual inspiration.

I built this because my reference was everywhere. Some videos in a "misc" folder, some images on the Desktop, a few GIFs buried in Downloads, half a Pinterest board I forgot existed. Every project started with digging through the same mess.

Most tools solve one piece of that. One app holds the moodboard, another plays video frame by frame, another runs gesture timers, and none of them share a library. Here they do. Save something once, and you can tag it, pin it to a board, step through it, draw over it, practice from it, or send it to Blender.

No account, no subscription, no cloud. Your library is a folder you control.

## What you can do with it

### Get everything into one place

- **Drop in files**, or drag images straight out of your browser.
- **Import public Pinterest boards** from a link.
- **Paste** images and links directly onto a canvas.
- **Keep separate projects**, including on external drives. Pick a drive as your workspace, and your project comes back when you plug it in again.

### Find it again later

- **Tag, rate, and add notes** to videos and clips, and tag your images and GIFs.
- **Tag Browser:** click a tag to include it, click again to exclude it. Match all or any, then save the combination as a preset. It covers videos and clips.
- **Custom fields:** add your own, such as shot type, pose, or lighting, and filter by them.
- **Media Wall:** scroll your whole collection as a masonry wall or one item at a time. Shuffle it when you need a spark, and undo a delete if you slip.
- **Media Organizer:** sort files into folders, move them in batches or between projects, and note where a folder's reference came from.

<p align="center">
  <img src="docs/screenshots/media-wall.webp" alt="The Media Wall showing paintings, sculpture, drawings, and dance clips in a masonry layout">
</p>

<p align="center">
  <img src="docs/screenshots/tag-browser.webp" alt="The Tag Browser in the light theme, filtered to clips tagged twirl">
</p>

### Think on an infinite canvas

A PureRef-style board, connected to your library.

- **Mix media:** images, GIFs, playing video, notes, checklists, color palettes, and arrows.
- **Arrange quickly:** auto-pack, align, distribute, snap, group, crop, rotate, and flip.
- **Study while you work:** focus on one reference, compare two side by side or as an overlay, or turn the whole board grayscale to check values.
- **Loop the moment that matters:** set in and out points on a video, slow it down, or step through frames.
- **Keep it beside your painting or 3D app:** the desktop app can pin the window on top and let clicks pass through it. Window opacity works on Windows only for now.
- **Stay organized:** search the board, relink missing files, and export it as a PNG.

### Break down motion

Built for animators who want to know *why* a movement works.

<p align="center">
  <img src="docs/screenshots/analyzer.webp" alt="The video analyzer on a dance frame marked as a key pose, with gesture lines drawn over it and a timeline of pose marks and loops">
</p>

- **Step frame by frame** and shuttle with <kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd>.
- **Mark the poses:** key, breakdown, anticipation, and contact.
- **Loop any section,** forward or back and forth.
- **See it on 1s, 2s, or 3s** by holding each frame.
- **Draw on the frames** with onion skinning. Your drawings are saved with the project.
- **Check composition** with thirds, golden ratio, golden spiral, horizon, and letterbox guides.
- **Analyze GIFs too.** They're converted to video with their original timing.

### Cut clips without opening an editor

- Mark in and out points on long footage and save several clips in one go. Each clip stays next to its source video.
- Grab a still with <kbd>C</kbd> or a GIF with <kbd>G</kbd> while you watch.

### Look closer at any image

- Flip it, go grayscale, boost contrast, or invert it to check drawing, values, and silhouette.
- Overlay a thirds, golden ratio, or square grid.
- Sketch right on top of it to find the gesture and structure. These sketches last for the session.
- Pull out a color palette with 10 variations, and copy it as HEX, RGB, HSL, or OKLCH.

<p align="center">
  <img src="docs/screenshots/palette.webp" alt="A 12-color palette extracted from a painting, with buttons for 10 variations" width="720">
</p>

### Practice drawing

- Run timed gesture sessions from your whole library, your tags, your favorites, or a single board.
- Set 15 seconds to 15 minutes per pose, or pick a ready-made session such as a 10-minute warmup or 25-minute croquis.
- Flip, grayscale, and grid tools work while the timer runs.

<p align="center">
  <img src="docs/screenshots/practice.webp" alt="A timed practice session showing a red chalk figure study with a thirds grid and a countdown">
</p>

### Send it to Blender

- Send images, videos, and analyzed loops into Blender with one click.
- Bring them in as a reference image, a textured plane, a camera background, or in the Image Editor.
- Pose marks from the analyzer arrive as **timeline markers on the matching frames**, and the scene frame rate follows.
- Search your library from Blender's sidebar, and capture the viewport back into it.

Setup is in the [add-on guide](apps/blender-addon/README.md).

### Make it yours

- Nine themes, including light, OLED black, and monochrome.
- A command palette on <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>K</kbd>, with keyboard shortcuts throughout.

## Your files stay yours

- **Nothing gets uploaded.** Your library stays on your machine.
- **It's just folders and JSON.** Tags, notes, and boards are plain files you can read and back up. A small search cache speeds things up and can be rebuilt at any time.
- **No lock-in.** Stop using the app and your files are still there, in normal folders. Nothing to export.

## Get started

### Download

Get the Windows installer and the Blender add-on from the [latest release](https://github.com/ayanchavand/spool-app/releases/latest). On other systems, use Docker or build the desktop app yourself.

### Docker

The simplest way to run it in your browser:

```bash
git clone https://github.com/ayanchavand/spool-app.git
cd spool-app
LIBRARY_PATH="/path/to/your/Reference Library" docker compose up -d
```

Open [http://localhost:4310](http://localhost:4310). When the app asks for a folder, use `/library`. That's where your folder appears inside the container.

<details>
<summary>Using <code>docker run</code> instead</summary>

```bash
docker build -t reference-vault:latest .

docker run -d \
  --name reference-vault \
  -p 4310:4310 \
  -v "/path/to/your/Reference Library:/library" \
  reference-vault:latest
```

</details>

### Desktop app

You need Node.js 22 or newer, Go, Rust, and FFmpeg.

```bash
npm install
npm run desktop:build:linux   # Linux
npm run desktop:build:win     # Windows
```

On Arch Linux there's also a `PKGBUILD` in [`packaging/arch`](packaging/arch).

### Development

You need Node.js 22 or newer, Go, Python 3, and FFmpeg.

```bash
npm install
npm run dev:local     # browser, at http://localhost:5173
npm run desktop:dev   # desktop window, also needs Rust
```

To run the dev setup in containers: `docker compose -f docker-compose.dev.yml up`.

## How your library is organized

One folder holds your projects. Each project is a regular folder:

```
ReferenceVault/                 ← your projects folder
└── My Project/
    ├── library.json            ← custom fields for this project
    ├── boards/                 ← canvas boards
    ├── refvault_videos/        ← long footage, with its clips
    │   └── parkour-jump/
    │       ├── main.mp4
    │       ├── metadata.json
    │       ├── clips.json
    │       └── clips/
    └── refvault_media/         ← images, GIFs, short videos
        ├── concept-art/
        └── ...                 ← any folders you like
```

Tags and notes for each media file sit next to it in a small hidden `.<file>.json`. Libraries from older versions keep working as they are.

## Sharing and other devices

Zip a project and send it, or open the app from another device on your network or through Tailscale. **There's no login**, so anyone who can reach the server can view and delete your files. Only run it on a network you trust, and never expose it to the public internet.

## Built with

React, TypeScript, Go, SQLite, FFmpeg, and Tauri. The [architecture notes](docs/architecture.md) explain how it fits together.

## License

[MIT](LICENSE). The Blender add-ons in `apps/blender-addon` and `apps/refvault_blender` are GPL-3.0-or-later.

The screenshots use CC0 artwork and film. [See the credits](docs/screenshots/README.md).
