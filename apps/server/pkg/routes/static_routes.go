package routes

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/go-chi/chi/v5"
)

func registerStaticRoutes(api chi.Router, r chi.Router, webDistPath string) {
	// GET /api/media (Streaming file handler)
	api.Get("/media", func(w http.ResponseWriter, r *http.Request) {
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
