import type {
  ApiErrorResponse,
  VideoAnnotationsData,
  GetVideoAnnotationsResponse,
  SaveVideoAnnotationsRequest,
  SaveVideoAnnotationsResponse,
} from "@reference-vault/shared";
import { apiUrl, ApiError } from "./client";

/**
 * Fetches saved video frame annotations, strokes, and notes for a media file.
 */
export async function fetchVideoAnnotations(
  rootPath: string,
  mediaPath: string
): Promise<VideoAnnotationsData> {
  const url = apiUrl(
    `/api/media/annotations?rootPath=${encodeURIComponent(rootPath)}&mediaPath=${encodeURIComponent(mediaPath)}`
  );
  const response = await fetch(url);
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to fetch video annotations.");
  }
  const res = payload as GetVideoAnnotationsResponse;
  return res.annotations;
}

/**
 * Saves video frame annotations, strokes, and notes for a media file.
 */
export async function saveVideoAnnotations(
  rootPath: string,
  mediaPath: string,
  annotations: VideoAnnotationsData
): Promise<SaveVideoAnnotationsResponse> {
  const response = await fetch(apiUrl("/api/media/annotations"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rootPath, mediaPath, annotations } as SaveVideoAnnotationsRequest),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to save video annotations.");
  }
  return payload as SaveVideoAnnotationsResponse;
}
