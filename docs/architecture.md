# Architecture

## Core rule

The user's library folder is the source of truth. Videos, clips, media, boards, and their tags, ratings and notes live as plain files and JSON sidecars. Nothing is uploaded anywhere.

A SQLite cache (`<library>/.vault/cache.db`, WAL mode, pure-Go `modernc.org/sqlite`) exists as a **derived index** for fast listing and search. It is never authoritative: it is filled by scanning the filesystem (`services/scanner.go`) and can be deleted and rebuilt at any time. Writes always go to the files first (atomically, via temp file + rename), then the cache is refreshed.

## Repository boundaries

| Area | Responsibility | Must not do |
| --- | --- | --- |
| `apps/server` | Go (chi) HTTP API: path validation, scanning, ffmpeg/ffprobe, JSON writes, SQLite cache | Keep library metadata that is not also on disk |
| `apps/web` | React 19 + Vite + TanStack Query SPA | Read or write the library directly |
| `apps/desktop` | Tauri v2 shell; reuses a server on `127.0.0.1:4320` or spawns the bundled Go sidecar | Contain app logic |
| `packages/shared` | TypeScript types shared by the web app (source, no build step) | Do filesystem or browser work |
| `apps/refvault_blender`, `apps/blender-addon` | Blender add-on that talks to `blender_routes.go` | |

Keep shared request/response types in `packages/shared` in sync with `apps/server/pkg/models/types.go`.

## Server layout

`cmd/server/main.go` → `pkg/routes` (thin handlers, shared helpers in `routes.go`) → `pkg/services` (logic), with `pkg/db` (SQLite) and `pkg/models` (types).

- There is no global library. Every request carries a `rootPath`, resolved by `resolveAndValidateLibraryRoot`.
- Any user-supplied path or name must be checked with `isContained` (symlink-aware) and, for comparisons, `samePath`. Invalid input is rejected with a 400, not sanitized.
- Files are written with `services.WriteFileAtomic` (or `WriteJSONFile`); uploads go through `saveUploadAtomic`.

## Library layout

```
<library>/
  refvault_videos/<name>/{main.mp4, metadata.json, clips.json, clips/}
  refvault_media/**            media files plus hidden sidecars (.photo.jpg.json)
  boards/*.json                canvas boards
  .vault/{favorites.json, thumbs/, cache.db}
```

Projects are found by one function, `services.FindProjects`: the folder itself, then two levels below it. A folder is a project only when it holds a videos or media folder. External drives also carry a hidden `.refvault.txt` in their root with the last project opened there and a drive id. It is a pointer, never proof of a project, and the id lets the app follow a drive that comes back under another letter. While a drive is unplugged the local workspace stands in and the saved settings are left alone.

## Video analysis and Blender

Analyzer frame *n* is the picture on screen at `n / fps`, where fps is the framerate chosen in the analyzer. The browser (`video-analyzer/frameTime.ts`), the clip renderer (`services.TrimAnnotatedLoopToTemp`) and the add-on (`utils/timeline_utils.py`) all follow that rule. Every "Send to Blender" button checks for a saved analysis. If there is one, `/api/blender/trim-loop-send` renders the video at that framerate (or sends the original when it already matches) along with its pose markers. The add-on sets the scene framerate and creates the timeline markers. `apps/refvault_blender` is a copy of `apps/blender-addon`; keep them identical.

## Library-root selection

The web app remembers the last selected root in browser `localStorage` as a convenience only. The server does not persist it. If it is missing or invalid, the user selects a library folder again.

## Runtime modes

Browser dev (Vite on :5173 proxying `/api` to :4320), Docker (`PORT=4310`, binds `0.0.0.0`), and Tauri desktop (sidecar bound to `127.0.0.1`). `apps/web/src/lib/desktop.ts` (`isTauri()`) gates native features, and all API calls go through `apiUrl()` so they also work inside the desktop webview.

## Development sequence

1. Define or update the endpoint in `pkg/routes` and the types in `pkg/models` and `packages/shared`.
2. Add a Go test for the behavior (`cd apps/server && go test ./...`).
3. Add the frontend support via `lib/api/*` and `lib/queries.ts`.
4. Check that the files on disk reflect every edit.
