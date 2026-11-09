package services

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"testing"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
)

func TestExtractTagsFromPath(t *testing.T) {
	tags := ExtractTagsFromPath("category/sub/video/main.mp4")
	expected := []string{"sub", "sub/video"}
	if !reflect.DeepEqual(tags, expected) {
		t.Errorf("Expected tags %v, got %v", expected, tags)
	}

	deepTags := ExtractTagsFromPath("root/a/b/c/file.mp4")
	expectedDeep := []string{"a", "a/b", "a/b/c"}
	if !reflect.DeepEqual(deepTags, expectedDeep) {
		t.Errorf("Expected deep tags %v, got %v", expectedDeep, deepTags)
	}

	unifiedTags := ExtractTagsFromPath("refvault_media/cyberpunk/props/weapons/gun.png")
	expectedUnified := []string{"cyberpunk", "cyberpunk/props", "cyberpunk/props/weapons"}
	if !reflect.DeepEqual(unifiedTags, expectedUnified) {
		t.Errorf("Expected unified tags %v, got %v", expectedUnified, unifiedTags)
	}
}

func TestWriteAndReadJSONFile(t *testing.T) {
	tempDir := t.TempDir()
	filePath := filepath.Join(tempDir, "test.json")

	type Sample struct {
		Name  string `json:"name"`
		Count int    `json:"count"`
	}

	written := Sample{Name: "vault", Count: 42}
	if err := WriteJSONFile(filePath, written); err != nil {
		t.Fatalf("Failed writing json: %v", err)
	}

	var read Sample
	if err := ReadJSONFile(filePath, &read); err != nil {
		t.Fatalf("Failed reading json: %v", err)
	}

	if read != written {
		t.Errorf("Expected %v, got %v", written, read)
	}
}

func TestGetAndSaveLibraryConfig(t *testing.T) {
	tempDir := t.TempDir()

	cfg, err := GetLibraryConfig(tempDir)
	if err != nil {
		t.Fatalf("Failed getting default library config: %v", err)
	}
	if len(cfg.Fields) != 0 {
		t.Errorf("Expected empty default fields, got %d", len(cfg.Fields))
	}

	enabled := true
	newCfg := models.LibraryConfig{
		Groups: []models.AttributeGroup{
			{ID: "character", Name: "Character Design", Enabled: &enabled},
		},
		Fields: []models.LibraryConfigField{
			{Name: "genre", Type: "video", IsMulti: true, Values: []string{"rock", "pop"}},
			{Name: "body_type", Type: "folder", IsMulti: true, Values: []string{"Athletic", "Muscular"}, Group: "character"},
		},
	}
	if err := SaveLibraryConfig(tempDir, newCfg); err != nil {
		t.Fatalf("Failed saving library config: %v", err)
	}

	// Verify library.json is written into refvault_videos directory
	expectedPath := filepath.Join(tempDir, "refvault_videos", "library.json")
	if _, err := os.Stat(expectedPath); err != nil {
		t.Errorf("Expected library.json at %s, but stat failed: %v", expectedPath, err)
	}

	loaded, err := GetLibraryConfig(tempDir)
	if err != nil {
		t.Fatalf("Failed reloading config: %v", err)
	}
	if len(loaded.Fields) != 2 || len(loaded.Groups) != 1 || loaded.Groups[0].Name != "Character Design" {
		t.Errorf("Unexpected loaded config: %v", loaded)
	}

	// Test fallback reading from root library.json
	fallbackDir := t.TempDir()
	rootJson := filepath.Join(fallbackDir, "library.json")
	_ = WriteJSONFile(rootJson, newCfg)
	fallbackLoaded, err := GetLibraryConfig(fallbackDir)
	if err != nil {
		t.Fatalf("Failed loading fallback root config: %v", err)
	}
	if len(fallbackLoaded.Fields) != 2 || fallbackLoaded.Fields[0].Name != "genre" {
		t.Errorf("Unexpected fallback loaded config: %v", fallbackLoaded)
	}
}

