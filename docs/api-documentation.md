# Reference Vault — API & Client Documentation

This document covers every backend API endpoint exposed by the Go/Fiber server and how each endpoint is consumed by the React/TypeScript frontend client.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Server Configuration](#server-configuration)
- [API Endpoints](#api-endpoints)
  - [Library Root Validation](#1-library-root-validation)
  - [Library Scan](#2-library-scan)
  - [Video Detail](#3-video-detail)
  - [Video Metadata Update](#4-video-metadata-update)
  - [Clip Metadata Write](#5-clip-metadata-write)
  - [Create Clip (FFmpeg)](#6-create-clip-ffmpeg)
  - [Frame Capture](#7-frame-capture)
  - [Delete Clip](#8-delete-clip)
  - [Custom Fields](#9-custom-fields)
  - [Media Library Scan](#10-media-library-scan)
  - [Media File Detail](#11-media-file-detail)
  - [Media Metadata Update](#12-media-metadata-update)
  - [Import Media](#13-import-media)
  - [Delete Media](#14-delete-media)
  - [Video Thumbnail Generation](#15-video-thumbnail-generation)
  - [Smart Split (AI Scene Detection)](#16-smart-split-ai-scene-detection)
  - [Static File Serving](#17-static-file-serving)
- [Client-Side Integration](#client-side-integration)
  - [API Client Module](#api-client-module)
  - [Library Root Management](#library-root-management)
  - [Video Library Flow](#video-library-flow)
  - [Video Detail & Player Flow](#video-detail--player-flow)
  - [Clip Creation Flow](#clip-creation-flow)
  - [Media Gallery Flow](#media-gallery-flow)
  - [Search & Filtering](#search--filtering)
  - [Custom Metadata Fields](#custom-metadata-fields)
- [Data Models](#data-models)
  - [VideoEntry](#videoentry)
  - [ClipEntry / ClipMeta](#clipentry--clipmeta)
  - [MediaFile](#mediafile)
  - [CustomField](#customfield)
  - [SplitPlan / SplitSegment](#splitplan--splitsegment)
- [Shared Types Package](#shared-types-package)

---

## Architecture Overview

Reference Vault follows a strict **filesystem-as-database** architecture. The selected library directory is the sole source of truth for all media and metadata — there is no SQL or NoSQL database.

```
┌─────────────────┐         HTTP/REST          ┌──────────────────┐
│                 │  ◄──────────────────────►   │                  │
│   React SPA     │                            │   Go/Fiber API   │
│   (Vite + TS)   │                            │   Server         │
│                 │                            │                  │
│   Port 5173     │         /api/*             │   Port 4310      │
│   (dev)         │         /library/*         │                  │
└─────────────────┘                            └───────┬──────────┘
                                                       │
                                                       │ fs read/write
                                                       ▼
                                               ┌──────────────────┐
                                               │  Reference       │
                                               │  Library/         │
                                               │  ├── videos/     │
                                               │  └── media/      │
                                               └──────────────────┘
```

| Layer | Tech | Responsibility |
|---|---|---|
| **Frontend** | React, TypeScript, Vite | UI, media playback, API calls, browser preferences |
| **Backend** | Go, Fiber, FFmpeg | REST API, filesystem ops, video processing, JSON metadata I/O |
| **Shared** | TypeScript package | Type definitions and validation schemas for the API contract |
| **Storage** | Filesystem + JSON | Videos, images, clips, and their metadata as plain files |

---

## Server Configuration

| Setting | Value |
|---|---|
| **Framework** | [Fiber](https://gofiber.io/) (Go) |
| **Port** | `4310` |
| **CORS** | Enabled for all origins (`*`) in development |
| **Static serving** | `/library/*` serves files from the library root directory |
| **Body limit** | Large (supports video/media upload payloads) |

The server entry point is at `apps/server/cmd/server/main.go`. It initializes the Fiber app, registers all route groups, and starts listening on port 4310.

---

## API Endpoints

All endpoints are prefixed with `/api`. The library root path is passed as a query parameter (`root`) on most endpoints rather than being stored server-side.

---

### 1. Library Root Validation

Validates that a given filesystem path is a valid Reference Vault library.

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/api/library/validate` |
| **Handler** | `routes/library.go` → `ValidateLibraryRoot` |

**Request Body:**
```json
{
  "path": "/path/to/Reference Library"
}
```

**Success Response** (`200`):
```json
{
  "valid": true,
  "path": "/path/to/Reference Library",
  "hasVideos": true,
  "hasMedia": true
}
```

**Error Response** (`400`):
```json
{
  "error": "path does not exist"
}
```

**Validation rules:**
- Path must exist on the filesystem
- Path must be a directory
- Optionally checks for `videos/` and `media/` subdirectories

**Client usage:**
Called from the library root selection modal when the user enters or browses to a directory path. The response determines whether the "Open Library" button is enabled. The validated path is stored in `localStorage` for convenience on subsequent visits.

---

### 2. Library Scan

Scans the `videos/` subdirectory of the library root and returns a list of all video entries with their metadata.

| | |
|---|---|
| **Method** | `GET` |
| **Path** | `/api/library/scan` |
| **Handler** | `routes/library.go` → `ScanLibrary` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Success Response** (`200`):
```json
{
  "videos": [
    {
      "id": "parkour-jump",
      "title": "Parkour Jump",
      "path": "/path/to/Reference Library/videos/Parkour Jump",
      "filename": "main.mp4",
      "metadata": {
        "title": "Parkour Jump",
        "tags": ["parkour", "athletics"],
        "rating": 4,
        "notes": "Great hip rotation on the takeoff",
        "customFields": {}
      },
      "thumbnail": "/library/videos/Parkour Jump/thumbnail.jpg",
      "duration": 45.2,
      "clipCount": 3,
      "fileSize": 52428800,
      "createdAt": "2025-11-20T14:30:00Z",
      "modifiedAt": "2026-01-15T09:00:00Z"
    }
  ],
  "totalCount": 42
}
```

**Service logic** (`services/scanner.go`):
1. Reads every subdirectory under `{root}/videos/`
2. For each subdirectory, looks for a video file (`main.mp4`, `main.mov`, `main.webm`, or similar)
3. Reads `metadata.json` if it exists (creates a default one if missing)
4. Reads `clips.json` to get the clip count
5. Generates a thumbnail via FFmpeg if one doesn't exist
6. Returns aggregated results sorted alphabetically by title

**Client usage:**
Called immediately after library root validation succeeds. The response populates the main video grid/list view. The client stores the full video list in React state and builds a Fuse.js search index from it for client-side filtering.

---

### 3. Video Detail

Returns complete metadata for a single video entry, including all its clips.

| | |
|---|---|
| **Method** | `GET` |
| **Path** | `/api/videos/:id` |
| **Handler** | `routes/videos.go` → `GetVideoDetail` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**URL Parameters:**
| Param | Type | Description |
|---|---|---|
| `id` | string | The video directory name (URL-encoded) |

**Success Response** (`200`):
```json
{
  "id": "parkour-jump",
  "title": "Parkour Jump",
  "path": "/path/to/Reference Library/videos/Parkour Jump",
  "filename": "main.mp4",
  "streamUrl": "/library/videos/Parkour Jump/main.mp4",
  "thumbnail": "/library/videos/Parkour Jump/thumbnail.jpg",
  "duration": 45.2,
  "resolution": { "width": 1920, "height": 1080 },
  "fps": 30,
  "codec": "h264",
  "fileSize": 52428800,
  "metadata": {
    "title": "Parkour Jump",
    "tags": ["parkour", "athletics"],
    "rating": 4,
    "notes": "Great hip rotation on the takeoff",
    "favorited": false,
    "customFields": {
      "Difficulty": "Advanced"
    }
  },
  "clips": [
    {
      "id": "jump-01",
      "filename": "Jump 01.mp4",
      "streamUrl": "/library/videos/Parkour Jump/clips/Jump 01.mp4",
      "startTime": 2.5,
      "endTime": 5.8,
      "duration": 3.3,
      "metadata": {
        "title": "Jump 01",
        "tags": ["jump", "takeoff"],
        "rating": 5,
        "notes": "Perfect takeoff angle"
      }
    }
  ],
  "createdAt": "2025-11-20T14:30:00Z",
  "modifiedAt": "2026-01-15T09:00:00Z"
}
```

**Service logic** (`services/videos.go`):
1. Validates the root path
2. Locates the video directory by ID
3. Reads `metadata.json` for the video's metadata
4. Reads `clips.json` for clip entries and their individual metadata
5. Probes the video file with FFmpeg to get duration, resolution, FPS, and codec
6. Constructs streaming URLs relative to the static file server

**Client usage:**
Called when the user clicks a video card in the library view. The response is used to render the video detail page, which includes:
- The video player (using the `streamUrl` for `<video>` `src`)
- Metadata panel (tags, rating, notes)
- Clips timeline/list below the player
- Edit controls for metadata

---

### 4. Video Metadata Update

Writes updated metadata back to a video's `metadata.json` file.

| | |
|---|---|
| **Method** | `PUT` |
| **Path** | `/api/videos/:id/metadata` |
| **Handler** | `routes/videos.go` → `UpdateVideoMetadata` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Request Body:**
```json
{
  "title": "Parkour Jump — Updated",
  "tags": ["parkour", "athletics", "urban"],
  "rating": 5,
  "notes": "Added new notes about the landing technique",
  "favorited": true,
  "customFields": {
    "Difficulty": "Advanced",
    "Source": "YouTube"
  }
}
```

**Success Response** (`200`):
```json
{
  "success": true,
  "metadata": { ... }
}
```

**Service logic** (`services/videos.go`):
1. Validates root and video ID
2. Reads the existing `metadata.json`
3. Merges the incoming fields with the existing metadata
4. Writes the result atomically back to `metadata.json` (write to temp file, then rename)

**Client usage:**
Called from the video detail page when the user:
- Edits the title inline
- Adds/removes tags
- Changes the star rating
- Edits the notes text area
- Toggles the favorite state
- Updates custom metadata fields

The client sends the full metadata object on save and updates local React state optimistically.

---

### 5. Clip Metadata Write

Updates metadata for a specific clip within a video.

| | |
|---|---|
| **Method** | `PUT` |
| **Path** | `/api/videos/:id/clips/:clipId/metadata` |
| **Handler** | `routes/clips.go` → `UpdateClipMetadata` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Request Body:**
```json
{
  "title": "Jump 01 — Clean",
  "tags": ["jump", "clean"],
  "rating": 5,
  "notes": "Isolated the takeoff moment"
}
```

**Success Response** (`200`):
```json
{
  "success": true,
  "clip": { ... }
}
```

**Service logic** (`services/clips.go`):
1. Reads the video's `clips.json`
2. Finds the clip entry by ID
3. Updates the clip's metadata fields
4. Writes the updated `clips.json` atomically

**Client usage:**
Called from the clip detail panel/modal when the user edits a clip's title, tags, rating, or notes. The UI shows clips either in a list below the video player or in a dedicated clip detail view.

---

### 6. Create Clip (FFmpeg)

Extracts a clip from a source video using FFmpeg.

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/api/videos/:id/clips` |
| **Handler** | `routes/clips.go` → `CreateClip` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Request Body:**
```json
{
  "title": "Walk Cycle A",
  "startTime": 12.5,
  "endTime": 16.8,
  "tags": ["walk", "cycle"],
  "rating": 0,
  "notes": ""
}
```

**Success Response** (`201`):
```json
{
  "success": true,
  "clip": {
    "id": "walk-cycle-a",
    "filename": "Walk Cycle A.mp4",
    "streamUrl": "/library/videos/.../clips/Walk Cycle A.mp4",
    "startTime": 12.5,
    "endTime": 16.8,
    "duration": 4.3,
    "metadata": {
      "title": "Walk Cycle A",
      "tags": ["walk", "cycle"],
      "rating": 0,
      "notes": ""
    }
  }
}
```

**Service logic** (`services/clips.go` + `services/ffmpeg.go`):
1. Validates the time range (`startTime < endTime`, both within video duration)
2. Sanitizes the title to create a safe filename
3. Runs FFmpeg to extract the segment:
   ```
   ffmpeg -ss {startTime} -to {endTime} -i {source} -c copy -avoid_negative_ts make_zero {output}
   ```
   Uses stream copy (`-c copy`) for speed when possible; re-encodes if timestamps require it
4. Creates the `clips/` subdirectory if it doesn't exist
5. Appends the new clip entry to `clips.json`

**Client usage:**
Called from the clip creation UI, which is a trimming interface overlaid on the video player. The user:
1. Sets in/out points using timeline markers or time inputs
2. Enters a clip title
3. Clicks "Create Clip"
4. The client shows a progress indicator while FFmpeg processes
5. On success, the new clip appears in the clips list and is playable immediately

---

### 7. Frame Capture

Captures a single frame from a video at a specified timestamp and saves it as an image.

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/api/videos/:id/capture` |
| **Handler** | `routes/videos.go` → `CaptureFrame` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Request Body:**
```json
{
  "timestamp": 14.75,
  "format": "jpg"
}
```

**Success Response** (`201`):
```json
{
  "success": true,
  "path": "/library/videos/Parkour Jump/captures/frame_14.75s.jpg",
  "filename": "frame_14.75s.jpg"
}
```

**Service logic** (`services/ffmpeg.go`):
1. Runs FFmpeg to extract a single frame:
   ```
   ffmpeg -ss {timestamp} -i {source} -frames:v 1 -q:v 2 {output}
   ```
2. Saves to a `captures/` subdirectory within the video folder
3. Filenames are derived from the timestamp

**Client usage:**
Triggered via a "Capture Frame" button in the video player controls. The captured image path is returned and can be viewed in-app or opened in the file system.

---

### 8. Delete Clip

Deletes a clip's media file and removes its entry from `clips.json`.

| | |
|---|---|
| **Method** | `DELETE` |
| **Path** | `/api/videos/:id/clips/:clipId` |
| **Handler** | `routes/clips.go` → `DeleteClip` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Success Response** (`200`):
```json
{
  "success": true
}
```

**Service logic:**
1. Finds the clip entry in `clips.json`
2. Deletes the clip's media file from `clips/` directory
3. Removes the entry from `clips.json` and writes atomically

**Client usage:**
Called from a delete button/menu on each clip card. The client shows a confirmation dialog before proceeding, then removes the clip from the local state on success.

---

### 9. Custom Fields

Manages user-defined metadata fields that can be applied to videos and clips.

#### Get Custom Fields

| | |
|---|---|
| **Method** | `GET` |
| **Path** | `/api/library/custom-fields` |
| **Handler** | `routes/library.go` → `GetCustomFields` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Success Response** (`200`):
```json
{
  "fields": [
    {
      "name": "Difficulty",
      "type": "text",
      "options": []
    },
    {
      "name": "Movement Type",
      "type": "select",
      "options": ["Walk", "Run", "Jump", "Climb"]
    }
  ]
}
```

#### Save Custom Fields

| | |
|---|---|
| **Method** | `PUT` |
| **Path** | `/api/library/custom-fields` |
| **Handler** | `routes/library.go` → `SaveCustomFields` |

**Request Body:**
```json
{
  "fields": [
    {
      "name": "Difficulty",
      "type": "text",
      "options": []
    }
  ]
}
```

**Service logic** (`services/library.go`):
- Custom fields are stored in a `custom_fields.json` file at the library root
- Field types supported: `text`, `select`, `number`, `boolean`
- Select fields include an `options` array of allowed values

**Client usage:**
- The fields list is fetched on library load and used to render dynamic form controls in the metadata editor
- A settings/configuration panel allows users to add, edit, reorder, and remove custom field definitions
- When editing video metadata, custom fields appear as additional form rows below the standard fields

---

### 10. Media Library Scan

Scans the `media/` subdirectory and returns all media files (images, GIFs, short videos).

| | |
|---|---|
| **Method** | `GET` |
| **Path** | `/api/media/scan` |
| **Handler** | `routes/media.go` → `ScanMedia` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Success Response** (`200`):
```json
{
  "files": [
    {
      "id": "concept-art-dragon",
      "filename": "dragon_concept.png",
      "path": "/path/to/Reference Library/media/images/dragon_concept.png",
      "url": "/library/media/images/dragon_concept.png",
      "type": "image",
      "mimeType": "image/png",
      "fileSize": 2456789,
      "metadata": {
        "tags": ["dragon", "concept art"],
        "rating": 4,
        "notes": "Great scale texture reference",
        "favorited": true
      },
      "dimensions": { "width": 2048, "height": 1536 },
      "createdAt": "2026-03-10T10:00:00Z"
    }
  ],
  "totalCount": 156
}
```

**Service logic** (`services/media.go`):
1. Walks the `media/` directory tree recursively
2. Identifies files by extension: images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.bmp`), GIFs (`.gif`), videos (`.mp4`, `.webm`, `.mov`)
3. Reads sidecar `{filename}.meta.json` files for metadata
4. For images, reads dimensions from the file headers
5. Returns all entries in a flat list

**Client usage:**
Populates the media gallery view, which displays items in a masonry/grid layout. The client supports:
- Filtering by type (images, GIFs, videos)
- A randomized "inspiration feed" mode
- Lightbox view for focused browsing

---

### 11. Media File Detail

Returns detail and metadata for a single media file.

| | |
|---|---|
| **Method** | `GET` |
| **Path** | `/api/media/:id` |
| **Handler** | `routes/media.go` → `GetMediaDetail` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Success Response** (`200`):
```json
{
  "id": "concept-art-dragon",
  "filename": "dragon_concept.png",
  "url": "/library/media/images/dragon_concept.png",
  "type": "image",
  "metadata": { ... },
  "dimensions": { "width": 2048, "height": 1536 },
  "fileSize": 2456789
}
```

**Client usage:**
Called when a user clicks on a media item in the gallery to open the detail/lightbox view, where they can view full-resolution media and edit metadata.

---

### 12. Media Metadata Update

Updates metadata for a media file by writing to its sidecar JSON.

| | |
|---|---|
| **Method** | `PUT` |
| **Path** | `/api/media/:id/metadata` |
| **Handler** | `routes/media.go` → `UpdateMediaMetadata` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Request Body:**
```json
{
  "tags": ["dragon", "concept art", "scales"],
  "rating": 5,
  "notes": "Updated notes",
  "favorited": true
}
```

**Success Response** (`200`):
```json
{
  "success": true,
  "metadata": { ... }
}
```

**Service logic:**
Writes the metadata to `{filename}.meta.json` alongside the media file using atomic file writes.

**Client usage:**
Called from the media detail lightbox when the user edits tags, rating, or notes for an image/GIF/video in the media library.

---

### 13. Import Media

Imports (copies) external files into the media library.

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/api/media/import` |
| **Handler** | `routes/media.go` → `ImportMedia` |

**Request Body** (`multipart/form-data`):
| Field | Type | Description |
|---|---|---|
| `root` | string | Library root path |
| `category` | string | Target subdirectory (`images`, `gifs`, `videos`) |
| `files` | File[] | One or more files to import |

**Success Response** (`201`):
```json
{
  "success": true,
  "imported": [
    {
      "id": "new-image-001",
      "filename": "imported_photo.jpg",
      "url": "/library/media/images/imported_photo.jpg"
    }
  ]
}
```

**Service logic:**
1. Validates the target category
2. Copies each uploaded file to `{root}/media/{category}/`
3. Creates empty sidecar `.meta.json` files for each import
4. Handles filename collisions by appending numeric suffixes

**Client usage:**
Triggered from a drag-and-drop zone or file picker in the media gallery. The client shows upload progress and appends newly imported items to the gallery on completion.

---

### 14. Delete Media

Deletes a media file and its sidecar metadata.

| | |
|---|---|
| **Method** | `DELETE` |
| **Path** | `/api/media/:id` |
| **Handler** | `routes/media.go` → `DeleteMedia` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Success Response** (`200`):
```json
{
  "success": true
}
```

**Client usage:**
Called from a delete action in the media detail view. The client shows a confirmation dialog, then removes the item from local state on success.

---

### 15. Video Thumbnail Generation

Generates or regenerates a thumbnail for a video.

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/api/videos/:id/thumbnail` |
| **Handler** | `routes/videos.go` → `GenerateThumbnail` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Request Body (optional):**
```json
{
  "timestamp": 5.0
}
```

If no timestamp is provided, the server defaults to capturing a frame at 10% of the video's duration.

**Success Response** (`200`):
```json
{
  "success": true,
  "thumbnail": "/library/videos/Parkour Jump/thumbnail.jpg"
}
```

**Service logic** (`services/ffmpeg.go`):
Runs FFmpeg to extract a single frame and saves it as `thumbnail.jpg` in the video's directory.

**Client usage:**
The library scan auto-generates thumbnails for videos that don't have one. Users can also manually regenerate a thumbnail at a specific timestamp from the video detail view.

---

### 16. Smart Split (AI Scene Detection)

Uses FFmpeg scene detection to suggest split points for a long video.

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/api/videos/:id/split` |
| **Handler** | `routes/videos.go` → `SmartSplit` |

**Query Parameters:**
| Param | Type | Required | Description |
|---|---|---|---|
| `root` | string | Yes | Absolute path to the library root |

**Request Body:**
```json
{
  "sensitivity": 0.3,
  "minDuration": 1.0
}
```

| Field | Type | Default | Description |
|---|---|---|---|
| `sensitivity` | float | `0.3` | Scene detection threshold (0.0–1.0, lower = more sensitive) |
| `minDuration` | float | `1.0` | Minimum segment duration in seconds |

**Success Response** (`200`):
```json
{
  "segments": [
    { "startTime": 0.0, "endTime": 4.2, "score": 0.85 },
    { "startTime": 4.2, "endTime": 9.7, "score": 0.72 },
    { "startTime": 9.7, "endTime": 15.1, "score": 0.91 }
  ],
  "totalSegments": 3
}
```

**Service logic** (`services/ffmpeg.go`):
1. Runs FFmpeg's `select='gt(scene,{sensitivity})'` filter to detect scene changes
2. Parses the frame timestamps from FFmpeg's output
3. Merges segments shorter than `minDuration` into adjacent segments
4. Saves the result as `split_plan.json` in the video directory for future reference

**Client usage:**
Accessed from a "Smart Split" button on the video detail page. The detected segments are displayed as colored regions on the video timeline. The user can:
- Review each segment by clicking to seek
- Adjust boundaries by dragging
- Accept segments to batch-create clips from them
- Dismiss segments they don't want

---

### 17. Static File Serving

All media files are served directly by the Fiber static file handler.

| | |
|---|---|
| **Path prefix** | `/library/*` |
| **Serves from** | The library root directory passed to the server |

The server mounts the library root as a static directory at `/library/`. All `streamUrl`, `thumbnail`, and `url` fields in API responses are relative paths under this prefix.

**Example:**
```
GET /library/videos/Parkour Jump/main.mp4      → streams the video file
GET /library/videos/Parkour Jump/thumbnail.jpg  → serves the thumbnail
GET /library/media/images/dragon.png            → serves the image
```

**Client usage:**
All `<video>`, `<img>`, and media elements use these URLs directly as their `src` attributes. The Vite dev server proxies `/library` requests to the Go server (see `vite.config.ts`).

---

## Client-Side Integration

### API Client Module

The API client is located at `apps/web/src/lib/api.ts`. It provides typed functions that wrap `fetch` calls to the backend, automatically injecting the library root path as a query parameter.

**Key patterns:**
```typescript
// Base URL construction
const API_BASE = '/api';

// Root is always passed as a query parameter
function buildUrl(path: string, root: string, params?: Record<string, string>): string {
  const url = new URL(`${API_BASE}${path}`, window.location.origin);
  url.searchParams.set('root', root);
  if (params) {
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  }
  return url.toString();
}
```

**Exported functions (summary):**

| Function | Endpoint | Description |
|---|---|---|
| `validateLibrary(path)` | `POST /api/library/validate` | Validate a library root path |
| `scanLibrary(root)` | `GET /api/library/scan` | Fetch all video entries |
| `getVideoDetail(root, id)` | `GET /api/videos/:id` | Get full video info + clips |
| `updateVideoMetadata(root, id, metadata)` | `PUT /api/videos/:id/metadata` | Save video metadata |
| `createClip(root, id, clipData)` | `POST /api/videos/:id/clips` | Create a new clip via FFmpeg |
| `updateClipMetadata(root, id, clipId, meta)` | `PUT /api/videos/:id/clips/:clipId/metadata` | Update clip metadata |
| `deleteClip(root, id, clipId)` | `DELETE /api/videos/:id/clips/:clipId` | Delete a clip |
| `captureFrame(root, id, timestamp)` | `POST /api/videos/:id/capture` | Capture a video frame |
| `generateThumbnail(root, id, timestamp?)` | `POST /api/videos/:id/thumbnail` | Generate/regenerate thumbnail |
| `smartSplit(root, id, options)` | `POST /api/videos/:id/split` | Detect scene splits |
| `getCustomFields(root)` | `GET /api/library/custom-fields` | Fetch custom field definitions |
| `saveCustomFields(root, fields)` | `PUT /api/library/custom-fields` | Save custom field definitions |
| `scanMedia(root)` | `GET /api/media/scan` | Fetch all media items |
| `getMediaDetail(root, id)` | `GET /api/media/:id` | Get media file detail |
| `updateMediaMetadata(root, id, metadata)` | `PUT /api/media/:id/metadata` | Update media metadata |
| `importMedia(root, category, files)` | `POST /api/media/import` | Import files into media library |
| `deleteMedia(root, id)` | `DELETE /api/media/:id` | Delete a media file |

---

### Library Root Management

The library root path is managed entirely on the client side:

1. **On first visit:** The app shows a modal asking the user to select a library folder path
2. **Validation:** The path is sent to `POST /api/library/validate` to check it exists
3. **Persistence:** The validated path is stored in `localStorage` under key `refvault_library_root`
4. **On subsequent visits:** The path is read from `localStorage` and re-validated silently
5. **Path injection:** Every API call includes the root path as the `root` query parameter
6. **Change library:** A "Change Library" button in the UI clears `localStorage` and shows the selection modal again

This design means the server is stateless regarding which library is active — different browser tabs could theoretically point to different libraries.

---

### Video Library Flow

```
┌───────────────────────┐     scanLibrary(root)      ┌───────────────┐
│   VideoLibraryView    │ ───────────────────────►    │ GET /api/     │
│                       │                             │ library/scan  │
│   ┌───────────────┐   │     ◄──────────────────     └───────────────┘
│   │ Search Bar    │   │     { videos: [...] }
│   ├───────────────┤   │
│   │ Filter Chips  │   │     Client-side Fuse.js
│   ├───────────────┤   │     search + filter
│   │ Video Grid    │   │
│   │  ┌─────┐      │   │
│   │  │Card │ ...   │   │     onClick → navigate
│   │  └─────┘      │   │     to video detail
│   └───────────────┘   │
└───────────────────────┘
```

- The video grid shows thumbnail, title, duration, rating, and tag chips for each entry
- Search uses Fuse.js to fuzzy-match against title, tags, and notes
- Filter options include: by tag, by rating, by favorited status
- Sorting options: alphabetical, by date, by rating, by duration

---

### Video Detail & Player Flow

When a video card is clicked:
1. `getVideoDetail(root, id)` is called
2. The video player loads the `streamUrl` in a `<video>` element
3. The metadata panel renders editable fields (title, tags, rating, notes)
4. The clips list shows all existing clips with playback controls
5. The timeline visualizes clip regions and scene split markers

**Player capabilities:**
- Standard playback controls (play/pause, seek, volume)
- Playback speed control (0.25x – 2x)
- Frame-by-frame advance
- Loop mode (full video or clip region)
- Frame capture at current timestamp

---

### Clip Creation Flow

```
User sets in/out points on timeline
         │
         ▼
┌─────────────────┐    createClip(root, id, {     ┌──────────────────┐
│ Clip Creation    │    title, startTime, endTime   │ POST /api/       │
│ Panel            │ ──────────────────────────►    │ videos/:id/clips │
│                  │                                └───────┬──────────┘
│  [In: 02:30]     │                                        │
│  [Out: 05:15]    │                                  FFmpeg extract
│  [Title: ___]    │                                        │
│  [Create ▶]     │    ◄──────────────────────────     { clip: {...} }
└─────────────────┘         201 Created
```

The user can set in/out points by:
- Dragging markers on the timeline
- Typing exact timestamps
- Using keyboard shortcuts while playing

---

### Media Gallery Flow

The media section operates independently from the video library:

1. `scanMedia(root)` fetches all items from `media/`
2. Items are displayed in a responsive masonry grid
3. Clicking an item opens a lightbox with metadata editing
4. Drag-and-drop or a file picker triggers `importMedia()` for new files
5. A "randomize" button shuffles the display order for inspiration browsing

---

### Search & Filtering

Search and filtering are performed **client-side** using [Fuse.js](https://fusejs.io/):

- The full video/media list from the scan endpoints is loaded into memory
- A Fuse.js index is built over `title`, `tags`, `notes`, and `customFields` values
- The search input triggers a fuzzy search across these fields
- Filter chips for tags, ratings, and media type narrow results further
- Results update instantly since no additional API calls are needed

---

### Custom Metadata Fields

The custom fields system allows users to define their own metadata schema:

1. **Field definitions** are fetched from `GET /api/library/custom-fields` on load
2. **Settings UI** allows adding new fields (name, type, options for select fields)
3. **Video metadata editor** dynamically renders inputs based on field type:
   - `text` → text input
   - `select` → dropdown with predefined options
   - `number` → numeric input
   - `boolean` → toggle/checkbox
4. **Values** are stored in the `customFields` map within each video/clip's `metadata.json`

---

## Data Models

### VideoEntry

Stored in `{root}/videos/{name}/metadata.json`:

```json
{
  "title": "Parkour Jump",
  "tags": ["parkour", "athletics"],
  "rating": 4,
  "notes": "Great hip rotation on the takeoff",
  "favorited": false,
  "customFields": {
    "Difficulty": "Advanced",
    "Source": "YouTube"
  }
}
```

| Field | Type | Description |
|---|---|---|
| `title` | string | Display name of the video |
| `tags` | string[] | Searchable tags |
| `rating` | number (0–5) | Star rating |
| `notes` | string | Free-form notes |
| `favorited` | boolean | Whether the video is favorited |
| `customFields` | map[string]any | User-defined metadata key-value pairs |

### ClipEntry / ClipMeta

Stored in `{root}/videos/{name}/clips.json`:

```json
[
  {
    "id": "jump-01",
    "filename": "Jump 01.mp4",
    "startTime": 2.5,
    "endTime": 5.8,
    "metadata": {
      "title": "Jump 01",
      "tags": ["jump"],
      "rating": 5,
      "notes": "Clean takeoff"
    }
  }
]
```

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique clip identifier (derived from filename) |
| `filename` | string | Clip file name in the `clips/` subdirectory |
| `startTime` | float | Start time in the source video (seconds) |
| `endTime` | float | End time in the source video (seconds) |
| `metadata` | object | Title, tags, rating, and notes for this clip |

### MediaFile

Stored as sidecar `{filename}.meta.json` alongside the media file:

```json
{
  "tags": ["dragon", "concept art"],
  "rating": 4,
  "notes": "Great scale texture reference",
  "favorited": true
}
```

### CustomField

Stored in `{root}/custom_fields.json`:

```json
[
  {
    "name": "Difficulty",
    "type": "text",
    "options": []
  },
  {
    "name": "Movement Type",
    "type": "select",
    "options": ["Walk", "Run", "Jump", "Climb"]
  }
]
```

### SplitPlan / SplitSegment

Stored in `{root}/videos/{name}/split_plan.json`:

```json
{
  "sensitivity": 0.3,
  "minDuration": 1.0,
  "segments": [
    { "startTime": 0.0, "endTime": 4.2, "score": 0.85 },
    { "startTime": 4.2, "endTime": 9.7, "score": 0.72 }
  ]
}
```

---

## Shared Types Package

The `packages/shared` package (`@refvault/shared`) provides TypeScript type definitions used by both the server API contracts and the web client. Key types include:

- `VideoEntry` — shape of a video entry returned by scan/detail endpoints
- `ClipEntry` — shape of a clip within a video
- `MediaFile` — shape of a media library item
- `VideoMetadata` / `ClipMetadata` / `MediaMetadata` — metadata sub-objects
- `CustomFieldDefinition` — shape of a custom field definition
- `LibraryValidationResult` — response from the validation endpoint
- `SplitSegment` — shape of a scene detection segment

These types ensure the API contract is enforced at compile time on the client side.
