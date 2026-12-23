package routes

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func registerVideoRoutes(r chi.Router) {
	// ─── /api/library ────────────────────────────────────────────────────────
	r.Route("/library", func(r chi.Router) {
		// POST /api/library/validate
		r.Post("/validate", func(w http.ResponseWriter, r *http.Request) {
			var req models.ValidateLibraryRootRequest
			_ = json.NewDecoder(r.Body).Decode(&req)

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}
			sendJSON(w, http.StatusOK, models.ValidateLibraryRootResponse{RootPath: canonicalRoot})
		})

		// POST /api/library/init
		r.Post("/init", func(w http.ResponseWriter, r *http.Request) {
			var req models.InitLibraryRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.TargetPath) == "" {
				sendError(w, http.StatusBadRequest, "INVALID_LIBRARY_ROOT", "targetPath must not be empty.", "")
				return
			}

			targetAbs, err := filepath.Abs(req.TargetPath)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.TargetPath)
				return
			}

			// A folder that is already a project, or an empty one, becomes the
			// project itself. A folder holding other files gets the project in a
			// "refvault" subfolder so user files are never mixed into it.
			containerPath := targetAbs
			if !services.IsProjectDir(targetAbs) {
				entries, _ := os.ReadDir(targetAbs)
				for _, entry := range entries {
					name := entry.Name()
					if name != ".DS_Store" && name != "Thumbs.db" {
						containerPath = filepath.Join(targetAbs, "refvault")
						break
					}
				}
			}

			videoPath, mediaPath, err := services.InitProject(containerPath)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.TargetPath)
				return
			}

			sendJSON(w, http.StatusOK, models.InitLibraryResponse{
				Success:   true,
				VideoPath: filepath.ToSlash(videoPath),
				MediaPath: filepath.ToSlash(mediaPath),
			})
		})

		// POST /api/library/scan
		r.Post("/scan", func(w http.ResponseWriter, r *http.Request) {
			var req models.ScanLibraryRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_LIBRARY_ROOT", "Invalid request body", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			if req.Force {
				if syncErr := services.SyncVaultCache(canonicalRoot); syncErr != nil {
					sendError(w, http.StatusInternalServerError, "LIBRARY_SCAN_FAILED", syncErr.Error(), canonicalRoot)
					return
				}
			} else if !services.IsVaultCacheFresh(canonicalRoot, 30*time.Second) {
				services.TriggerBackgroundVaultSync(canonicalRoot)
			}

			videos, err := services.GetCachedVideos(canonicalRoot)
			if err != nil || (len(videos) == 0 && !req.Force) {
				if syncErr := services.SyncVaultCache(canonicalRoot); syncErr == nil {
					videos, err = services.GetCachedVideos(canonicalRoot)
				}
			}
			if err != nil {
				sendError(w, http.StatusInternalServerError, "LIBRARY_SCAN_FAILED", err.Error(), canonicalRoot)
				return
			}

			totalCount := len(videos)
			if req.PageSize > 0 {
				page := req.Page
				if page < 1 {
					page = 1
				}
				startIndex := (page - 1) * req.PageSize
				endIndex := startIndex + req.PageSize

				if startIndex > totalCount {
					startIndex = totalCount
				}
				if endIndex > totalCount {
					endIndex = totalCount
				}

				paginatedVideos := videos[startIndex:endIndex]
				sendJSON(w, http.StatusOK, models.ScanLibraryResponse{
					RootPath:   canonicalRoot,
					Videos:     paginatedVideos,
					TotalCount: totalCount,
					Page:       page,
					PageSize:   req.PageSize,
				})
				return
			}

			sendJSON(w, http.StatusOK, models.ScanLibraryResponse{
				RootPath:   canonicalRoot,
				Videos:     videos,
				TotalCount: totalCount,
			})
		})

		// GET & POST & PUT /api/library/config
		r.Get("/config", func(w http.ResponseWriter, r *http.Request) {
			rootPath := r.URL.Query().Get("rootPath")
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
				return
			}
			cfg, err := services.GetLibraryConfig(canonicalRoot)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "CONFIG_READ_FAILED", err.Error(), canonicalRoot)
				return
			}
			sendJSON(w, http.StatusOK, models.GetLibraryConfigResponse{Config: cfg})
		})

		r.Post("/config", func(w http.ResponseWriter, r *http.Request) {
			var req models.GetLibraryConfigRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "CONFIG_READ_FAILED", "Invalid request body", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}
			cfg, err := services.GetLibraryConfig(canonicalRoot)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "CONFIG_READ_FAILED", err.Error(), canonicalRoot)
				return
			}
			sendJSON(w, http.StatusOK, models.GetLibraryConfigResponse{Config: cfg})
		})

		r.Put("/config", func(w http.ResponseWriter, r *http.Request) {
			var req models.PutLibraryConfigRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "CONFIG_WRITE_FAILED", "Invalid request body", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}
			if err := services.SaveLibraryConfig(canonicalRoot, req.Config); err != nil {
				sendError(w, http.StatusInternalServerError, "CONFIG_WRITE_FAILED", err.Error(), canonicalRoot)
				return
			}
			sendJSON(w, http.StatusOK, models.PutLibraryConfigResponse{Success: true, Config: req.Config})
		})
	})

	// ─── /api/videos ─────────────────────────────────────────────────────────
	r.Route("/videos", func(r chi.Router) {
		// POST /api/videos/detail
		r.Post("/detail", func(w http.ResponseWriter, r *http.Request) {
			var req models.GetVideoDetailRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "Invalid request body", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			if req.VideoRelativePath == "" || !isContained(canonicalRoot, filepath.Join(canonicalRoot, req.VideoRelativePath)) {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "videoRelativePath must stay within the library root.", req.VideoRelativePath)
				return
			}

			targetVid, err := services.GetSingleCachedVideo(canonicalRoot, req.VideoRelativePath)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "LIBRARY_SCAN_FAILED", err.Error(), req.VideoRelativePath)
				return
			}
			if targetVid == nil {
				_ = services.SyncVaultCache(canonicalRoot)
				targetVid, _ = services.GetSingleCachedVideo(canonicalRoot, req.VideoRelativePath)
			}

			if targetVid != nil {
				v := *targetVid
				detail := models.VideoDetail{
					RelativePath:      v.RelativePath,
					MainVideoPath:     v.MainVideoPath,
					HasMainVideo:      v.HasMainVideo,
					Metadata:          v.Metadata,
					ThumbnailPath:     v.ThumbnailPath,
					ClipsMetadataPath: v.ClipsMetadataPath,
					Clips:             v.Clips,
				}

				if database, err := db.GetVaultDb(canonicalRoot); err == nil {
					var wInt, hInt sql.NullInt64
					var fr sql.NullString
					_ = database.QueryRow("SELECT width, height, framerate FROM videos WHERE relative_path = ?", req.VideoRelativePath).Scan(&wInt, &hInt, &fr)
					if wInt.Valid {
						val := int(wInt.Int64)
						detail.Width = &val
					}
					if hInt.Valid {
						val := int(hInt.Int64)
						detail.Height = &val
					}
					if fr.Valid {
						detail.Framerate = &fr.String
					}
				}

				sendJSON(w, http.StatusOK, models.GetVideoDetailResponse{
					RootPath: canonicalRoot,
					Video:    detail,
				})
				return
			}

			sendError(w, http.StatusNotFound, "VIDEO_NOT_FOUND", "The requested video directory was not found.", req.VideoRelativePath)
		})

		// PUT /api/videos/metadata
		r.Put("/metadata", func(w http.ResponseWriter, r *http.Request) {
			var req models.PutVideoMetadataRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "Invalid request body", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			videoDir := filepath.Join(canonicalRoot, req.VideoRelativePath)
			if !isContained(canonicalRoot, videoDir) {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "videoRelativePath must stay within the library root.", req.VideoRelativePath)
				return
			}

			// Only an existing video folder gets metadata. A stale or mistyped
			// path used to create new folders anywhere in the library.
			if !isVideoFolder(canonicalRoot, videoDir) {
				sendError(w, http.StatusNotFound, "VIDEO_NOT_FOUND", "The requested video folder was not found.", req.VideoRelativePath)
				return
			}

			metaPath := filepath.Join(videoDir, "metadata.json")
			if err := services.WriteJSONFile(metaPath, req.Metadata); err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), metaPath)
				return
			}

			syncVideoCache(canonicalRoot, req.VideoRelativePath)

			relMeta, _ := filepath.Rel(canonicalRoot, metaPath)
			sendJSON(w, http.StatusOK, models.PutVideoMetadataResponse{
				MetadataPath: filepath.ToSlash(relMeta),
				Metadata:     req.Metadata,
			})
		})

		// POST /api/videos/split-plan
		r.Post("/split-plan", func(w http.ResponseWriter, r *http.Request) {
			var req models.SaveSplitPlanRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "Invalid request body", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			videoDir := filepath.Join(canonicalRoot, req.VideoRelativePath)
			if !isContained(canonicalRoot, videoDir) {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "videoRelativePath must stay within the library root.", req.VideoRelativePath)
				return
			}

			mainVideoPath := filepath.Join(videoDir, "main.mp4")
			if _, err := os.Stat(mainVideoPath); os.IsNotExist(err) {
				sendError(w, http.StatusNotFound, "VIDEO_NOT_FOUND", "The requested video directory was not found.", req.VideoRelativePath)
				return
			}

			splitPlanPath := filepath.Join(videoDir, "split_plan.json")

			// Create clips directory & chop video clips
			clipsDir := filepath.Join(videoDir, "clips")
			_ = os.MkdirAll(clipsDir, 0755)

			// Find next clip index
			entries, _ := os.ReadDir(clipsDir)
			re := regexp.MustCompile(`(?i)^scene_(\d+)\.mp4$`)
			maxIndex := 0
			for _, entry := range entries {
				if m := re.FindStringSubmatch(entry.Name()); m != nil {
					var idx int
					fmt.Sscanf(m[1], "%d", &idx)
					if idx > maxIndex {
						maxIndex = idx
					}
				}
			}
			startNum := maxIndex + 1

			// Read existing clips.json
			clipsMetadataPath := filepath.Join(videoDir, "clips.json")
			var clipsMetadata map[string]interface{}
			_ = services.ReadJSONFile(clipsMetadataPath, &clipsMetadata)
			if clipsMetadata == nil {
				clipsMetadata = make(map[string]interface{})
			}

			// Previous batches stay in the split plan: each batch appends its
			// segments, tagged with the clip they produced, so deleting a clip
			// later removes the right segment.
			var existingPlan map[string]interface{}
			_ = services.ReadJSONFile(splitPlanPath, &existingPlan)
			planSegments := []interface{}{}
			if existingPlan != nil {
				if segs, ok := existingPlan["segments"].([]interface{}); ok {
					planSegments = segs
				}
			}

			// Record everything that was cut, even if a later segment fails, so no
			// clip file on disk is left without metadata.
			persist := func() error {
				splitPlanPayload := map[string]interface{}{
					"videoRelativePath": req.VideoRelativePath,
					"mainVideoPath":     filepath.ToSlash(filepath.Join(req.VideoRelativePath, "main.mp4")),
					"segments":          planSegments,
				}
				if err := services.WriteJSONFile(clipsMetadataPath, clipsMetadata); err != nil {
					return err
				}
				if err := services.WriteJSONFile(splitPlanPath, splitPlanPayload); err != nil {
					return err
				}
				_ = services.SyncSingleVideoCache(canonicalRoot, req.VideoRelativePath)
				services.TriggerBackgroundVaultSync(canonicalRoot)
				return nil
			}

			for i, seg := range req.Segments {
				clipIndex := startNum + i
				clipName := fmt.Sprintf("scene_%02d", clipIndex)
				outputFile := filepath.Join(clipsDir, clipName+".mp4")

				mainStat, errStat := os.Stat(mainVideoPath)
				if errStat == nil && mainStat.Size() > 0 {
					if err := services.ChopVideoSegment(mainVideoPath, seg.Start, seg.End, outputFile); err != nil {
						_ = os.Remove(outputFile) // never leave a half-written clip behind
						_ = persist()
						sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", fmt.Sprintf("ffmpeg chopping failed for segment %d (earlier segments were saved): %v", i+1, err), req.VideoRelativePath)
						return
					}
				}

				segMeta := map[string]interface{}{
					"tags":     seg.Tags,
					"start":    seg.Start,
					"end":      seg.End,
					"duration": seg.End - seg.Start,
				}
				if seg.Notes != nil {
					segMeta["notes"] = *seg.Notes
				}
				if seg.Rating != nil {
					segMeta["rating"] = *seg.Rating
				}
				clipsMetadata[clipName] = segMeta

				planSeg := map[string]interface{}{
					"start": seg.Start,
					"end":   seg.End,
					"tags":  seg.Tags,
					"clip":  clipName,
				}
				if seg.Notes != nil {
					planSeg["notes"] = *seg.Notes
				}
				if seg.Rating != nil {
					planSeg["rating"] = *seg.Rating
				}
				planSegments = append(planSegments, planSeg)
			}

			if err := persist(); err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", "Clips were cut but their metadata could not be saved.", req.VideoRelativePath)
				return
			}

			relPlan, _ := filepath.Rel(canonicalRoot, splitPlanPath)
			sendJSON(w, http.StatusOK, models.SaveSplitPlanResponse{
				SplitPlanPath: filepath.ToSlash(relPlan),
				Success:       true,
			})
		})

		// POST /api/videos/create-placeholder
		r.Post("/create-placeholder", func(w http.ResponseWriter, r *http.Request) {
			var req models.CreateVideoPlaceholderRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_METADATA_JSON", "Invalid request body", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			if strings.TrimSpace(req.Title) == "" {
				sendError(w, http.StatusBadRequest, "INVALID_METADATA_JSON", "Title is required and cannot be empty.", "")
				return
			}

			tags := req.Tags
			if tags == nil {
				tags = []string{}
			}

			metadata := map[string]interface{}{
				"tags": tags,
			}
			if req.Artist != nil && strings.TrimSpace(*req.Artist) != "" {
				metadata["artist"] = *req.Artist
			}
			if req.Notes != nil && strings.TrimSpace(*req.Notes) != "" {
				metadata["notes"] = *req.Notes
			}
			if req.Rating != nil && *req.Rating > 0 {
				metadata["rating"] = *req.Rating
			}

			relVideoPath, _, err := services.CreateVideoFolder(canonicalRoot, req.Title, metadata)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), "")
				return
			}
			sendJSON(w, http.StatusOK, models.CreateVideoPlaceholderResponse{
				Success:           true,
				VideoRelativePath: relVideoPath,
			})
		})

		// POST /api/videos/upload
		r.Post("/upload", func(w http.ResponseWriter, r *http.Request) {
			rootPath := r.URL.Query().Get("rootPath")
			videoRel := r.URL.Query().Get("videoRelativePath")

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
				return
			}

			if videoRel == "" {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "videoRelativePath must stay within the library root.", "")
				return
			}

			targetDir := filepath.Join(canonicalRoot, videoRel)
			if !isContained(canonicalRoot, targetDir) {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "videoRelativePath must stay within the library root.", videoRel)
				return
			}

			info, err := os.Stat(targetDir)
			if err != nil || !info.IsDir() {
				sendError(w, http.StatusNotFound, "VIDEO_NOT_FOUND", "The target video directory does not exist.", videoRel)
				return
			}

			targetFile := filepath.Join(targetDir, "main.mp4")
			if err := saveUploadAtomic(targetFile, r.Body); err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), videoRel)
				return
			}

			sendJSON(w, http.StatusOK, map[string]bool{"success": true})
		})

		// POST /api/videos/delete
		r.Post("/delete", func(w http.ResponseWriter, r *http.Request) {
			var req models.DeleteVideoRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "VIDEO_NOT_FOUND", "Invalid request body", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			videoRel := strings.TrimSpace(req.VideoRelativePath)
			if videoRel == "" || videoRel == "." || videoRel == "/" {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "videoRelativePath must stay within the library root.", req.VideoRelativePath)
				return
			}

			// Clients send forward slashes; treat a backslash the same way on every
			// OS so "a\.." cannot slip past the checks below.
			normRel := filepath.ToSlash(filepath.Clean(filepath.FromSlash(strings.ReplaceAll(videoRel, "\\", "/"))))
			targetDir := filepath.Join(canonicalRoot, filepath.FromSlash(normRel))
			if normRel == "." || normRel == ".." || strings.HasPrefix(normRel, "../") ||
				samePath(targetDir, canonicalRoot) || !isContained(canonicalRoot, targetDir) {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "Path outside library root", req.VideoRelativePath)
				return
			}
			// Only a real video folder may be removed here. Without this, paths
			// like "refvault_videos", "refvault_media" or "boards" wiped whole trees.
			if !isVideoFolder(canonicalRoot, targetDir) {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "videoRelativePath must identify a video folder (one holding main.mp4 or clips/).", req.VideoRelativePath)
				return
			}

			if req.DeleteMainVideoOnly {
				mainVideoPath := filepath.Join(targetDir, "main.mp4")
				if _, err := os.Stat(mainVideoPath); err == nil {
					if err := services.RobustRemove(mainVideoPath); err != nil {
						sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.VideoRelativePath)
						return
					}
				}
				// Full scan on purpose: a folder left with neither main.mp4 nor
				// clips/ stops being a video, which only the full scan detects.
				_ = services.SyncVaultCache(canonicalRoot)
				sendJSON(w, http.StatusOK, models.DeleteVideoResponse{
					Success:              true,
					DeletedMainVideoOnly: true,
				})
				return
			}

			if err := services.RobustRemoveAll(targetDir); err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.VideoRelativePath)
				return
			}

			if database, err := db.GetVaultDb(canonicalRoot); err == nil {
				database.Exec("DELETE FROM clips WHERE video_relative_path = ?", normRel)
				database.Exec("DELETE FROM videos WHERE relative_path = ?", normRel)
				lo, hi := services.MediaPrefixRange(normRel + "/")
				database.Exec("DELETE FROM media_items WHERE relative_path = ? OR (relative_path >= ? AND relative_path < ?)", normRel, lo, hi)
			}
			// The rows of the removed folder are gone above: no full rescan needed.

			sendJSON(w, http.StatusOK, models.DeleteVideoResponse{Success: true})
		})

		// POST /api/videos/capture-frame
		r.Post("/capture-frame", func(w http.ResponseWriter, r *http.Request) {
			var req models.CaptureFrameRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "FRAME_CAPTURE_FAILED", "Invalid request body", "")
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
				sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "The requested video file was not found.", req.MediaPath)
				return
			}

			mediaDir := resolveGeneratedMediaDir(canonicalRoot, req.MediaRootPath)
			generatedDir := filepath.Join(mediaDir, "captures")
			_ = os.MkdirAll(generatedDir, 0755)

			timecode := formatTimecodeForFilename(req.Timestamp)
			uuidStr := randomShortUUID()
			saveName := fmt.Sprintf("frame_%s_%s.png", timecode, uuidStr)
			outputPath := filepath.Join(generatedDir, saveName)

			if err := services.CaptureFrame(videoPath, req.Timestamp, outputPath); err != nil {
				sendError(w, http.StatusInternalServerError, "FRAME_CAPTURE_FAILED", err.Error(), req.MediaPath)
				return
			}

			relSaved, _ := filepath.Rel(canonicalRoot, outputPath)
			sendJSON(w, http.StatusOK, models.CaptureFrameResponse{
				Success:   true,
				SavedPath: filepath.ToSlash(relSaved),
			})
		})

		// POST /api/videos/create-gif
		r.Post("/create-gif", func(w http.ResponseWriter, r *http.Request) {
			var req models.CreateGifRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "GIF_EXPORT_FAILED", "Invalid request body", "")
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
			if info, err := os.Stat(videoPath); err != nil || info.IsDir() {
				sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "The requested video file was not found.", req.MediaPath)
				return
			}

			duration := req.Duration
			if duration <= 0 {
				duration = services.GifDefaultDuration
			}

			gifDir := filepath.Join(resolveGeneratedMediaDir(canonicalRoot, req.MediaRootPath), "gifs")
			if err := os.MkdirAll(gifDir, 0755); err != nil {
				sendError(w, http.StatusInternalServerError, "GIF_EXPORT_FAILED", err.Error(), req.MediaPath)
				return
			}

			// Name after the source video folder (or file) so GIFs are easy to trace back.
			parent := filepath.Dir(videoPath)
			stem := strings.TrimSuffix(filepath.Base(videoPath), filepath.Ext(videoPath))
			var source string
			switch {
			case strings.EqualFold(filepath.Base(videoPath), "main.mp4"):
				source = filepath.Base(parent) // <video>/main.mp4
			case strings.EqualFold(filepath.Base(parent), "clips"):
				source = filepath.Base(filepath.Dir(parent)) + "-" + stem // <video>/clips/<clip>.mp4
			default:
				source = stem
			}
			source = services.SanitizeDirectoryName(source)
			if len(source) > 60 {
				source = strings.Trim(source[:60], "-")
			}
			if source == "" {
				source = "clip"
			}
			saveName := fmt.Sprintf("%s_%s_%s.gif", source, formatTimecodeForFilename(req.Start), randomShortUUID())
			outputPath := filepath.Join(gifDir, saveName)

			if err := services.CreateGif(videoPath, req.Start, duration, req.Width, req.Fps, outputPath); err != nil {
				sendError(w, http.StatusInternalServerError, "GIF_EXPORT_FAILED", err.Error(), req.MediaPath)
				return
			}
			// Index it now so the GIF is in the media library as soon as the UI refetches.
			if err := services.SyncMediaCache(canonicalRoot); err != nil {
				services.TriggerBackgroundMediaSync(canonicalRoot)
			}

			relSaved, _ := filepath.Rel(canonicalRoot, outputPath)
			sendJSON(w, http.StatusOK, models.CreateGifResponse{
				Success:   true,
				SavedPath: filepath.ToSlash(relSaved),
			})
		})

		// POST /api/videos/regenerate-thumbnails
		r.Post("/regenerate-thumbnails", func(w http.ResponseWriter, r *http.Request) {
			var req struct {
				RootPath          string  `json:"rootPath"`
				VideoRelativePath *string `json:"videoRelativePath"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "Invalid request body", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			count := 0
			if req.VideoRelativePath != nil && strings.TrimSpace(*req.VideoRelativePath) != "" {
				relPath := strings.TrimSpace(*req.VideoRelativePath)
				videoDir := filepath.Join(canonicalRoot, relPath)
				if !isContained(canonicalRoot, videoDir) {
					sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "Path must stay within library root", relPath)
					return
				}
				mainVid := filepath.Join(videoDir, "main.mp4")
				thumbImg := filepath.Join(videoDir, "thumbnail.jpg")
				_ = os.Remove(thumbImg)
				if err := services.GenerateThumbnail(mainVid, thumbImg); err == nil {
					count++
				}
			} else {
				videos, err := services.GetCachedVideos(canonicalRoot)
				if err == nil {
					var wg sync.WaitGroup
					var mu sync.Mutex
					sem := make(chan struct{}, 4)

					for _, v := range videos {
						videoDir := filepath.Join(canonicalRoot, v.RelativePath)
						mainVid := filepath.Join(videoDir, "main.mp4")
						thumbImg := filepath.Join(videoDir, "thumbnail.jpg")
						if _, statErr := os.Stat(mainVid); statErr == nil {
							_ = os.Remove(thumbImg)
							wg.Add(1)
							go func(src, dst string) {
								defer wg.Done()
								sem <- struct{}{}
								defer func() { <-sem }()

								if genErr := services.GenerateThumbnail(src, dst); genErr == nil {
									mu.Lock()
									count++
									mu.Unlock()
								}
							}(mainVid, thumbImg)
						}
					}
					wg.Wait()
				}
			}

			_ = services.SyncVaultCache(canonicalRoot)

			sendJSON(w, http.StatusOK, map[string]interface{}{
				"success": true,
				"count":   count,
			})
		})
	})

	// ─── /api/clips ──────────────────────────────────────────────────────────
	r.Route("/clips", func(r chi.Router) {
		// PUT /api/clips/metadata
		r.Put("/metadata", func(w http.ResponseWriter, r *http.Request) {
			var req models.PutClipMetadataRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_CLIP_PATH", "Invalid request body", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			if !strings.HasSuffix(strings.ToLower(req.ClipMediaPath), ".mp4") {
				sendError(w, http.StatusBadRequest, "INVALID_CLIP_PATH", "clipMediaPath must identify an MP4 file inside the video's clips directory.", req.ClipMediaPath)
				return
			}

			videoDir := filepath.Join(canonicalRoot, req.VideoRelativePath)
			if !isContained(canonicalRoot, videoDir) {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "videoRelativePath must stay within the library root.", req.VideoRelativePath)
				return
			}

			clipPath := filepath.Join(canonicalRoot, req.ClipMediaPath)
			if !isContained(canonicalRoot, clipPath) {
				sendError(w, http.StatusBadRequest, "INVALID_CLIP_PATH", "clipMediaPath must stay within the library root.", req.ClipMediaPath)
				return
			}

			info, err := os.Stat(clipPath)
			if err != nil || info.IsDir() {
				sendError(w, http.StatusNotFound, "CLIP_NOT_FOUND", "The requested clip file was not found.", req.ClipMediaPath)
				return
			}

			// clips.json belongs to the clip's own video: the clip must sit in
			// videoDir/clips, or another folder's clips.json would be written.
			if !isVideoFolder(canonicalRoot, videoDir) ||
				!samePath(filepath.Dir(clipPath), filepath.Join(videoDir, "clips")) {
				sendError(w, http.StatusBadRequest, "INVALID_CLIP_PATH", "clipMediaPath must be a clip inside the video's clips folder.", req.ClipMediaPath)
				return
			}

			clipsMetadataPath := filepath.Join(videoDir, "clips.json")
			var clipsMetadata map[string]interface{}
			_ = services.ReadJSONFile(clipsMetadataPath, &clipsMetadata)
			if clipsMetadata == nil {
				clipsMetadata = make(map[string]interface{})
			}

			clipKey := strings.TrimSuffix(filepath.Base(req.ClipMediaPath), filepath.Ext(req.ClipMediaPath))
			clipsMetadata[clipKey] = req.Metadata

			if err := services.WriteJSONFile(clipsMetadataPath, clipsMetadata); err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", "Clip metadata could not be saved.", req.ClipMediaPath)
				return
			}

			syncVideoCache(canonicalRoot, req.VideoRelativePath)

			relClipsJson, _ := filepath.Rel(canonicalRoot, clipsMetadataPath)
			sendJSON(w, http.StatusOK, models.PutClipMetadataResponse{
				MetadataPath: filepath.ToSlash(relClipsJson),
				Metadata:     req.Metadata,
			})
		})

		// POST /api/clips/delete
		r.Post("/delete", func(w http.ResponseWriter, r *http.Request) {
			var req models.DeleteClipRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "CLIP_NOT_FOUND", "Invalid request body", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			videoDir := filepath.Join(canonicalRoot, req.VideoRelativePath)
			clipPath := filepath.Join(canonicalRoot, req.ClipMediaPath)

			// videoDir is where clips.json and split_plan.json get rewritten.
			if !isContained(canonicalRoot, videoDir) {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "videoRelativePath must stay within the library root.", req.VideoRelativePath)
				return
			}

			if samePath(clipPath, canonicalRoot) || !isContained(canonicalRoot, clipPath) {
				sendError(w, http.StatusBadRequest, "INVALID_CLIP_PATH", "Path outside library root", req.ClipMediaPath)
				return
			}

			// The clip must be a file directly inside this video's clips/ folder.
			// Anything else (main.mp4, metadata, media images, boards, another
			// video's clips) is not a clip of this video and must not be deleted.
			if !isVideoFolder(canonicalRoot, videoDir) ||
				!samePath(filepath.Dir(clipPath), filepath.Join(videoDir, "clips")) {
				sendError(w, http.StatusBadRequest, "INVALID_CLIP_PATH", "clipMediaPath must be a clip inside the video's clips folder.", req.ClipMediaPath)
				return
			}
			if info, err := os.Lstat(clipPath); err != nil || !info.Mode().IsRegular() {
				sendError(w, http.StatusNotFound, "CLIP_NOT_FOUND", "The requested clip file was not found.", req.ClipMediaPath)
				return
			}

			if err := services.ResequenceSceneClips(canonicalRoot, videoDir, req.VideoRelativePath, clipPath); err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.ClipMediaPath)
				return
			}

			sendJSON(w, http.StatusOK, models.DeleteClipResponse{Success: true})
		})
	})
}

// resolveGeneratedMediaDir returns the media folder that generated captures and GIFs are
// saved under: an explicit mediaRootPath inside the library, else refvault_media (or the
// legacy refVault_Media spelling when that is what exists).
func resolveGeneratedMediaDir(canonicalRoot string, mediaRootPath *string) string {
	if mediaRootPath != nil && strings.TrimSpace(*mediaRootPath) != "" {
		if mr, mrErr, _ := resolveAndValidateLibraryRoot(*mediaRootPath); mrErr == nil && isContained(canonicalRoot, mr) {
			return mr
		}
	}
	// Callers create the subfolder they write into (captures/, gifs/).
	return services.GetMediaBaseDir(canonicalRoot)
}
