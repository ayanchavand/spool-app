import type {
  ApiErrorResponse,
  GetLibraryStatsRequest,
  GetLibraryStatsResponse,
} from "@reference-vault/shared";
import { ApiError } from "./client";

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
