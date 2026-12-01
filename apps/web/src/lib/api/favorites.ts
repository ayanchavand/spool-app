import type {
  ApiErrorResponse,
  GetFavoritesResponse,
  ToggleFavoriteRequest,
  ToggleFavoriteResponse,
  SetFavoritesRequest,
  SetFavoritesResponse,
} from "@reference-vault/shared";
import { ApiError, apiUrl } from "./client";

/**
 * Fetches the list of favorites stored on disk in the project's .vault/favorites.json
 */
export async function fetchProjectFavorites(
  rootPath: string,
  options?: { signal?: AbortSignal }
): Promise<GetFavoritesResponse> {
  const url = apiUrl(`/api/media/favorites?rootPath=${encodeURIComponent(rootPath)}`);
  const response = await fetch(url, {
    method: "GET",
    signal: options?.signal,
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to fetch project favorites.");
  }
  return payload as GetFavoritesResponse;
}

/**
 * Toggles or sets the favorite state for a specific media item in the project.
 */
export async function toggleProjectFavorite(
  rootPath: string,
  mediaPath: string,
  favorite?: boolean
): Promise<ToggleFavoriteResponse> {
  const response = await fetch(apiUrl("/api/media/favorites/toggle"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rootPath, mediaPath, favorite } as ToggleFavoriteRequest),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to toggle project favorite.");
  }
  return payload as ToggleFavoriteResponse;
}

/**
 * Overwrites the entire list of favorites in the project's .vault/favorites.json
 */
export async function setProjectFavorites(
  rootPath: string,
  favorites: string[]
): Promise<SetFavoritesResponse> {
  const response = await fetch(apiUrl("/api/media/favorites/set"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rootPath, favorites } as SetFavoritesRequest),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to set project favorites.");
  }
  return payload as SetFavoritesResponse;
}
