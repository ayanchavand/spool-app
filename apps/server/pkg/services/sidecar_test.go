package services

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"reference-vault/server/pkg/db"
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



func TestSidecarExclusionsAndFolderMetaProtection(t *testing.T) {
	// 1. Test IsSidecarFile correctly identifies media sidecars vs folder/system configs
	mediaSidecars := []string{
		".video.mp4.json",
		"video.mp4.json",
		".photo.jpg.json",
		".anim.gif.json",
		"sub/folder/.render.png.json",
	}
	for _, p := range mediaSidecars {
		if !IsSidecarFile(p) {
			t.Errorf("Expected IsSidecarFile(%q) to be true", p)
		}
	}

	nonMediaJson := []string{
		".folder_meta.json",
		"folder_meta.json",
		"project.json",
		"library.json",
		"config.json",
		"package.json",
		"tsconfig.json",
		"sub/folder/.folder_meta.json",
	}
	for _, p := range nonMediaJson {
		if IsSidecarFile(p) {
			t.Errorf("Expected IsSidecarFile(%q) to be false", p)
		}
	}

	// 2. Test ResetAndRepopulateSidecars preserves .folder_meta.json and its content
	tempDir := t.TempDir()
	defer db.CloseVaultDb(tempDir)
	mediaBase := filepath.Join(tempDir, "refvault_media")
	subDir := filepath.Join(mediaBase, "concepts")
	_ = os.MkdirAll(subDir, 0755)

	// Create media file and sidecar
	imgFile := filepath.Join(subDir, "art.jpg")
	_ = os.WriteFile(imgFile, []byte("fake image"), 0644)
	_ = WriteSidecar(imgFile, &SidecarMetadata{Tags: []string{"custom_tag"}})

	// Create folder metadata
	folderMetaPath := filepath.Join(subDir, ".folder_meta.json")
	folderMetaContent := `{"description": "Valuable concept art notes", "sources": []}`
	_ = os.WriteFile(folderMetaPath, []byte(folderMetaContent), 0644)

	// Run ResetAndRepopulateSidecars
	res, err := ResetAndRepopulateSidecars(tempDir)
	if err != nil {
		t.Fatalf("ResetAndRepopulateSidecars failed: %v", err)
	}
	if res.PurgedCount != 1 {
		t.Errorf("Expected 1 media sidecar purged, got %d", res.PurgedCount)
	}

	// Verify .folder_meta.json still exists and was not touched
	metaData, err := os.ReadFile(folderMetaPath)
	if err != nil {
		t.Fatalf("Expected .folder_meta.json to still exist after sidecar rebuild, got err: %v", err)
	}
	if string(metaData) != folderMetaContent {
		t.Errorf("Expected folder metadata content to be preserved, got %s", string(metaData))
	}
}


