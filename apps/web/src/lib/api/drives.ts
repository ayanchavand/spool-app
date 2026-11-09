import { apiUrl, ApiError } from "./client";
import type { DriveStatusResponse, DriveScanResponse } from "@reference-vault/shared";

export async function fetchDriveStatus(): Promise<DriveStatusResponse> {
  const res = await fetch(apiUrl("/api/drives/status"));
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(err.message || "Failed to fetch drive status");
  }
  return res.json();
}

export async function scanDrives(): Promise<DriveScanResponse> {
  const res = await fetch(apiUrl("/api/drives/scan"), {
    method: "POST",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(err.message || "Failed to scan drives");
  }
  return res.json();
}

export function getDriveEventsUrl(): string {
  return apiUrl("/api/drives/events");
}
