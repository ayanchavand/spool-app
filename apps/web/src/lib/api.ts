import type {
  ApiErrorResponse,
  GetVideoDetailRequest,
  GetVideoDetailResponse,
  ScanLibraryResponse,
  ScanMediaResponse,
  ValidateLibraryRootResponse,
  PutClipMetadataRequest,
  PutClipMetadataResponse,
  PutVideoMetadataRequest,
  PutVideoMetadataResponse,
  SaveSplitPlanRequest,
  SaveSplitPlanResponse,
  DeleteClipRequest,
  DeleteClipResponse,
  CreateVideoPlaceholderRequest,
  CreateVideoPlaceholderResponse,
  DeleteVideoRequest,
  DeleteVideoResponse,
  DeleteMediaRequest,
  DeleteMediaResponse,
  CaptureFrameRequest,
  CaptureFrameResponse,
  InitLibraryRequest,
  InitLibraryResponse,
  GetLibraryConfigRequest,
  GetLibraryConfigResponse,
  PutLibraryConfigRequest,
  PutLibraryConfigResponse,
  CategorizeMediaRequest,
  CategorizeMediaResponse,
  UpdateMediaTagsRequest,
  UpdateMediaTagsResponse,
  GetProjectsResponse,
  CreateProjectResponse,
  RenameProjectRequest,
  RenameProjectResponse,
  ProjectInfo,
  SystemHealthInfo,
  AppSystemConfig,
  GetLibraryStatsRequest,
  GetLibraryStatsResponse,
  GetBoardsResponse,
  GetBoardResponse,
  SaveBoardRequest,
  SaveBoardResponse,
  DeleteBoardRequest,
  DeleteBoardResponse,
  CanvasBoard,
  RebuildSidecarsRequest,
  RebuildSidecarsResponse,
  MediaFolderNode,
  GetMediaFoldersResponse,
  GetFolderMetaResponse,
  UpdateFolderMetaRequest,
  UpdateFolderMetaResponse,
  FolderMetadata,
  FolderSource,
  CreateMediaFolderRequest,
  CreateMediaFolderResponse,
  RenameMediaFolderRequest,
  RenameMediaFolderResponse,
  MoveMediaFolderRequest,
  MoveMediaFolderResponse,
  DeleteMediaFolderRequest,
  DeleteMediaFolderResponse,
  BatchMoveMediaRequest,
  BatchMoveMediaResponse,
  MoveMediaToProjectRequest,
  MoveMediaToProjectResponse,
  BatchDeleteMediaRequest,
  BatchDeleteMediaResponse,
  CleanOrphansRequest,
  CleanOrphansResponse,
  PinterestPreviewRequest,
  PinterestPreviewResponse,
  PinterestImportRequest,
  PinterestImportResponse,
  PinterestImportProgress,
  CancelPinterestImportRequest,
  BlenderSendRequest,
  BlenderSendResponse,
  BlenderStatusResponse,
  ImportMediaFromUrlRequest,
  ImportMediaFromUrlResponse,
  GetFavoritesResponse,
  ToggleFavoriteRequest,
  ToggleFavoriteResponse,
  SetFavoritesRequest,
  SetFavoritesResponse,
} from "@reference-vault/shared";

export const getApiBaseUrl = (): string => {
  if (typeof window !== "undefined") {
    if (
      ("__TAURI_INTERNALS__" in window || "__TAURI__" in window) ||
      window.location.protocol === "tauri:" ||
      window.location.hostname === "tauri.localhost" ||
      (window.location.protocol === "https:" && window.location.hostname.includes("tauri"))
    ) {
      return "http://127.0.0.1:4320";
    }
  }
  return "";
};

export const apiUrl = (path: string): string => {
  const base = getApiBaseUrl();
  if (!base) return path;
  return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
};

// Automatically intercept global fetch for relative /api paths when running in Tauri webview
if (typeof window !== "undefined") {
  const isTauriEnv =
    "__TAURI_INTERNALS__" in window ||
    "__TAURI__" in window ||
    window.location.protocol === "tauri:" ||
    window.location.hostname === "tauri.localhost" ||
    (window.location.protocol === "https:" && window.location.hostname.includes("tauri"));

  if (isTauriEnv) {
    const originalFetch = window.fetch;
    window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
      if (typeof input === "string" && input.startsWith("/api")) {
        input = `http://127.0.0.1:4320${input}`;
      } else if (input instanceof URL && input.pathname.startsWith("/api")) {
        input = new URL(`http://127.0.0.1:4320${input.pathname}${input.search}`);
      }
      return originalFetch.call(this, input, init);
    };
  }
}

