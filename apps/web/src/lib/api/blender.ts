import type {
  ApiErrorResponse,
  BlenderSendRequest,
  BlenderSendResponse,
  BlenderStatusResponse,
} from "@reference-vault/shared";
import { ApiError } from "./client";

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
