import type {
  ApiErrorResponse,
  GetVideoDetailRequest,
  GetVideoDetailResponse,
  ScanLibraryResponse,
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
} from "@reference-vault/shared";
import { apiUrl, ApiError } from "./client";

/**
 * Scans the library directory, indexing and detecting video containers, clips, and metadata.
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
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 120_000); // 120s safety timeout

  try {
    const response = await fetch("/api/videos/split-plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    const payload: unknown = await response.json();

    if (!response.ok) {
      const error = payload as ApiErrorResponse;
      throw new ApiError(error.message || "The split plan could not be saved.");
    }

    return payload as SaveSplitPlanResponse;
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new ApiError("Extraction timed out. The storage drive may be busy or unresponsive.");
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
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