export class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Validates that the specified absolute directory path exists and is accessible.
 * @throws {ApiError} If the path is invalid or unreadable.
 */
export async function validateLibraryRoot(
  rootPath: string,
): Promise<ValidateLibraryRootResponse> {
  const response = await fetch("/api/library/validate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath }),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The library folder could not be validated.");
  }

  return payload as ValidateLibraryRootResponse;
}

/**
 * Scans the video reference library for video folders, source files, clips, and sidecars.
 * Supports pagination, query search filtering, and sorting options.
 */
export async function scanLibrary(
  rootPath: string,
  signalOrOptions?: AbortSignal | { page?: number; pageSize?: number; query?: string; sortBy?: string; force?: boolean; signal?: AbortSignal }
): Promise<ScanLibraryResponse> {
  let signal: AbortSignal | undefined;
  let body: Record<string, any> = { rootPath };

  if (signalOrOptions instanceof AbortSignal) {
    signal = signalOrOptions;
  } else if (signalOrOptions && typeof signalOrOptions === "object") {
    signal = signalOrOptions.signal;
    if (signalOrOptions.page !== undefined) body.page = signalOrOptions.page;
    if (signalOrOptions.pageSize !== undefined) body.pageSize = signalOrOptions.pageSize;
    if (signalOrOptions.query !== undefined) body.query = signalOrOptions.query;
    if (signalOrOptions.sortBy !== undefined) body.sortBy = signalOrOptions.sortBy;
    if (signalOrOptions.force !== undefined) body.force = signalOrOptions.force;
  }

  const response = await fetch("/api/library/scan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The library could not be scanned.");
  }

  return payload as ScanLibraryResponse;
}

/**
 * Fetches comprehensive detail, clip hierarchy, and sidecar metadata for a single video.
 */
export async function getVideoDetail(
  request: GetVideoDetailRequest,
): Promise<GetVideoDetailResponse> {
  const response = await fetch("/api/videos/detail", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The video details could not be loaded.");
  }

  return payload as GetVideoDetailResponse;
}

/**
 * Persists updated metadata (tags, ratings, notes, custom attributes) for a video clip.
 */
export async function putClipMetadata(
  request: PutClipMetadataRequest,
): Promise<PutClipMetadataResponse> {
  const response = await fetch("/api/clips/metadata", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The clip metadata could not be saved.");
  }

  return payload as PutClipMetadataResponse;
}

/**
 * Persists updated metadata (title, artist, tags, rating, attributes) for a main video.
 */
export async function putVideoMetadata(
  request: PutVideoMetadataRequest,
): Promise<PutVideoMetadataResponse> {
  const response = await fetch("/api/videos/metadata", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The video metadata could not be saved.");
  }

  return payload as PutVideoMetadataResponse;
}

/**
 * Saves a multi-segment video split plan to the video folder sidecar.
 */
export async function saveSplitPlan(
  request: SaveSplitPlanRequest,
): Promise<SaveSplitPlanResponse> {
  const response = await fetch("/api/videos/split-plan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The split plan could not be saved.");
  }

  return payload as SaveSplitPlanResponse;
}

/**
 * Scans loose media assets (images, gifs, webm) located under `refvault_media`.
 */
export async function scanMedia(
  rootPath: string,
  signalOrOptions?: AbortSignal | { force?: boolean; signal?: AbortSignal }
): Promise<ScanMediaResponse> {
  let signal: AbortSignal | undefined;
  let body: Record<string, any> = { rootPath };

  if (signalOrOptions instanceof AbortSignal) {
    signal = signalOrOptions;
  } else if (signalOrOptions && typeof signalOrOptions === "object") {
    signal = signalOrOptions.signal;
    if (signalOrOptions.force !== undefined) body.force = signalOrOptions.force;
  }

  const response = await fetch("/api/media/scan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The media folder could not be scanned.");
  }

  return payload as ScanMediaResponse;
}

/**
 * Permanently deletes a sub-clip file and cleans up its sidecar reference.
 */
export async function deleteClip(
  request: DeleteClipRequest,
): Promise<DeleteClipResponse> {
  const response = await fetch("/api/clips/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The clip could not be deleted.");
  }

  return payload as DeleteClipResponse;
}

/**
 * Creates an empty video directory structure with default metadata before uploading video files.
 */
