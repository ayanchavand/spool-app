package routes

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"math"
	"net/http"
	"os"
	"path/filepath"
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

		// POST /api/blender/trim-loop-send
		// Trims a loop range from a video file to a temp file (with optional drawing overlay)
		// and sends the temp file path through the Blender bridge. The temp file lives
		// in the OS temp directory and is cleaned up after 60 seconds.
		r.Post("/trim-loop-send", func(w http.ResponseWriter, r *http.Request) {
			var req struct {
				RootPath           string            `json:"rootPath"`
				MediaPath          string            `json:"mediaPath"`
				StartTime          float64           `json:"startTime"`
				EndTime            float64           `json:"endTime"`
				Fps                float64           `json:"fps"`
				IncludeAnnotations bool              `json:"includeAnnotations"`
				HoldKeyframes      bool              `json:"holdKeyframes"`
				Overlays           map[string]string `json:"overlays"` // loop frame index string -> base64 PNG dataUrl
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.MediaPath) == "" {
				sendError(w, http.StatusBadRequest, "INVALID_REQUEST", "rootPath, mediaPath, startTime, and endTime are required.", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			videoPath := filepath.Join(canonicalRoot, req.MediaPath)
			if !isContained(canonicalRoot, videoPath) {
				sendError(w, http.StatusBadRequest, "MEDIA_NOT_FOUND", "mediaPath must stay within the library root.", req.MediaPath)
				return
			}
			if _, err := os.Stat(videoPath); os.IsNotExist(err) {
				sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "Video file not found.", req.MediaPath)
				return
			}

			if req.EndTime <= req.StartTime || req.StartTime < 0 {
				sendError(w, http.StatusBadRequest, "INVALID_REQUEST", "endTime must be greater than startTime and startTime must be non-negative.", "")
				return
			}

			targetFps := req.Fps
			if targetFps <= 0 {
				targetFps = 24.0
			}
			loopDuration := req.EndTime - req.StartTime
			totalFrames := int(math.Round(loopDuration * targetFps))
			if totalFrames < 1 {
				totalFrames = 1
			}

			var tmpFile string
			var isAnnotated bool

			// If annotations are requested and overlays provided, composite them onto video frames
			if req.IncludeAnnotations && len(req.Overlays) > 0 {
				decodedOverlays := make(map[int][]byte)
				var firstWidth, firstHeight int

				for k, v := range req.Overlays {
					idx, err := strconv.Atoi(k)
					if err != nil {
						continue
					}
					b64 := v
					if commaIdx := strings.Index(v, ","); commaIdx != -1 {
						b64 = v[commaIdx+1:]
					}
					data, err := base64.StdEncoding.DecodeString(b64)
					if err != nil {
						continue
					}
					decodedOverlays[idx] = data
					if firstWidth == 0 {
						cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
						if err == nil && cfg.Width > 0 && cfg.Height > 0 {
							firstWidth = cfg.Width
							firstHeight = cfg.Height
						}
					}
				}

				if len(decodedOverlays) > 0 {
					if firstWidth == 0 || firstHeight == 0 {
						firstWidth = 1920
						firstHeight = 1080
					}

					blankImg := image.NewNRGBA(image.Rect(0, 0, firstWidth, firstHeight))
					var blankBuf bytes.Buffer
					_ = png.Encode(&blankBuf, blankImg)
					blankPNG := blankBuf.Bytes()

					overlayDir, err := os.MkdirTemp("", "spool_overlays_*")
					if err != nil {
						sendError(w, http.StatusInternalServerError, "STAGING_FAILED", fmt.Sprintf("Failed to create overlay staging directory: %v", err), req.MediaPath)
						return
					}
					defer os.RemoveAll(overlayDir)

					var activeDrawing []byte
					for i := 0; i < totalFrames; i++ {
						framePath := filepath.Join(overlayDir, fmt.Sprintf("overlay_%04d.png", i))
						if imgData, exists := decodedOverlays[i]; exists {
							activeDrawing = imgData
							_ = os.WriteFile(framePath, imgData, 0644)
						} else if req.HoldKeyframes && len(activeDrawing) > 0 {
							_ = os.WriteFile(framePath, activeDrawing, 0644)
						} else {
							_ = os.WriteFile(framePath, blankPNG, 0644)
						}
					}

					annotatedTmp, err := services.TrimAnnotatedLoopToTemp(videoPath, req.StartTime, req.EndTime, targetFps, overlayDir)
					if err != nil {
						sendError(w, http.StatusInternalServerError, "TRIM_FAILED", fmt.Sprintf("FFmpeg annotated loop trim failed: %v", err), req.MediaPath)
						return
					}
					tmpFile = annotatedTmp
					isAnnotated = true
				}
			}

			// If plain loop requested or fallback needed
			if tmpFile == "" {
				plainTmp, err := services.TrimLoopToTemp(videoPath, req.StartTime, req.EndTime, targetFps)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "TRIM_FAILED", fmt.Sprintf("FFmpeg trim failed: %v", err), req.MediaPath)
					return
				}
				tmpFile = plainTmp
			}

			// Schedule temp file cleanup 60 seconds after sending (Blender gets time to load it)
			go func(path string) {
				time.Sleep(60 * time.Second)
				_ = os.Remove(path)
			}(tmpFile)

			// Send the temp file path through the bridge.
			baseName := filepath.Base(req.MediaPath)
			prefix := "Loop Clip"
			if isAnnotated {
				prefix = "Annotated Loop"
			}
			sendReq := models.BlenderSendRequest{
				RootPath:  "",
				MediaPath: tmpFile, // absolute OS temp path — resolved locally by the addon
				Title:     fmt.Sprintf("%s — %s (%.2fs–%.2fs, %.2fs)", prefix, baseName, req.StartTime, req.EndTime, loopDuration),
				MediaType: "video",
			}

			item := services.GetBlenderHub().SendItem(sendReq)
			blenderStatus := services.GetBlenderHub().GetStatus()

			msg := "Loop clip sent to Blender"
			if !blenderStatus.Connected {
				msg = "Loop clip queued for Blender (open Blender to import)"
			}

			sendJSON(w, http.StatusOK, models.BlenderSendResponse{
				Success:          true,
				Item:             item,
				ConnectedClients: blenderStatus.ClientCount,
				Message:          msg,
			})
		})
	})
}
