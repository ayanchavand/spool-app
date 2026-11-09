package routes

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func setupTestServer(t *testing.T) (*chi.Mux, string) {
	tempDir := t.TempDir()
	t.Cleanup(func() {
		db.CloseVaultDb(tempDir)
	})
	r := chi.NewRouter()
	RegisterRoutes(r, tempDir)
	return r, tempDir
}

func TestValidateEndpoint(t *testing.T) {
	r, tempDir := setupTestServer(t)

	reqBody, _ := json.Marshal(models.ValidateLibraryRootRequest{RootPath: tempDir})
	req := httptest.NewRequest("POST", "/api/library/validate", bytes.NewBuffer(reqBody))
	req.Header.Set("Content-Type", "application/json")

	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected status 200, got %d. Body: %s", w.Code, w.Body.String())
	}
}

func TestInitLibraryEndpoint(t *testing.T) {
	r, tempDir := setupTestServer(t)

	reqBody, _ := json.Marshal(models.InitLibraryRequest{TargetPath: tempDir})
	req := httptest.NewRequest("POST", "/api/library/init", bytes.NewBuffer(reqBody))
	req.Header.Set("Content-Type", "application/json")

	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected status 200, got %d", w.Code)
	}

	videoDir := filepath.Join(tempDir, "refvault_videos")
	if _, err := os.Stat(videoDir); err != nil {
		t.Errorf("Expected video directory refvault_videos to exist")
	}
}

func TestLibraryConfigEndpoints(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// GET config
	req := httptest.NewRequest("GET", "/api/library/config?rootPath="+tempDir, nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for GET /api/library/config, got %d", w.Code)
	}

	// POST config (Node server allows POST for reading config as well)
	postReqBody, _ := json.Marshal(models.GetLibraryConfigRequest{RootPath: tempDir})
	postReq := httptest.NewRequest("POST", "/api/library/config", bytes.NewBuffer(postReqBody))
	postReq.Header.Set("Content-Type", "application/json")
	postW := httptest.NewRecorder()
	r.ServeHTTP(postW, postReq)

	if postW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for POST /api/library/config, got %d", postW.Code)
	}

	// PUT config
	newCfg := models.LibraryConfig{
		Fields: []models.LibraryConfigField{
			{Name: "genre", Type: "video", IsMulti: false, Values: []string{"action", "comedy"}},
		},
	}
	putBody, _ := json.Marshal(models.PutLibraryConfigRequest{
		RootPath: tempDir,
		Config:   newCfg,
	})
	putReq := httptest.NewRequest("PUT", "/api/library/config", bytes.NewBuffer(putBody))
	putReq.Header.Set("Content-Type", "application/json")

	putW := httptest.NewRecorder()
	r.ServeHTTP(putW, putReq)

	if putW.Code != http.StatusOK {
		t.Fatalf("Expected PUT status 200, got %d", putW.Code)
	}
}

func TestScanLibraryAndVideosDetailEndpoints(t *testing.T) {
	r, tempDir := setupTestServer(t)

	vidDir := filepath.Join(tempDir, "refvault_videos", "sample-video")
	_ = os.MkdirAll(filepath.Join(vidDir, "clips"), 0755)
	_ = os.WriteFile(filepath.Join(vidDir, "main.mp4"), []byte("mp4 dummy content"), 0644)
	_ = os.WriteFile(filepath.Join(vidDir, "metadata.json"), []byte(`{"title":"Sample"}`), 0644)

	// POST /api/library/scan
	scanBody, _ := json.Marshal(models.ScanLibraryRequest{RootPath: tempDir})
	scanReq := httptest.NewRequest("POST", "/api/library/scan", bytes.NewBuffer(scanBody))
	scanReq.Header.Set("Content-Type", "application/json")

	scanW := httptest.NewRecorder()
	r.ServeHTTP(scanW, scanReq)

	if scanW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for scan, got %d", scanW.Code)
	}

	// POST /api/videos/detail
	detailBody, _ := json.Marshal(models.GetVideoDetailRequest{
		RootPath:          tempDir,
		VideoRelativePath: "refvault_videos/sample-video",
	})
	detailReq := httptest.NewRequest("POST", "/api/videos/detail", bytes.NewBuffer(detailBody))
	detailReq.Header.Set("Content-Type", "application/json")

	detailW := httptest.NewRecorder()
	r.ServeHTTP(detailW, detailReq)

	if detailW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for POST /api/videos/detail, got %d. Body: %s", detailW.Code, detailW.Body.String())
	}
}

func TestMediaScanAndCategorizeEndpoints(t *testing.T) {
	r, tempDir := setupTestServer(t)

	imgDir := filepath.Join(tempDir, "refvault_media")
	_ = os.MkdirAll(imgDir, 0755)
	_ = os.WriteFile(filepath.Join(imgDir, "photo.jpg"), []byte("jpeg image data"), 0644)

	// POST /api/media/scan
	scanBody, _ := json.Marshal(models.ScanMediaRequest{RootPath: tempDir})
	scanReq := httptest.NewRequest("POST", "/api/media/scan", bytes.NewBuffer(scanBody))
	scanReq.Header.Set("Content-Type", "application/json")

	scanW := httptest.NewRecorder()
	r.ServeHTTP(scanW, scanReq)

	if scanW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for POST /api/media/scan, got %d", scanW.Code)
	}

	// POST /api/media/categorize
	cat := "favorites"
	catBody, _ := json.Marshal(models.CategorizeMediaRequest{
		RootPath:          tempDir,
		MediaRelativePath: "refvault_media/photo.jpg",
		Category:          &cat,
	})
	catReq := httptest.NewRequest("POST", "/api/media/categorize", bytes.NewBuffer(catBody))
	catReq.Header.Set("Content-Type", "application/json")

	catW := httptest.NewRecorder()
	r.ServeHTTP(catW, catReq)

	if catW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for POST /api/media/categorize, got %d. Body: %s", catW.Code, catW.Body.String())
	}

	catPath := filepath.Join(tempDir, "refvault_media", "favorites", "photo.jpg")
	if _, err := os.Stat(catPath); err != nil {
		t.Errorf("Expected categorized file to exist at %s", catPath)
	}

	// Test file collision: create another refvault_media/photo.jpg and categorize it to "favorites"
	secondPhotoPath := filepath.Join(tempDir, "refvault_media", "photo.jpg")
	_ = os.WriteFile(secondPhotoPath, []byte("second photo content"), 0644)

	catBody2, _ := json.Marshal(models.CategorizeMediaRequest{
		RootPath:          tempDir,
		MediaRelativePath: "refvault_media/photo.jpg",
		Category:          &cat,
	})
	catReq2 := httptest.NewRequest("POST", "/api/media/categorize", bytes.NewBuffer(catBody2))
	catReq2.Header.Set("Content-Type", "application/json")

	catW2 := httptest.NewRecorder()
	r.ServeHTTP(catW2, catReq2)

	if catW2.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for duplicate file categorization, got %d. Body: %s", catW2.Code, catW2.Body.String())
	}

	var catResp2 models.CategorizeMediaResponse
	_ = json.Unmarshal(catW2.Body.Bytes(), &catResp2)
	if catResp2.NewRelativePath != "refvault_media/favorites/photo_1.jpg" {
		t.Errorf("Expected NewRelativePath to be refvault_media/favorites/photo_1.jpg, got %s", catResp2.NewRelativePath)
	}

	catPath2 := filepath.Join(tempDir, "refvault_media", "favorites", "photo_1.jpg")
	if _, err := os.Stat(catPath2); err != nil {
		t.Errorf("Expected auto-incremented file to exist at %s", catPath2)
	}
}

