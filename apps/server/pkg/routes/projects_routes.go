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
			baseDir, projects, offline := scanProjects()
			sendJSON(w, http.StatusOK, models.GetProjectsResponse{
				LibraryRoot: baseDir,
				Projects:    projects,
				LastProject: services.LastProjectIn(baseDir, projects),
				Offline:     offline,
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
			// libraryRoot is the folder that holds projects. A project folder
			// there would nest the new project inside an existing one.
			if targetRoot != "" && services.IsProjectDir(targetRoot) {
				sendError(w, http.StatusBadRequest, "INVALID_LIBRARY_ROOT", "This folder is already a project. Choose the folder that should hold your projects.", targetRoot)
				return
			}
			// Only adopt the chosen folder as the projects folder when the
			// current one has no projects (first-run onboarding). Creating a
			// project elsewhere (e.g. on an external drive) must not hide the
			// existing projects.
			if targetRoot != "" {
				if _, existing, _ := scanProjects(); len(existing) == 0 {
					_ = services.SetProjectsRoot(targetRoot)
				}
			}
			proj, err := createProjectInBaseDir(req.Name, targetRoot)
			if err != nil {
				sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", err.Error(), "")
				return
			}
			_ = services.SetActiveProject(proj.Path)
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

			// Only a listed project below the projects folder is renamed, and it
			// stays in the folder it is in.
			baseDir := getProjectsBaseDir()
			if realBase, err := filepath.EvalSymlinks(baseDir); err == nil {
				baseDir = realBase
			}
			listed := false
			for _, p := range services.FindProjects(baseDir) {
				listed = listed || samePath(p.Path, canonicalOldPath)
			}
			if !listed || samePath(canonicalOldPath, baseDir) {
				sendError(w, http.StatusBadRequest, "INVALID_LIBRARY_ROOT", "Only projects inside the projects directory can be renamed.", oldPath)
				return
			}

			dirName := sanitizeDirectoryName(cleanName)
			if dirName == "" {
				dirName = "project-" + randomShortUUID()
			}

			targetPath := filepath.Join(filepath.Dir(canonicalOldPath), dirName)
			if !samePath(canonicalOldPath, targetPath) {
				db.CloseVaultDb(canonicalOldPath)
				renamed, err := renameDirNoClobber(canonicalOldPath, targetPath)
				if err != nil {
					sendError(w, http.StatusInternalServerError, "METADATA_WRITE_FAILED", fmt.Sprintf("Failed to rename project directory: %v", err), oldPath)
					return
				}
				targetPath = renamed
			}

			cleanTargetPath := filepath.ToSlash(filepath.Clean(targetPath))
			if cfg, err := services.LoadConfig(); err == nil && cfg.ActiveProject != "" && samePath(cfg.ActiveProject, canonicalOldPath) {
				_ = services.SetActiveProject(cleanTargetPath)
			}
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

// renameDirNoClobber renames dir to target, or to "<target>-N" when that name
// is taken, and returns the final path. Each candidate is claimed with an
// exclusive Mkdir first, so the rename can only ever replace the empty folder
// it just created: never an existing project or user folder.
func renameDirNoClobber(dir, target string) (string, error) {
	candidate := target
	for counter := 1; counter < 10000; counter++ {
		// The folder already has this name (e.g. "proj-1" renamed to "proj"
		// while "proj" exists): keep it rather than bump it to another suffix.
		if samePath(candidate, dir) {
			return dir, nil
		}
		if err := os.Mkdir(candidate, 0755); err == nil {
			if err := os.Rename(dir, candidate); err == nil {
				return candidate, nil
			}
			// Windows cannot rename a folder onto an existing (empty) one:
			// drop the claim and rename into its place.
			if err := os.Remove(candidate); err != nil {
				return "", err
			}
			if err := os.Rename(dir, candidate); err != nil {
				return "", err
			}
			return candidate, nil
		} else if !os.IsExist(err) {
			return "", err
		}
		candidate = fmt.Sprintf("%s-%d", target, counter)
	}
	return "", fmt.Errorf("no free name for %s", target)
}