export async function createVideoPlaceholder(
  request: CreateVideoPlaceholderRequest,
): Promise<CreateVideoPlaceholderResponse> {
  const response = await fetch("/api/videos/create-placeholder", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The video folder could not be created.");
  }

  return payload as CreateVideoPlaceholderResponse;
}

/**
 * Uploads a video file using XMLHttpRequest for real-time upload progress tracking.
 */
export function uploadVideo(
  rootPath: string,
  videoRelativePath: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<{ success: boolean }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = apiUrl(`/api/videos/upload?rootPath=${encodeURIComponent(
      rootPath,
    )}&videoRelativePath=${encodeURIComponent(videoRelativePath)}`);

    xhr.open("POST", url, true);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");

    if (onProgress && xhr.upload) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.round((event.loaded / event.total) * 100);
          onProgress(percent);
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const response = JSON.parse(xhr.responseText);
          resolve(response);
        } catch {
          resolve({ success: true });
        }
      } else {
        let errorMessage = "The video file could not be uploaded.";
        try {
          const error = JSON.parse(xhr.responseText) as ApiErrorResponse;
          errorMessage = error.message || errorMessage;
        } catch {
          // Non-JSON response: retain generic fallback upload error message
        }
        reject(new ApiError(errorMessage));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError("A network error occurred during the upload."));
    };

    xhr.send(file);
  });
}

/**
 * Deletes a video directory or its primary video stream file.
 */
export async function deleteVideo(
  request: DeleteVideoRequest,
): Promise<DeleteVideoResponse> {
  const response = await fetch("/api/videos/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The video folder could not be deleted.");
  }

  return payload as DeleteVideoResponse;
}

/**
 * Deletes an individual loose media asset from disk.
 */
export async function deleteMedia(
  request: DeleteMediaRequest,
): Promise<DeleteMediaResponse> {
  const response = await fetch("/api/media/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The media asset could not be deleted.");
  }

  return payload as DeleteMediaResponse;
}

/**
 * Categorizes a loose media asset into a subfolder bucket.
 */
export async function categorizeMedia(
  request: CategorizeMediaRequest,
): Promise<CategorizeMediaResponse> {
  const response = await fetch("/api/media/categorize", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The media asset could not be categorized.");
  }

  return payload as CategorizeMediaResponse;
}

/**
 * Updates sidecar tags for a media asset.
 */
export async function updateMediaTags(
  request: UpdateMediaTagsRequest,
): Promise<UpdateMediaTagsResponse> {
  const response = await fetch("/api/media/tags", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to update media tags.");
  }

  return payload as UpdateMediaTagsResponse;
}

/**
 * Uploads a loose media file to the specified library root and target folder with progress tracking.
 */
export function uploadMediaFile(
  rootPath: string,
  fileName: string,
  file: File,
  folderOrProgress?: string | ((percent: number) => void),
  maybeProgress?: (percent: number) => void,
): Promise<{ success: boolean }> {
  let folder: string | undefined;
  let onProgress: ((percent: number) => void) | undefined;

  if (typeof folderOrProgress === "function") {
    onProgress = folderOrProgress;
  } else if (typeof folderOrProgress === "string") {
    folder = folderOrProgress;
    onProgress = maybeProgress;
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let url = apiUrl(`/api/media/upload?rootPath=${encodeURIComponent(
      rootPath,
    )}&fileName=${encodeURIComponent(fileName)}`);
    if (folder && folder.trim()) {
      url += `&folder=${encodeURIComponent(folder.trim())}`;
    }

    xhr.open("POST", url, true);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");

    if (onProgress && xhr.upload) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.round((event.loaded / event.total) * 100);
          onProgress(percent);
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const response = JSON.parse(xhr.responseText);
          resolve(response);
        } catch {
          resolve({ success: true });
        }
      } else {
        let errorMessage = "The media file could not be uploaded.";
        try {
          const error = JSON.parse(xhr.responseText) as ApiErrorResponse;
          errorMessage = error.message || errorMessage;
        } catch {
          // Non-JSON response: retain generic fallback upload error message
        }
        reject(new ApiError(errorMessage));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError("A network error occurred during the upload."));
    };

    xhr.send(file);
  });
}

/**
 * Downloads and imports an external web image/media URL directly into the local vault.
 */
export async function importMediaFromUrl(
  request: ImportMediaFromUrlRequest,
): Promise<ImportMediaFromUrlResponse> {
  const response = await fetch("/api/media/import-url", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to import media from URL.");
  }

  return payload as ImportMediaFromUrlResponse;
}

/**
 * Captures a still snapshot frame from a video at the specified timestamp.
 */
