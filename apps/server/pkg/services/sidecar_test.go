package services

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestSidecarReadWrite(t *testing.T) {
	tempDir := t.TempDir()
	mediaFile := filepath.Join(tempDir, "test_video.mp4")

	if err := os.WriteFile(mediaFile, []byte("fake video content"), 0644); err != nil {
		t.Fatalf("Failed to create test media file: %v", err)
	}

	// Test Read when no sidecar exists
	meta, err := ReadSidecar(mediaFile)
	if err == nil || meta != nil {
		t.Errorf("Expected error reading non-existent sidecar, got meta: %v", meta)
	}

	// Test WriteSidecar
	originalTags := []string{"cyberpunk", "night", "action"}
	writeMeta := &SidecarMetadata{
		Tags: originalTags,
	}

	if err := WriteSidecar(mediaFile, writeMeta); err != nil {
		t.Fatalf("WriteSidecar failed: %v", err)
	}

	// Verify hidden sidecar file exists
	expectedSidecarPath := GetSidecarPath(mediaFile)
	if _, err := os.Stat(expectedSidecarPath); os.IsNotExist(err) {
		t.Errorf("Expected sidecar file at %s to exist", expectedSidecarPath)
	}

	// Test ReadSidecar
	readMeta, err := ReadSidecar(mediaFile)
	if err != nil {
		t.Fatalf("ReadSidecar failed: %v", err)
	}

	if !reflect.DeepEqual(readMeta.Tags, originalTags) {
		t.Errorf("Expected tags %v, got %v", originalTags, readMeta.Tags)
	}

	// Test RenameSidecar
	newMediaFile := filepath.Join(tempDir, "renamed_video.mp4")
	if err := os.Rename(mediaFile, newMediaFile); err != nil {
		t.Fatalf("Failed to rename media file: %v", err)
	}

	if err := RenameSidecar(mediaFile, newMediaFile); err != nil {
		t.Fatalf("RenameSidecar failed: %v", err)
	}

	newSidecarMeta, err := ReadSidecar(newMediaFile)
	if err != nil {
		t.Fatalf("ReadSidecar after rename failed: %v", err)
	}

	if !reflect.DeepEqual(newSidecarMeta.Tags, originalTags) {
		t.Errorf("Expected tags %v after rename, got %v", originalTags, newSidecarMeta.Tags)
	}

	// Test RemoveSidecar
	if err := RemoveSidecar(newMediaFile); err != nil {
		t.Fatalf("RemoveSidecar failed: %v", err)
	}

	if _, err := ReadSidecar(newMediaFile); err == nil {
		t.Errorf("Expected error reading removed sidecar")
	}
}