func TestSyncAndGetCachedVideos(t *testing.T) {
	tempDir := t.TempDir()
	defer db.CloseVaultDb(tempDir)

	videoDir := filepath.Join(tempDir, "test-vid")
	clipsDir := filepath.Join(videoDir, "clips")
	_ = os.MkdirAll(clipsDir, 0755)
	_ = os.WriteFile(filepath.Join(videoDir, "main.mp4"), []byte("fake mp4 data"), 0644)
	_ = os.WriteFile(filepath.Join(videoDir, "metadata.json"), []byte(`{"title":"Test"}`), 0644)
	_ = os.WriteFile(filepath.Join(clipsDir, "scene_01.mp4"), []byte("clip mp4"), 0644)
	_ = os.WriteFile(filepath.Join(clipsDir, "scene_01.jpg"), []byte("clip thumbnail jpg"), 0644)

	if err := SyncVaultCache(tempDir); err != nil {
		t.Fatalf("SyncVaultCache failed: %v", err)
	}

	videos, err := GetCachedVideos(tempDir)
	if err != nil {
		t.Fatalf("GetCachedVideos failed: %v", err)
	}

	if len(videos) != 1 {
		t.Fatalf("Expected 1 video, got %d", len(videos))
	}
	if videos[0].RelativePath != "test-vid" {
		t.Errorf("Expected relative path test-vid, got %s", videos[0].RelativePath)
	}
	if len(videos[0].Clips) != 1 {
		t.Fatalf("Expected exactly 1 clip (scene_01.mp4), got %d", len(videos[0].Clips))
	}
	if videos[0].Clips[0].MediaPath != "test-vid/clips/scene_01.mp4" {
		t.Errorf("Expected clip path test-vid/clips/scene_01.mp4, got %s", videos[0].Clips[0].MediaPath)
	}
}

func TestSyncAndGetCachedMediaItems(t *testing.T) {
	tempDir := t.TempDir()
	defer db.CloseVaultDb(tempDir)

	mediaDir := filepath.Join(tempDir, "nature", "animals")
	_ = os.MkdirAll(mediaDir, 0755)
	_ = os.WriteFile(filepath.Join(mediaDir, "lion.jpg"), []byte("jpg content"), 0644)
	_ = os.WriteFile(filepath.Join(mediaDir, "clip.webm"), []byte("webm content"), 0644)

	if err := SyncMediaCache(tempDir); err != nil {
		t.Fatalf("SyncMediaCache failed: %v", err)
	}

	items, err := GetCachedMediaItems(tempDir)
	if err != nil {
		t.Fatalf("GetCachedMediaItems failed: %v", err)
	}

	if len(items) != 2 {
		t.Fatalf("Expected 2 media items, got %d", len(items))
	}
}

func TestChopVideoSegment(t *testing.T) {
	tempDir := t.TempDir()
	mainVideo := filepath.Join(tempDir, "main.mp4")
	outputClip := filepath.Join(tempDir, "clip.mp4")

	// Generate a 5s synthetic test video
	cmd := exec.Command(GetFFmpegPath(), "-nostdin", "-y", "-f", "lavfi", "-i", "testsrc=duration=5:size=320x240:rate=30", "-f", "lavfi", "-i", "sine=frequency=440:duration=5", mainVideo)
	if err := cmd.Run(); err != nil {
		t.Skipf("Skipping ChopVideoSegment test because ffmpeg test video generation failed: %v", err)
	}

	err := ChopVideoSegment(mainVideo, 1.0, 3.0, outputClip)
	if err != nil {
		t.Fatalf("ChopVideoSegment failed: %v", err)
	}

	stat, err := os.Stat(outputClip)
	if err != nil || stat.Size() == 0 {
		t.Fatalf("Expected non-empty output clip at %s", outputClip)
	}
}

func TestSyncSingleVideoCache(t *testing.T) {
	tempDir := t.TempDir()
	defer db.CloseVaultDb(tempDir)

	videoRelPath := "refvault_videos/test_vid"
	videoDirPath := filepath.Join(tempDir, filepath.FromSlash(videoRelPath))
	_ = os.MkdirAll(filepath.Join(videoDirPath, "clips"), 0755)

	mainVideo := filepath.Join(videoDirPath, "main.mp4")
	_ = os.WriteFile(mainVideo, []byte("fake video content"), 0644)

	clipVideo := filepath.Join(videoDirPath, "clips", "scene_01.mp4")
	_ = os.WriteFile(clipVideo, []byte("fake clip content"), 0644)

	clipsMeta := filepath.Join(videoDirPath, "clips.json")
	_ = os.WriteFile(clipsMeta, []byte(`{"scene_01":{"tags":["jump","action"]}}`), 0644)

	err := SyncSingleVideoCache(tempDir, videoRelPath)
	if err != nil {
		t.Fatalf("SyncSingleVideoCache failed: %v", err)
	}

	vid, err := GetSingleCachedVideo(tempDir, videoRelPath)
	if err != nil {
		t.Fatalf("GetSingleCachedVideo failed: %v", err)
	}
	if vid == nil {
		t.Fatalf("Expected video to be cached, got nil")
	}
	if len(vid.Clips) != 1 {
		t.Fatalf("Expected 1 clip, got %d", len(vid.Clips))
	}
	tags, ok := vid.Clips[0].Metadata["tags"].([]interface{})
	if !ok || len(tags) != 2 {
		t.Fatalf("Expected 2 tags on clip, got %v", vid.Clips[0].Metadata["tags"])
	}
}

