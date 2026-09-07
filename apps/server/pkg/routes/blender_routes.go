package routes

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func registerBlenderRoutes(r chi.Router) {
	r.Route("/blender", func(r chi.Router) {
		// POST /api/blender/send
		r.Post("/send", func(w http.ResponseWriter, r *http.Request) {
			var req models.BlenderSendRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.MediaPath) == "" {
				sendError(w, http.StatusBadRequest, "INVALID_MEDIA_TYPE", "mediaPath is required.", "")
				return
			}

			item := services.GetBlenderHub().SendItem(req)
			status := services.GetBlenderHub().GetStatus()

			msg := "Reference sent to Blender"
			if !status.Connected {
				msg = "Reference queued for Blender (addon will receive when active)"
			}

			sendJSON(w, http.StatusOK, models.BlenderSendResponse{
				Success:          true,
				Item:             item,
				ConnectedClients: status.ClientCount,
				Message:          msg,
			})
		})

		// GET /api/blender/poll
		r.Get("/poll", func(w http.ResponseWriter, r *http.Request) {
			services.GetBlenderHub().RecordHeartbeat()

			sinceStr := r.URL.Query().Get("since")
			var since int64 = 0
			if sinceStr != "" {
				if val, err := strconv.ParseInt(sinceStr, 10, 64); err == nil {
					since = val
				}
			}

			timeoutSec := 0
			if tStr := r.URL.Query().Get("timeout"); tStr != "" {
				if val, err := strconv.Atoi(tStr); err == nil && val > 0 {
					if val > 30 {
						val = 30
					}
					timeoutSec = val
				}
			}

			items, ts := services.GetBlenderHub().PollItems(since, time.Duration(timeoutSec)*time.Second)
			if items == nil {
				items = []models.BlenderItem{}
			}

			sendJSON(w, http.StatusOK, models.BlenderPollResponse{
				Items:     items,
				Timestamp: ts,
			})
		})

		// GET /api/blender/events (SSE)
		r.Get("/events", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/event-stream")
			w.Header().Set("Cache-Control", "no-cache")
			w.Header().Set("Connection", "keep-alive")

			flusher, ok := w.(http.Flusher)
			if !ok {
				http.Error(w, "Streaming unsupported", http.StatusInternalServerError)
				return
			}

			ch := services.GetBlenderHub().Subscribe()
			defer services.GetBlenderHub().Unsubscribe(ch)

			// Send initial connected event
			_, _ = fmt.Fprintf(w, "event: connected\ndata: {\"status\":\"connected\"}\n\n")
			flusher.Flush()

			notify := r.Context().Done()
			ticker := time.NewTicker(10 * time.Second)
			defer ticker.Stop()

			for {
				select {
				case <-notify:
					return
				case <-ticker.C:
					// Keepalive ping
					_, _ = fmt.Fprintf(w, ": ping\n\n")
					flusher.Flush()
				case item, ok := <-ch:
					if !ok {
						return
					}
					data, err := json.Marshal(item)
					if err == nil {
						_, _ = fmt.Fprintf(w, "event: send\ndata: %s\n\n", data)
						flusher.Flush()
					}
				}
			}
		})

		// POST /api/blender/heartbeat
		r.Post("/heartbeat", func(w http.ResponseWriter, r *http.Request) {
			services.GetBlenderHub().RecordHeartbeat()
			sendJSON(w, http.StatusOK, models.BlenderHeartbeatResponse{
				Success:   true,
				Timestamp: time.Now().Unix(),
			})
		})

		// GET /api/blender/status
		r.Get("/status", func(w http.ResponseWriter, r *http.Request) {
			status := services.GetBlenderHub().GetStatus()
			sendJSON(w, http.StatusOK, status)
		})

		// POST /api/blender/clear
		r.Post("/clear", func(w http.ResponseWriter, r *http.Request) {
			services.GetBlenderHub().Clear()
			sendJSON(w, http.StatusOK, map[string]bool{"success": true})
		})
	})
}
