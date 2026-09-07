import type {
  ApiErrorResponse,
  ValidateLibraryRootResponse,
  InitLibraryRequest,
  InitLibraryResponse,
  GetLibraryConfigRequest,
  GetLibraryConfigResponse,
  PutLibraryConfigRequest,
  PutLibraryConfigResponse,
  SystemHealthInfo,
  AppSystemConfig,
} from "@reference-vault/shared";
import { ApiError } from "./client";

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
