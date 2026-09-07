import type {
  ApiErrorResponse,
  PinterestPreviewResponse,
  PinterestImportRequest,
  PinterestImportResponse,
  PinterestImportProgress,
} from "@reference-vault/shared";
import { ApiError } from "./client";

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
