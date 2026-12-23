package routes

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"image/png"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"sort"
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
		// Sends an analyzed video, or a loop of it, to Blender at the analysis framerate,
		// with its pose markers and optionally its sketches baked in.
		r.Post("/trim-loop-send", handleSendAnalyzed)
	})
}

type sendAnalyzedRequest struct {
	RootPath  string `json:"rootPath"`
	MediaPath string `json:"mediaPath"`
	Title     string `json:"title"`
	// StartTime and EndTime are seconds. Without EndTime the whole video is sent.
	StartTime          float64           `json:"startTime"`
	EndTime            float64           `json:"endTime"`
	Fps                float64           `json:"fps"` // 0 = the video's own framerate
	IncludeAnnotations bool              `json:"includeAnnotations"`
	HoldKeyframes      bool              `json:"holdKeyframes"`
	Overlays           map[string]string `json:"overlays"` // loop frame index string -> base64 PNG dataUrl
	ImportMode         string            `json:"importMode"`

	// Marks are the analyzer's marked frames, keyed by frame number in the full video.
	Marks map[int]models.BlenderFrameMark `json:"marks"`
}

func handleSendAnalyzed(w http.ResponseWriter, r *http.Request) {
	var req sendAnalyzedRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.MediaPath) == "" {
		sendError(w, http.StatusBadRequest, "INVALID_REQUEST", "rootPath and mediaPath are required.", "")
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
	info, err := os.Stat(videoPath)
	if err != nil || info.IsDir() {
		sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "Video file not found.", req.MediaPath)
		return
	}

	wholeVideo := req.EndTime == 0 && req.StartTime == 0
	timing, err := services.ProbeVideoTiming(videoPath)
	if err != nil && (wholeVideo || req.Fps <= 0) { // otherwise the request says it all
		sendError(w, http.StatusInternalServerError, "TRIM_FAILED", fmt.Sprintf("Could not read the video: %v", err), req.MediaPath)
		return
	}
	if wholeVideo {
		req.EndTime = timing.Duration
	}
	if req.EndTime <= req.StartTime || req.StartTime < 0 {
		sendError(w, http.StatusBadRequest, "INVALID_REQUEST", "endTime must be greater than startTime and startTime must be non-negative.", "")
		return
	}
	if req.Fps <= 0 {
		req.Fps = timing.Fps
	}
	if req.Fps <= 0 {
		req.Fps = 24
	}
	if req.Fps > 240 {
		sendError(w, http.StatusBadRequest, "INVALID_REQUEST", "fps must be 240 or less.", "")
		return
	}

	// Frame numbers come from the framerate as the analyzer used it; the clip itself and
	// Blender's scene use the exact rate it stands for (23.98 -> 24000/1001).
	startFrame, endFrame := services.LoopFrameRange(req.StartTime, req.EndTime, req.Fps)
	exactFps, _ := services.ExactFrameRate(req.Fps)

	overlays := services.LoopOverlays{Hold: req.HoldKeyframes}
	if req.IncludeAnnotations {
		overlays.Images = decodeOverlays(req.Overlays, endFrame-startFrame)
	}
	isAnnotated := len(overlays.Images) > 0

	// The original already lines up frame for frame: no copy needed.
	sendOriginal := wholeVideo && !isAnnotated && timing.Constant && math.Abs(timing.Fps-exactFps) < 0.0005
	clipPath := videoPath
	if !sendOriginal {
		clipPath, err = renderBlenderClip(canonicalRoot, videoPath, info, req, overlays, wholeVideo)
		if err != nil {
			sendError(w, http.StatusInternalServerError, "TRIM_FAILED", fmt.Sprintf("Could not prepare the video for Blender: %v", err), req.MediaPath)
			return
		}
	}

	title := req.Title
	if title == "" {
		title = blenderClipStem(req.MediaPath)
	}
	if !wholeVideo {
		title = fmt.Sprintf("%s (%.2fs-%.2fs)", title, req.StartTime, req.EndTime)
	}

	item := services.GetBlenderHub().SendItem(models.BlenderSendRequest{
		MediaPath:  clipPath, // absolute: resolved locally by the add-on
		Title:      title,
		MediaType:  "video",
		ImportMode: req.ImportMode,
		Analysis: models.BlenderAnalysis{
			Fps:        exactFps,
			FrameCount: endFrame - startFrame,
			Markers:    services.BlenderMarkers(req.Marks, startFrame, endFrame),
			Analyzed:   true,
		},
	})
	blenderStatus := services.GetBlenderHub().GetStatus()

	msg := "Video sent to Blender"
	if !blenderStatus.Connected {
		msg = "Video queued for Blender (open Blender to import)"
	}
	sendJSON(w, http.StatusOK, models.BlenderSendResponse{
		Success:          true,
		Item:             item,
		ConnectedClients: blenderStatus.ClientCount,
		Message:          msg,
	})
}

