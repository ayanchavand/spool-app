package routes

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func registerStatsRoutes(r chi.Router) {
	// POST /api/library/stats
	r.Post("/library/stats", func(w http.ResponseWriter, r *http.Request) {
		var req models.GetLibraryStatsRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			sendError(w, http.StatusBadRequest, "INVALID_LIBRARY_ROOT", "Invalid request body", "")
			return
		}
		canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
		if apiErr != nil {
			sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
			return
		}

		stats, err := services.GetLibraryStats(canonicalRoot)
		if err != nil {
			sendError(w, http.StatusInternalServerError, "LIBRARY_SCAN_FAILED", err.Error(), canonicalRoot)
			return
		}

		sendJSON(w, http.StatusOK, stats)
	})
}