func TestUpdateBoardsMediaPaths(t *testing.T) {
	tempDir := t.TempDir()
	boardsDir := filepath.Join(tempDir, "boards")
	_ = os.MkdirAll(boardsDir, 0755)

	path1 := "refvault_media/images/portrait.jpg"
	path2 := "refvault_media/images/character.png"
	pathOther := "refvault_media/images/unrelated.jpg"

	board := models.CanvasBoard{
		ID:        "main_board",
		Name:      "Main Board",
		CreatedAt: "2026-01-01T00:00:00Z",
		UpdatedAt: "2026-01-01T00:00:00Z",
		Viewport:  models.CanvasViewport{X: 0, Y: 0, Zoom: 1.0},
		Nodes: []models.CanvasNode{
			{
				ID:           "node-1",
				Type:         "image",
				RelativePath: &path1,
			},
			{
				ID:           "node-2",
				Type:         "image",
				RelativePath: &path2,
			},
			{
				ID:           "node-3",
				Type:         "image",
				RelativePath: &pathOther,
			},
			{
				ID:   "node-4",
				Type: "text",
			},
		},
	}

	boardData, _ := json.MarshalIndent(board, "", "  ")
	_ = os.WriteFile(filepath.Join(boardsDir, "main_board.json"), boardData, 0644)

	replacements := map[string]string{
		"refvault_media/images/portrait.jpg":  "refvault_media/images/people/portrait.jpg",
		"refvault_media/images/character.png": "refvault_media/images/people/character.png",
	}

	updatedCount, err := UpdateBoardsMediaPaths(tempDir, replacements)
	if err != nil {
		t.Fatalf("UpdateBoardsMediaPaths failed: %v", err)
	}
	if updatedCount != 1 {
		t.Fatalf("Expected 1 board updated, got %d", updatedCount)
	}

	// Verify the board contents on disk
	updatedData, err := os.ReadFile(filepath.Join(boardsDir, "main_board.json"))
	if err != nil {
		t.Fatalf("Failed reading updated board: %v", err)
	}

	var updatedBoard models.CanvasBoard
	_ = json.Unmarshal(updatedData, &updatedBoard)

	if *updatedBoard.Nodes[0].RelativePath != "refvault_media/images/people/portrait.jpg" {
		t.Errorf("Expected node-1 path updated, got %s", *updatedBoard.Nodes[0].RelativePath)
	}
	if *updatedBoard.Nodes[1].RelativePath != "refvault_media/images/people/character.png" {
		t.Errorf("Expected node-2 path updated, got %s", *updatedBoard.Nodes[1].RelativePath)
	}
	if *updatedBoard.Nodes[2].RelativePath != "refvault_media/images/unrelated.jpg" {
		t.Errorf("Expected node-3 path unchanged, got %s", *updatedBoard.Nodes[2].RelativePath)
	}
	if updatedBoard.Nodes[3].RelativePath != nil {
		t.Errorf("Expected node-4 RelativePath to remain nil")
	}
}

func TestUpdateBoardsFolderPrefix(t *testing.T) {
	tempDir := t.TempDir()
	boardsDir := filepath.Join(tempDir, "boards")
	_ = os.MkdirAll(boardsDir, 0755)

	path1 := "refvault_media/concepts/hero.png"
	path2 := "refVault_Media/concepts/sub/villain.png"
	path3 := "refvault_media/reference/tree.png"

	board := models.CanvasBoard{
		ID:        "concept_board",
		Name:      "Concepts",
		CreatedAt: "2026-01-01T00:00:00Z",
		UpdatedAt: "2026-01-01T00:00:00Z",
		Nodes: []models.CanvasNode{
			{ID: "n1", Type: "image", RelativePath: &path1},
			{ID: "n2", Type: "image", RelativePath: &path2},
			{ID: "n3", Type: "image", RelativePath: &path3},
		},
	}

	boardData, _ := json.MarshalIndent(board, "", "  ")
	_ = os.WriteFile(filepath.Join(boardsDir, "concept_board.json"), boardData, 0644)

	updatedCount, err := UpdateBoardsFolderPrefix(tempDir, "concepts", "character_designs")
	if err != nil {
		t.Fatalf("UpdateBoardsFolderPrefix failed: %v", err)
	}
	if updatedCount != 1 {
		t.Fatalf("Expected 1 board updated, got %d", updatedCount)
	}

	updatedData, _ := os.ReadFile(filepath.Join(boardsDir, "concept_board.json"))
	var updatedBoard models.CanvasBoard
	_ = json.Unmarshal(updatedData, &updatedBoard)

	if *updatedBoard.Nodes[0].RelativePath != "refvault_media/character_designs/hero.png" {
		t.Errorf("Expected node 1 updated, got %s", *updatedBoard.Nodes[0].RelativePath)
	}
	if *updatedBoard.Nodes[1].RelativePath != "refVault_Media/character_designs/sub/villain.png" {
		t.Errorf("Expected node 2 updated, got %s", *updatedBoard.Nodes[1].RelativePath)
	}
	if *updatedBoard.Nodes[2].RelativePath != "refvault_media/reference/tree.png" {
		t.Errorf("Expected node 3 untouched, got %s", *updatedBoard.Nodes[2].RelativePath)
	}
}

