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

func TestCensoredFileSidecarInheritance(t *testing.T) {
	tempDir := t.TempDir()
	origFile := filepath.Join(tempDir, "photo.jpg")
	censoredFile := filepath.Join(tempDir, "photo_censored.jpg")

	_ = os.WriteFile(origFile, []byte("original image"), 0644)
	_ = os.WriteFile(censoredFile, []byte("censored image"), 0644)

	// Write sidecar on original
	tags := []string{"anime", "art", "safe"}
	if err := WriteSidecar(origFile, &SidecarMetadata{Tags: tags}); err != nil {
		t.Fatalf("WriteSidecar failed: %v", err)
	}

	// Censored file must resolve to original sidecar
	censoredMeta, err := ReadSidecar(censoredFile)
	if err != nil {
		t.Fatalf("ReadSidecar on censored file failed: %v", err)
	}
	if !reflect.DeepEqual(censoredMeta.Tags, tags) {
		t.Errorf("Expected censored image to inherit tags %v, got %v", tags, censoredMeta.Tags)
	}

	// Writing sidecar on censored file updates the original sidecar
	newTags := []string{"anime", "art", "safe", "verified"}
	if err := WriteSidecar(censoredFile, &SidecarMetadata{Tags: newTags}); err != nil {
		t.Fatalf("WriteSidecar on censored file failed: %v", err)
	}

	origMeta, err := ReadSidecar(origFile)
	if err != nil || !reflect.DeepEqual(origMeta.Tags, newTags) {
		t.Errorf("Expected original image to have updated tags %v, got %v (err: %v)", newTags, origMeta.Tags, err)
	}

	// Legacy sidecar cleanup
	legacyCensoredSidecar := filepath.Join(tempDir, ".photo_censored.jpg.json")
	_ = os.WriteFile(legacyCensoredSidecar, []byte("{}"), 0644)
	PurgeCensoredSidecar(censoredFile)
	if _, err := os.Stat(legacyCensoredSidecar); !os.IsNotExist(err) {
		t.Errorf("Expected legacy censored sidecar to be purged")
	}

	// RemoveSidecar on censored file must NOT delete original sidecar
	if err := RemoveSidecar(censoredFile); err != nil {
		t.Fatalf("RemoveSidecar on censored file failed: %v", err)
	}
	if _, err := os.Stat(GetSidecarPath(origFile)); err != nil {
		t.Errorf("Original sidecar was accidentally deleted when removing censored file")
	}
}