func TestVideosPlaceholderAndUploadDeleteEndpoints(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// POST /api/videos/create-placeholder
	createBody, _ := json.Marshal(models.CreateVideoPlaceholderRequest{
		RootPath: tempDir,
		Title:    "My New Video",
	})
	createReq := httptest.NewRequest("POST", "/api/videos/create-placeholder", bytes.NewBuffer(createBody))
	createReq.Header.Set("Content-Type", "application/json")

	createW := httptest.NewRecorder()
	r.ServeHTTP(createW, createReq)

	if createW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for create-placeholder, got %d", createW.Code)
	}

	var createResp models.CreateVideoPlaceholderResponse
	_ = json.Unmarshal(createW.Body.Bytes(), &createResp)
	if createResp.VideoRelativePath != "refvault_videos/my-new-video" {
		t.Errorf("Expected folder refvault_videos/my-new-video, got %s", createResp.VideoRelativePath)
	}

	// POST /api/videos/delete
	delBody, _ := json.Marshal(models.DeleteVideoRequest{
		RootPath:          tempDir,
		VideoRelativePath: "refvault_videos/my-new-video",
	})
	delReq := httptest.NewRequest("POST", "/api/videos/delete", bytes.NewBuffer(delBody))
	delReq.Header.Set("Content-Type", "application/json")

	delW := httptest.NewRecorder()
	r.ServeHTTP(delW, delReq)

	if delW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for video delete, got %d", delW.Code)
	}
}

func TestMediaFileStreamingAndSecurity(t *testing.T) {
	r, tempDir := setupTestServer(t)

	fileContent := "hello media stream"
	filePath := filepath.Join(tempDir, "sample.mp4")
	_ = os.WriteFile(filePath, []byte(fileContent), 0644)

	// GET /api/media
	req := httptest.NewRequest("GET", "/api/media?rootPath="+tempDir+"&mediaPath=sample.mp4", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for GET /api/media, got %d", w.Code)
	}

	// Path traversal attempt
	badReq := httptest.NewRequest("GET", "/api/media?rootPath="+tempDir+"&mediaPath=../etc/passwd", nil)
	badW := httptest.NewRecorder()
	r.ServeHTTP(badW, badReq)

	if badW.Code != http.StatusBadRequest {
		t.Errorf("Expected status 400 Bad Request for path traversal attempt, got %d", badW.Code)
	}

	// Unsupported extension attempt
	txtPath := filepath.Join(tempDir, "secret.txt")
	_ = os.WriteFile(txtPath, []byte("secret content"), 0644)
	unsupportedReq := httptest.NewRequest("GET", "/api/media?rootPath="+tempDir+"&mediaPath=secret.txt", nil)
	unsupportedW := httptest.NewRecorder()
	r.ServeHTTP(unsupportedW, unsupportedReq)

	if unsupportedW.Code != http.StatusBadRequest {
		t.Errorf("Expected status 400 Bad Request for unsupported file extension, got %d", unsupportedW.Code)
	}
}

func TestDeleteVideoRootProtection(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// Attempting to delete with empty videoRelativePath
	delBody, _ := json.Marshal(models.DeleteVideoRequest{
		RootPath:          tempDir,
		VideoRelativePath: "",
	})
	delReq := httptest.NewRequest("POST", "/api/videos/delete", bytes.NewBuffer(delBody))
	delReq.Header.Set("Content-Type", "application/json")

	delW := httptest.NewRecorder()
	r.ServeHTTP(delW, delReq)

	if delW.Code != http.StatusBadRequest {
		t.Fatalf("Expected status 400 for empty videoRelativePath delete attempt, got %d", delW.Code)
	}

	// Verify tempDir still exists
	if _, err := os.Stat(tempDir); err != nil {
		t.Fatalf("Library root directory was deleted by delete request!")
	}
}

func TestPutClipMetadataNonExistentClip(t *testing.T) {
	r, tempDir := setupTestServer(t)

	putBody, _ := json.Marshal(models.PutClipMetadataRequest{
		RootPath:          tempDir,
		VideoRelativePath: "sample-video",
		ClipMediaPath:     "sample-video/clips/scene_01.mp4",
		Metadata:          map[string]interface{}{"tags": []string{"action"}},
	})
	putReq := httptest.NewRequest("PUT", "/api/clips/metadata", bytes.NewBuffer(putBody))
	putReq.Header.Set("Content-Type", "application/json")

	putW := httptest.NewRecorder()
	r.ServeHTTP(putW, putReq)

	if putW.Code != http.StatusNotFound {
		t.Fatalf("Expected status 404 for non-existent clip metadata update, got %d", putW.Code)
	}
}

func TestDeleteMainVideoOnly(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// Create test video folder structure
	vidDir := filepath.Join(tempDir, "refvault_videos", "test_video")
	clipsDir := filepath.Join(vidDir, "clips")
	_ = os.MkdirAll(clipsDir, 0755)

	mainMP4 := filepath.Join(vidDir, "main.mp4")
	clipMP4 := filepath.Join(clipsDir, "scene_01.mp4")
	metaJSON := filepath.Join(vidDir, "metadata.json")

	_ = os.WriteFile(mainMP4, []byte("fake mp4 main video data"), 0644)
	_ = os.WriteFile(clipMP4, []byte("fake mp4 clip data"), 0644)
	_ = os.WriteFile(metaJSON, []byte(`{"title":"Test Video"}`), 0644)

	videoRel := "refvault_videos/test_video"

	// Call POST /api/videos/delete with deleteMainVideoOnly: true
	delBody, _ := json.Marshal(models.DeleteVideoRequest{
		RootPath:            tempDir,
		VideoRelativePath:   videoRel,
		DeleteMainVideoOnly: true,
	})
	delReq := httptest.NewRequest("POST", "/api/videos/delete", bytes.NewBuffer(delBody))
	delReq.Header.Set("Content-Type", "application/json")

	delW := httptest.NewRecorder()
	r.ServeHTTP(delW, delReq)

	if delW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for deleteMainVideoOnly, got %d. Body: %s", delW.Code, delW.Body.String())
	}

	var delResp models.DeleteVideoResponse
	_ = json.Unmarshal(delW.Body.Bytes(), &delResp)
	if !delResp.Success || !delResp.DeletedMainVideoOnly {
		t.Fatalf("Expected success=true and deletedMainVideoOnly=true, got %+v", delResp)
	}

	// Verify main.mp4 is gone
	if _, err := os.Stat(mainMP4); !os.IsNotExist(err) {
		t.Errorf("Expected main.mp4 to be deleted, but it still exists")
	}

	// Verify clip and metadata.json are still preserved
	if _, err := os.Stat(clipMP4); os.IsNotExist(err) {
		t.Errorf("Expected clip scene_01.mp4 to be preserved, but it was deleted")
	}
	if _, err := os.Stat(metaJSON); os.IsNotExist(err) {
		t.Errorf("Expected metadata.json to be preserved, but it was deleted")
	}

	// Verify POST /api/videos/detail returns HasMainVideo = false
	detailBody, _ := json.Marshal(models.GetVideoDetailRequest{
		RootPath:          tempDir,
		VideoRelativePath: videoRel,
	})
	detailReq := httptest.NewRequest("POST", "/api/videos/detail", bytes.NewBuffer(detailBody))
	detailReq.Header.Set("Content-Type", "application/json")

	detailW := httptest.NewRecorder()
	r.ServeHTTP(detailW, detailReq)

	if detailW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for video detail after deleting main video, got %d", detailW.Code)
	}

	var detailResp models.GetVideoDetailResponse
	_ = json.Unmarshal(detailW.Body.Bytes(), &detailResp)

	if detailResp.Video.HasMainVideo {
		t.Errorf("Expected HasMainVideo to be false, got true")
	}
	if len(detailResp.Video.Clips) == 0 {
		t.Errorf("Expected clips to be present in detail, got empty clips")
	}
}

