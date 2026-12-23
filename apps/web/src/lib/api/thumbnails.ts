import type {
  ApiErrorResponse,
  CaptureFrameRequest,
  CaptureFrameResponse,
  CreateGifRequest,
  CreateGifResponse,
  GifToMP4Request,
  GifToMP4Response,
} from "@reference-vault/shared";
import { apiUrl, ApiError } from "./client";

/**
 * Captures a still snapshot frame from a video at the specified timestamp.
 */
export async function captureFrame(
  request: CaptureFrameRequest,
): Promise<CaptureFrameResponse> {
  const response = await fetch(apiUrl("/api/videos/capture-frame"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError("Failed to parse capture frame response.");
  }

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The frame could not be captured.");
  }

  return payload as CaptureFrameResponse;
}

/**
 * Exports a short animated GIF from a video into the library's media folder (gifs/).
 */
export async function createGif(request: CreateGifRequest): Promise<CreateGifResponse> {
  const response = await fetch(apiUrl("/api/videos/create-gif"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError("Failed to parse GIF export response.");
  }

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The GIF could not be created.");
  }

  return payload as CreateGifResponse;
}

/**
 * Converts a library GIF to a constant-frame-rate MP4 (cached under .vault/gif-mp4/)
 * so it can be analyzed frame by frame or sent to Blender at its real speed.
 */
export async function convertGifToMp4(request: GifToMP4Request): Promise<GifToMP4Response> {
  const response = await fetch(apiUrl("/api/media/gif-mp4"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError("Failed to parse GIF conversion response.");
  }

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "The GIF could not be converted.");
  }

  return payload as GifToMP4Response;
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