export async function captureFrame(
  request: CaptureFrameRequest,
): Promise<CaptureFrameResponse> {
  const response = await fetch("/api/videos/capture-frame", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The frame could not be captured.");
  }

  return payload as CaptureFrameResponse;
}

/**
 * Initializes a new reference vault directory structure with root subfolders.
 */
export async function initLibrary(
  request: InitLibraryRequest,
): Promise<InitLibraryResponse> {
  const response = await fetch("/api/library/init", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The library workspace could not be created.");
  }

  return payload as InitLibraryResponse;
}

/**
 * Retrieves the custom metadata schema configuration (fields, options, attribute groups).
 */
export async function getLibraryConfig(
  request: GetLibraryConfigRequest,
): Promise<GetLibraryConfigResponse> {
  const response = await fetch("/api/library/config", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The library configuration could not be loaded.");
  }

  return payload as GetLibraryConfigResponse;
}

/**
 * Persists changes to the custom metadata schema configuration.
 */
export async function putLibraryConfig(
  request: PutLibraryConfigRequest,
): Promise<PutLibraryConfigResponse> {
  const response = await fetch("/api/library/config", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The library configuration could not be saved.");
  }

  return payload as PutLibraryConfigResponse;
}

/**
 * Lists all known project workspaces within the vault repository.
 */
export async function getProjects(): Promise<GetProjectsResponse> {
  const response = await fetch("/api/projects");
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to load project folders.");
  }

  return payload as GetProjectsResponse;
}

/**
 * Creates a new isolated project workspace directory.
 */
export async function createProject(
  name: string,
  libraryRoot?: string
): Promise<CreateProjectResponse> {
  const response = await fetch("/api/projects/create", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, libraryRoot }),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to create new project.");
  }

  return payload as CreateProjectResponse;
}

/**
 * Renames an existing project folder and updates internal path references.
 */
export async function renameProject(
  request: RenameProjectRequest
): Promise<RenameProjectResponse> {
  const response = await fetch("/api/projects/rename", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to rename project.");
  }

  return payload as RenameProjectResponse;
}

/**
 * Fetches storage breakdown statistics (total size, file count, media breakdown, largest files).
 */
export async function getLibraryStats(
  rootPath: string,
): Promise<GetLibraryStatsResponse> {
  const response = await fetch("/api/library/stats", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath } as GetLibraryStatsRequest),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The library statistics could not be loaded.");
  }

  return payload as GetLibraryStatsResponse;
}

/**
 * Triggers server-side regeneration of video poster thumbnails.
 */
export async function regenerateThumbnails(
  rootPath: string,
  videoRelativePath?: string
): Promise<{ success: boolean; count: number }> {
  const response = await fetch("/api/videos/regenerate-thumbnails", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath, videoRelativePath }),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to regenerate thumbnails.");
  }

  return payload as { success: boolean; count: number };
}

// ─── Canvas / Board API Methods ───────────────────────────────────────────────

/**
 * Lists all moodboards/canvas boards saved within the current library root.
 */
export async function fetchBoards(rootPath: string): Promise<GetBoardsResponse> {
  const response = await fetch(`/api/boards?rootPath=${encodeURIComponent(rootPath)}`);
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to load canvas boards.");
  }
  return payload as GetBoardsResponse;
}

/**
 * Retrieves the complete board state (nodes, viewport camera, groups) for a canvas board ID.
 */
export async function fetchBoard(rootPath: string, boardId: string): Promise<GetBoardResponse> {
  const response = await fetch(`/api/boards/${encodeURIComponent(boardId)}?rootPath=${encodeURIComponent(rootPath)}`);
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to load canvas board.");
  }
  return payload as GetBoardResponse;
}

/**
 * Persists a canvas board (nodes layout, viewport zoom/pan, groups) to disk.
 */
export async function saveBoard(rootPath: string, board: CanvasBoard): Promise<SaveBoardResponse> {
  const response = await fetch("/api/boards/save", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath, board } as SaveBoardRequest),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to save canvas board.");
  }
  return payload as SaveBoardResponse;
}

/**
 * Deletes a canvas board JSON file from disk.
 */
export async function deleteBoard(rootPath: string, boardId: string): Promise<DeleteBoardResponse> {
  const response = await fetch("/api/boards/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath, boardId } as DeleteBoardRequest),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to delete canvas board.");
  }
  return payload as DeleteBoardResponse;
}

// ─── Rebuild Sidecars ─────────────────────────────────────────────────────────