func TestMediaOrganizerEndpoints(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// 1. Test POST /api/media/folder/create
	createBody, _ := json.Marshal(models.CreateMediaFolderRequest{
		RootPath:   tempDir,
		FolderName: "character_designs",
	})
	createReq := httptest.NewRequest("POST", "/api/media/folder/create", bytes.NewBuffer(createBody))
	createReq.Header.Set("Content-Type", "application/json")
	createW := httptest.NewRecorder()
	r.ServeHTTP(createW, createReq)

	if createW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for folder create, got %d: %s", createW.Code, createW.Body.String())
	}

	var createResp models.CreateMediaFolderResponse
	_ = json.Unmarshal(createW.Body.Bytes(), &createResp)
	if createResp.FolderPath != "character_designs" {
		t.Errorf("Expected FolderPath 'character_designs', got '%s'", createResp.FolderPath)
	}

	// 2. Add sample media files into refvault_media/
	img1 := filepath.Join(tempDir, "refvault_media", "hero.jpg")
	_ = os.WriteFile(img1, []byte("hero image data"), 0644)
	_ = services.WriteSidecar(img1, &services.SidecarMetadata{Tags: []string{"hero", "warrior"}})

	img2 := filepath.Join(tempDir, "refvault_media", "villain.png")
	_ = os.WriteFile(img2, []byte("villain image data"), 0644)

	// Scan media first
	scanBody, _ := json.Marshal(models.ScanMediaRequest{RootPath: tempDir, Force: true})
	scanReq := httptest.NewRequest("POST", "/api/media/scan", bytes.NewBuffer(scanBody))
	scanReq.Header.Set("Content-Type", "application/json")
	scanW := httptest.NewRecorder()
	r.ServeHTTP(scanW, scanReq)

	// 3. Test GET /api/media/folders
	treeReq := httptest.NewRequest("GET", "/api/media/folders?rootPath="+tempDir, nil)
	treeW := httptest.NewRecorder()
	r.ServeHTTP(treeW, treeReq)

	if treeW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for GET /api/media/folders, got %d", treeW.Code)
	}
	var treeResp models.GetMediaFoldersResponse
	_ = json.Unmarshal(treeW.Body.Bytes(), &treeResp)
	if len(treeResp.Folders) == 0 {
		t.Fatalf("Expected folders in tree response")
	}

	// 3.5 Create a moodboard referencing hero.jpg and villain.png to verify board updates
	boardsDir := filepath.Join(tempDir, "boards")
	_ = os.MkdirAll(boardsDir, 0755)
	boardHeroPath := "refvault_media/hero.jpg"
	boardVillainPath := "refvault_media/villain.png"
	boardData, _ := json.MarshalIndent(models.CanvasBoard{
		ID:        "test_board",
		Name:      "Test Board",
		CreatedAt: "2026-01-01T00:00:00Z",
		UpdatedAt: "2026-01-01T00:00:00Z",
		Nodes: []models.CanvasNode{
			{ID: "node-hero", Type: "image", RelativePath: &boardHeroPath},
			{ID: "node-villain", Type: "image", RelativePath: &boardVillainPath},
		},
	}, "", "  ")
	_ = os.WriteFile(filepath.Join(boardsDir, "test_board.json"), boardData, 0644)

	// 4. Test POST /api/media/batch-move
	moveBody, _ := json.Marshal(models.BatchMoveMediaRequest{
		RootPath: tempDir,
		MediaRelativePaths: []string{
			"refvault_media/hero.jpg",
			"refvault_media/villain.png",
		},
		TargetCategory: "character_designs",
	})
	moveReq := httptest.NewRequest("POST", "/api/media/batch-move", bytes.NewBuffer(moveBody))
	moveReq.Header.Set("Content-Type", "application/json")
	moveW := httptest.NewRecorder()
	r.ServeHTTP(moveW, moveReq)

	if moveW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for batch-move, got %d: %s", moveW.Code, moveW.Body.String())
	}
	var moveResp models.BatchMoveMediaResponse
	_ = json.Unmarshal(moveW.Body.Bytes(), &moveResp)
	if moveResp.MovedCount != 2 {
		t.Errorf("Expected 2 moved items, got %d", moveResp.MovedCount)
	}

	// Verify hero.jpg moved on disk to character_designs
	destHero := filepath.Join(tempDir, "refvault_media", "character_designs", "hero.jpg")
	if _, err := os.Stat(destHero); err != nil {
		t.Errorf("hero.jpg not found in character_designs")
	}
	if _, err := os.Stat(services.GetSidecarPath(destHero)); err != nil {
		t.Errorf("hero sidecar not found in character_designs: %v", err)
	}

	// Verify moodboard was updated after batch-move
	boardPostMoveBytes, _ := os.ReadFile(filepath.Join(boardsDir, "test_board.json"))
	var boardPostMove models.CanvasBoard
	_ = json.Unmarshal(boardPostMoveBytes, &boardPostMove)
	if *boardPostMove.Nodes[0].RelativePath != "refvault_media/character_designs/hero.jpg" {
		t.Errorf("Expected board hero node updated to character_designs/hero.jpg, got %s", *boardPostMove.Nodes[0].RelativePath)
	}
	if *boardPostMove.Nodes[1].RelativePath != "refvault_media/character_designs/villain.png" {
		t.Errorf("Expected board villain node updated to character_designs/villain.png, got %s", *boardPostMove.Nodes[1].RelativePath)
	}

	// 5. Test POST /api/media/folder/rename
	renameBody, _ := json.Marshal(models.RenameMediaFolderRequest{
		RootPath:      tempDir,
		FolderPath:    "character_designs",
		NewFolderName: "characters",
	})
	renameReq := httptest.NewRequest("POST", "/api/media/folder/rename", bytes.NewBuffer(renameBody))
	renameReq.Header.Set("Content-Type", "application/json")
	renameW := httptest.NewRecorder()
	r.ServeHTTP(renameW, renameReq)

	if renameW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for folder rename, got %d: %s", renameW.Code, renameW.Body.String())
	}
	if _, err := os.Stat(filepath.Join(tempDir, "refvault_media", "characters", "hero.jpg")); err != nil {
		t.Errorf("hero.jpg not found in renamed folder characters")
	}

	// Verify moodboard was updated after folder rename
	boardPostRenameBytes, _ := os.ReadFile(filepath.Join(boardsDir, "test_board.json"))
	var boardPostRename models.CanvasBoard
	_ = json.Unmarshal(boardPostRenameBytes, &boardPostRename)
	if *boardPostRename.Nodes[0].RelativePath != "refvault_media/characters/hero.jpg" {
		t.Errorf("Expected board hero node updated to characters/hero.jpg, got %s", *boardPostRename.Nodes[0].RelativePath)
	}
	if *boardPostRename.Nodes[1].RelativePath != "refvault_media/characters/villain.png" {
		t.Errorf("Expected board villain node updated to characters/villain.png, got %s", *boardPostRename.Nodes[1].RelativePath)
	}

	// 6. Test POST /api/media/folder/delete with "move_to_parent"
	delBody, _ := json.Marshal(models.DeleteMediaFolderRequest{
		RootPath:   tempDir,
		FolderPath: "characters",
		Mode:       "move_to_parent",
	})
	delReq := httptest.NewRequest("POST", "/api/media/folder/delete", bytes.NewBuffer(delBody))
	delReq.Header.Set("Content-Type", "application/json")
	delW := httptest.NewRecorder()
	r.ServeHTTP(delW, delReq)

	if delW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for folder delete (move_to_parent), got %d: %s", delW.Code, delW.Body.String())
	}
	// Files should be back in refvault_media/
	if _, err := os.Stat(filepath.Join(tempDir, "refvault_media", "hero.jpg")); err != nil {
		t.Errorf("Expected hero.jpg to be moved to parent media root folder")
	}

	// Verify moodboard was updated after folder delete (move_to_parent)
	boardPostDeleteBytes, _ := os.ReadFile(filepath.Join(boardsDir, "test_board.json"))
	var boardPostDelete models.CanvasBoard
	_ = json.Unmarshal(boardPostDeleteBytes, &boardPostDelete)
	if *boardPostDelete.Nodes[0].RelativePath != "refvault_media/hero.jpg" {
		t.Errorf("Expected board hero node updated back to hero.jpg, got %s", *boardPostDelete.Nodes[0].RelativePath)
	}

	// 7. Test POST /api/media/batch-delete
	batchDelBody, _ := json.Marshal(models.BatchDeleteMediaRequest{
		RootPath: tempDir,
		MediaRelativePaths: []string{
			"refvault_media/hero.jpg",
			"refvault_media/villain.png",
		},
	})
	batchDelReq := httptest.NewRequest("POST", "/api/media/batch-delete", bytes.NewBuffer(batchDelBody))
	batchDelReq.Header.Set("Content-Type", "application/json")
	batchDelW := httptest.NewRecorder()
	r.ServeHTTP(batchDelW, batchDelReq)

	if batchDelW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for batch-delete, got %d: %s", batchDelW.Code, batchDelW.Body.String())
	}

	// 8. Test POST /api/media/clean-orphans
	orphanSidecar := filepath.Join(tempDir, "refvault_media", "nonexistent.jpg.json")
	_ = os.WriteFile(orphanSidecar, []byte(`{"tags":["orphan"]}`), 0644)
	cleanBody, _ := json.Marshal(models.CleanOrphansRequest{RootPath: tempDir})
	cleanReq := httptest.NewRequest("POST", "/api/media/clean-orphans", bytes.NewBuffer(cleanBody))
	cleanReq.Header.Set("Content-Type", "application/json")
	cleanW := httptest.NewRecorder()
	r.ServeHTTP(cleanW, cleanReq)

	if cleanW.Code != http.StatusOK {
		t.Fatalf("Expected status 200 for clean-orphans, got %d", cleanW.Code)
	}
	if _, err := os.Stat(orphanSidecar); !os.IsNotExist(err) {
		t.Errorf("Expected orphan sidecar to be removed")
	}
}

