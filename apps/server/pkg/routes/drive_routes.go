package routes

import (
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func registerDriveRoutes(r chi.Router) {
	r.Route("/drives", func(r chi.Router) {
		// GET /api/drives/status - returns listening status, drive roots, connected drives, and detected vaults
		r.Get("/status", func(w http.ResponseWriter, r *http.Request) {
			svc := services.GetDriveService()
			drives, connected, vaults, err := svc.ScanDrives()
			if err != nil {
				sendError(w, http.StatusInternalServerError, "DRIVE_SCAN_FAILED", err.Error(), "")
				return
			}
			if vaults == nil {
				vaults = []models.DetectedVault{}
			}
			if connected == nil {
				connected = []models.ConnectedDriveInfo{}
			}
			if drives == nil {
				drives = []string{}
			}

			sendJSON(w, http.StatusOK, models.DriveStatusResponse{
				IsListening:     svc.IsListening(),
				Drives:          drives,
				ConnectedDrives: connected,
				DetectedVaults:  vaults,
				LocalRoot:       services.DefaultLocalProjectsRoot(),
			})
		})

		// POST /api/drives/scan - triggers an immediate re-scan and returns detected vaults
		r.Post("/scan", func(w http.ResponseWriter, r *http.Request) {
			svc := services.GetDriveService()
			svc.InvalidateScans()
			_, _, vaults, err := svc.ScanDrives()
			if err != nil {
				sendError(w, http.StatusInternalServerError, "DRIVE_SCAN_FAILED", err.Error(), "")
				return
			}
			if vaults == nil {
				vaults = []models.DetectedVault{}
			}

			sendJSON(w, http.StatusOK, models.DriveScanResponse{
				Success:        true,
				DetectedVaults: vaults,
			})
		})

		// GET /api/drives/events - SSE endpoint streaming live drive connect/disconnect events
		r.Get("/events", func(w http.ResponseWriter, r *http.Request) {
			flusher, ok := w.(http.Flusher)
			if !ok {
				http.Error(w, "Streaming unsupported", http.StatusInternalServerError)
				return
			}

			w.Header().Set("Content-Type", "text/event-stream")
			w.Header().Set("Cache-Control", "no-cache")
			w.Header().Set("Connection", "keep-alive")
			w.Header().Set("X-Accel-Buffering", "no")

			svc := services.GetDriveService()
			eventChan, unsubscribe := svc.SubscribeDriveEvents()
			defer unsubscribe()

			// Send initial heartbeat / hello event
			initialPayload, _ := json.Marshal(map[string]interface{}{
				"type":        "connected",
				"isListening": svc.IsListening(),
			})
			_, _ = fmt.Fprintf(w, "data: %s\n\n", initialPayload)
			flusher.Flush()

			ctx := r.Context()
			for {
				select {
				case <-ctx.Done():
					return
				case event, ok := <-eventChan:
					if !ok {
						return
					}
					payload, err := json.Marshal(event)
					if err == nil {
						_, _ = fmt.Fprintf(w, "data: %s\n\n", payload)
						flusher.Flush()
					}
				}
			}
		})
	})
}
