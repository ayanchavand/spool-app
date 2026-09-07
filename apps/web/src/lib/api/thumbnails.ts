import type {
  ApiErrorResponse,
  CaptureFrameRequest,
  CaptureFrameResponse,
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
