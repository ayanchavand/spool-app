package routes

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func registerFavoritesRoutes(r chi.Router) {
	// GET /api/media/favorites
	r.Get("/media/favorites", func(w http.ResponseWriter, r *http.Request) {
		rootPath := r.URL.Query().Get("rootPath")
		canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
		if apiErr != nil {
			sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
			return
		}

		favs, updatedAt, err := services.GetProjectFavorites(canonicalRoot)
		if err != nil {
			sendError(w, http.StatusInternalServerError, "METADATA_READ_FAILED", err.Error(), canonicalRoot)
			return
		}

		sendJSON(w, http.StatusOK, models.GetFavoritesResponse{
			RootPath:  canonicalRoot,
			Favorites: favs,
			UpdatedAt: updatedAt,
		})
	})

	// POST /api/media/favorites/toggle
	r.Post("/media/favorites/toggle", func(w http.ResponseWriter, r *http.Request) {
		var req models.ToggleFavoriteRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request payload", "")
			return
		}

		if strings.TrimSpace(req.MediaPath) == "" {
			sendError(w, http.StatusBadRequest, "INVALID_PATH", "mediaPath is required", "")
			return
		}

		canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
		if apiErr != nil {
			sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
			return
		}

		allFavs, isFav, err := services.ToggleProjectFavorite(canonicalRoot, req.MediaPath, req.Favorite)
		if err != nil {
			sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.MediaPath)
			return
		}

		sendJSON(w, http.StatusOK, models.ToggleFavoriteResponse{
			Success:    true,
			RootPath:   canonicalRoot,
			Favorites:  allFavs,
			IsFavorite: isFav,
		})
	})

	// POST /api/media/favorites/set
	r.Post("/media/favorites/set", func(w http.ResponseWriter, r *http.Request) {
		var req models.SetFavoritesRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request payload", "")
			return
		}

		canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
		if apiErr != nil {
			sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
			return
		}

		favorites, err := services.SetProjectFavorites(canonicalRoot, req.Favorites)
		if err != nil {
			sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.RootPath)
			return
		}

		sendJSON(w, http.StatusOK, models.SetFavoritesResponse{
			Success:   true,
			RootPath:  canonicalRoot,
			Favorites: favorites,
		})
	})
}