/**
 * Re-indexes media files and regenerates metadata sidecars across the library root.
 */
export async function rebuildSidecars(
  request: RebuildSidecarsRequest
): Promise<RebuildSidecarsResponse> {
  const response = await fetch("/api/media/rebuild-sidecars", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to refresh tags and categories.");
  }
  return payload as RebuildSidecarsResponse;
}

// ─── Media Organizer & Folder Management API Methods ─────────────────────────

/**
 * Retrieves the hierarchical folder tree under `refvault_media`.
 */
export async function getMediaFolders(rootPath: string): Promise<GetMediaFoldersResponse> {
  const response = await fetch(`/api/media/folders?rootPath=${encodeURIComponent(rootPath)}`);
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to fetch media folders.");
  }
  return payload as GetMediaFoldersResponse;
}

/**
 * Creates a new subdirectory in the media organization hierarchy.
 */
export async function createMediaFolder(
  request: CreateMediaFolderRequest
): Promise<CreateMediaFolderResponse> {
  const response = await fetch("/api/media/folder/create", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to create folder.");
  }
  return payload as CreateMediaFolderResponse;
}

/**
 * Renames an existing folder and updates relative paths for all contained assets.
 */
export async function renameMediaFolder(
  request: RenameMediaFolderRequest
): Promise<RenameMediaFolderResponse> {
  const response = await fetch("/api/media/folder/rename", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to rename folder.");
  }
  return payload as RenameMediaFolderResponse;
}

/**
 * Relocates a media folder to a new parent directory in the folder tree.
 */
export async function moveMediaFolder(
  request: MoveMediaFolderRequest
): Promise<MoveMediaFolderResponse> {
  const response = await fetch("/api/media/folder/move", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to move folder.");
  }
  return payload as MoveMediaFolderResponse;
}

/**
 * Recursively deletes a folder and its contents from the media vault.
 */
export async function deleteMediaFolder(
  request: DeleteMediaFolderRequest
): Promise<DeleteMediaFolderResponse> {
  const response = await fetch("/api/media/folder/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to delete folder.");
  }
  return payload as DeleteMediaFolderResponse;
}

/**
 * Retrieves folder-level metadata (description, author, sources, custom attribute assignments).
 */
export async function getFolderMeta(
  rootPath: string,
  folderPath: string
): Promise<GetFolderMetaResponse> {
  const response = await fetch(
    `/api/media/folder/meta?rootPath=${encodeURIComponent(rootPath)}&folderPath=${encodeURIComponent(folderPath)}`
  );
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to fetch folder metadata.");
  }
  return payload as GetFolderMetaResponse;
}

/**
 * Persists updated folder-level metadata to the folder's `.folder.json` sidecar.
 */
export async function updateFolderMeta(
  request: UpdateFolderMetaRequest
): Promise<UpdateFolderMetaResponse> {
  const response = await fetch("/api/media/folder/meta", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to update folder metadata.");
  }
  return payload as UpdateFolderMetaResponse;
}

/**
 * Moves multiple media files to a destination folder in a single atomic operation.
 */
export async function batchMoveMedia(
  request: BatchMoveMediaRequest
): Promise<BatchMoveMediaResponse> {
  const response = await fetch("/api/media/batch-move", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to move selected media files.");
  }
  return payload as BatchMoveMediaResponse;
}

/**
 * Transfers media files across projects to another project workspace.
 */
export async function moveMediaToProject(
  request: MoveMediaToProjectRequest
): Promise<MoveMediaToProjectResponse> {
  const response = await fetch("/api/media/move-to-project", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to move media to project.");
  }
  return payload as MoveMediaToProjectResponse;
}

/**
 * Permanently deletes multiple media files and their sidecar metadata.
 */
export async function batchDeleteMedia(
  request: BatchDeleteMediaRequest
): Promise<BatchDeleteMediaResponse> {
  const response = await fetch("/api/media/batch-delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to delete selected media files.");
  }
  return payload as BatchDeleteMediaResponse;
}

/**
 * Cleans up empty folders and removes dangling tag references throughout the library.
 */
export async function cleanOrphanMedia(
  request: CleanOrphansRequest
): Promise<CleanOrphansResponse> {
  const response = await fetch("/api/media/clean-orphans", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to clean up empty folders and tags.");
  }
  return payload as CleanOrphansResponse;
}

// ─── Pinterest Import API ────────────────────────────────────────────────────

/**
 * Previews pins and metadata from a public Pinterest board URL before scraping.
 */
