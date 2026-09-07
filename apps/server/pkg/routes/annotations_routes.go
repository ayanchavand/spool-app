package routes

import (
	"encoding/json"
	"net/http"
	"path/filepath"
	"strings"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func registerAnnotationsRoutes(r chi.Router) {
	// GET /api/media/annotations
	r.Get("/media/annotations", func(w http.ResponseWriter, r *http.Request) {
		rootPath := r.URL.Query().Get("rootPath")
		mediaPath := r.URL.Query().Get("mediaPath")

		if strings.TrimSpace(mediaPath) == "" {
			sendError(w, http.StatusBadRequest, "INVALID_PATH", "mediaPath is required", "")
			return
		}

		canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
		if apiErr != nil {
			sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
			return
		}

		data, err := services.GetVideoAnnotations(canonicalRoot, mediaPath)
		if err != nil {
			sendError(w, http.StatusInternalServerError, "METADATA_READ_FAILED", err.Error(), mediaPath)
			return
		}

		sendJSON(w, http.StatusOK, models.GetVideoAnnotationsResponse{
			RootPath:    canonicalRoot,
			MediaPath:   filepath.ToSlash(mediaPath),
			Annotations: data,
		})
	})

	// POST /api/media/annotations
	r.Post("/media/annotations", func(w http.ResponseWriter, r *http.Request) {
		var req models.SaveVideoAnnotationsRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request payload", "")
			return
		}

		if strings.TrimSpace(req.MediaPath) == "" {
			sendError(w, http.StatusBadRequest, "INVALID_PATH", "mediaPath is required", "")
			return
		}

		if req.Annotations == nil {
			sendError(w, http.StatusBadRequest, "INVALID_BODY", "annotations is required", "")
			return
		}

		canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
		if apiErr != nil {
			sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
			return
		}

		if err := services.SaveVideoAnnotations(canonicalRoot, req.MediaPath, req.Annotations); err != nil {
			sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.MediaPath)
			return
		}

		sendJSON(w, http.StatusOK, models.SaveVideoAnnotationsResponse{
			Success:   true,
			MediaPath: filepath.ToSlash(req.MediaPath),
			UpdatedAt: req.Annotations.UpdatedAt,
		})
	})
}