func TestBatchMoveAndRenameUpdatesBoards(t *testing.T) {
	tempDir := t.TempDir()
	defer db.CloseVaultDb(tempDir)
	mBase := filepath.Join(tempDir, "refvault_media")
	_ = os.MkdirAll(mBase, 0755)

	// Create test image files
	_ = os.WriteFile(filepath.Join(mBase, "item1.jpg"), []byte("data1"), 0644)
	_ = os.WriteFile(filepath.Join(mBase, "item2.png"), []byte("data2"), 0644)

	// Create a moodboard referencing item1.jpg and item2.png
	boardsDir := filepath.Join(tempDir, "boards")
	_ = os.MkdirAll(boardsDir, 0755)

	rel1 := "refvault_media/item1.jpg"
	rel2 := "refvault_media/item2.png"
	board := models.CanvasBoard{
		ID:        "main_board",
		Name:      "Main Board",
		CreatedAt: "2026-01-01T00:00:00Z",
		UpdatedAt: "2026-01-01T00:00:00Z",
		Nodes: []models.CanvasNode{
			{ID: "n1", Type: "image", RelativePath: &rel1},
			{ID: "n2", Type: "image", RelativePath: &rel2},
		},
	}
	bData, _ := json.MarshalIndent(board, "", "  ")
	_ = os.WriteFile(filepath.Join(boardsDir, "main_board.json"), bData, 0644)

	// 1. BatchMoveMedia
	movedCount, _, err := BatchMoveMedia(tempDir, models.BatchMoveMediaRequest{
		RootPath: tempDir,
		MediaRelativePaths: []string{
			"refvault_media/item1.jpg",
			"refvault_media/item2.png",
		},
		TargetCategory: "props",
	})
	if err != nil {
		t.Fatalf("BatchMoveMedia failed: %v", err)
	}
	if movedCount != 2 {
		t.Fatalf("Expected 2 moved items, got %d", movedCount)
	}

	// Verify board was updated
	bDataAfterMove, _ := os.ReadFile(filepath.Join(boardsDir, "main_board.json"))
	var boardAfterMove models.CanvasBoard
	_ = json.Unmarshal(bDataAfterMove, &boardAfterMove)

	if *boardAfterMove.Nodes[0].RelativePath != "refvault_media/props/item1.jpg" {
		t.Errorf("Expected node 0 updated to props/item1.jpg, got %s", *boardAfterMove.Nodes[0].RelativePath)
	}
	if *boardAfterMove.Nodes[1].RelativePath != "refvault_media/props/item2.png" {
		t.Errorf("Expected node 1 updated to props/item2.png, got %s", *boardAfterMove.Nodes[1].RelativePath)
	}

	// 2. RenameMediaFolder
	_, _, _, err = RenameMediaFolder(tempDir, models.RenameMediaFolderRequest{
		RootPath:      tempDir,
		FolderPath:    "props",
		NewFolderName: "weapons",
	})
	if err != nil {
		t.Fatalf("RenameMediaFolder failed: %v", err)
	}

	// Verify board was updated to weapons
	bDataAfterRename, _ := os.ReadFile(filepath.Join(boardsDir, "main_board.json"))
	var boardAfterRename models.CanvasBoard
	_ = json.Unmarshal(bDataAfterRename, &boardAfterRename)

	if *boardAfterRename.Nodes[0].RelativePath != "refvault_media/weapons/item1.jpg" {
		t.Errorf("Expected node 0 updated to weapons/item1.jpg, got %s", *boardAfterRename.Nodes[0].RelativePath)
	}
	if *boardAfterRename.Nodes[1].RelativePath != "refvault_media/weapons/item2.png" {
		t.Errorf("Expected node 1 updated to weapons/item2.png, got %s", *boardAfterRename.Nodes[1].RelativePath)
	}

	// 3. DeleteMediaFolder with move_to_parent
	_, _, err = DeleteMediaFolder(tempDir, models.DeleteMediaFolderRequest{
		RootPath:   tempDir,
		FolderPath: "weapons",
		Mode:       "move_to_parent",
	})
	if err != nil {
		t.Fatalf("DeleteMediaFolder failed: %v", err)
	}

	// Verify board was updated back to refvault_media/item1.jpg
	bDataAfterDelete, _ := os.ReadFile(filepath.Join(boardsDir, "main_board.json"))
	var boardAfterDelete models.CanvasBoard
	_ = json.Unmarshal(bDataAfterDelete, &boardAfterDelete)

	if *boardAfterDelete.Nodes[0].RelativePath != "refvault_media/item1.jpg" {
		t.Errorf("Expected node 0 updated back to item1.jpg, got %s", *boardAfterDelete.Nodes[0].RelativePath)
	}
}