func TestBlenderBridgeEndpoints(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// 1. Check initial status
	statusReq := httptest.NewRequest("GET", "/api/blender/status", nil)
	statusW := httptest.NewRecorder()
	r.ServeHTTP(statusW, statusReq)
	if statusW.Code != http.StatusOK {
		t.Fatalf("Expected 200 for /api/blender/status, got %d", statusW.Code)
	}

	// 2. Test POST /api/blender/heartbeat
	hbReq := httptest.NewRequest("POST", "/api/blender/heartbeat", bytes.NewBufferString("{}"))
	hbReq.Header.Set("Content-Type", "application/json")
	hbW := httptest.NewRecorder()
	r.ServeHTTP(hbW, hbReq)
	if hbW.Code != http.StatusOK {
		t.Fatalf("Expected 200 for /api/blender/heartbeat, got %d", hbW.Code)
	}

	// 3. Test POST /api/blender/send
	sendBody, _ := json.Marshal(models.BlenderSendRequest{
		RootPath:   tempDir,
		MediaPath:  "refvault_media/concept_art.png",
		Title:      "Concept Art 1",
		MediaType:  "image",
		ImportMode: "PLANE",
	})
	sendReq := httptest.NewRequest("POST", "/api/blender/send", bytes.NewBuffer(sendBody))
	sendReq.Header.Set("Content-Type", "application/json")
	sendW := httptest.NewRecorder()
	r.ServeHTTP(sendW, sendReq)
	if sendW.Code != http.StatusOK {
		t.Fatalf("Expected 200 for /api/blender/send, got %d", sendW.Code)
	}

	var sendResp models.BlenderSendResponse
	_ = json.Unmarshal(sendW.Body.Bytes(), &sendResp)
	if !sendResp.Success || sendResp.Item.Title != "Concept Art 1" {
		t.Fatalf("Unexpected send response: %+v", sendResp)
	}

	// 4. Test GET /api/blender/poll
	pollReq := httptest.NewRequest("GET", "/api/blender/poll?since=0", nil)
	pollW := httptest.NewRecorder()
	r.ServeHTTP(pollW, pollReq)
	if pollW.Code != http.StatusOK {
		t.Fatalf("Expected 200 for /api/blender/poll, got %d", pollW.Code)
	}

	var pollResp models.BlenderPollResponse
	_ = json.Unmarshal(pollW.Body.Bytes(), &pollResp)
	if len(pollResp.Items) == 0 {
		t.Fatalf("Expected at least 1 item in poll response, got 0")
	}
	if pollResp.Items[len(pollResp.Items)-1].Title != "Concept Art 1" {
		t.Errorf("Expected last item to be Concept Art 1, got %s", pollResp.Items[len(pollResp.Items)-1].Title)
	}

	// 5. Test POST /api/blender/clear
	clearReq := httptest.NewRequest("POST", "/api/blender/clear", nil)
	clearW := httptest.NewRecorder()
	r.ServeHTTP(clearW, clearReq)
	if clearW.Code != http.StatusOK {
		t.Fatalf("Expected 200 for /api/blender/clear, got %d", clearW.Code)
	}
}

func TestImportMediaFromURLRoute(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// Create test png data uri
	img := image.NewRGBA(image.Rect(0, 0, 60, 40))
	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	b64 := base64.StdEncoding.EncodeToString(buf.Bytes())
	dataURI := fmt.Sprintf("data:image/png;base64,%s", b64)

	customName := "route_test_img"
	body, _ := json.Marshal(models.ImportMediaFromUrlRequest{
		RootPath: tempDir,
		URL:      dataURI,
		FileName: &customName,
		Tags:     []string{"test-tag"},
	})

	req := httptest.NewRequest("POST", "/api/media/import-url", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for POST /api/media/import-url, got %d. Body: %s", w.Code, w.Body.String())
	}

	var res models.ImportMediaFromUrlResponse
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatalf("Failed to parse response: %v", err)
	}

	if !res.Success || res.Width != 60 || res.Height != 40 {
		t.Errorf("Unexpected response: %+v", res)
	}
}

