package routes

import (
	"bufio"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func sendJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func sendError(w http.ResponseWriter, status int, code, msg, path string) {
	sendJSON(w, status, models.ApiErrorResponse{
		Error:   code,
		Message: msg,
		Path:    path,
	})
}

func isContained(root, target string) bool {
	evalPath := func(p string) (string, error) {
		realP, err := filepath.EvalSymlinks(p)
		if err == nil {
			return realP, nil
		}
		parent := filepath.Dir(p)
		if realParent, pErr := filepath.EvalSymlinks(parent); pErr == nil {
			return filepath.Join(realParent, filepath.Base(p)), nil
		}
		return filepath.Abs(p)
	}

	realRoot, err1 := evalPath(root)
	realTarget, err2 := evalPath(target)
	if err1 != nil || err2 != nil {
		return false
	}
	rel, err := filepath.Rel(realRoot, realTarget)
	if err != nil {
		return false
	}
	return rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func getUniqueDestPath(destDir, filename, srcPath string) string {
	return services.GetUniqueDestPath(destDir, filename, srcPath)
}

type resolvedRootCacheEntry struct {
	canonical  string
	resolvedAt time.Time
}

var (
	rootCacheMu sync.RWMutex
	rootCache   = make(map[string]resolvedRootCacheEntry)
)

type thumbFlightGroup struct {
	mu sync.Mutex
	m  map[string]chan struct{}
}

var thumbFlights = &thumbFlightGroup{
	m: make(map[string]chan struct{}),
}

func (g *thumbFlightGroup) Do(key string, fn func() error) error {
	g.mu.Lock()
	if ch, ok := g.m[key]; ok {
		g.mu.Unlock()
		<-ch
		return nil
	}
	ch := make(chan struct{})
	g.m[key] = ch
	g.mu.Unlock()

	var err error
	defer func() {
		g.mu.Lock()
		delete(g.m, key)
		close(ch)
		g.mu.Unlock()
	}()

	err = fn()
	return err
}

func getCachedResolvedRoot(path string) (string, bool) {
	rootCacheMu.RLock()
	defer rootCacheMu.RUnlock()
	entry, ok := rootCache[path]
	if ok && time.Since(entry.resolvedAt) < 60*time.Second {
		return entry.canonical, true
	}
	return "", false
}

func setCachedResolvedRoot(path, canonical string) {
	rootCacheMu.Lock()
	defer rootCacheMu.Unlock()
	rootCache[path] = resolvedRootCacheEntry{
		canonical:  canonical,
		resolvedAt: time.Now(),
	}
}

func resolveAndValidateLibraryRoot(rootPath string) (string, *models.ApiErrorResponse, int) {
	pathToValidate := strings.TrimSpace(rootPath)
	if pathToValidate == "" {
		pathToValidate = os.Getenv("DEFAULT_LIBRARY_PATH")
	}
	if pathToValidate == "" {
		return "", &models.ApiErrorResponse{Error: "INVALID_LIBRARY_ROOT", Message: "rootPath must not be empty."}, http.StatusBadRequest
	}

	if cached, ok := getCachedResolvedRoot(pathToValidate); ok {
		return cached, nil, http.StatusOK
	}

	realPath, err := filepath.EvalSymlinks(pathToValidate)
	if err != nil {
		realPath, err = filepath.Abs(pathToValidate)
		if err != nil {
			return "", &models.ApiErrorResponse{Error: "LIBRARY_ROOT_NOT_FOUND", Message: "rootPath does not exist."}, http.StatusNotFound
		}
	}

	info, err := os.Stat(realPath)
	if err != nil {
		if rootPath != "" && os.Getenv("DEFAULT_LIBRARY_PATH") != "" && os.Getenv("DEFAULT_LIBRARY_PATH") != rootPath {
			fbPath, fbErr := filepath.EvalSymlinks(os.Getenv("DEFAULT_LIBRARY_PATH"))
			if fbErr == nil {
				if fbInfo, fbStatErr := os.Stat(fbPath); fbStatErr == nil && fbInfo.IsDir() {
					res := filepath.ToSlash(fbPath)
					setCachedResolvedRoot(pathToValidate, res)
					return res, nil, http.StatusOK
				}
			}
		}
		if os.IsNotExist(err) {
			return "", &models.ApiErrorResponse{Error: "LIBRARY_ROOT_NOT_FOUND", Message: "rootPath does not exist."}, http.StatusNotFound
		}
		return "", &models.ApiErrorResponse{Error: "LIBRARY_ROOT_NOT_ACCESSIBLE", Message: "rootPath could not be accessed."}, http.StatusBadRequest
	}

	if !info.IsDir() {
		return "", &models.ApiErrorResponse{Error: "INVALID_LIBRARY_ROOT", Message: "rootPath must identify a directory."}, http.StatusBadRequest
	}

	cleanReal := filepath.Clean(realPath)
	if cleanReal == filepath.Clean(getProjectsBaseDir()) {
		_, projects, err := scanProjects()
		if err == nil && len(projects) > 0 {
			cleanReal = filepath.Clean(projects[0].Path)
		}
	}

	result := filepath.ToSlash(cleanReal)
	setCachedResolvedRoot(pathToValidate, result)
	return result, nil, http.StatusOK
}

func getContentType(filePath string) string {
	ext := strings.ToLower(filepath.Ext(filePath))
	switch ext {
	case ".mp4":
		return "video/mp4"
	case ".webm":
		return "video/webm"
	case ".mov":
		return "video/quicktime"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".png":
		return "image/png"
	case ".webp":
		return "image/webp"
	case ".avif":
		return "image/avif"
	case ".gif":
		return "image/gif"
	default:
		return "application/octet-stream"
	}
}

func sanitizeDirectoryName(title string) string {
	reg := regexp.MustCompile(`[^a-zA-Z0-9-_]`)
	s := reg.ReplaceAllString(strings.TrimSpace(strings.ToLower(title)), "-")
	regMulti := regexp.MustCompile(`-+`)
	s = regMulti.ReplaceAllString(s, "-")
	return strings.Trim(s, "-")
}

func formatTimecodeForFilename(secs float64) string {
	if secs < 0 {
		secs = 0
	}
	hours := int(secs / 3600)
	minutes := int((secs - float64(hours*3600)) / 60)
	seconds := int(secs) % 60
	frames := int((secs - float64(int(secs))) * 24)
	return fmt.Sprintf("%02d-%02d-%02d-%02d", hours, minutes, seconds, frames)
}

func randomShortUUID() string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func getProjectsBaseDir() string {
	if val := os.Getenv("LIBRARY_PATH"); val != "" {
		return val
	}
	// Try /library
	if err := os.MkdirAll("/library", 0755); err == nil {
		return "/library"
	}
	// Fallback to ./library if /library isn't writable
	cwd, err := os.Getwd()
	if err == nil {
		fallback := filepath.Join(cwd, "library")
		_ = os.MkdirAll(fallback, 0755)
		return fallback
	}
	return "/library"
}

func scanProjects() (string, []models.ProjectInfo, error) {
	baseDir := getProjectsBaseDir()
	if err := os.MkdirAll(baseDir, 0755); err != nil {
		return baseDir, nil, err
	}

	entries, err := os.ReadDir(baseDir)
	if err != nil {
		return baseDir, nil, err
	}

	var projects []models.ProjectInfo
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		name := entry.Name()
		if strings.HasPrefix(name, ".") || name == "node_modules" {
			continue
		}

		projPath := filepath.Join(baseDir, name)

		vPath := filepath.Join(projPath, "refvault_videos")
		mPath := filepath.Join(projPath, "refvault_media")

		if _, err := os.Stat(vPath); err != nil {
			altV := filepath.Join(projPath, "refVault_Videos")
			if _, err2 := os.Stat(altV); err2 != nil {
				_ = os.MkdirAll(vPath, 0755)
			}
		}
		if _, err := os.Stat(mPath); err != nil {
			altM := filepath.Join(projPath, "refVault_Media")
			if _, err2 := os.Stat(altM); err2 != nil {
				_ = os.MkdirAll(mPath, 0755)
			}
		}

		projects = append(projects, models.ProjectInfo{
			Name: name,
			Path: filepath.ToSlash(projPath),
		})
	}

	return filepath.ToSlash(baseDir), projects, nil
}

func createProjectByName(name string) (models.ProjectInfo, error) {
	cleanName := strings.TrimSpace(name)
	if cleanName == "" {
		cleanName = "Project-" + randomShortUUID()
	}

	baseDir := getProjectsBaseDir()
	dirName := sanitizeDirectoryName(cleanName)
	if dirName == "" {
		dirName = "project-" + randomShortUUID()
	}
	projPath := filepath.Join(baseDir, dirName)

	if err := os.MkdirAll(projPath, 0755); err != nil {
		return models.ProjectInfo{}, err
	}

	vPath := filepath.Join(projPath, "refvault_videos")
	mPath := filepath.Join(projPath, "refvault_media")

	_ = os.MkdirAll(vPath, 0755)
	_ = os.MkdirAll(mPath, 0755)
	_ = os.MkdirAll(filepath.Join(mPath, "images"), 0755)
	_ = os.MkdirAll(filepath.Join(mPath, "images", "generated"), 0755)
	_ = os.MkdirAll(filepath.Join(mPath, "gifs"), 0755)
	_ = os.MkdirAll(filepath.Join(mPath, "videos"), 0755)

	return models.ProjectInfo{
		Name: cleanName,
		Path: filepath.ToSlash(projPath),
	}, nil
}

func RegisterRoutes(r chi.Router, webDistPath string) {
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)

	r.Route("/api", func(r chi.Router) {
		// Compress JSON API responses (scoped to /api to avoid interfering with http.ServeFile media streaming)
		r.Use(middleware.Compress(5, "application/json"))


		// ─── /api/projects ─────────────────────────────────────────────────
		r.Route("/projects", func(r chi.Router) {
			// GET /api/projects
			r.Get("/", func(w http.ResponseWriter, r *http.Request) {
				baseDir, projects, err := scanProjects()
				if err != nil {
					sendError(w, http.StatusInternalServerError, "LIBRARY_SCAN_FAILED", err.Error(), baseDir)
					return
				}
				if projects == nil {
					projects = []models.ProjectInfo{}
				}
				sendJSON(w, http.StatusOK, models.GetProjectsResponse{
					LibraryRoot: baseDir,
					Projects:    projects,
				})
			})

			// POST /api/projects/create
			r.Post("/create", func(w http.ResponseWriter, r *http.Request) {
				var req models.CreateProjectRequest
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.Name) == "" {
					sendError(w, http.StatusBadRequest, "INVALID_LIBRARY_ROOT", "Project name must not be empty.", "")
					return
				}
				proj, err := createProjectByName(req.Name)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), "")
					return
				}
				sendJSON(w, http.StatusOK, models.CreateProjectResponse{
					Success: true,
					Project: proj,
				})
			})

			// POST /api/projects/rename
			r.Post("/rename", func(w http.ResponseWriter, r *http.Request) {
				var req models.RenameProjectRequest
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
					sendError(w, http.StatusBadRequest, "INVALID_LIBRARY_ROOT", "Invalid request body.", "")
					return
				}

				cleanName := strings.TrimSpace(req.NewName)
				if cleanName == "" {
					sendError(w, http.StatusBadRequest, "INVALID_LIBRARY_ROOT", "Project name must not be empty.", "")
					return
				}

				oldPath := strings.TrimSpace(req.ProjectPath)
				if oldPath == "" {
					sendError(w, http.StatusBadRequest, "INVALID_LIBRARY_ROOT", "projectPath must not be empty.", "")
					return
				}

				canonicalOldPath, apiErr, status := resolveAndValidateLibraryRoot(oldPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, oldPath)
					return
				}

				baseDir := getProjectsBaseDir()
				if !isContained(baseDir, canonicalOldPath) || canonicalOldPath == baseDir {
					sendError(w, http.StatusBadRequest, "INVALID_LIBRARY_ROOT", "Only projects inside the projects directory can be renamed.", oldPath)
					return
				}

				dirName := sanitizeDirectoryName(cleanName)
				if dirName == "" {
					dirName = "project-" + randomShortUUID()
				}

				targetPath := filepath.Join(baseDir, dirName)
				if filepath.Clean(canonicalOldPath) != filepath.Clean(targetPath) {
					if _, err := os.Stat(targetPath); err == nil {
						counter := 1
						for {
							candidate := fmt.Sprintf("%s-%d", targetPath, counter)
							if _, err := os.Stat(candidate); os.IsNotExist(err) {
								targetPath = candidate
								break
							}
							counter++
						}
					}

					db.CloseVaultDb(canonicalOldPath)

					if err := os.Rename(canonicalOldPath, targetPath); err != nil {
						sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", fmt.Sprintf("Failed to rename project directory: %v", err), oldPath)
						return
					}
				}

				cleanTargetPath := filepath.ToSlash(filepath.Clean(targetPath))
				sendJSON(w, http.StatusOK, models.RenameProjectResponse{
					Success: true,
					Project: models.ProjectInfo{
						Name: cleanName,
						Path: cleanTargetPath,
					},
				})
			})
		})

		// ─── /api/boards ───────────────────────────────────────────────────
		r.Route("/boards", func(r chi.Router) {
			// GET /api/boards
			r.Get("/", func(w http.ResponseWriter, r *http.Request) {
				rootPath := r.URL.Query().Get("rootPath")
				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
					return
				}
				boards, err := services.ListCanvasBoards(canonicalRoot)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_READ_FAILED", err.Error(), canonicalRoot)
					return
				}
				sendJSON(w, http.StatusOK, models.GetBoardsResponse{
					RootPath: canonicalRoot,
					Boards:   boards,
				})
			})

			// GET /api/boards/{id}
			r.Get("/{id}", func(w http.ResponseWriter, r *http.Request) {
				id := chi.URLParam(r, "id")
				rootPath := r.URL.Query().Get("rootPath")
				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
					return
				}
				board, err := services.LoadCanvasBoard(canonicalRoot, id)
				if err != nil {
					sendError(w, http.StatusNotFound, "FILE_NOT_FOUND", err.Error(), id)
					return
				}
				sendJSON(w, http.StatusOK, models.GetBoardResponse{
					Board: board,
				})
			})

			// POST /api/boards/save
			r.Post("/save", func(w http.ResponseWriter, r *http.Request) {
				var req models.SaveBoardRequest
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
					sendError(w, http.StatusBadRequest, "INVALID_METADATA_JSON", "Invalid request body.", "")
					return
				}
				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
					return
				}
				savedBoard, err := services.SaveCanvasBoard(canonicalRoot, req.Board)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.RootPath)
					return
				}
				sendJSON(w, http.StatusOK, models.SaveBoardResponse{
					Success: true,
					Board:   savedBoard,
				})
			})

			// POST /api/boards/delete
			r.Post("/delete", func(w http.ResponseWriter, r *http.Request) {
				var req models.DeleteBoardRequest
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
					sendError(w, http.StatusBadRequest, "INVALID_METADATA_JSON", "Invalid request body.", "")
					return
				}
				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
					return
				}
				if err := services.DeleteCanvasBoard(canonicalRoot, req.BoardID); err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.BoardID)
					return
				}
				sendJSON(w, http.StatusOK, models.DeleteBoardResponse{
					Success: true,
				})
			})
		})

		// ─── /api/library ──────────────────────────────────────────────────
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

				if err := os.MkdirAll(targetAbs, 0755); err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.TargetPath)
					return
				}

				entries, _ := os.ReadDir(targetAbs)
				isEmpty := true
				for _, entry := range entries {
					name := entry.Name()
					if name != ".DS_Store" && name != "Thumbs.db" {
						isEmpty = false
						break
					}
				}

				containerPath := targetAbs
				if !isEmpty {
					containerPath = filepath.Join(targetAbs, "refvault")
				}

				videoPath := filepath.Join(containerPath, "refvault_videos")
				mediaPath := filepath.Join(containerPath, "refvault_media")

				if err := os.MkdirAll(videoPath, 0755); err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.TargetPath)
					return
				}
				if err := os.MkdirAll(mediaPath, 0755); err != nil {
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
				} else if !services.IsCacheFresh(canonicalRoot, 30*time.Second) {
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

			// POST /api/library/stats
			r.Post("/stats", func(w http.ResponseWriter, r *http.Request) {
				var req models.GetLibraryStatsRequest
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
					sendError(w, http.StatusBadRequest, "INVALID_LIBRARY_ROOT", "Invalid request body", "")
					return
				}
				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
					return
				}

				stats, err := services.GetLibraryStats(canonicalRoot)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "LIBRARY_SCAN_FAILED", err.Error(), canonicalRoot)
					return
				}

				sendJSON(w, http.StatusOK, stats)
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

		// ─── /api/media ────────────────────────────────────────────────────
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
				} else if !services.IsCacheFresh(canonicalRoot, 30*time.Second) {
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

			// GET /api/media (Streaming file handler)
			r.Get("/", func(w http.ResponseWriter, r *http.Request) {
				rootPath := r.URL.Query().Get("rootPath")
				mediaPath := r.URL.Query().Get("mediaPath")

				if rootPath == "" || mediaPath == "" {
					sendError(w, http.StatusBadRequest, "MEDIA_NOT_FOUND", "Missing rootPath or mediaPath", "")
					return
				}

				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
					return
				}

				fullPath := filepath.Join(canonicalRoot, mediaPath)
				if !isContained(canonicalRoot, fullPath) {
					sendError(w, http.StatusBadRequest, "MEDIA_NOT_FOUND", "mediaPath must stay within the library root.", mediaPath)
					return
				}

				ext := strings.ToLower(filepath.Ext(fullPath))
				if ext != ".mp4" && ext != ".webm" && ext != ".mov" && ext != ".mkv" && ext != ".avi" && ext != ".m4v" && ext != ".flv" && ext != ".jpg" && ext != ".jpeg" && ext != ".png" && ext != ".webp" && ext != ".avif" && ext != ".gif" && ext != ".bmp" && ext != ".svg" && ext != ".tif" && ext != ".tiff" && ext != ".tga" && ext != ".exr" && ext != ".hdr" {
					sendError(w, http.StatusBadRequest, "MEDIA_NOT_FOUND", "Only video and image files can be served as media.", mediaPath)
					return
				}

				f, err := os.Open(fullPath)
				if err != nil {
					sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "File not found", mediaPath)
					return
				}
				defer f.Close()

				info, err := f.Stat()
				if err != nil || info.IsDir() {
					sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "File not found", mediaPath)
					return
				}

				cType := getContentType(fullPath)
				etag := fmt.Sprintf(`"%x-%x"`, info.Size(), info.ModTime().UnixNano())

				if strings.HasPrefix(cType, "image/") {
					w.Header().Set("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800")
				} else {
					w.Header().Set("Cache-Control", "public, max-age=604800, must-revalidate")
				}
				w.Header().Set("ETag", etag)
				w.Header().Set("Last-Modified", info.ModTime().UTC().Format(http.TimeFormat))
				w.Header().Set("Accept-Ranges", "bytes")
				w.Header().Set("Content-Type", cType)

				http.ServeContent(w, r, filepath.Base(fullPath), info.ModTime(), f)
			})

			// GET /api/media/thumbnail
			r.Get("/thumbnail", func(w http.ResponseWriter, r *http.Request) {
				rootPath := r.URL.Query().Get("rootPath")
				mediaPath := r.URL.Query().Get("mediaPath")

				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(rootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, rootPath)
					return
				}

				mediaFullPath := filepath.Join(canonicalRoot, mediaPath)
				if !isContained(canonicalRoot, mediaFullPath) {
					sendError(w, http.StatusBadRequest, "MEDIA_NOT_FOUND", "mediaPath must stay within the library root.", mediaPath)
					return
				}

				force := r.URL.Query().Get("force") == "true" || r.URL.Query().Get("refresh") == "true"

				ext := strings.ToLower(filepath.Ext(mediaPath))
				isImageFile := ext == ".jpg" || ext == ".jpeg" || ext == ".png" || ext == ".gif" ||
					ext == ".bmp" || ext == ".webp" || ext == ".avif" || ext == ".tif" || ext == ".tiff" ||
					ext == ".tga" || ext == ".exr" || ext == ".hdr" || ext == ".svg"

				if isImageFile {
					// ── Image thumbnail: cache in .vault/thumbs/ ─────────────────────────────
					// Support responsive thumbnail size (default 300, clamped 60–1200)
					requestedSize := 300
					if sStr := r.URL.Query().Get("size"); sStr != "" {
						if sVal, err := strconv.Atoi(sStr); err == nil && sVal >= 60 && sVal <= 1200 {
							requestedSize = sVal
						}
					}

					safeRelPath := strings.ReplaceAll(strings.TrimPrefix(mediaPath, "/"), "/", "__")
					safeRelPath = strings.TrimSuffix(safeRelPath, filepath.Ext(safeRelPath))
					thumbsDir := filepath.Join(canonicalRoot, ".vault", "thumbs")
					thumbPath := filepath.Join(thumbsDir, fmt.Sprintf("%s_w%d.jpg", safeRelPath, requestedSize))

					if force {
						_ = os.Remove(thumbPath)
					}

					if _, err := os.Stat(thumbPath); os.IsNotExist(err) || force {
						genErr := thumbFlights.Do(thumbPath, func() error {
							if _, statErr := os.Stat(thumbPath); statErr == nil && !force {
								return nil // already generated by a concurrent flight
							}
							return services.GenerateImageThumbnail(mediaFullPath, thumbPath, requestedSize)
						})
						if genErr != nil {
							// Graceful fallback: serve the original image directly
							// (happens for webp, avif, tga, exr, hdr — formats Go can't decode)
							origFile, origErr := os.Open(mediaFullPath)
							if origErr != nil {
								sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "Media file not found", mediaPath)
								return
							}
							defer origFile.Close()

							info, statErr := origFile.Stat()
							if statErr != nil {
								sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "Media file not found", mediaPath)
								return
							}
							cType := getContentType(mediaFullPath)
							etag := fmt.Sprintf(`W/"%d-%d"`, info.Size(), info.ModTime().UnixNano()/1000000)
							w.Header().Set("Content-Type", cType)
							w.Header().Set("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800")
							w.Header().Set("ETag", etag)
							http.ServeContent(w, r, filepath.Base(mediaFullPath), info.ModTime(), origFile)
							return
						}
					}

					thumbFile, err := os.Open(thumbPath)
					if err != nil {
						// Thumb file wasn't created (edge case) — serve original
						origFile, origErr := os.Open(mediaFullPath)
						if origErr != nil {
							sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "Media file not found", mediaPath)
							return
						}
						defer origFile.Close()
						info, _ := origFile.Stat()
						http.ServeContent(w, r, filepath.Base(mediaFullPath), info.ModTime(), origFile)
						return
					}
					defer thumbFile.Close()

					info, err := thumbFile.Stat()
					if err != nil {
						sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "Media file not found", mediaPath)
						return
					}

					etag := fmt.Sprintf(`W/"%d-%d"`, info.Size(), info.ModTime().UnixNano()/1000000)
					w.Header().Set("Content-Type", "image/jpeg")
					w.Header().Set("Cache-Control", "public, max-age=2592000, stale-while-revalidate=5184000, immutable")
					w.Header().Set("ETag", etag)
					http.ServeContent(w, r, filepath.Base(thumbPath), info.ModTime(), thumbFile)
					return
				}

				// ── Video / clip thumbnail: use ffmpeg ────────────────────────────────────
				dir := filepath.Dir(mediaFullPath)
				base := filepath.Base(mediaFullPath)
				var thumbPath string
				if base == "main.mp4" {
					thumbPath = filepath.Join(dir, "thumbnail.jpg")
				} else {
					nameNoExt := strings.TrimSuffix(base, filepath.Ext(base))
					thumbPath = filepath.Join(dir, nameNoExt+".jpg")
				}

				if force {
					_ = os.Remove(thumbPath)
				}

				if _, err := os.Stat(thumbPath); os.IsNotExist(err) || force {
					genErr := thumbFlights.Do(thumbPath, func() error {
						if _, statErr := os.Stat(thumbPath); statErr == nil && !force {
							return nil
						}
						return services.GenerateThumbnail(mediaFullPath, thumbPath)
					})
					if genErr != nil {
						sendError(w, http.StatusBadRequest, "THUMBNAIL_GENERATION_FAILED", genErr.Error(), mediaPath)
						return
					}
				}

				thumbFile, err := os.Open(thumbPath)
				if err != nil {
					sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "Thumbnail not found", mediaPath)
					return
				}
				defer thumbFile.Close()

				info, err := thumbFile.Stat()
				if err != nil {
					sendError(w, http.StatusNotFound, "MEDIA_NOT_FOUND", "Thumbnail not found", mediaPath)
					return
				}

				etag := fmt.Sprintf(`W/"%d-%d"`, info.Size(), info.ModTime().UnixNano()/1000000)
				w.Header().Set("Content-Type", "image/jpeg")
				w.Header().Set("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800")
				w.Header().Set("ETag", etag)

				http.ServeContent(w, r, filepath.Base(thumbPath), info.ModTime(), thumbFile)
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
				_ = os.MkdirAll(targetDir, 0755)

				r.Body = http.MaxBytesReader(w, r.Body, 1024*1024*1024)

				targetFile := filepath.Join(targetDir, fileName)
				out, err := os.Create(targetFile)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "MEDIA_WRITE_FAILED", err.Error(), fileName)
					return
				}
				defer out.Close()

				bufWriter := bufio.NewWriterSize(out, 4*1024*1024)
				if _, err := io.Copy(bufWriter, r.Body); err != nil {
					out.Close()
					_ = os.Remove(targetFile)
					if strings.Contains(err.Error(), "request body too large") || strings.Contains(err.Error(), "http: request body too large") {
						sendError(w, http.StatusRequestEntityTooLarge, "FILE_TOO_LARGE", "Uploaded file exceeds maximum allowed size (1GB).", fileName)
						return
					}
					sendError(w, http.StatusInternalServerError, "MEDIA_WRITE_FAILED", err.Error(), fileName)
					return
				}
				if err := bufWriter.Flush(); err != nil {
					out.Close()
					_ = os.Remove(targetFile)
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

				if strings.ToLower(fileName) == "main.mp4" && parentDir != canonicalRoot && parentRel != "" && !strings.HasPrefix(parentRel, "..") {
					_ = os.RemoveAll(parentDir)
					if database, err := db.GetVaultDb(canonicalRoot); err == nil {
						database.Exec("DELETE FROM clips WHERE video_relative_path = ?", filepath.ToSlash(parentRel))
						database.Exec("DELETE FROM videos WHERE relative_path = ?", filepath.ToSlash(parentRel))
					}
				} else {
					origRel := services.GetOriginalMediaPath(req.MediaRelativePath)
					origAbs := filepath.Join(canonicalRoot, origRel)

					censoredRel := services.GetCensoredOutputPath(origRel)
					censoredAbs := filepath.Join(canonicalRoot, censoredRel)

					// 1. Delete original file & its sidecar
					_ = os.Remove(origAbs)
					_ = services.RemoveSidecar(origAbs)

					// 2. Delete companion censored copy & any legacy sidecars
					_ = os.Remove(censoredAbs)
					services.PurgeCensoredSidecar(censoredAbs)
					_ = services.RemoveSidecar(censoredAbs)

					// 3. Clean up database records for both original and censored copy
					if database, err := db.GetVaultDb(canonicalRoot); err == nil {
						database.Exec("DELETE FROM media_items WHERE relative_path = ? OR relative_path = ?",
							filepath.ToSlash(origRel),
							filepath.ToSlash(censoredRel),
						)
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
					if !services.IsCensoredFile(destPath) {
						_ = services.WriteSidecar(destPath, &services.SidecarMetadata{
							Tags: tags,
						})
					}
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

				// Update SQLite cache for both original and censored companion items
				if database, err := db.GetVaultDb(canonicalRoot); err == nil {
					tagsBytes, _ := json.Marshal(meta.Tags)
					origRel := services.GetOriginalMediaPath(req.MediaRelativePath)
					censoredRel := services.GetCensoredOutputPath(origRel)

					database.Exec(`
						UPDATE media_items 
						SET tags_json = ?
						WHERE relative_path = ? OR relative_path = ?
					`, string(tagsBytes), filepath.ToSlash(origRel), filepath.ToSlash(censoredRel))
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

		// ─── /api/videos ───────────────────────────────────────────────────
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

				metaPath := filepath.Join(videoDir, "metadata.json")
				if err := services.WriteJSONFile(metaPath, req.Metadata); err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), metaPath)
					return
				}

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

				// Write split_plan.json
				splitPlanPayload := map[string]interface{}{
					"videoRelativePath": req.VideoRelativePath,
					"mainVideoPath":     filepath.ToSlash(filepath.Join(req.VideoRelativePath, "main.mp4")),
					"segments":          req.Segments,
				}
				splitPlanPath := filepath.Join(videoDir, "split_plan.json")
				if err := services.WriteJSONFile(splitPlanPath, splitPlanPayload); err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", "Split plan could not be saved.", req.VideoRelativePath)
					return
				}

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

				for i, seg := range req.Segments {
					clipIndex := startNum + i
					clipName := fmt.Sprintf("scene_%02d", clipIndex)
					outputFile := filepath.Join(clipsDir, clipName+".mp4")

					mainStat, errStat := os.Stat(mainVideoPath)
					if errStat == nil && mainStat.Size() > 0 {
						if err := services.ChopVideoSegment(mainVideoPath, seg.Start, seg.End, outputFile); err != nil {
							sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", fmt.Sprintf("ffmpeg chopping failed for segment %d: %v", i+1, err), req.VideoRelativePath)
							return
						}
					}

					segMeta := map[string]interface{}{
						"tags": seg.Tags,
					}
					if seg.Notes != nil {
						segMeta["notes"] = *seg.Notes
					}
					if seg.Rating != nil {
						segMeta["rating"] = *seg.Rating
					}
					clipsMetadata[clipName] = segMeta
				}

				_ = services.WriteJSONFile(clipsMetadataPath, clipsMetadata)
				_ = services.SyncVaultCache(canonicalRoot)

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

				folderName := sanitizeDirectoryName(req.Title)
				if folderName == "" {
					folderName = "unnamed-video"
				}

				// Ensure refvault_videos folder inside canonicalRoot
				vBase := filepath.Join(canonicalRoot, "refvault_videos")
				if _, err := os.Stat(vBase); os.IsNotExist(err) {
					altVBase := filepath.Join(canonicalRoot, "refVault_Videos")
					if info, err := os.Stat(altVBase); err == nil && info.IsDir() {
						vBase = altVBase
					} else {
						_ = os.MkdirAll(vBase, 0755)
					}
				}

				finalName := folderName
				counter := 1
				for {
					if _, err := os.Stat(filepath.Join(vBase, finalName)); os.IsNotExist(err) {
						break
					}
					finalName = fmt.Sprintf("%s-%d", folderName, counter)
					counter++
				}

				videoDir := filepath.Join(vBase, finalName)
				_ = os.MkdirAll(videoDir, 0755)
				_ = os.MkdirAll(filepath.Join(videoDir, "clips"), 0755)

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

				_ = services.WriteJSONFile(filepath.Join(videoDir, "metadata.json"), metadata)

				relVideoPath, _ := filepath.Rel(canonicalRoot, videoDir)
				sendJSON(w, http.StatusOK, models.CreateVideoPlaceholderResponse{
					Success:           true,
					VideoRelativePath: filepath.ToSlash(relVideoPath),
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
				out, err := os.Create(targetFile)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), videoRel)
					return
				}
				defer out.Close()

				bufWriter := bufio.NewWriterSize(out, 4*1024*1024)
				if _, err := io.Copy(bufWriter, r.Body); err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), videoRel)
					return
				}
				if err := bufWriter.Flush(); err != nil {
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

				targetDir := filepath.Join(canonicalRoot, videoRel)
				if targetDir == canonicalRoot || !isContained(canonicalRoot, targetDir) {
					sendError(w, http.StatusBadRequest, "INVALID_VIDEO_PATH", "Path outside library root", req.VideoRelativePath)
					return
				}

				if req.DeleteMainVideoOnly {
					mainVideoPath := filepath.Join(targetDir, "main.mp4")
					if _, err := os.Stat(mainVideoPath); err == nil {
						if err := os.Remove(mainVideoPath); err != nil {
							sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.VideoRelativePath)
							return
						}
					}
					_ = services.SyncVaultCache(canonicalRoot)
					sendJSON(w, http.StatusOK, models.DeleteVideoResponse{
						Success:              true,
						DeletedMainVideoOnly: true,
					})
					return
				}

				if err := os.RemoveAll(targetDir); err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.VideoRelativePath)
					return
				}

				if database, err := db.GetVaultDb(canonicalRoot); err == nil {
					database.Exec("DELETE FROM clips WHERE video_relative_path = ?", filepath.ToSlash(videoRel))
					database.Exec("DELETE FROM videos WHERE relative_path = ?", filepath.ToSlash(videoRel))
				}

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

				// Determine target media directory inside project (refvault_media/images/generated)
				mediaDir := filepath.Join(canonicalRoot, "refvault_media")
				if _, err := os.Stat(mediaDir); os.IsNotExist(err) {
					altMediaDir := filepath.Join(canonicalRoot, "refVault_Media")
					if info, err := os.Stat(altMediaDir); err == nil && info.IsDir() {
						mediaDir = altMediaDir
					} else {
						_ = os.MkdirAll(mediaDir, 0755)
					}
				}

				if req.MediaRootPath != nil && strings.TrimSpace(*req.MediaRootPath) != "" {
					if mr, mrErr, _ := resolveAndValidateLibraryRoot(*req.MediaRootPath); mrErr == nil {
						if isContained(canonicalRoot, mr) {
							mediaDir = mr
						}
					}
				}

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

		// ─── /api/clips ────────────────────────────────────────────────────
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

				_ = services.SyncVaultCache(canonicalRoot)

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

				if !isContained(canonicalRoot, clipPath) {
					sendError(w, http.StatusBadRequest, "INVALID_CLIP_PATH", "Path outside library root", req.ClipMediaPath)
					return
				}

				if err := services.ResequenceSceneClips(canonicalRoot, videoDir, req.VideoRelativePath, clipPath); err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), req.ClipMediaPath)
					return
				}

				sendJSON(w, http.StatusOK, models.DeleteClipResponse{Success: true})
			})
		})

		// ─── /api/censor ───────────────────────────────────────────────────
		r.Route("/censor", func(r chi.Router) {
			// GET /api/censor/status
			r.Get("/status", func(w http.ResponseWriter, r *http.Request) {
				status, err := services.GetCensorStatus()
				if err != nil {
					sendError(w, http.StatusInternalServerError, "CENSOR_STATUS_FAILED", err.Error(), "")
					return
				}
				sendJSON(w, http.StatusOK, status)
			})

			// POST /api/censor/apply
			r.Post("/apply", func(w http.ResponseWriter, r *http.Request) {
				var req models.CensorImageRequest
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
					sendError(w, http.StatusBadRequest, "INVALID_CENSOR_REQUEST", "Invalid request body.", "")
					return
				}
				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
					return
				}
				res, err := services.CensorImage(canonicalRoot, req)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "CENSOR_FAILED", err.Error(), req.MediaRelativePath)
					return
				}
				sendJSON(w, http.StatusOK, res)
			})

			// POST /api/censor/showcase
			r.Post("/showcase", func(w http.ResponseWriter, r *http.Request) {
				var req models.GenerateShowcaseRequest
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
					sendError(w, http.StatusBadRequest, "INVALID_CENSOR_REQUEST", "Invalid request body.", "")
					return
				}
				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
					return
				}
				res, err := services.GenerateShowcase(canonicalRoot, req)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "SHOWCASE_FAILED", err.Error(), req.MediaRelativePath)
					return
				}
				sendJSON(w, http.StatusOK, res)
			})

			// POST /api/censor/batch
			r.Post("/batch", func(w http.ResponseWriter, r *http.Request) {
				var req models.BatchCensorRequest
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
					sendError(w, http.StatusBadRequest, "INVALID_CENSOR_REQUEST", "Invalid request body.", "")
					return
				}
				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
					return
				}
				res, err := services.BatchCensor(canonicalRoot, req)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "BATCH_CENSOR_FAILED", err.Error(), "")
					return
				}
				sendJSON(w, http.StatusOK, res)
			})

			// POST /api/censor/purge
			r.Post("/purge", func(w http.ResponseWriter, r *http.Request) {
				var req models.PurgeCensoredMediaRequest
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
					sendError(w, http.StatusBadRequest, "INVALID_CENSOR_REQUEST", "Invalid request body.", "")
					return
				}
				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
					return
				}
				res, err := services.PurgeAllCensoredCopies(canonicalRoot)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "PURGE_CENSORED_FAILED", err.Error(), "")
					return
				}
				sendJSON(w, http.StatusOK, res)
			})

			// POST /api/censor/sort
			r.Post("/sort", func(w http.ResponseWriter, r *http.Request) {
				var req models.SortMediaByAspectsRequest
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
					sendError(w, http.StatusBadRequest, "INVALID_SORT_REQUEST", "Invalid request body.", "")
					return
				}
				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
					return
				}
				res, err := services.SortMediaByAspects(canonicalRoot, req)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "SORT_MEDIA_FAILED", err.Error(), "")
					return
				}
				sendJSON(w, http.StatusOK, res)
			})

			// GET /api/censor/video/progress
			r.Get("/video/progress", func(w http.ResponseWriter, r *http.Request) {
				jobId := r.URL.Query().Get("jobId")
				if jobId == "" {
					jobId = r.URL.Query().Get("job_id")
				}
				if jobId == "" {
					sendError(w, http.StatusBadRequest, "INVALID_PROGRESS_REQUEST", "jobId is required", "")
					return
				}
				prog, err := services.GetVideoCensorProgress(jobId)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "PROGRESS_QUERY_FAILED", err.Error(), jobId)
					return
				}
				sendJSON(w, http.StatusOK, prog)
			})

			// POST /api/censor/video/sample
			r.Post("/video/sample", func(w http.ResponseWriter, r *http.Request) {
				var req models.SampleVideoCensorRequest
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
					sendError(w, http.StatusBadRequest, "INVALID_SAMPLE_REQUEST", "Invalid request body.", "")
					return
				}
				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
					return
				}
				req.RootPath = canonicalRoot
				res, err := services.SampleVideoCensor(req)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "SAMPLE_VIDEO_FAILED", err.Error(), req.MediaRelativePath)
					return
				}
				sendJSON(w, http.StatusOK, res)
			})

			// POST /api/censor/video
			r.Post("/video", func(w http.ResponseWriter, r *http.Request) {
				var req models.CensorVideoRequest
				if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
					sendError(w, http.StatusBadRequest, "INVALID_CENSOR_REQUEST", "Invalid request body.", "")
					return
				}
				canonicalRoot, apiErr, status := resolveAndValidateLibraryRoot(req.RootPath)
				if apiErr != nil {
					sendError(w, status, apiErr.Error, apiErr.Message, req.RootPath)
					return
				}
				res, err := services.CensorVideo(canonicalRoot, req)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "VIDEO_CENSOR_FAILED", err.Error(), req.MediaRelativePath)
					return
				}
				sendJSON(w, http.StatusOK, res)
			})
		})

		// ─── /api/import ───────────────────────────────────────────────────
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

		// ─── /api/blender ──────────────────────────────────────────────────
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
	})

	var spaFileServer http.Handler
	if webDistPath != "" {
		spaFileServer = http.FileServer(http.Dir(webDistPath))
	}

	// Catch-all handler for API 404 and Web SPA static serving
	r.NotFound(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api") {
			sendError(w, http.StatusNotFound, "NOT_FOUND", "API endpoint not found", "")
			return
		}

		if info, err := os.Stat(webDistPath); err == nil && info.IsDir() {
			filePath := filepath.Join(webDistPath, filepath.Clean(r.URL.Path))
			if fInfo, fErr := os.Stat(filePath); fErr == nil && !fInfo.IsDir() {
				// Cache JS/CSS/images aggressively, HTML files briefly
				ext := strings.ToLower(filepath.Ext(filePath))
				if ext == ".js" || ext == ".css" || ext == ".woff2" || ext == ".woff" || ext == ".ttf" {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				} else if ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".svg" || ext == ".ico" || ext == ".webp" || ext == ".avif" {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				}
				if spaFileServer != nil {
					spaFileServer.ServeHTTP(w, r)
				} else {
					http.FileServer(http.Dir(webDistPath)).ServeHTTP(w, r)
				}
				return
			}
			w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
			w.Header().Set("Pragma", "no-cache")
			w.Header().Set("Expires", "0")
			http.ServeFile(w, r, filepath.Join(webDistPath, "index.html"))
			return
		}

		http.Error(w, "404 page not found", http.StatusNotFound)
	})
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer out.Close()

	bufWriter := bufio.NewWriterSize(out, 4*1024*1024)
	if _, err = io.Copy(bufWriter, in); err != nil {
		return err
	}
	if err := bufWriter.Flush(); err != nil {
		return err
	}
	return out.Close()
}


