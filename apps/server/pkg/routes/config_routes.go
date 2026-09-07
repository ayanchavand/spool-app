package routes

import (
	"encoding/json"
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
			if req.LastLibraryRoot != "" {
				_ = services.SetLastLibraryRoot(req.LastLibraryRoot)
			}
			cfg, _ := services.LoadConfig()
			if req.Theme != "" {
				cfg.Theme = req.Theme
				_ = services.SaveConfig(cfg)
			}
			sendJSON(w, http.StatusOK, cfg)
		})
	})
}
