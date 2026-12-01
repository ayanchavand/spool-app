package routes

import (
	"bufio"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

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

// samePath reports whether two paths name the same location, ignoring slash
// direction and trailing separators (and letter case on Windows). Library
// roots are stored with forward slashes while filepath.Join yields the OS
// separator, so comparing the raw strings is never reliable on Windows.
func samePath(a, b string) bool {
	ca := filepath.Clean(filepath.FromSlash(a))
	cb := filepath.Clean(filepath.FromSlash(b))
	if runtime.GOOS == "windows" {
		return strings.EqualFold(ca, cb)
	}
	return ca == cb
}

// isMediaTreeRel reports whether a library-relative path is the media folder
// (refvault_media / refVault_Media) or something inside it.
func isMediaTreeRel(rel string) bool {
	first := strings.SplitN(strings.Trim(filepath.ToSlash(rel), "/"), "/", 2)[0]
	return strings.EqualFold(first, "refvault_media")
}

// syncVideoCache refreshes the cache rows of one video after a write that only
// touched that video. A full library rescan here made every tag save cost a
// walk of the whole video tree. Falls back to the full scan if the targeted
// sync cannot run (e.g. the folder is gone).
func syncVideoCache(canonicalRoot, videoRelativePath string) {
	rel := strings.Trim(filepath.ToSlash(filepath.Clean(filepath.FromSlash(videoRelativePath))), "/")
	if rel == "" || rel == "." {
		_ = services.SyncVaultCache(canonicalRoot)
		return
	}
	if err := services.SyncSingleVideoCache(canonicalRoot, rel); err != nil {
		_ = services.SyncVaultCache(canonicalRoot)
	}
}

func getUniqueDestPath(destDir, filename, srcPath string) string {
	return services.GetUniqueDestPath(destDir, filename, srcPath)
}

// saveUploadAtomic streams body into a temp file beside dst and renames it into
// place only on success, so a failed or aborted upload never destroys an
// existing file at dst.
func saveUploadAtomic(dst string, body io.Reader) error {
	tmp, err := os.CreateTemp(filepath.Dir(dst), ".upload-*.tmp")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	bw := bufio.NewWriterSize(tmp, 4*1024*1024)
	if _, err := io.Copy(bw, body); err != nil {
		tmp.Close()
		_ = os.Remove(tmpPath)
		return err
	}
	if err := bw.Flush(); err != nil {
		tmp.Close()
		_ = os.Remove(tmpPath)
		return err
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	_ = os.Chmod(tmpPath, 0644)
	if err := os.Rename(tmpPath, dst); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	return nil
}

type resolvedRootCacheEntry struct {
	canonical  string
	resolvedAt time.Time
}

var (
	rootCacheMu sync.RWMutex
	rootCache   = make(map[string]resolvedRootCacheEntry)
)

type thumbFlight struct {
	done chan struct{}
	err  error // written before done is closed; read only after <-done
}

type thumbFlightGroup struct {
	mu sync.Mutex
	m  map[string]*thumbFlight
}

var thumbFlights = &thumbFlightGroup{
	m: make(map[string]*thumbFlight),
}

func (g *thumbFlightGroup) Do(key string, fn func() error) error {
	g.mu.Lock()
	if c, ok := g.m[key]; ok {
		g.mu.Unlock()
		<-c.done
		return c.err
	}
	c := &thumbFlight{done: make(chan struct{})}
	g.m[key] = c
	g.mu.Unlock()

	defer func() {
		g.mu.Lock()
		delete(g.m, key)
		close(c.done)
		g.mu.Unlock()
	}()

	c.err = fn()
	return c.err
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
	baseDir := services.GetDefaultLibraryRoot()
	_ = os.MkdirAll(baseDir, 0755)
	return baseDir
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
		if strings.HasPrefix(name, ".") || name == "node_modules" || strings.EqualFold(name, "refvault_videos") || strings.EqualFold(name, "refvault_media") {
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

	if len(projects) == 0 {
		_ = os.MkdirAll(filepath.Join(baseDir, "refvault_videos"), 0755)
		_ = os.MkdirAll(filepath.Join(baseDir, "refvault_media"), 0755)
		projName := filepath.Base(baseDir)
		if projName == "" || projName == "/" || projName == "\\" || strings.HasSuffix(projName, ":") {
			projName = "Main Vault"
		}
		projects = append(projects, models.ProjectInfo{
			Name: projName,
			Path: filepath.ToSlash(baseDir),
		})
	}

	return filepath.ToSlash(baseDir), projects, nil
}

func createProjectByName(name string) (models.ProjectInfo, error) {
	return createProjectInBaseDir(name, "")
}

func createProjectInBaseDir(name string, baseDirOverride string) (models.ProjectInfo, error) {
	cleanName := strings.TrimSpace(name)
	if cleanName == "" {
		cleanName = "Project-" + randomShortUUID()
	}

	baseDir := strings.TrimSpace(baseDirOverride)
	if baseDir == "" {
		baseDir = getProjectsBaseDir()
	} else {
		baseDir = filepath.ToSlash(filepath.Clean(baseDir))
		_ = os.MkdirAll(baseDir, 0755)
	}

	dirName := sanitizeDirectoryName(cleanName)
	if dirName == "" {
		dirName = "project-" + randomShortUUID()
	}

	targetPath := filepath.Join(baseDir, dirName)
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

	if err := os.MkdirAll(targetPath, 0755); err != nil {
		return models.ProjectInfo{}, err
	}

	_ = os.MkdirAll(filepath.Join(targetPath, "refvault_videos"), 0755)
	_ = os.MkdirAll(filepath.Join(targetPath, "refvault_media"), 0755)

	cleanPath := filepath.ToSlash(filepath.Clean(targetPath))
	return models.ProjectInfo{
		Name: cleanName,
		Path: cleanPath,
	}, nil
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

// isAllowedOrigin accepts same-origin requests, the Tauri webview, and local
// dev servers. Anything else is a cross-site page acting through the user's browser.
func isAllowedOrigin(origin, host string) bool {
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" {
		return false
	}
	if u.Scheme == "tauri" {
		return true
	}
	if u.Host == host {
		return true
	}
	switch u.Hostname() {
	case "localhost", "127.0.0.1", "::1", "tauri.localhost":
		return true
	}
	return false
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			w.Header().Set("Vary", "Origin")
			if !isAllowedOrigin(origin, r.Host) {
				// Reject outright: simple (text/plain) POSTs skip preflight, so
				// omitting the CORS headers alone would not stop the write.
				sendError(w, http.StatusForbidden, "ORIGIN_NOT_ALLOWED", "Cross-origin requests are not allowed.", "")
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", origin)
		} else {
			w.Header().Set("Access-Control-Allow-Origin", "*")
		}

		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Range, Authorization")
		w.Header().Set("Access-Control-Expose-Headers", "Content-Range, Content-Length, Accept-Ranges, ETag, Last-Modified")
		w.Header().Set("Access-Control-Allow-Credentials", "true")

		if r.Method == "OPTIONS" {
			w.WriteHeader(http.StatusNoContent)
			return
		}

		next.ServeHTTP(w, r)
	})
}

// RegisterRoutes sets up all middleware, API route groups, and static/SPA handlers.
func RegisterRoutes(r chi.Router, webDistPath string) {
	// Start native OS drive event detection and background polling
	services.StartNativeDriveListener()
	services.GetDriveService().StartDrivePolling()

	r.Use(corsMiddleware)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)

	// Root liveness check
	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		sendJSON(w, http.StatusOK, services.GetSystemHealth())
	})

	r.Route("/api", func(api chi.Router) {
		// Compress JSON API responses (scoped to /api to avoid interfering with raw media streaming)
		api.Use(middleware.Compress(5, "application/json"))

		registerConfigRoutes(api)
		registerDriveRoutes(api)
		registerProjectsRoutes(api)
		registerCanvasRoutes(api)
		registerVideoRoutes(api)
		registerMediaRoutes(api)
		registerThumbnailRoutes(api)
		registerStatsRoutes(api)
		registerFavoritesRoutes(api)
		registerAnnotationsRoutes(api)
		registerPinterestRoutes(api)
		registerBlenderRoutes(api)
		registerStaticRoutes(api, r, webDistPath)
	})
}
