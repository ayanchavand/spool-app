import type {
  ApiErrorResponse,
  GetBoardsResponse,
  GetBoardResponse,
  SaveBoardRequest,
  SaveBoardResponse,
  DeleteBoardRequest,
  DeleteBoardResponse,
  CanvasBoard,
} from "@reference-vault/shared";
import { ApiError } from "./client";

/**
 * Lists all moodboards/canvas boards saved within the current library root.
 */
export async function fetchBoards(rootPath: string): Promise<GetBoardsResponse> {
  const response = await fetch(`/api/boards?rootPath=${encodeURIComponent(rootPath)}`);
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to load canvas boards.");
  }
  return payload as GetBoardsResponse;
}

/**
 * Retrieves the complete board state (nodes, viewport camera, groups) for a canvas board ID.
 */
export async function fetchBoard(rootPath: string, boardId: string): Promise<GetBoardResponse> {
  const response = await fetch(`/api/boards/${encodeURIComponent(boardId)}?rootPath=${encodeURIComponent(rootPath)}`);
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to load canvas board.");
  }
  return payload as GetBoardResponse;
}

/**
 * Persists a canvas board (nodes layout, viewport zoom/pan, groups) to disk.
 */
export async function saveBoard(rootPath: string, board: CanvasBoard): Promise<SaveBoardResponse> {
  const response = await fetch("/api/boards/save", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath, board } as SaveBoardRequest),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to save canvas board.");
  }
  return payload as SaveBoardResponse;
}

/**
 * Deletes a canvas board JSON file from disk.
 */
export async function deleteBoard(rootPath: string, boardId: string): Promise<DeleteBoardResponse> {
  const response = await fetch("/api/boards/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rootPath, boardId } as DeleteBoardRequest),
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const error = payload as ApiErrorResponse;
    throw new ApiError(error.message || "Failed to delete canvas board.");
  }
  return payload as DeleteBoardResponse;
}
