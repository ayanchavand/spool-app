package routes

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func registerPinterestRoutes(r chi.Router) {
	r.Route("/import", func(r chi.Router) {
		// POST /api/import/pinterest/preview
		r.Post("/pinterest/preview", func(w http.ResponseWriter, r *http.Request) {
			var req models.PinterestPreviewRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.URL) == "" {
				sendError(w, http.StatusBadRequest, "INVALID_URL", "Pinterest URL must not be empty.", "")
				return
			}

			target, err := services.ResolvePinterestURL(req.URL)
			if err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_PINTEREST_URL", err.Error(), req.URL)
				return
			}

			preview, err := services.FetchPinterestBoardInfo(target)
			if err != nil {
				sendError(w, http.StatusBadRequest, "PINTEREST_FETCH_FAILED", err.Error(), req.URL)
				return
			}

			sendJSON(w, http.StatusOK, preview)
		})

		// POST /api/import/pinterest/start
		r.Post("/pinterest/start", func(w http.ResponseWriter, r *http.Request) {
			var req models.PinterestImportRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.URL) == "" {
				sendError(w, http.StatusBadRequest, "INVALID_REQUEST", "URL and rootPath are required.", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			jobID, err := services.GetImportManager().StartPinterestImport(canonicalRoot, req)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "IMPORT_START_FAILED", err.Error(), "")
				return
			}

			sendJSON(w, http.StatusOK, models.PinterestImportResponse{
				JobID:   jobID,
				Success: true,
				Message: "Pinterest import job started",
			})
		})

		// GET /api/import/pinterest/progress
		r.Get("/pinterest/progress", func(w http.ResponseWriter, r *http.Request) {
			jobID := r.URL.Query().Get("jobId")
			if jobID == "" {
				sendError(w, http.StatusBadRequest, "INVALID_JOB_ID", "jobId is required.", "")
				return
			}

			job, exists := services.GetImportManager().GetJob(jobID)
			if !exists {
				sendError(w, http.StatusNotFound, "JOB_NOT_FOUND", "Import job not found or expired.", jobID)
				return
			}

			// SSE stream if requested
			if strings.Contains(r.Header.Get("Accept"), "text/event-stream") {
				w.Header().Set("Content-Type", "text/event-stream")
				w.Header().Set("Cache-Control", "no-cache")
				w.Header().Set("Connection", "keep-alive")

				flusher, ok := w.(http.Flusher)
				if !ok {
					http.Error(w, "Streaming unsupported", http.StatusInternalServerError)
					return
				}

				ch := job.Subscribe()
				defer job.Unsubscribe(ch)

				notify := r.Context().Done()

				for {
					select {
					case <-notify:
						return
					case progress, ok := <-ch:
						if !ok {
							return
						}
						data, err := json.Marshal(progress)
						if err == nil {
							_, _ = fmt.Fprintf(w, "data: %s\n\n", data)
							flusher.Flush()
						}
						if progress.Status == "completed" || progress.Status == "failed" || progress.Status == "cancelled" {
							return
						}
					}
				}
			}

			// JSON polling fallback
			snapshot := job.GetProgress()
			sendJSON(w, http.StatusOK, snapshot)
		})

		// POST /api/import/pinterest/cancel
		r.Post("/pinterest/cancel", func(w http.ResponseWriter, r *http.Request) {
			var req models.CancelPinterestImportRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.JobID == "" {
				sendError(w, http.StatusBadRequest, "INVALID_JOB_ID", "jobId is required.", "")
				return
			}

			success := services.GetImportManager().CancelJob(req.JobID)
			sendJSON(w, http.StatusOK, map[string]bool{"success": success})
		})
	})
}
