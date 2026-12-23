package routes

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func getProjects(t *testing.T, base string) models.GetProjectsResponse {
	t.Helper()
	r, _ := setupTestServer(t)
	req := httptest.NewRequest("GET", "/api/projects/", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /api/projects: %d %s", w.Code, w.Body.String())
	}
	var res models.GetProjectsResponse
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	return res
}

// Listing projects only reads: plain folders are not adopted, nothing is
// created, and an empty projects folder has no projects (so onboarding shows).
func TestListProjectsIsReadOnly(t *testing.T) {
	base := t.TempDir()
	t.Setenv("DEFAULT_LIBRARY_PATH", base)
	mustWrite(t, filepath.Join(base, "Holiday Photos", "beach.jpg"), "jpg")
	if err := os.MkdirAll(filepath.Join(base, "empty"), 0755); err != nil {
		t.Fatal(err)
	}
	before := treeOf(t, base)

	res := getProjects(t, base)
	if len(res.Projects) != 0 {
		t.Errorf("plain folders listed as projects: %+v", res.Projects)
	}
	requireUnchanged(t, "listing projects", before, treeOf(t, base))

	// Real projects (new and legacy spelling) are listed; plain folders still not.
	if _, _, err := services.InitProject(filepath.Join(base, "alpha")); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(base, "legacy", "refVault_Videos"), 0755); err != nil {
		t.Fatal(err)
	}
	res = getProjects(t, base)
	names := map[string]bool{}
	for _, p := range res.Projects {
		names[p.Name] = true
	}
	if len(res.Projects) != 2 || !names["alpha"] || !names["legacy"] {
		t.Errorf("unexpected projects: %+v", res.Projects)
	}
}

func TestListProjectsIncludesProjectsFolderWhenItIsAProject(t *testing.T) {
	base := t.TempDir()
	t.Setenv("DEFAULT_LIBRARY_PATH", base)
	mustWrite(t, filepath.Join(base, "refvault_media", "a.png"), "a")
	mustWrite(t, filepath.Join(base, "boards", "b.json"), "{}")
	res := getProjects(t, base)
	if len(res.Projects) != 1 || filepath.Clean(res.Projects[0].Path) != filepath.Clean(base) {
		t.Errorf("single-library projects folder not listed as one project: %+v", res.Projects)
	}
}

func TestMissingProjectsFolderIsNotCreated(t *testing.T) {
	base := filepath.Join(t.TempDir(), "not-yet")
	t.Setenv("DEFAULT_LIBRARY_PATH", base)
	res := getProjects(t, base)
	if len(res.Projects) != 0 {
		t.Errorf("projects for a missing folder: %+v", res.Projects)
	}
	if _, err := os.Stat(base); err == nil {
		t.Error("listing projects created the projects folder")
	}
}

func TestCreateProjectNeverNestsOrMerges(t *testing.T) {
	r, tempDir := setupTestServer(t)
	base := filepath.Join(tempDir, "projects")
	t.Setenv("DEFAULT_LIBRARY_PATH", base)
	mustWrite(t, filepath.Join(base, "my-project", "notes.txt"), "existing folder, not a project")

	w := postJSON(t, r, "/api/projects/create", models.CreateProjectRequest{Name: "My Project", LibraryRoot: base})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	var res models.CreateProjectResponse
	_ = json.Unmarshal(w.Body.Bytes(), &res)
	if filepath.Base(res.Project.Path) == "my-project" {
		t.Error("new project reused an existing folder")
	}
	if got, _ := os.ReadFile(filepath.Join(base, "my-project", "notes.txt")); string(got) != "existing folder, not a project" {
		t.Error("existing folder touched")
	}
	if !services.IsProjectDir(res.Project.Path) {
		t.Errorf("created project has no layout: %s", res.Project.Path)
	}

	// Creating inside a project is refused.
	before := treeOf(t, base)
	w = postJSON(t, r, "/api/projects/create", models.CreateProjectRequest{Name: "Nested", LibraryRoot: res.Project.Path})
	if w.Code != http.StatusBadRequest {
		t.Errorf("creating a project inside a project: %d", w.Code)
	}
	requireUnchanged(t, "nested project create", before, treeOf(t, base))
}

