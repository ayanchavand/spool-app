package routes

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func registerProjectsRoutes(r chi.Router) {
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
			targetRoot := strings.TrimSpace(req.LibraryRoot)
			if targetRoot != "" {
				_ = services.SetLastLibraryRoot(targetRoot)
			}
			proj, err := createProjectInBaseDir(req.Name, targetRoot)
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
}
