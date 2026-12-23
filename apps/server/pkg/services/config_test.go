package services

import (
	"os"
	"path/filepath"
	"testing"
)

func TestBinaryResolver(t *testing.T) {
	// Should at least return a non-empty string for ffmpeg / ffprobe
	ffmpeg := GetFFmpegPath()
	if ffmpeg == "" {
		t.Errorf("expected non-empty ffmpeg path")
	}

	ffprobe := GetFFprobePath()
	if ffprobe == "" {
		t.Errorf("expected non-empty ffprobe path")
	}

	info := GetBinaryInfo()
	if info.Platform == "" || info.Arch == "" {
		t.Errorf("expected platform and arch to be populated, got %+v", info)
	}
}

func TestConfigPersistence(t *testing.T) {
	// Test loading config
	cfg, err := LoadConfig()
	if err != nil {
		t.Fatalf("failed to load config: %v", err)
	}
	if cfg == nil {
		t.Fatalf("expected non-nil config")
	}

	// Test default library root
	defaultRoot := GetDefaultLibraryRoot()
	if defaultRoot == "" {
		t.Errorf("expected non-empty default library root")
	}

	// A plain folder sent as the old lastLibraryRoot becomes the projects folder.
	tmpDir := t.TempDir()
	testLibPath := filepath.Join(tmpDir, "TestLibrary")
	_ = os.MkdirAll(testLibPath, 0755)

	if err := SetLastLibraryRoot(testLibPath); err != nil {
		t.Fatalf("failed to set last library root: %v", err)
	}
	updatedCfg, err := LoadConfig()
	if err != nil {
		t.Fatalf("failed to reload config: %v", err)
	}
	if filepath.Clean(updatedCfg.ProjectsRoot) != filepath.Clean(testLibPath) {
		t.Errorf("expected ProjectsRoot %s, got %s", testLibPath, updatedCfg.ProjectsRoot)
	}
	if got := GetProjectsRoot(); filepath.Clean(got) != filepath.Clean(testLibPath) {
		t.Errorf("GetProjectsRoot = %s, want %s", got, testLibPath)
	}

	// A project sent the same way becomes the active project; the projects
	// folder is left alone.
	proj := filepath.Join(testLibPath, "proj")
	if _, _, err := InitProject(proj); err != nil {
		t.Fatal(err)
	}
	if err := SetLastLibraryRoot(proj); err != nil {
		t.Fatal(err)
	}
	updatedCfg, _ = LoadConfig()
	if filepath.Clean(updatedCfg.ActiveProject) != filepath.Clean(proj) ||
		filepath.Clean(updatedCfg.LastLibraryRoot) != filepath.Clean(proj) ||
		filepath.Clean(updatedCfg.ProjectsRoot) != filepath.Clean(testLibPath) {
		t.Errorf("project selection mixed up the config: %+v", updatedCfg)
	}

	// Setting either field never creates folders (an unplugged drive must
	// not be recreated on the system disk).
	ghost := filepath.Join(tmpDir, "unplugged", "Vault")
	_ = SetProjectsRoot(ghost)
	_ = SetActiveProject(ghost)
	if _, err := os.Stat(ghost); err == nil {
		t.Error("config setter created a folder")
	}

	// Test health info
	health := GetSystemHealth()
	if health.Status != "ok" {
		t.Errorf("expected health status 'ok', got %s", health.Status)
	}
}

func TestMigrateLibraryRoot(t *testing.T) {
	base := t.TempDir()
	proj := filepath.Join(base, "proj")
	if _, _, err := InitProject(proj); err != nil {
		t.Fatal(err)
	}

	cfg := &AppConfig{LastLibraryRoot: proj}
	migrateLibraryRoot(cfg)
	if filepath.Clean(cfg.ActiveProject) != filepath.Clean(proj) || filepath.Clean(cfg.ProjectsRoot) != filepath.Clean(base) {
		t.Errorf("project path not migrated: %+v", cfg)
	}

	cfg = &AppConfig{LastLibraryRoot: base}
	migrateLibraryRoot(cfg)
	if filepath.Clean(cfg.ProjectsRoot) != filepath.Clean(base) || cfg.ActiveProject != "" {
		t.Errorf("projects folder not migrated: %+v", cfg)
	}

	cfg = &AppConfig{LastLibraryRoot: proj, ProjectsRoot: "/kept"}
	migrateLibraryRoot(cfg)
	if cfg.ProjectsRoot != "/kept" {
		t.Errorf("explicit ProjectsRoot overwritten: %+v", cfg)
	}
}
