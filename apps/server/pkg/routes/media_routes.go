package routes

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func registerMediaRoutes(r chi.Router) {
	// ─── /api/media ──────────────────────────────────────────────────────────
	r.Route("/media", func(r chi.Router) {
		// POST /api/media/scan
		r.Post("/scan", func(w http.ResponseWriter, r *http.Request) {
			var req models.ScanMediaRequest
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
				if syncErr := services.SyncMediaCache(canonicalRoot); syncErr != nil {
					sendError(w, http.StatusInternalServerError, "MEDIA_SCAN_FAILED", syncErr.Error(), canonicalRoot)
					return
				}
			} else if !services.IsMediaCacheFresh(canonicalRoot, 30*time.Second) {
				services.TriggerBackgroundMediaSync(canonicalRoot)
			}

			items, err := services.GetCachedMediaItems(canonicalRoot)
			if err != nil || (len(items) == 0 && !req.Force) {
				if syncErr := services.SyncMediaCache(canonicalRoot); syncErr == nil {
					items, err = services.GetCachedMediaItems(canonicalRoot)
				}
			}
			if err != nil {
				sendError(w, http.StatusInternalServerError, "MEDIA_SCAN_FAILED", err.Error(), canonicalRoot)
				return
			}
			sendJSON(w, http.StatusOK, models.ScanMediaResponse{
				RootPath: canonicalRoot,
				Items:    items,
			})
		})

		// POST /api/media/upload
		r.Post("/upload", func(w http.ResponseWriter, r *http.Request) {
			rootPath := r.URL.Query().Get("rootPath")
			fileName := r.URL.Query().Get("fileName")

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
				return
			}

			if fileName == "" || strings.Contains(fileName, "/") || strings.Contains(fileName, "\\") || strings.Contains(fileName, "..") {
				sendError(w, http.StatusBadRequest, "INVALID_FILE_NAME", "Filename must not contain path traversal characters.", fileName)
				return
			}

			ext := strings.ToLower(filepath.Ext(fileName))
			if ext != ".gif" && ext != ".mp4" && ext != ".webm" && ext != ".mov" && ext != ".mkv" && ext != ".avi" && ext != ".m4v" && ext != ".flv" &&
				ext != ".jpg" && ext != ".jpeg" && ext != ".png" && ext != ".webp" && ext != ".avif" && ext != ".bmp" && ext != ".svg" && ext != ".tif" && ext != ".tiff" && ext != ".tga" && ext != ".exr" && ext != ".hdr" {
				sendError(w, http.StatusBadRequest, "INVALID_MEDIA_TYPE", "Unsupported media file extension.", fileName)
				return
			}

			// Ensure refvault_media folder inside canonicalRoot
			mBase := filepath.Join(canonicalRoot, "refvault_media")
			if _, err := os.Stat(mBase); os.IsNotExist(err) {
				altMBase := filepath.Join(canonicalRoot, "refVault_Media")
				if info, err := os.Stat(altMBase); err == nil && info.IsDir() {
					mBase = altMBase
				} else {
					_ = os.MkdirAll(mBase, 0755)
				}
			}

			customFolder := strings.Trim(filepath.ToSlash(r.URL.Query().Get("folder")), "/")
			customFolder = strings.TrimPrefix(strings.TrimPrefix(customFolder, "refvault_media/"), "refVault_Media/")
			var targetDir string
			if customFolder != "" && customFolder != "." {
				targetDir = filepath.Join(mBase, customFolder)
			} else {
				targetDir = mBase
			}
			if !isContained(canonicalRoot, targetDir) {
				sendError(w, http.StatusBadRequest, "INVALID_FOLDER", "folder must stay within the library root.", customFolder)
				return
			}
			_ = os.MkdirAll(targetDir, 0755)

			r.Body = http.MaxBytesReader(w, r.Body, 1024*1024*1024)

			// Never overwrite an existing file: pick a free name instead.
			targetFile := getUniqueDestPath(targetDir, fileName, "")
			if err := saveUploadAtomic(targetFile, r.Body); err != nil {
				if strings.Contains(err.Error(), "request body too large") {
					sendError(w, http.StatusRequestEntityTooLarge, "FILE_TOO_LARGE", "Uploaded file exceeds maximum allowed size (1GB).", fileName)
					return
				}
				sendError(w, http.StatusInternalServerError, "MEDIA_WRITE_FAILED", err.Error(), fileName)
				return
			}

			_ = services.SyncMediaCache(canonicalRoot)

			sendJSON(w, http.StatusOK, map[string]bool{"success": true})
		})

		// POST /api/media/import-url
		r.Post("/import-url", func(w http.ResponseWriter, r *http.Request) {
			var req models.ImportMediaFromUrlRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_REQUEST", "Invalid request body.", "")
				return
			}

			if strings.TrimSpace(req.URL) == "" {
				sendError(w, http.StatusBadRequest, "INVALID_URL", "URL must not be empty.", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}
			req.RootPath = canonicalRoot

			res, err := services.ImportMediaFromURL(r.Context(), canonicalRoot, req)
			if err != nil {
				sendError(w, http.StatusBadRequest, "IMPORT_FAILED", err.Error(), req.URL)
				return
			}

			sendJSON(w, http.StatusOK, res)
		})

		// POST /api/media/delete
		r.Post("/delete", func(w http.ResponseWriter, r *http.Request) {
			var req models.DeleteMediaRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "MEDIA_NOT_FOUND", "Invalid request body", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			targetPath := filepath.Join(canonicalRoot, req.MediaRelativePath)
			if !isContained(canonicalRoot, targetPath) {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "Media file path must stay within library root.", req.MediaRelativePath)
				return
			}

			fileName := filepath.Base(targetPath)
			parentDir := filepath.Dir(targetPath)
			parentRel, _ := filepath.Rel(canonicalRoot, parentDir)

			if samePath(targetPath, canonicalRoot) {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "mediaRelativePath must identify a file inside the library.", req.MediaRelativePath)
				return
			}

			// A main.mp4 inside a video folder stands for the whole video, so the
			// folder goes with it. That shortcut must never apply to the library
			// root or to anything in the media tree, where main.mp4 is just a file.
			isVideoFolderMain := strings.ToLower(fileName) == "main.mp4" &&
				!samePath(parentDir, canonicalRoot) &&
				parentRel != "" && parentRel != "." && !strings.HasPrefix(parentRel, "..") &&
				!isMediaTreeRel(parentRel)

			if isVideoFolderMain {
				_ = services.RobustRemoveAll(parentDir)
				if database, err := db.GetVaultDb(canonicalRoot); err == nil {
					database.Exec("DELETE FROM clips WHERE video_relative_path = ?", filepath.ToSlash(parentRel))
					database.Exec("DELETE FROM videos WHERE relative_path = ?", filepath.ToSlash(parentRel))
				}
			} else {
				_ = services.RobustRemove(targetPath)
				_ = services.RemoveSidecar(targetPath)

				if database, err := db.GetVaultDb(canonicalRoot); err == nil {
					database.Exec("DELETE FROM media_items WHERE relative_path = ?", filepath.ToSlash(req.MediaRelativePath))
				}
			}

			sendJSON(w, http.StatusOK, models.DeleteMediaResponse{Success: true})
		})

		// POST /api/media/rebuild-sidecars
		r.Post("/rebuild-sidecars", func(w http.ResponseWriter, r *http.Request) {
			var req models.RebuildSidecarsRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_REQUEST", "Invalid request body", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}
			res, err := services.ResetAndRepopulateSidecars(canonicalRoot)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "REBUILD_SIDECARS_FAILED", err.Error(), "")
				return
			}
			sendJSON(w, http.StatusOK, res)
		})

		// POST /api/media/categorize
		r.Post("/categorize", func(w http.ResponseWriter, r *http.Request) {
			var req models.CategorizeMediaRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_MEDIA_TYPE", "Invalid request body", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			// Ensure refvault_media folder inside canonicalRoot
			mBase := filepath.Join(canonicalRoot, "refvault_media")
			if _, err := os.Stat(mBase); os.IsNotExist(err) {
				altMBase := filepath.Join(canonicalRoot, "refVault_Media")
				if info, err := os.Stat(altMBase); err == nil && info.IsDir() {
					mBase = altMBase
				} else {
					_ = os.MkdirAll(mBase, 0755)
				}
			}

			srcPath := filepath.Join(canonicalRoot, req.MediaRelativePath)
			if !isContained(canonicalRoot, srcPath) {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "Media file path must stay within the library root.", req.MediaRelativePath)
				return
			}

			// Fallback check if file exists
			srcInfo, err := os.Stat(srcPath)
			effectiveMediaRel := req.MediaRelativePath
			if err != nil || srcInfo.IsDir() {
				// Fallback 1: Try inside mBase
				relNoPrefix := strings.TrimPrefix(strings.TrimPrefix(req.MediaRelativePath, "refvault_media/"), "refVault_Media/")
				fallbackPath := filepath.Join(mBase, relNoPrefix)
				if fbInfo, fbErr := os.Stat(fallbackPath); fbErr == nil && !fbInfo.IsDir() {
					srcPath = fallbackPath
					srcInfo = fbInfo
					if relFB, relErr := filepath.Rel(canonicalRoot, fallbackPath); relErr == nil {
						effectiveMediaRel = filepath.ToSlash(relFB)
					}
				} else {
					// Fallback 2: Query SQLite cache for matching relative_path
					foundFallback := false
					if database, err := db.GetVaultDb(canonicalRoot); err == nil {
						var rowRel string
						errRow := database.QueryRow("SELECT relative_path FROM media_items WHERE relative_path = ? OR relative_path LIKE ?", req.MediaRelativePath, "%/"+req.MediaRelativePath).Scan(&rowRel)
						if errRow == nil {
							dbPath := filepath.Join(canonicalRoot, rowRel)
							if fbInfo, fbErr := os.Stat(dbPath); fbErr == nil && !fbInfo.IsDir() {
								srcPath = dbPath
								srcInfo = fbInfo
								effectiveMediaRel = rowRel
								foundFallback = true
							}
						}
					}
					if !foundFallback {
						sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "The requested media file was not found.", req.MediaRelativePath)
						return
					}
				}
			}

			filename := filepath.Base(srcPath)
			ext := strings.ToLower(filepath.Ext(filename))

			destCategory := ""
			if req.Category != nil && strings.TrimSpace(*req.Category) != "" {
				destCategory = strings.TrimSpace(*req.Category)
			}

			destCategoryNormalized := filepath.ToSlash(destCategory)
			destCategoryClean := strings.TrimPrefix(strings.TrimPrefix(destCategoryNormalized, "refvault_media/"), "refVault_Media/")
			destCategoryClean = strings.Trim(destCategoryClean, "/")

			var destDir string
			if destCategoryClean == "" || destCategoryClean == "." {
				destDir = mBase
			} else {
				destDir = filepath.Join(mBase, destCategoryClean)
			}

			if !isContained(canonicalRoot, destDir) {
				sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "Target category path must stay within the library root.", destCategory)
				return
			}

			_ = os.MkdirAll(destDir, 0755)
			destPath := getUniqueDestPath(destDir, filename, srcPath)

			if srcPath != destPath {
				if err := os.Rename(srcPath, destPath); err != nil {
					if err := copyFile(srcPath, destPath); err == nil {
						_ = os.Remove(srcPath)
					} else {
						sendError(w, http.StatusBadRequest, "CATEGORIZE_FAILED", "Failed to move file.", req.MediaRelativePath)
						return
					}
				}
				_ = services.RenameSidecar(srcPath, destPath)
			}

			relNew, _ := filepath.Rel(canonicalRoot, destPath)
			var tags []string
			sidecarMeta, err := services.ReadSidecar(destPath)
			if err == nil && sidecarMeta != nil {
				tags = sidecarMeta.Tags
			} else {
				tags = services.ExtractTagsFromPath(filepath.ToSlash(relNew))
				_ = services.WriteSidecar(destPath, &services.SidecarMetadata{
					Tags: tags,
				})
			}

			// Update SQLite cache
			if database, err := db.GetVaultDb(canonicalRoot); err == nil {
				database.Exec("DELETE FROM media_items WHERE relative_path = ? OR relative_path = ?", filepath.ToSlash(req.MediaRelativePath), filepath.ToSlash(effectiveMediaRel))
				tagsBytes, _ := json.Marshal(tags)
				mType := "image"
				if ext == ".mp4" || ext == ".webm" || ext == ".mov" {
					mType = "video"
				} else if ext == ".gif" {
					mType = "gif"
				}
				database.Exec(`
					INSERT INTO media_items (relative_path, type, size_bytes, tags_json, mtime_ms)
					VALUES (?, ?, ?, ?, ?)
					ON CONFLICT(relative_path) DO UPDATE SET
						type = excluded.type,
						size_bytes = excluded.size_bytes,
						tags_json = excluded.tags_json,
						mtime_ms = excluded.mtime_ms
				`, filepath.ToSlash(relNew), mType, srcInfo.Size(), string(tagsBytes), srcInfo.ModTime().UnixMilli())
			}

			// Update moodboards / Canvas boards
			_, _ = services.UpdateBoardsMediaPaths(canonicalRoot, map[string]string{
				filepath.ToSlash(req.MediaRelativePath): filepath.ToSlash(relNew),
				filepath.ToSlash(effectiveMediaRel):     filepath.ToSlash(relNew),
			})

			sendJSON(w, http.StatusOK, models.CategorizeMediaResponse{
				Success:         true,
				NewRelativePath: filepath.ToSlash(relNew),
				Tags:            tags,
			})
		})

		// POST /api/media/tags
		r.Post("/tags", func(w http.ResponseWriter, r *http.Request) {
			var req models.UpdateMediaTagsRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request payload.", "")
				return
			}

			if strings.TrimSpace(req.MediaRelativePath) == "" {
				sendError(w, http.StatusBadRequest, "MISSING_PATH", "Media relative path is required.", "")
				return
			}

			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			fullMediaPath := filepath.Join(canonicalRoot, filepath.FromSlash(req.MediaRelativePath))
			if !isContained(canonicalRoot, fullMediaPath) {
				sendError(w, http.StatusBadRequest, "INVALID_PATH", "Media path must stay within the library root.", req.MediaRelativePath)
				return
			}

			srcInfo, err := os.Stat(fullMediaPath)
			if err != nil || srcInfo.IsDir() {
				sendError(w, http.StatusNotFound, "FILE_NOT_FOUND", "Media file does not exist.", req.MediaRelativePath)
				return
			}

			meta, _ := services.ReadSidecar(fullMediaPath)
			if meta == nil {
				meta = &services.SidecarMetadata{}
			}
			meta.Tags = req.Tags
			if meta.Tags == nil {
				meta.Tags = []string{}
			}

			if err := services.WriteSidecar(fullMediaPath, meta); err != nil {
				sendError(w, http.StatusInternalServerError, "SIDECAR_WRITE_FAILED", "Failed to write sidecar metadata.", req.MediaRelativePath)
				return
			}

			// Update SQLite cache
			if database, err := db.GetVaultDb(canonicalRoot); err == nil {
				tagsBytes, _ := json.Marshal(meta.Tags)
				database.Exec(`
					UPDATE media_items 
					SET tags_json = ?
					WHERE relative_path = ?
				`, string(tagsBytes), filepath.ToSlash(req.MediaRelativePath))
			}

			sendJSON(w, http.StatusOK, models.UpdateMediaTagsResponse{
				Success:      true,
				RelativePath: filepath.ToSlash(req.MediaRelativePath),
				Tags:         meta.Tags,
			})
		})

		// GET /api/media/folders
		r.Get("/folders", func(w http.ResponseWriter, r *http.Request) {
			rootPath := r.URL.Query().Get("rootPath")
			if strings.TrimSpace(rootPath) == "" {
				sendError(w, http.StatusBadRequest, "INVALID_REQUEST", "rootPath is required", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
				return
			}

			folders, totalFiles, totalBytes, err := services.GetMediaFolderTree(canonicalRoot)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "FOLDER_SCAN_FAILED", err.Error(), canonicalRoot)
				return
			}

			sendJSON(w, http.StatusOK, models.GetMediaFoldersResponse{
				RootPath:       canonicalRoot,
				Folders:        folders,
				TotalFileCount: totalFiles,
				TotalSizeBytes: totalBytes,
			})
		})

		// GET /api/media/folder/meta
		r.Get("/folder/meta", func(w http.ResponseWriter, r *http.Request) {
			rootPath := r.URL.Query().Get("rootPath")
			folderPath := r.URL.Query().Get("folderPath")
			if strings.TrimSpace(rootPath) == "" {
				sendError(w, http.StatusBadRequest, "INVALID_REQUEST", "rootPath is required", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
				return
			}

			meta, err := services.ReadFolderMeta(canonicalRoot, folderPath)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "FOLDER_META_READ_FAILED", err.Error(), folderPath)
				return
			}

			sendJSON(w, http.StatusOK, models.GetFolderMetaResponse{
				RootPath:   canonicalRoot,
				FolderPath: folderPath,
				Metadata:   *meta,
			})
		})

		// POST /api/media/folder/meta
		r.Post("/folder/meta", func(w http.ResponseWriter, r *http.Request) {
			var req models.UpdateFolderMetaRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request body", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			updatedMeta, err := services.WriteFolderMeta(canonicalRoot, req.FolderPath, models.FolderMetadata{
				Description:   req.Description,
				Sources:       req.Sources,
				Attributes:    req.Attributes,
				EnabledGroups: req.EnabledGroups,
			})
			if err != nil {
				sendError(w, http.StatusInternalServerError, "FOLDER_META_WRITE_FAILED", err.Error(), req.FolderPath)
				return
			}

			sendJSON(w, http.StatusOK, models.UpdateFolderMetaResponse{
				Success:    true,
				FolderPath: req.FolderPath,
				Metadata:   *updatedMeta,
			})
		})

		// POST /api/media/folder/create
		r.Post("/folder/create", func(w http.ResponseWriter, r *http.Request) {
			var req models.CreateMediaFolderRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request body", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			folderPath, err := services.CreateMediaFolder(canonicalRoot, req)
			if err != nil {
				sendError(w, http.StatusBadRequest, "FOLDER_CREATE_FAILED", err.Error(), req.FolderName)
				return
			}

			sendJSON(w, http.StatusOK, models.CreateMediaFolderResponse{
				Success:    true,
				FolderPath: folderPath,
			})
		})

		// POST /api/media/folder/rename
		r.Post("/folder/rename", func(w http.ResponseWriter, r *http.Request) {
			var req models.RenameMediaFolderRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request body", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			oldPath, newPath, movedCount, err := services.RenameMediaFolder(canonicalRoot, req)
			if err != nil {
				sendError(w, http.StatusBadRequest, "FOLDER_RENAME_FAILED", err.Error(), req.FolderPath)
				return
			}

			sendJSON(w, http.StatusOK, models.RenameMediaFolderResponse{
				Success:         true,
				OldFolderPath:   oldPath,
				NewFolderPath:   newPath,
				MovedFilesCount: movedCount,
			})
		})

		// POST /api/media/folder/move
		r.Post("/folder/move", func(w http.ResponseWriter, r *http.Request) {
			var req models.MoveMediaFolderRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request body", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			oldPath, newPath, movedCount, err := services.MoveMediaFolder(canonicalRoot, req)
			if err != nil {
				sendError(w, http.StatusBadRequest, "FOLDER_MOVE_FAILED", err.Error(), req.SourceFolderPath)
				return
			}

			sendJSON(w, http.StatusOK, models.MoveMediaFolderResponse{
				Success:         true,
				OldFolderPath:   oldPath,
				NewFolderPath:   newPath,
				MovedFilesCount: movedCount,
			})
		})

		// POST /api/media/folder/delete
		r.Post("/folder/delete", func(w http.ResponseWriter, r *http.Request) {
			var req models.DeleteMediaFolderRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request body", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			deletedCount, movedCount, err := services.DeleteMediaFolder(canonicalRoot, req)
			if err != nil {
				sendError(w, http.StatusBadRequest, "FOLDER_DELETE_FAILED", err.Error(), req.FolderPath)
				return
			}

			sendJSON(w, http.StatusOK, models.DeleteMediaFolderResponse{
				Success:           true,
				DeletedFilesCount: deletedCount,
				MovedFilesCount:   movedCount,
			})
		})

		// POST /api/media/batch-move
		r.Post("/batch-move", func(w http.ResponseWriter, r *http.Request) {
			var req models.BatchMoveMediaRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request body", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			movedCount, results, err := services.BatchMoveMedia(canonicalRoot, req)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "BATCH_MOVE_FAILED", err.Error(), "")
				return
			}

			sendJSON(w, http.StatusOK, models.BatchMoveMediaResponse{
				Success:    true,
				MovedCount: movedCount,
				MovedItems: results,
			})
		})

		// POST /api/media/move-to-project
		r.Post("/move-to-project", func(w http.ResponseWriter, r *http.Request) {
			var req models.MoveMediaToProjectRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request body", "")
				return
			}
			srcRoot, apiErr, status := resolveAndValidateLibraryRoot(req.SourceRootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.SourceRootPath)
				return
			}
			tgtRoot, apiErr2, status2 := resolveAndValidateLibraryRoot(req.TargetProjectPath)
			if apiErr2 != nil {
				sendError(w, status2, apiErr2.Error, apiErr2.Message, req.TargetProjectPath)
				return
			}
			req.SourceRootPath = srcRoot
			req.TargetProjectPath = tgtRoot

			movedCount, movedItems, err := services.MoveMediaToProject(req)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "MOVE_TO_PROJECT_FAILED", err.Error(), "")
				return
			}

			sendJSON(w, http.StatusOK, models.MoveMediaToProjectResponse{
				Success:    true,
				MovedCount: movedCount,
				MovedItems: movedItems,
			})
		})

		// POST /api/media/batch-delete
		r.Post("/batch-delete", func(w http.ResponseWriter, r *http.Request) {
			var req models.BatchDeleteMediaRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request body", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			deletedCount, err := services.BatchDeleteMedia(canonicalRoot, req)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "BATCH_DELETE_FAILED", err.Error(), "")
				return
			}

			sendJSON(w, http.StatusOK, models.BatchDeleteMediaResponse{
				Success:      true,
				DeletedCount: deletedCount,
			})
		})

		// POST /api/media/clean-orphans
		r.Post("/clean-orphans", func(w http.ResponseWriter, r *http.Request) {
			var req models.CleanOrphansRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				sendError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request body", "")
				return
			}
			canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
			if apiErr != nil {
				sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
				return
			}

			pruned, removed, err := services.CleanOrphans(canonicalRoot)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "CLEAN_ORPHANS_FAILED", err.Error(), "")
				return
			}

			sendJSON(w, http.StatusOK, models.CleanOrphansResponse{
				Success:              true,
				PrunedFoldersCount:   pruned,
				RemovedSidecarsCount: removed,
			})
		})
	})
}