func TestMoveMediaToProjectRoute(t *testing.T) {
	r, srcDir := setupTestServer(t)
	tgtDir := t.TempDir()
	defer db.CloseVaultDb(tgtDir)

	// Setup source media
	srcImgDir := filepath.Join(srcDir, "refvault_media")
	_ = os.MkdirAll(srcImgDir, 0755)
	srcFile := filepath.Join(srcImgDir, "transfer_photo.jpg")
	_ = os.WriteFile(srcFile, []byte("fake image data"), 0644)
	srcSidecar := services.GetSidecarPath(srcFile)
	_ = os.WriteFile(srcSidecar, []byte(`{"tags":["source-tag"]}`), 0644)

	// Move to target project
	body, _ := json.Marshal(models.MoveMediaToProjectRequest{
		SourceRootPath:    srcDir,
		TargetProjectPath: tgtDir,
		MediaRelativePaths: []string{
			"refvault_media/transfer_photo.jpg",
		},
		TargetFolder: "imported_from_src",
	})

	req := httptest.NewRequest("POST", "/api/media/move-to-project", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for /api/media/move-to-project, got %d: %s", w.Code, w.Body.String())
	}

	var resp models.MoveMediaToProjectResponse
	_ = json.Unmarshal(w.Body.Bytes(), &resp)
	if resp.MovedCount != 1 {
		t.Errorf("Expected 1 moved item, got %d", resp.MovedCount)
	}

	// Verify file moved to target
	tgtExpected := filepath.Join(tgtDir, "refvault_media", "imported_from_src", "transfer_photo.jpg")
	if _, err := os.Stat(tgtExpected); err != nil {
		t.Errorf("Target file not found at %s: %v", tgtExpected, err)
	}
	tgtSidecar := services.GetSidecarPath(tgtExpected)
	if _, err := os.Stat(tgtSidecar); err != nil {
		t.Errorf("Target sidecar not found at %s: %v", tgtSidecar, err)
	}

	// Verify file removed from source
	if _, err := os.Stat(srcFile); !os.IsNotExist(err) {
		t.Errorf("Source file should have been removed")
	}
}

func TestFolderMetadataEndpoints(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// 1. Create a folder first
	createBody, _ := json.Marshal(models.CreateMediaFolderRequest{
		RootPath:   tempDir,
		FolderName: "cyberpunk_refs",
	})
	createReq := httptest.NewRequest("POST", "/api/media/folder/create", bytes.NewBuffer(createBody))
	createReq.Header.Set("Content-Type", "application/json")
	createW := httptest.NewRecorder()
	r.ServeHTTP(createW, createReq)

	if createW.Code != http.StatusOK {
		t.Fatalf("Expected 200 for folder create, got %d: %s", createW.Code, createW.Body.String())
	}

	// 2. Initial GET should return empty metadata
	getReq := httptest.NewRequest("GET", "/api/media/folder/meta?rootPath="+tempDir+"&folderPath=cyberpunk_refs", nil)
	getW := httptest.NewRecorder()
	r.ServeHTTP(getW, getReq)

	if getW.Code != http.StatusOK {
		t.Fatalf("Expected 200 for GET folder/meta, got %d: %s", getW.Code, getW.Body.String())
	}
	var getResp models.GetFolderMetaResponse
	_ = json.Unmarshal(getW.Body.Bytes(), &getResp)
	if getResp.Metadata.Description != "" {
		t.Errorf("Expected empty description initially, got %q", getResp.Metadata.Description)
	}

	// 3. POST update metadata with description, sources, and custom attributes
	updateBody, _ := json.Marshal(models.UpdateFolderMetaRequest{
		RootPath:    tempDir,
		FolderPath:  "cyberpunk_refs",
		Description: "Neon lighting and rainy city moodboards for scene 3",
		Sources: []models.FolderSource{
			{ID: "src-1", Title: "ArtStation Project", URL: "https://artstation.com/example"},
			{ID: "src-2", Title: "Pinterest Board", URL: "https://pinterest.com/example"},
		},
		Attributes: map[string]interface{}{
			"Body Type": []string{"Athletic"},
			"Pose Type": "Dynamic Action",
		},
	})
	updateReq := httptest.NewRequest("POST", "/api/media/folder/meta", bytes.NewBuffer(updateBody))
	updateReq.Header.Set("Content-Type", "application/json")
	updateW := httptest.NewRecorder()
	r.ServeHTTP(updateW, updateReq)

	if updateW.Code != http.StatusOK {
		t.Fatalf("Expected 200 for POST folder/meta, got %d: %s", updateW.Code, updateW.Body.String())
	}

	// 4. GET again to verify persistence
	getW2 := httptest.NewRecorder()
	r.ServeHTTP(getW2, getReq)
	if getW2.Code != http.StatusOK {
		t.Fatalf("Expected 200 for 2nd GET folder/meta, got %d", getW2.Code)
	}
	var getResp2 models.GetFolderMetaResponse
	_ = json.Unmarshal(getW2.Body.Bytes(), &getResp2)
	if getResp2.Metadata.Description != "Neon lighting and rainy city moodboards for scene 3" {
		t.Errorf("Description mismatch: got %q", getResp2.Metadata.Description)
	}
	if len(getResp2.Metadata.Sources) != 2 {
		t.Errorf("Expected 2 sources, got %d", len(getResp2.Metadata.Sources))
	}
	if getResp2.Metadata.Attributes["Pose Type"] != "Dynamic Action" {
		t.Errorf("Expected Pose Type 'Dynamic Action', got %v", getResp2.Metadata.Attributes["Pose Type"])
	}

	// 5. Verify GET /api/media/folders tree includes hasMetadata = true, isLeaf = true, and attributes
	treeReq := httptest.NewRequest("GET", "/api/media/folders?rootPath="+tempDir, nil)
	treeW := httptest.NewRecorder()
	r.ServeHTTP(treeW, treeReq)
	var treeResp models.GetMediaFoldersResponse
	_ = json.Unmarshal(treeW.Body.Bytes(), &treeResp)

	found := false
	for _, rootNode := range treeResp.Folders {
		if rootNode.Name == "cyberpunk_refs" {
			found = true
			if !rootNode.HasMetadata {
				t.Errorf("Expected HasMetadata=true on cyberpunk_refs node")
			}
			if !rootNode.IsLeaf {
				t.Errorf("Expected IsLeaf=true on cyberpunk_refs node")
			}
			if rootNode.SourcesCount != 2 {
				t.Errorf("Expected SourcesCount=2 on cyberpunk_refs node, got %d", rootNode.SourcesCount)
			}
			if rootNode.Attributes["Pose Type"] != "Dynamic Action" {
				t.Errorf("Expected Pose Type attribute on node, got %v", rootNode.Attributes["Pose Type"])
			}
		}
	}
	if !found {
		t.Errorf("Expected to find cyberpunk_refs in tree")
	}

	// 6. Test folder rename preserves metadata
	renameBody, _ := json.Marshal(models.RenameMediaFolderRequest{
		RootPath:      tempDir,
		FolderPath:    "cyberpunk_refs",
		NewFolderName: "neo_tokyo_refs",
	})
	renameReq := httptest.NewRequest("POST", "/api/media/folder/rename", bytes.NewBuffer(renameBody))
	renameReq.Header.Set("Content-Type", "application/json")
	renameW := httptest.NewRecorder()
	r.ServeHTTP(renameW, renameReq)

	if renameW.Code != http.StatusOK {
		t.Fatalf("Expected 200 for folder rename, got %d: %s", renameW.Code, renameW.Body.String())
	}

	// Check metadata at new folder path
	getRenamedReq := httptest.NewRequest("GET", "/api/media/folder/meta?rootPath="+tempDir+"&folderPath=neo_tokyo_refs", nil)
	getRenamedW := httptest.NewRecorder()
	r.ServeHTTP(getRenamedW, getRenamedReq)
	if getRenamedW.Code != http.StatusOK {
		t.Fatalf("Expected 200 for GET renamed folder/meta, got %d", getRenamedW.Code)
	}
	var renamedMetaResp models.GetFolderMetaResponse
	_ = json.Unmarshal(getRenamedW.Body.Bytes(), &renamedMetaResp)
	if renamedMetaResp.Metadata.Description != "Neon lighting and rainy city moodboards for scene 3" {
		t.Errorf("Renamed folder description mismatch: got %q", renamedMetaResp.Metadata.Description)
	}
}

