# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Reference Vault (desktop product name **SPOOL**): a self-hosted, filesystem-first reference manager (videos, clips, images, GIFs, PureRef-style canvas boards). The user's library is plain folders + JSON sidecars; nothing is uploaded anywhere. `features.md` catalogs frontend features; `README.md` is user-facing.

Note: the server is **Go** (chi router) and defaults to port **4320**; Docker sets `PORT=4310`.

## Monorepo layout (npm workspaces: `apps/*`, `packages/*`)

- `apps/server` — Go HTTP API (`cmd/server/main.go` → `pkg/routes` → `pkg/services`, with `pkg/db`, `pkg/models`). Also serves the built web app from `WEB_DIST_PATH`.
- `apps/web` — React 19 + Vite + Tailwind 4 + TanStack Query SPA. Feature-sliced under `src/features/*` (canvas, video-browser, clip-feed, gesture-drawing, media-organizer, tag-browser, pinterest-import, …).
- `apps/desktop` — Tauri v2 shell (`src-tauri/src/lib.rs`). Spawns/locates the bundled Go `server(.exe)` sidecar (checks whether port 4320 is already listening first), and loads the web build. Bundled binaries (ffmpeg etc.) live in `src-tauri/resources/bin/` (gitignored).
- `packages/shared` — shared TypeScript types (`src/types/*`), consumed by web via path alias `@reference-vault/shared` (source, no build step).
- `apps/refvault_blender` / `apps/blender-addon` — Blender add-on (Python) that talks to the server's `blender_routes.go`; packaged by `scripts/build_blender_addon.py`. The various `*.zip` in the repo root are build outputs (gitignored).

## Commands

Dev (Go backend on :4320 + Vite on :5173 with HMR; Vite proxies `/api` → `127.0.0.1:4320`):
```bash
npm run dev:local        # runs scripts/test_app.py, opens http://localhost:5173
npm run desktop:dev      # tauri dev (runs the web dev server via beforeDevCommand)
```
Checks:
```bash
npm run typecheck        # tsc --noEmit across workspaces
npm run test             # workspace tests (only the Go server defines one)
cd apps/server && go test ./...
cd apps/server && go test ./pkg/services -run TestName    # single Go test
npm run build --workspace=@reference-vault/web            # tsc + vite build
```
Build:
```bash
npm run server:build                 # apps/server/bin/server
npm run desktop:build:win            # scripts/build_desktop.py (Windows installer)
npm run desktop:build:win:fast       # --no-package --skip-typecheck
npm run desktop:build:linux          # scripts/build_desktop_linux.py
docker compose up -d                 # LIBRARY_PATH=... ; app on :4310, library mounted at /library
docker compose -f docker-compose.dev.yml up
```
Requires Node >= 22 and Go (Docker uses 1.26). There is no lint script defined and no web test runner.

## Architecture notes

- **Runs in three modes** — browser dev, Docker, Tauri desktop. `apps/web/src/lib/desktop.ts` (`isTauri()`) gates native features (directory picker, opener) and must degrade gracefully in browser/Docker. Routing (`src/lib/router.ts`) uses a typed `Route` union and works in both hash (desktop) and history (browser) modes.
- **Filesystem is the source of truth.** A *projects folder* (config `projectsRoot`) holds projects; a project is a folder containing `refvault_videos/` or `refvault_media/` (`services.IsProjectDir`). Project layout: `library.json`, `boards/*.json`, `refvault_videos/<name>/{main.mp4,metadata.json,clips.json,split_plan.json,clips/}`, `refvault_media/**`. All layout names and the legacy `refVault_Videos`/`refVault_Media` spelling go through `services/layout.go` (`MediaDirPath`, `VideosDirPath`, `StripMediaPrefix`, `InitProject` — the only scaffold). Listing projects and looking up folders never create anything. Per-item tags/rating/notes/custom fields live in JSON sidecars (`services/sidecar.go`, with an in-memory cache). A SQLite cache (`modernc.org/sqlite`, pure Go, at `<library>/.vault/cache.db`, WAL mode) is a derived index for fast search — it can be rebuilt by scanning (`services/scanner.go`); don't treat it as authoritative.
- **Backend services** (`pkg/services`): ffmpeg wrapper + binary resolver (`ffmpeg.go`, `binary_resolver.go`), clip trimming (`video_trim.go`), import (`import_manager.go`, `import_url.go`, `pinterest.go`), `boards.go` (canvas), `organizer.go`, `drive_*` (drive detection, platform-split via `_windows.go`/`_other.go`), `stats.go`, `annotations.go`, `blender.go`. Routes in `pkg/routes/*_routes.go` are thin handlers; `routes.go` holds shared helpers like `sendJSON`/`sendError` and `isContained` (symlink-aware path containment check — use it for any user-supplied path).
- **Frontend data flow:** `src/lib/api.ts` / `lib/api/*` are the HTTP client, `lib/queries.ts` the TanStack Query hooks; types come from `packages/shared`. Keep shared request/response types there in sync with Go `pkg/models/types.go`.
- Vite production build splits vendor chunks manually (`vite.config.ts`); Tauri `frontendDist` is `apps/web/dist`.

## Repo hygiene

- `Reference Library/`, `.vault/`, `bin/`, `*.exe`, `*.zip`, `src-tauri/target`, `src-tauri/resources/bin` are local artifacts/fixtures and gitignored — never commit media or caches.
- The "impeccable" design-skill tooling (`.agents/skills/impeccable/`, `.github/skills/impeccable/`, its agents and hooks) is gitignored and stays local; it is not application code. Its hook runs on UI edits when installed.
