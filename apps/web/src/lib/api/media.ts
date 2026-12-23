import type {
  ApiErrorResponse,
  ScanMediaResponse,
  DeleteMediaRequest,
  DeleteMediaResponse,
  CategorizeMediaRequest,
  CategorizeMediaResponse,
  UpdateMediaTagsRequest,
  UpdateMediaTagsResponse,
  ImportMediaFromUrlRequest,
  ImportMediaFromUrlResponse,
  RebuildSidecarsRequest,
  RebuildSidecarsResponse,
  GetMediaFoldersResponse,
  CreateMediaFolderRequest,
  CreateMediaFolderResponse,
  RenameMediaFolderRequest,
  RenameMediaFolderResponse,
  MoveMediaFolderRequest,
  MoveMediaFolderResponse,
  DeleteMediaFolderRequest,
  DeleteMediaFolderResponse,
  GetFolderMetaResponse,
  UpdateFolderMetaRequest,
  UpdateFolderMetaResponse,
  BatchMoveMediaRequest,
  BatchMoveMediaResponse,
  MoveMediaToProjectRequest,
  MoveMediaToProjectResponse,
  BatchDeleteMediaRequest,
  BatchDeleteMediaResponse,
  CleanOrphansRequest,
  CleanOrphansResponse,
} from "@reference-vault/shared";
import { apiUrl, ApiError } from "./client";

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
): Promise<{ success: boolean; relativePath?: string }> {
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