func TestRenameProjectStaysInProjectsFolder(t *testing.T) {
	r, tempDir := setupTestServer(t)
	base := filepath.Join(tempDir, "projects")
	t.Setenv("DEFAULT_LIBRARY_PATH", base)
	if _, _, err := services.InitProject(filepath.Join(base, "a")); err != nil {
		t.Fatal(err)
	}
	// A project nested inside another folder is not a direct child: refuse.
	if _, _, err := services.InitProject(filepath.Join(base, "a", "refvault_media", "deep")); err != nil {
		t.Fatal(err)
	}
	mustWrite(t, filepath.Join(base, "plain", "x.txt"), "x")
	before := treeOf(t, base)

	for _, p := range []string{
		filepath.Join(base, "a", "refvault_media", "deep"),
		filepath.Join(base, "plain"),
		base,
	} {
		w := postJSON(t, r, "/api/projects/rename", models.RenameProjectRequest{ProjectPath: p, NewName: "renamed"})
		if w.Code == http.StatusOK {
			t.Errorf("rename of %s accepted", p)
		}
	}
	requireUnchanged(t, "refused renames", before, treeOf(t, base))

	w := postJSON(t, r, "/api/projects/rename", models.RenameProjectRequest{ProjectPath: filepath.Join(base, "a"), NewName: "B"})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	if !services.IsProjectDir(filepath.Join(base, "b")) {
		t.Error("project not renamed in place")
	}
}

func TestLibraryInitUsesSingleScaffold(t *testing.T) {
	r, tempDir := setupTestServer(t)
	empty := filepath.Join(tempDir, "empty")
	w := postJSON(t, r, "/api/library/init", models.InitLibraryRequest{TargetPath: empty})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	for _, d := range []string{"refvault_videos", "refvault_media", "boards"} {
		if _, err := os.Stat(filepath.Join(empty, d)); err != nil {
			t.Errorf("%s not created", d)
		}
	}

	// An existing legacy project is completed in place, not given a duplicate.
	legacy := filepath.Join(tempDir, "legacy")
	mustWrite(t, filepath.Join(legacy, "refVault_Media", "a.png"), "a")
	w = postJSON(t, r, "/api/library/init", models.InitLibraryRequest{TargetPath: legacy})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	if _, err := os.Stat(filepath.Join(legacy, "refvault")); err == nil {
		t.Error("legacy project got a nested refvault container")
	}
}

func TestRenameProjectNeverReplacesExistingFolder(t *testing.T) {
	r, tempDir := setupTestServer(t)
	base := filepath.Join(tempDir, "projects")
	t.Setenv("DEFAULT_LIBRARY_PATH", base)
	if _, _, err := services.InitProject(filepath.Join(base, "a")); err != nil {
		t.Fatal(err)
	}
	// An empty folder with the target name: POSIX rename would replace it.
	if err := os.MkdirAll(filepath.Join(base, "b"), 0755); err != nil {
		t.Fatal(err)
	}
	mustWrite(t, filepath.Join(base, "b-1", "keep.txt"), "keep")

	w := postJSON(t, r, "/api/projects/rename", models.RenameProjectRequest{ProjectPath: filepath.Join(base, "a"), NewName: "b"})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	var res models.RenameProjectResponse
	_ = json.Unmarshal(w.Body.Bytes(), &res)
	if name := filepath.Base(res.Project.Path); name != "b-2" {
		t.Errorf("renamed to %s, want b-2", name)
	}
	if info, err := os.Stat(filepath.Join(base, "b")); err != nil || !info.IsDir() {
		t.Error("existing empty folder replaced")
	}
	if got, _ := os.ReadFile(filepath.Join(base, "b-1", "keep.txt")); string(got) != "keep" {
		t.Error("existing folder touched")
	}
}
