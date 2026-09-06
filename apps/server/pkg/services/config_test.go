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

	// Test updating last library root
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

	if filepath.Clean(updatedCfg.LastLibraryRoot) != filepath.Clean(testLibPath) {
		t.Errorf("expected LastLibraryRoot to be %s, got %s", testLibPath, updatedCfg.LastLibraryRoot)
	}

	// Test health info
	health := GetSystemHealth()
	if health.Status != "ok" {
		t.Errorf("expected health status 'ok', got %s", health.Status)
	}
}