func TestFolderMetadataWithCustomAttributesAndIsLeaf(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "rv_folder_attrs_*")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(tempDir)

	mBase := GetMediaBaseDir(tempDir)
	_ = os.MkdirAll(filepath.Join(mBase, "ethnicity", "asian", "aiko_model"), 0755)

	// Write custom attributes to leaf folder
	meta := models.FolderMetadata{
		Description: "Aiko dynamic pose references",
		Sources: []models.FolderSource{
			{ID: "s1", Title: "ArtStation", URL: "https://artstation.com"},
		},
		Attributes: map[string]interface{}{
			"Body Type": []interface{}{"Athletic", "Muscular"},
			"Height":    "175cm",
			"Pose Type": []interface{}{"Dynamic Action", "Standing"},
		},
		EnabledGroups: []string{"character"},
	}

	savedMeta, err := WriteFolderMeta(tempDir, "ethnicity/asian/aiko_model", meta)
	if err != nil {
		t.Fatalf("WriteFolderMeta failed: %v", err)
	}
	if savedMeta == nil || len(savedMeta.Attributes) != 3 || len(savedMeta.EnabledGroups) != 1 {
		t.Fatalf("Expected 3 attributes and 1 enabled group saved, got %v", savedMeta)
	}

	// Read it back
	loadedMeta, err := ReadFolderMeta(tempDir, "ethnicity/asian/aiko_model")
	if err != nil {
		t.Fatalf("ReadFolderMeta failed: %v", err)
	}
	if loadedMeta.Description != "Aiko dynamic pose references" {
		t.Errorf("Description mismatch: %s", loadedMeta.Description)
	}
	if len(loadedMeta.EnabledGroups) != 1 || loadedMeta.EnabledGroups[0] != "character" {
		t.Errorf("EnabledGroups mismatch: %v", loadedMeta.EnabledGroups)
	}
	if loadedMeta.Attributes["Height"] != "175cm" {
		t.Errorf("Attribute Height mismatch: %v", loadedMeta.Attributes["Height"])
	}

	// Scan tree and verify IsLeaf and Attributes on nodes
	tree, _, _, err := GetMediaFolderTree(tempDir)
	if err != nil {
		t.Fatalf("GetMediaFolderTree failed: %v", err)
	}
	if len(tree) != 1 {
		t.Fatalf("Expected 1 root node (ethnicity), got %d", len(tree))
	}

	ethnicityNode := tree[0]
	if ethnicityNode.IsLeaf {
		t.Errorf("ethnicity node should NOT be leaf")
	}

	if len(ethnicityNode.Subfolders) != 1 {
		t.Fatalf("Expected 1 subfolder (asian), got %d", len(ethnicityNode.Subfolders))
	}
	asianNode := ethnicityNode.Subfolders[0]
	if asianNode.IsLeaf {
		t.Errorf("asian node should NOT be leaf")
	}

	if len(asianNode.Subfolders) != 1 {
		t.Fatalf("Expected 1 subfolder (aiko_model), got %d", len(asianNode.Subfolders))
	}
	aikoNode := asianNode.Subfolders[0]
	if !aikoNode.IsLeaf {
		t.Errorf("aiko_model node SHOULD be a leaf folder (IsLeaf=true)")
	}
	if !aikoNode.HasMetadata {
		t.Errorf("aiko_model node should have HasMetadata=true")
	}
	if aikoNode.Attributes == nil || aikoNode.Attributes["Height"] != "175cm" {
		t.Errorf("aiko_model Attributes mismatch: %v", aikoNode.Attributes)
	}
}