// decodeOverlays reads the base64 PNGs drawn on frames of the clip, skipping bad ones.
func decodeOverlays(raw map[string]string, frames int) map[int][]byte {
	images := make(map[int][]byte, len(raw))
	for key, dataURL := range raw {
		idx, err := strconv.Atoi(key)
		if err != nil || idx < 0 || idx >= frames {
			continue
		}
		if _, b64, found := strings.Cut(dataURL, ","); found {
			dataURL = b64
		}
		data, err := base64.StdEncoding.DecodeString(dataURL)
		if err != nil {
			continue
		}
		if _, err := png.DecodeConfig(bytes.NewReader(data)); err != nil {
			continue
		}
		images[idx] = data
	}
	return images
}

// blenderClipStem names a clip after its video; refvault_videos/<name>/main.mp4 is <name>.
func blenderClipStem(mediaPath string) string {
	stem := strings.TrimSuffix(filepath.Base(mediaPath), filepath.Ext(mediaPath))
	if parent := filepath.Base(filepath.Dir(filepath.FromSlash(mediaPath))); strings.EqualFold(stem, "main") && parent != "." && parent != "" {
		stem = parent
	}
	return stem
}

// renderBlenderClip renders the clip into <library>/.vault/blender-loops/ (never scanned as
// media), where Blender can load it whenever it connects and keep using it afterwards.
// Sending the same thing again reuses the file. If the library can't be written to, the
// temp file is used.
func renderBlenderClip(canonicalRoot, videoPath string, info os.FileInfo, req sendAnalyzedRequest, overlays services.LoopOverlays, wholeVideo bool) (string, error) {
	kind := "loop"
	if wholeVideo {
		kind = "video"
	}
	if len(overlays.Images) > 0 {
		kind += "-annotated"
	}
	h := sha256.New()
	fmt.Fprintf(h, "v1|%s|%d|%d|%g|%g|%g|%t", videoPath, info.Size(), info.ModTime().UnixNano(), req.StartTime, req.EndTime, req.Fps, overlays.Hold)
	frames := make([]int, 0, len(overlays.Images))
	for i := range overlays.Images {
		frames = append(frames, i)
	}
	sort.Ints(frames)
	for _, i := range frames {
		fmt.Fprintf(h, "|%d:%x", i, sha256.Sum256(overlays.Images[i]))
	}
	stem := strings.Map(func(r rune) rune {
		if strings.ContainsRune(`<>:"/\|?*`, r) || r < 32 {
			return '_'
		}
		return r
	}, blenderClipStem(req.MediaPath))
	dir := filepath.Join(canonicalRoot, ".vault", "blender-loops")
	dest := filepath.Join(dir, fmt.Sprintf("%s_%s_%gfps_%s.mp4", stem, kind, req.Fps, hex.EncodeToString(h.Sum(nil))[:10]))
	if st, err := os.Stat(dest); err == nil && st.Size() > 0 {
		return dest, nil
	}

	tmpFile, err := services.TrimAnnotatedLoopToTemp(videoPath, req.StartTime, req.EndTime, req.Fps, overlays)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(dir, 0755); err != nil {
		return tmpFile, nil
	}
	if err := os.Rename(tmpFile, dest); err != nil {
		// Temp folder may be on another volume: copy beside the target, then rename, so a
		// half-written clip is never reused.
		part := dest + ".part"
		if err := copyFile(tmpFile, part); err != nil {
			_ = os.Remove(part)
			return tmpFile, nil
		}
		if err := os.Rename(part, dest); err != nil {
			_ = os.Remove(part)
			return tmpFile, nil
		}
		_ = os.Remove(tmpFile)
	}
	return dest, nil
}