func TestMoveMediaFolderEndpoint(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// 1. Create two folders: characters and environments
	for _, fName := range []string{"characters", "environments"} {
		createBody, _ := json.Marshal(models.CreateMediaFolderRequest{
			RootPath:   tempDir,
			FolderName: fName,
		})
		createReq := httptest.NewRequest("POST", "/api/media/folder/create", bytes.NewBuffer(createBody))
		createReq.Header.Set("Content-Type", "application/json")
		createW := httptest.NewRecorder()
		r.ServeHTTP(createW, createReq)
		if createW.Code != http.StatusOK {
			t.Fatalf("Failed to create folder %s: %s", fName, createW.Body.String())
		}
	}

	// 2. Put a file inside characters
	charFile := filepath.Join(tempDir, "refvault_media", "characters", "hero.png")
	_ = os.WriteFile(charFile, []byte("fake-png"), 0644)

	// Scan media
	scanBody, _ := json.Marshal(models.ScanMediaRequest{RootPath: tempDir, Force: true})
	scanReq := httptest.NewRequest("POST", "/api/media/scan", bytes.NewBuffer(scanBody))
	scanReq.Header.Set("Content-Type", "application/json")
	scanW := httptest.NewRecorder()
	r.ServeHTTP(scanW, scanReq)

	// 3. Move characters into environments -> environments/characters
	moveBody, _ := json.Marshal(models.MoveMediaFolderRequest{
		RootPath:         tempDir,
		SourceFolderPath: "characters",
		TargetFolderPath: "environments",
	})
	moveReq := httptest.NewRequest("POST", "/api/media/folder/move", bytes.NewBuffer(moveBody))
	moveReq.Header.Set("Content-Type", "application/json")
	moveW := httptest.NewRecorder()
	r.ServeHTTP(moveW, moveReq)

	if moveW.Code != http.StatusOK {
		t.Fatalf("Expected 200 for folder move, got %d: %s", moveW.Code, moveW.Body.String())
	}

	var moveResp models.MoveMediaFolderResponse
	_ = json.Unmarshal(moveW.Body.Bytes(), &moveResp)
	if moveResp.NewFolderPath != "environments/characters" {
		t.Errorf("Expected newFolderPath = 'environments/characters', got %q", moveResp.NewFolderPath)
	}

	// Check file exists at new location
	newFile := filepath.Join(tempDir, "refvault_media", "environments", "characters", "hero.png")
	if _, err := os.Stat(newFile); err != nil {
		t.Errorf("Expected file at %s, got error: %v", newFile, err)
	}

	// 4. Verify invalid move: cannot move a folder into itself or its descendant
	badMoveBody, _ := json.Marshal(models.MoveMediaFolderRequest{
		RootPath:         tempDir,
		SourceFolderPath: "environments",
		TargetFolderPath: "environments/characters",
	})
	badMoveReq := httptest.NewRequest("POST", "/api/media/folder/move", bytes.NewBuffer(badMoveBody))
	badMoveReq.Header.Set("Content-Type", "application/json")
	badMoveW := httptest.NewRecorder()
	r.ServeHTTP(badMoveW, badMoveReq)

	if badMoveW.Code != http.StatusBadRequest {
		t.Errorf("Expected 400 when moving folder into descendant, got %d", badMoveW.Code)
	}
}

func TestThumbnailSingleFlightConcurrent(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// Create test image
	mediaDir := filepath.Join(tempDir, "refvault_media")
	_ = os.MkdirAll(mediaDir, 0755)
	imgFile := filepath.Join(mediaDir, "test_flight.png")

	img := image.NewRGBA(image.Rect(0, 0, 800, 600))
	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	_ = os.WriteFile(imgFile, buf.Bytes(), 0644)

	// Run 10 concurrent requests for the uncached thumbnail
	done := make(chan bool, 10)
	for i := 0; i < 10; i++ {
		go func() {
			req := httptest.NewRequest("GET", fmt.Sprintf("/api/media/thumbnail?rootPath=%s&mediaPath=refvault_media/test_flight.png", tempDir), nil)
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			if w.Code != http.StatusOK {
				t.Errorf("Expected 200 for thumbnail, got %d", w.Code)
			}
			done <- true
		}()
	}

	for i := 0; i < 10; i++ {
		<-done
	}
}

func TestGetLibraryStatsEndpoint(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// Create sample image
	mediaDir := filepath.Join(tempDir, "refvault_media", "chars")
	_ = os.MkdirAll(mediaDir, 0755)
	_ = os.WriteFile(filepath.Join(mediaDir, "warrior.jpg"), []byte("dummy image content"), 0644)

	// Sync media cache
	_ = services.SyncMediaCache(tempDir)

	reqBody, _ := json.Marshal(models.GetLibraryStatsRequest{RootPath: tempDir})
	req := httptest.NewRequest("POST", "/api/library/stats", bytes.NewBuffer(reqBody))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for /api/library/stats, got %d: %s", w.Code, w.Body.String())
	}

	var resp models.GetLibraryStatsResponse
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("Failed to parse stats response: %v", err)
	}

	if resp.TotalMediaCount != 1 {
		t.Errorf("Expected TotalMediaCount=1, got %d", resp.TotalMediaCount)
	}
}

func TestMediaFavoritesEndpoints(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// 1. GET initial empty favorites
	req := httptest.NewRequest("GET", fmt.Sprintf("/api/media/favorites?rootPath=%s", tempDir), nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for GET /api/media/favorites, got %d: %s", w.Code, w.Body.String())
	}

	var getResp models.GetFavoritesResponse
	if err := json.Unmarshal(w.Body.Bytes(), &getResp); err != nil {
		t.Fatalf("Failed to parse getResp: %v", err)
	}
	if len(getResp.Favorites) != 0 {
		t.Fatalf("Expected 0 initial favorites, got %d", len(getResp.Favorites))
	}

	// 2. Toggle item ON
	toggleReqBody, _ := json.Marshal(models.ToggleFavoriteRequest{
		RootPath:  tempDir,
		MediaPath: "refvault_media/images/portrait.jpg",
	})
	toggleReq := httptest.NewRequest("POST", "/api/media/favorites/toggle", bytes.NewBuffer(toggleReqBody))
	toggleReq.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, toggleReq)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for POST /api/media/favorites/toggle, got %d: %s", w.Code, w.Body.String())
	}

	var toggleResp models.ToggleFavoriteResponse
	if err := json.Unmarshal(w.Body.Bytes(), &toggleResp); err != nil {
		t.Fatalf("Failed to parse toggleResp: %v", err)
	}
	if !toggleResp.IsFavorite || len(toggleResp.Favorites) != 1 || toggleResp.Favorites[0] != "refvault_media/images/portrait.jpg" {
		t.Fatalf("Unexpected toggle ON response: %+v", toggleResp)
	}

	// 3. Batch SET favorites
	setReqBody, _ := json.Marshal(models.SetFavoritesRequest{
		RootPath:  tempDir,
		Favorites: []string{"refvault_media/images/portrait.jpg", "refvault_media/videos/clip1.mp4"},
	})
	setReq := httptest.NewRequest("POST", "/api/media/favorites/set", bytes.NewBuffer(setReqBody))
	setReq.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, setReq)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for POST /api/media/favorites/set, got %d: %s", w.Code, w.Body.String())
	}

	var setResp models.SetFavoritesResponse
	if err := json.Unmarshal(w.Body.Bytes(), &setResp); err != nil {
		t.Fatalf("Failed to parse setResp: %v", err)
	}
	if len(setResp.Favorites) != 2 {
		t.Fatalf("Expected 2 favorites after set, got %d", len(setResp.Favorites))
	}

	// 4. Toggle explicit false
	explicitFalse := false
	toggleOffReqBody, _ := json.Marshal(models.ToggleFavoriteRequest{
		RootPath:  tempDir,
		MediaPath: "refvault_media/images/portrait.jpg",
		Favorite:  &explicitFalse,
	})
	toggleOffReq := httptest.NewRequest("POST", "/api/media/favorites/toggle", bytes.NewBuffer(toggleOffReqBody))
	toggleOffReq.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, toggleOffReq)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for POST /api/media/favorites/toggle (off), got %d: %s", w.Code, w.Body.String())
	}

	if err := json.Unmarshal(w.Body.Bytes(), &toggleResp); err != nil {
		t.Fatalf("Failed to parse toggleResp off: %v", err)
	}
	if toggleResp.IsFavorite || len(toggleResp.Favorites) != 1 || toggleResp.Favorites[0] != "refvault_media/videos/clip1.mp4" {
		t.Fatalf("Unexpected toggle OFF response: %+v", toggleResp)
	}
}

