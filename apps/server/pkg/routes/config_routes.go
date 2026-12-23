package routes

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/services"
)

func registerConfigRoutes(r chi.Router) {
	// GET /api/health
	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		sendJSON(w, http.StatusOK, services.GetSystemHealth())
	})

	// ─── /api/system ─────────────────────────────────────────────────────────
	r.Route("/system", func(r chi.Router) {
		// GET /api/system/health
		r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
			sendJSON(w, http.StatusOK, services.GetSystemHealth())
		})

		// GET /api/system/config
		r.Get("/config", func(w http.ResponseWriter, r *http.Request) {
			cfg, err := services.LoadConfig()
			if err != nil {
				sendError(w, http.StatusInternalServerError, "CONFIG_LOAD_FAILED", err.Error(), "")
				return
			}
			sendJSON(w, http.StatusOK, cfg)
		})

		// POST /api/system/config
		r.Post("/config", func(w http.ResponseWriter, r *http.Request) {
			var req services.AppConfig
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_BODY", "Invalid config body", "")
				return
			}
			// projectsRoot / activeProject are the current fields; lastLibraryRoot
			// is accepted from older clients and classified by the server.
			var err error
			if req.ProjectsRoot != "" {
				err = services.SetProjectsRoot(req.ProjectsRoot)
			}
			if err == nil && req.ActiveProject != "" {
				err = services.SetActiveProject(req.ActiveProject)
			}
			if err == nil && req.LastLibraryRoot != "" && req.ProjectsRoot == "" && req.ActiveProject == "" {
				err = services.SetLastLibraryRoot(req.LastLibraryRoot)
			}
			if err == nil && req.Theme != "" {
				err = services.UpdateConfig(func(cfg *services.AppConfig) error {
					cfg.Theme = req.Theme
					return nil
				})
			}
			switch {
			case errors.Is(err, services.ErrNotAProject), errors.Is(err, services.ErrDriveOffline), errors.Is(err, services.ErrNotAFolder):
				sendError(w, http.StatusBadRequest, "INVALID_LIBRARY_ROOT", err.Error(), "")
				return
			case err != nil:
				sendError(w, http.StatusInternalServerError, "CONFIG_SAVE_FAILED", err.Error(), "")
				return
			}
			cfg, err := services.LoadConfig()
			if err != nil {
				sendError(w, http.StatusInternalServerError, "CONFIG_LOAD_FAILED", err.Error(), "")
				return
			}
			sendJSON(w, http.StatusOK, cfg)
		})
	})
}