export async function previewPinterestBoard(
  url: string
): Promise<PinterestPreviewResponse> {
  const response = await fetch("/api/import/pinterest/preview", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to preview Pinterest board.");
  }
  return payload as PinterestPreviewResponse;
}

/**
 * Starts an asynchronous background job to scrape and download Pinterest board images.
 */
export async function startPinterestImport(
  request: PinterestImportRequest
): Promise<PinterestImportResponse> {
  const response = await fetch("/api/import/pinterest/start", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to start Pinterest import.");
  }
  return payload as PinterestImportResponse;
}

/**
 * Fetches real-time status and download counts for an ongoing Pinterest scrape job.
 */
export async function getPinterestImportProgress(
  jobId: string
): Promise<PinterestImportProgress> {
  const response = await fetch(`/api/import/pinterest/progress?jobId=${encodeURIComponent(jobId)}`);
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to fetch import progress.");
  }
  return payload as PinterestImportProgress;
}

/**
 * Cancels a running Pinterest download job.
 */
export async function cancelPinterestImport(
  jobId: string
): Promise<{ success: boolean }> {
  const response = await fetch("/api/import/pinterest/cancel", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId }),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to cancel Pinterest import.");
  }
  return payload as { success: boolean };
}

// ─── Blender Bridge API Functions ───────────────────────────────────────────

/**
 * Dispatches an image, cropped bounding box, or video timestamp reference directly into Blender 3D.
 */
export async function sendToBlender(
  request: BlenderSendRequest
): Promise<BlenderSendResponse> {
  const response = await fetch("/api/blender/send", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to send reference to Blender.");
  }
  return payload as BlenderSendResponse;
}

/**
 * Checks connection liveness to the running local Blender addon daemon server.
 */
export async function fetchBlenderStatus(): Promise<BlenderStatusResponse> {
  const response = await fetch("/api/blender/status");
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to query Blender connection status.");
  }
  return payload as BlenderStatusResponse;
}

/**
 * Clears any pending reference dispatch items queued for Blender.
 */
export async function clearBlenderQueue(): Promise<{ success: boolean }> {
  const response = await fetch("/api/blender/clear", {
    method: "POST",
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to clear Blender queue.");
  }
  return payload as { success: boolean };
}

/**
 * Queries server diagnostics, binary availability (FFmpeg/FFprobe), and host platform.
 */
export async function fetchSystemHealth(): Promise<SystemHealthInfo> {
  const response = await fetch("/api/system/health");
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to query system health diagnostics.");
  }
  return payload as SystemHealthInfo;
}

/**
 * Loads the application system config.
 */
export async function fetchSystemConfig(): Promise<AppSystemConfig> {
  const response = await fetch("/api/system/config");
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to load system config.");
  }
  return payload as AppSystemConfig;
}

/**
 * Updates application system config.
 */
export async function updateSystemConfig(config: Partial<AppSystemConfig>): Promise<AppSystemConfig> {
  const response = await fetch("/api/system/config", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to update system config.");
  }
  return payload as AppSystemConfig;
}

// ─── Project Favorites Endpoints ──────────────────────────────────────────────

/**
 * Fetches the list of favorites stored on disk in the project's .vault/favorites.json
 */
export async function fetchProjectFavorites(
  rootPath: string,
  options?: { signal?: AbortSignal }
): Promise<GetFavoritesResponse> {
  const url = `/api/media/favorites?rootPath=${encodeURIComponent(rootPath)}`;
  const response = await fetch(url, {
    method: "GET",
    signal: options?.signal,
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to fetch project favorites.");
  }
  return payload as GetFavoritesResponse;
}

/**
 * Toggles or sets the favorite state for a specific media item in the project.
 */
export async function toggleProjectFavorite(
  rootPath: string,
  mediaPath: string,
  favorite?: boolean
): Promise<ToggleFavoriteResponse> {
  const response = await fetch("/api/media/favorites/toggle", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rootPath, mediaPath, favorite } as ToggleFavoriteRequest),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to toggle project favorite.");
  }
  return payload as ToggleFavoriteResponse;
}

/**
 * Overwrites the entire list of favorites in the project's .vault/favorites.json
 */
export async function setProjectFavorites(
  rootPath: string,
  favorites: string[]
): Promise<SetFavoritesResponse> {
  const response = await fetch("/api/media/favorites/set", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rootPath, favorites } as SetFavoritesRequest),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to set project favorites.");
  }
  return payload as SetFavoritesResponse;
}

export type { ProjectInfo };