func TestVideoAnnotationsRouteEndpoints(t *testing.T) {
	r, tempDir := setupTestServer(t)
	mediaPath := "refvault_media/test_anim.mp4"

	// 1. GET initial annotations
	getReq := httptest.NewRequest("GET", fmt.Sprintf("/api/media/annotations?rootPath=%s&mediaPath=%s", tempDir, mediaPath), nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, getReq)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for GET /api/media/annotations, got %d: %s", w.Code, w.Body.String())
	}

	var getResp models.GetVideoAnnotationsResponse
	if err := json.Unmarshal(w.Body.Bytes(), &getResp); err != nil {
		t.Fatalf("Failed to unmarshal annotations response: %v", err)
	}
	if getResp.Annotations == nil {
		t.Fatalf("Expected non-nil annotations in getResp")
	}

	// 2. POST save annotations
	saveReqBody, _ := json.Marshal(models.SaveVideoAnnotationsRequest{
		RootPath:  tempDir,
		MediaPath: mediaPath,
		Annotations: &models.VideoAnnotationsData{
			MediaPath: mediaPath,
			Frames: map[string]models.VideoFrameAnnotation{
				"1": {
					FrameIndex: 1,
					Time:       0.04,
					Note:       "Keyframe 1",
				},
			},
		},
	})
	saveReq := httptest.NewRequest("POST", "/api/media/annotations", bytes.NewBuffer(saveReqBody))
	saveReq.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, saveReq)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for POST /api/media/annotations, got %d: %s", w.Code, w.Body.String())
	}

	// 3. GET annotations again and verify persistence
	w = httptest.NewRecorder()
	r.ServeHTTP(w, getReq)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for 2nd GET /api/media/annotations, got %d", w.Code)
	}
	if err := json.Unmarshal(w.Body.Bytes(), &getResp); err != nil {
		t.Fatalf("Failed to unmarshal 2nd getResp: %v", err)
	}
	if len(getResp.Annotations.Frames) != 1 {
		t.Fatalf("Expected 1 saved frame, got %d", len(getResp.Annotations.Frames))
	}
}

func TestCanvasBoardRouteEndpoints(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// 1. GET initial boards
	getReq := httptest.NewRequest("GET", fmt.Sprintf("/api/boards?rootPath=%s", tempDir), nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, getReq)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for GET /api/boards, got %d: %s", w.Code, w.Body.String())
	}

	// 2. POST save a board
	boardID := "test-board-1"
	relPath := "refvault_media/concept.png"
	saveReqBody, _ := json.Marshal(models.SaveBoardRequest{
		RootPath: tempDir,
		Board: models.CanvasBoard{
			ID:        boardID,
			Name:      "Test Moodboard",
			CreatedAt: "2026-01-01T00:00:00Z",
			UpdatedAt: "2026-01-01T00:00:00Z",
			Nodes: []models.CanvasNode{
				{
					ID:           "node-1",
					Type:         "image",
					RelativePath: &relPath,
					X:            100,
					Y:            200,
					Width:        300,
					Height:       400,
					ZIndex:       1,
				},
			},
		},
	})
	saveReq := httptest.NewRequest("POST", "/api/boards/save", bytes.NewBuffer(saveReqBody))
	saveReq.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, saveReq)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for POST /api/boards/save, got %d: %s", w.Code, w.Body.String())
	}

	// 3. GET board by ID
	getByIDReq := httptest.NewRequest("GET", fmt.Sprintf("/api/boards/%s?rootPath=%s", boardID, tempDir), nil)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, getByIDReq)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for GET /api/boards/%s, got %d: %s", boardID, w.Code, w.Body.String())
	}

	var getBoardResp models.GetBoardResponse
	if err := json.Unmarshal(w.Body.Bytes(), &getBoardResp); err != nil {
		t.Fatalf("Failed to parse board: %v", err)
	}
	if getBoardResp.Board.Name != "Test Moodboard" || len(getBoardResp.Board.Nodes) != 1 {
		t.Fatalf("Unexpected board data: %+v", getBoardResp.Board)
	}

	// 4. POST delete board
	delReqBody, _ := json.Marshal(models.DeleteBoardRequest{
		RootPath: tempDir,
		BoardID:  boardID,
	})
	delReq := httptest.NewRequest("POST", "/api/boards/delete", bytes.NewBuffer(delReqBody))
	delReq.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, delReq)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for POST /api/boards/delete, got %d", w.Code)
	}
}

func TestProjectsRouteEndpoints(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// Set default root to tempDir
	_ = services.SetLastLibraryRoot(tempDir)

	// 1. GET /api/projects
	getReq := httptest.NewRequest("GET", "/api/projects", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, getReq)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for GET /api/projects, got %d: %s", w.Code, w.Body.String())
	}

	// 2. POST /api/projects/create
	createBody, _ := json.Marshal(models.CreateProjectRequest{
		Name:        "Cyberpunk Study",
		LibraryRoot: tempDir,
	})
	createReq := httptest.NewRequest("POST", "/api/projects/create", bytes.NewBuffer(createBody))
	createReq.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, createReq)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for POST /api/projects/create, got %d: %s", w.Code, w.Body.String())
	}

	var createResp models.CreateProjectResponse
	if err := json.Unmarshal(w.Body.Bytes(), &createResp); err != nil {
		t.Fatalf("Failed to parse create response: %v", err)
	}
	if !createResp.Success || createResp.Project.Name != "Cyberpunk Study" {
		t.Fatalf("Unexpected create project response: %+v", createResp)
	}
}

