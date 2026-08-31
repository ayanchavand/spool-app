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

func TestMarkExplicitStatus(t *testing.T) {
	tempDir := t.TempDir()
	origFile := filepath.Join(tempDir, "sample.jpg")
	_ = os.WriteFile(origFile, []byte("image bytes"), 0644)

	// Mark not explicit
	if err := MarkExplicitStatus(origFile, false); err != nil {
		t.Fatalf("MarkExplicitStatus(false) failed: %v", err)
	}

	meta, err := ReadSidecar(origFile)
	if err != nil {
		t.Fatalf("ReadSidecar failed: %v", err)
	}
	if meta.Explicit == nil || *meta.Explicit != false {
		t.Errorf("Expected Explicit to be false, got: %v", meta.Explicit)
	}
	if meta.CustomData["censor_status"] != "not_explicit" {
		t.Errorf("Expected censor_status to be 'not_explicit', got: %v", meta.CustomData["censor_status"])
	}

	// Mark explicit
	if err := MarkExplicitStatus(origFile, true); err != nil {
		t.Fatalf("MarkExplicitStatus(true) failed: %v", err)
	}

	meta2, err := ReadSidecar(origFile)
	if err != nil {
		t.Fatalf("ReadSidecar failed: %v", err)
	}
	if meta2.Explicit == nil || *meta2.Explicit != true {
		t.Errorf("Expected Explicit to be true, got: %v", meta2.Explicit)
	}
	if meta2.CustomData["censor_status"] != "explicit" {
		t.Errorf("Expected censor_status to be 'explicit', got: %v", meta2.CustomData["censor_status"])
	}
}

func TestCensoredFileCaseInsensitive(t *testing.T) {
	tempDir := t.TempDir()
	origFile := filepath.Join(tempDir, "ANIME_IMAGE.JPG")
	censoredFile := filepath.Join(tempDir, "ANIME_IMAGE_CENSORED.JPG")

	_ = os.WriteFile(origFile, []byte("orig"), 0644)
	_ = os.WriteFile(censoredFile, []byte("censored"), 0644)

	tags := []string{"illustration", "digital"}
	if err := WriteSidecar(origFile, &SidecarMetadata{Tags: tags}); err != nil {
		t.Fatalf("WriteSidecar failed: %v", err)
	}

	if !IsCensoredFile(censoredFile) {
		t.Errorf("Expected IsCensoredFile to return true for uppercase CENSORED")
	}

	if orig := GetOriginalMediaPath(censoredFile); orig != origFile {
		t.Errorf("Expected GetOriginalMediaPath(%q) = %q, got %q", censoredFile, origFile, orig)
	}

	censoredMeta, err := ReadSidecar(censoredFile)
	if err != nil || !reflect.DeepEqual(censoredMeta.Tags, tags) {
		t.Errorf("Expected censored image to inherit tags %v, got %v (err: %v)", tags, censoredMeta.Tags, err)
	}
}

func TestRenameOriginalMovesCompanionCensored(t *testing.T) {
	tempDir := t.TempDir()
	origFile := filepath.Join(tempDir, "character.png")
	censoredFile := filepath.Join(tempDir, "character_censored.png")
	newOrigFile := filepath.Join(tempDir, "character_renamed.png")
	expectedNewCensored := filepath.Join(tempDir, "character_renamed_censored.png")

	_ = os.WriteFile(origFile, []byte("character"), 0644)
	_ = os.WriteFile(censoredFile, []byte("censored character"), 0644)

	tags := []string{"rpg", "hero"}
	_ = WriteSidecar(origFile, &SidecarMetadata{Tags: tags})

	_ = os.Rename(origFile, newOrigFile)
	if err := RenameSidecar(origFile, newOrigFile); err != nil {
		t.Fatalf("RenameSidecar failed: %v", err)
	}

	// Verify new sidecar exists and has tags
	meta, err := ReadSidecar(newOrigFile)
	if err != nil || !reflect.DeepEqual(meta.Tags, tags) {
		t.Errorf("Expected renamed original sidecar to have tags %v, got %v (err: %v)", tags, meta.Tags, err)
	}

	// Verify companion censored file was moved alongside
	if _, err := os.Stat(expectedNewCensored); os.IsNotExist(err) {
		t.Errorf("Expected companion censored file at %s to exist", expectedNewCensored)
	}
}

func TestTransferCensoredMovesOriginalAndSidecar(t *testing.T) {
	tempDir := t.TempDir()
	origFile := filepath.Join(tempDir, "bg.jpg")
	censoredFile := filepath.Join(tempDir, "bg_censored.jpg")
	destSubdir := filepath.Join(tempDir, "subfolder")
	_ = os.MkdirAll(destSubdir, 0755)
	movedCensored := filepath.Join(destSubdir, "bg_censored.jpg")
	expectedMovedOrig := filepath.Join(destSubdir, "bg.jpg")

	_ = os.WriteFile(origFile, []byte("bg original"), 0644)
	_ = os.WriteFile(censoredFile, []byte("bg censored"), 0644)

	tags := []string{"environment", "cyberpunk"}
	_ = WriteSidecar(origFile, &SidecarMetadata{Tags: tags})

	_ = os.Rename(censoredFile, movedCensored)
	if err := RenameSidecar(censoredFile, movedCensored); err != nil {
		t.Fatalf("RenameSidecar failed: %v", err)
	}

	// Verify original file was moved alongside to destination subfolder
	if _, err := os.Stat(expectedMovedOrig); os.IsNotExist(err) {
		t.Errorf("Expected original file at %s to be moved alongside censored copy", expectedMovedOrig)
	}

	// Verify original sidecar was moved alongside to destination subfolder
	if _, err := os.Stat(GetSidecarPath(expectedMovedOrig)); os.IsNotExist(err) {
		t.Errorf("Expected original sidecar at %s to be moved alongside", GetSidecarPath(expectedMovedOrig))
	}

	meta, err := ReadSidecar(expectedMovedOrig)
	if err != nil || !reflect.DeepEqual(meta.Tags, tags) {
		t.Errorf("Expected moved original sidecar to retain tags %v, got %v (err: %v)", tags, meta.Tags, err)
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


