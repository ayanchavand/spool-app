package routes

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func registerCanvasRoutes(r chi.Router) {
	r.Route("/boards", func(r chi.Router) {
		// GET /api/boards
		r.Get("/", func(w http.ResponseWriter, r *http.Request) {
			rootPath := r.URL.Query().Get("rootPath")
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
				return
			}
			boards, err := services.ListCanvasBoards(canonicalRoot)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_READ_FAILED", err.Error(), canonicalRoot)
				return
			}
			sendJSON(w, http.StatusOK, models.GetBoardsResponse{
				RootPath: canonicalRoot,
				Boards:   boards,
			})
		})

		// GET /api/boards/{id}
		r.Get("/{id}", func(w http.ResponseWriter, r *http.Request) {
			id := chi.URLParam(r, "id")
			rootPath := r.URL.Query().Get("rootPath")
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
				return
			}
			board, err := services.LoadCanvasBoard(canonicalRoot, id)
			if errors.Is(err, services.ErrInvalidBoardID) {
				sendError(w, http.StatusBadRequest, "INVALID_BOARD_ID", "Board id must be a plain name.", id)
				return
			}
			if err != nil {
				sendError(w, http.StatusNotFound, "FILE_NOT_FOUND", err.Error(), id)
				return
			}
			sendJSON(w, http.StatusOK, models.GetBoardResponse{
				Board: board,
			})
		})

		// POST /api/boards/save
		r.Post("/save", func(w http.ResponseWriter, r *http.Request) {
			var req models.SaveBoardRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_METADATA_JSON", "Invalid request body.", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}
			savedBoard, err := services.SaveCanvasBoard(canonicalRoot, req.Board)
			if errors.Is(err, services.ErrInvalidBoardID) {
				sendError(w, http.StatusBadRequest, "INVALID_BOARD_ID", "Board id must be a plain name.", req.Board.ID)
				return
			}
			if err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.RootPath)
				return
			}
			sendJSON(w, http.StatusOK, models.SaveBoardResponse{
				Success: true,
				Board:   savedBoard,
			})
		})

		// POST /api/boards/delete
		r.Post("/delete", func(w http.ResponseWriter, r *http.Request) {
			var req models.DeleteBoardRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_METADATA_JSON", "Invalid request body.", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}
			if err := services.DeleteCanvasBoard(canonicalRoot, req.BoardID); errors.Is(err, services.ErrInvalidBoardID) {
				sendError(w, http.StatusBadRequest, "INVALID_BOARD_ID", "Board id must be a plain name.", req.BoardID)
				return
			} else if err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.BoardID)
				return
			}
			sendJSON(w, http.StatusOK, models.DeleteBoardResponse{
				Success: true,
			})
		})
	})
}