func TestSaveSplitPlan(t *testing.T) {
	r, tempDir := setupTestServer(t)

	videoRelPath := "refvault_videos/anim_test"
	videoDir := filepath.Join(tempDir, filepath.FromSlash(videoRelPath))
	_ = os.MkdirAll(videoDir, 0755)

	mainVideoPath := filepath.Join(videoDir, "main.mp4")
	cmd := exec.Command(services.GetFFmpegPath(), "-nostdin", "-y", "-f", "lavfi", "-i", "testsrc=duration=4:size=320x240:rate=30", "-f", "lavfi", "-i", "sine=frequency=440:duration=4", mainVideoPath)
	if err := cmd.Run(); err != nil {
		t.Skipf("Skipping TestSaveSplitPlan because ffmpeg test video generation failed: %v", err)
	}

	notes := "Excellent keyframe"
	rating := 5.0
	reqBody, _ := json.Marshal(models.SaveSplitPlanRequest{
		RootPath:          tempDir,
		VideoRelativePath: videoRelPath,
		Segments: []models.SplitSegment{
			{
				Start: 0.5,
				End:   1.5,
				Tags:  []string{"pose", "action"},
				Notes: &notes,
			},
			{
				Start:  2.0,
				End:    3.0,
				Tags:   []string{"followthrough"},
				Rating: &rating,
			},
		},
	})

	req := httptest.NewRequest("POST", "/api/videos/split-plan", bytes.NewBuffer(reqBody))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("Expected 200 for POST /api/videos/split-plan, got %d: %s", w.Code, w.Body.String())
	}

	var splitResp models.SaveSplitPlanResponse
	if err := json.Unmarshal(w.Body.Bytes(), &splitResp); err != nil {
		t.Fatalf("Failed to decode response: %v", err)
	}
	if !splitResp.Success {
		t.Fatalf("Expected success true, got false")
	}

	// Verify clips created on disk
	clip1 := filepath.Join(videoDir, "clips", "scene_01.mp4")
	clip2 := filepath.Join(videoDir, "clips", "scene_02.mp4")
	if fi, err := os.Stat(clip1); err != nil || fi.Size() == 0 {
		t.Fatalf("Expected clip 1 to exist and be non-empty at %s", clip1)
	}
	if fi, err := os.Stat(clip2); err != nil || fi.Size() == 0 {
		t.Fatalf("Expected clip 2 to exist and be non-empty at %s", clip2)
	}

	// Verify /api/videos/detail returns both clips
	detailBody, _ := json.Marshal(models.GetVideoDetailRequest{
		RootPath:          tempDir,
		VideoRelativePath: videoRelPath,
	})
	detailReq := httptest.NewRequest("POST", "/api/videos/detail", bytes.NewBuffer(detailBody))
	detailReq.Header.Set("Content-Type", "application/json")
	wDetail := httptest.NewRecorder()
	r.ServeHTTP(wDetail, detailReq)

	if wDetail.Code != http.StatusOK {
		t.Fatalf("Expected 200 for detail, got %d: %s", wDetail.Code, wDetail.Body.String())
	}
	var detailResp models.GetVideoDetailResponse
	if err := json.Unmarshal(wDetail.Body.Bytes(), &detailResp); err != nil {
		t.Fatalf("Failed to parse detail response: %v", err)
	}
	if len(detailResp.Video.Clips) != 2 {
		t.Fatalf("Expected 2 clips in video detail, got %d", len(detailResp.Video.Clips))
	}
}

func TestConcurrentScanAndRouteWrites(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// Create media directory and seed initial media files
	mediaDir := filepath.Join(tempDir, "refvault_media")
	_ = os.MkdirAll(mediaDir, 0755)

	img1 := filepath.Join(mediaDir, "photo_01.png")
	img2 := filepath.Join(mediaDir, "photo_02.png")
	img3 := filepath.Join(mediaDir, "photo_03.png")

	f1, _ := os.Create(img1)
	_ = png.Encode(f1, image.NewRGBA(image.Rect(0, 0, 100, 100)))
	f1.Close()

	f2, _ := os.Create(img2)
	_ = png.Encode(f2, image.NewRGBA(image.Rect(0, 0, 100, 100)))
	f2.Close()

	f3, _ := os.Create(img3)
	_ = png.Encode(f3, image.NewRGBA(image.Rect(0, 0, 100, 100)))
	f3.Close()

	// Initial sync to populate DB
	if err := services.SyncMediaCache(tempDir); err != nil {
		t.Fatalf("Initial sync failed: %v", err)
	}

	// Add 50 more mock images to simulate a long walk
	for i := 4; i <= 50; i++ {
		fiPath := filepath.Join(mediaDir, fmt.Sprintf("bulk_%03d.png", i))
		f, _ := os.Create(fiPath)
		_ = png.Encode(f, image.NewRGBA(image.Rect(0, 0, 60, 60)))
		f.Close()
	}

	var wg sync.WaitGroup
	startBarrier := make(chan struct{})
	scanErrChan := make(chan error, 1)

	// Background scan execution
	wg.Add(1)
	go func() {
		defer wg.Done()
		<-startBarrier
		tScanStart := time.Now()
		err := services.SyncMediaCache(tempDir)
		t.Logf("SyncMediaCache duration: %v", time.Since(tScanStart))
		scanErrChan <- err
	}()

	// Concurrent route write 1: POST /api/media/tags
	tagErrChan := make(chan error, 1)
	tagDurationChan := make(chan time.Duration, 1)
	wg.Add(1)
	go func() {
		defer wg.Done()
		<-startBarrier
		// Slight stagger to ensure scan has entered WalkDir
		time.Sleep(5 * time.Millisecond)

		tWriteStart := time.Now()
		reqBody, _ := json.Marshal(models.UpdateMediaTagsRequest{
			RootPath:          tempDir,
			MediaRelativePath: "refvault_media/photo_01.png",
			Tags:              []string{"concurrent-tag-1", "concurrent-tag-2"},
		})
		req := httptest.NewRequest("POST", "/api/media/tags", bytes.NewBuffer(reqBody))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		dur := time.Since(tWriteStart)
		tagDurationChan <- dur

		if w.Code != http.StatusOK {
			tagErrChan <- fmt.Errorf("tags route returned status %d: %s", w.Code, w.Body.String())
			return
		}
		tagErrChan <- nil
	}()

	// Concurrent route write 2: POST /api/media/delete
	deleteErrChan := make(chan error, 1)
	deleteDurationChan := make(chan time.Duration, 1)
	wg.Add(1)
	go func() {
		defer wg.Done()
		<-startBarrier
		time.Sleep(10 * time.Millisecond)

		tWriteStart := time.Now()
		reqBody, _ := json.Marshal(models.DeleteMediaRequest{
			RootPath:          tempDir,
			MediaRelativePath: "refvault_media/photo_02.png",
		})
		req := httptest.NewRequest("POST", "/api/media/delete", bytes.NewBuffer(reqBody))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		dur := time.Since(tWriteStart)
		deleteDurationChan <- dur

		if w.Code != http.StatusOK {
			deleteErrChan <- fmt.Errorf("delete route returned status %d: %s", w.Code, w.Body.String())
			return
		}
		deleteErrChan <- nil
	}()

	close(startBarrier)
	wg.Wait()

	if err := <-scanErrChan; err != nil {
		t.Fatalf("SyncMediaCache failed: %v", err)
	}
	if err := <-tagErrChan; err != nil {
		t.Fatalf("Concurrent tag update failed: %v", err)
	}
	if err := <-deleteErrChan; err != nil {
		t.Fatalf("Concurrent media delete failed: %v", err)
	}

	t.Logf("Concurrent /api/media/tags finished in: %v", <-tagDurationChan)
	t.Logf("Concurrent /api/media/delete finished in: %v", <-deleteDurationChan)
}


