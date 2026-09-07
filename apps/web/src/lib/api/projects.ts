import type {
  ApiErrorResponse,
  GetProjectsResponse,
  CreateProjectResponse,
  RenameProjectRequest,
  RenameProjectResponse,
  ProjectInfo,
} from "@reference-vault/shared";
import { ApiError } from "./client";

export type { ProjectInfo };

/**
 * Lists all known project workspaces within the vault repository.
 */
export async function getProjects(): Promise<GetProjectsResponse> {
  const response = await fetch("/api/projects");
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to load project folders.");
  }

  return payload as GetProjectsResponse;
}

/**
 * Creates a new isolated project workspace directory.
 */
export async function createProject(
  name: string,
  libraryRoot?: string
): Promise<CreateProjectResponse> {
  const response = await fetch("/api/projects/create", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, libraryRoot }),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to create new project.");
  }

  return payload as CreateProjectResponse;
}

/**
 * Renames an existing project folder and updates internal path references.
 */
export async function renameProject(
  request: RenameProjectRequest
): Promise<RenameProjectResponse> {
  const response = await fetch("/api/projects/rename", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to rename project.");
  }

  return payload as RenameProjectResponse;
}
