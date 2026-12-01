package routes

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"testing"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func postJSON(t *testing.T, r *chi.Mux, path string, body interface{}) *httptest.ResponseRecorder {
	t.Helper()
	data, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest("POST", path, bytes.NewBuffer(data))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func mustWrite(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}
}

func exists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

// ── Improvement 1: data loss ────────────────────────────────────────────────

// Adding a second favorite must not drop the first.
func TestToggleFavoriteKeepsExistingFavorites(t *testing.T) {
	root := t.TempDir()
	on := true
	for _, p := range []string{"refvault_media/a.jpg", "refvault_media/b.jpg", "refvault_media/c.jpg"} {
		if _, _, err := services.ToggleProjectFavorite(root, p, &on); err != nil {
			t.Fatal(err)
		}
	}
	favs, _, err := services.GetProjectFavorites(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(favs) != 3 {
		t.Fatalf("expected 3 favorites after adding 3, got %d: %v", len(favs), favs)
	}

	// Removing one leaves the others.
	off := false
	if _, _, err := services.ToggleProjectFavorite(root, "refvault_media/b.jpg", &off); err != nil {
		t.Fatal(err)
	}
	favs, _, _ = services.GetProjectFavorites(root)
	if len(favs) != 2 {
		t.Fatalf("expected 2 favorites after removing 1, got %d: %v", len(favs), favs)
	}
}

// "Clean orphans" must keep sidecars whose media file still exists.
func TestCleanOrphansKeepsSidecarsOfExistingMedia(t *testing.T) {
	root := t.TempDir()
	mBase := filepath.Join(root, "refvault_media", "chars")

	media := filepath.Join(mBase, "hero.jpg")
	mustWrite(t, media, "img")
	hiddenSidecar := services.GetSidecarPath(media) // .hero.jpg.json
	mustWrite(t, hiddenSidecar, `{"tags":["keep-me"],"notes":"user notes"}`)

	media2 := filepath.Join(mBase, "villain.png")
	mustWrite(t, media2, "img")
	visibleSidecar := media2 + ".json"
	mustWrite(t, visibleSidecar, `{"tags":["legacy"]}`)

	orphanHidden := filepath.Join(mBase, ".gone.jpg.json")
	mustWrite(t, orphanHidden, `{"tags":[]}`)
	orphanVisible := filepath.Join(mBase, "gone2.jpg.json")
	mustWrite(t, orphanVisible, `{"tags":[]}`)

	_, removed, err := services.CleanOrphans(root)
	if err != nil {
		t.Fatal(err)
	}

	if !exists(hiddenSidecar) {
		t.Errorf("hidden sidecar of an existing media file was deleted")
	}
	if !exists(visibleSidecar) {
		t.Errorf("visible sidecar of an existing media file was deleted")
	}
	if exists(orphanHidden) || exists(orphanVisible) {
		t.Errorf("true orphan sidecars were not removed")
	}
	if removed != 2 {
		t.Errorf("expected 2 removed sidecars, got %d", removed)
	}
}

// Deleting a file that happens to be called main.mp4 must never remove the
// library root or a media folder; only real video folders are removed whole.
func TestMediaDeleteMainMp4NeverRemovesRootOrMediaFolder(t *testing.T) {
	r, root := setupTestServer(t)

	mustWrite(t, filepath.Join(root, "main.mp4"), "v")
	mustWrite(t, filepath.Join(root, "keep.txt"), "keep")
	mustWrite(t, filepath.Join(root, "refvault_media", "cat", "main.mp4"), "v")
	mustWrite(t, filepath.Join(root, "refvault_media", "cat", "sibling.jpg"), "img")
	mustWrite(t, filepath.Join(root, "refvault_media", "main.mp4"), "v")
	mustWrite(t, filepath.Join(root, "refvault_videos", "shot", "main.mp4"), "v")
	mustWrite(t, filepath.Join(root, "refvault_videos", "shot", "clips", "scene_01.mp4"), "c")

	// Root-level main.mp4
	w := postJSON(t, r, "/api/media/delete", models.DeleteMediaRequest{RootPath: root, MediaRelativePath: "main.mp4"})
	if !exists(filepath.Join(root, "keep.txt")) {
		t.Fatalf("library root contents were deleted (status %d)", w.Code)
	}

	// main.mp4 inside a media folder
	w = postJSON(t, r, "/api/media/delete", models.DeleteMediaRequest{RootPath: root, MediaRelativePath: "refvault_media/cat/main.mp4"})
	if !exists(filepath.Join(root, "refvault_media", "cat", "sibling.jpg")) {
		t.Fatalf("media folder was deleted along with main.mp4 (status %d)", w.Code)
	}
	if exists(filepath.Join(root, "refvault_media", "cat", "main.mp4")) {
		t.Errorf("the requested file itself was not deleted")
	}

	// main.mp4 directly in the media base
	postJSON(t, r, "/api/media/delete", models.DeleteMediaRequest{RootPath: root, MediaRelativePath: "refvault_media/main.mp4"})
	if !exists(filepath.Join(root, "refvault_media", "cat", "sibling.jpg")) {
		t.Fatalf("refvault_media was deleted along with main.mp4")
	}

	// Existing behaviour preserved: a real video folder is removed whole.
	w = postJSON(t, r, "/api/media/delete", models.DeleteMediaRequest{RootPath: root, MediaRelativePath: "refvault_videos/shot/main.mp4"})
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 deleting a video folder's main.mp4, got %d: %s", w.Code, w.Body.String())
	}
	if exists(filepath.Join(root, "refvault_videos", "shot")) {
		t.Errorf("video folder should be removed when its main.mp4 is deleted")
	}
}

// A path that cleans to the root itself must be rejected.
func TestVideoDeleteRejectsPathsResolvingToRoot(t *testing.T) {
	r, root := setupTestServer(t)
	mustWrite(t, filepath.Join(root, "keep.txt"), "keep")
	mustWrite(t, filepath.Join(root, "a", "x.txt"), "x")

	for _, rel := range []string{"a/..", "./", "a/../.", `a\..`} {
		w := postJSON(t, r, "/api/videos/delete", models.DeleteVideoRequest{RootPath: root, VideoRelativePath: rel})
		if !exists(filepath.Join(root, "keep.txt")) {
			t.Fatalf("videoRelativePath %q deleted the library root (status %d)", rel, w.Code)
		}
		if w.Code != http.StatusBadRequest {
			t.Errorf("videoRelativePath %q: expected 400, got %d", rel, w.Code)
		}
	}
}

// Videos without a metadata.json must still be counted in stats.
func TestStatsCountsVideosWithoutMetadata(t *testing.T) {
	r, root := setupTestServer(t)
	mustWrite(t, filepath.Join(root, "refvault_videos", "no-meta", "main.mp4"), "video-bytes")
	mustWrite(t, filepath.Join(root, "refvault_videos", "with-meta", "main.mp4"), "video-bytes")
	mustWrite(t, filepath.Join(root, "refvault_videos", "with-meta", "metadata.json"), `{"title":"T","tags":["x"]}`)
	if err := services.SyncVaultCache(root); err != nil {
		t.Fatal(err)
	}

	w := postJSON(t, r, "/api/library/stats", models.GetLibraryStatsRequest{RootPath: root})
	if w.Code != http.StatusOK {
		t.Fatalf("stats: expected 200, got %d: %s", w.Code, w.Body.String())
	}
	var res models.GetLibraryStatsResponse
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	if res.TotalVideoCount != 2 {
		t.Errorf("expected 2 videos counted, got %d", res.TotalVideoCount)
	}
}

// ── Improvement 2: containment ──────────────────────────────────────────────

func TestBoardIDTraversalRejected(t *testing.T) {
	r, root := setupTestServer(t)
	victim := filepath.Join(root, "victim.json")
	mustWrite(t, victim, `{"important":true}`)

	// Save outside boards/
	w := postJSON(t, r, "/api/boards/save", models.SaveBoardRequest{
		RootPath: root,
		Board:    models.CanvasBoard{ID: "../escaped", Name: "x"},
	})
	if exists(filepath.Join(root, "escaped.json")) {
		t.Fatalf("board save escaped boards/ (status %d)", w.Code)
	}
	if w.Code != http.StatusBadRequest {
		t.Errorf("save: expected 400, got %d", w.Code)
	}

	// Delete outside boards/
	w = postJSON(t, r, "/api/boards/delete", models.DeleteBoardRequest{RootPath: root, BoardID: "../victim"})
	if !exists(victim) {
		t.Fatalf("board delete removed a file outside boards/ (status %d)", w.Code)
	}
	if w.Code != http.StatusBadRequest {
		t.Errorf("delete: expected 400, got %d", w.Code)
	}

	// Load outside boards/
	for _, id := range []string{"../victim", `..\victim`, "sub/../../victim"} {
		if _, err := services.LoadCanvasBoard(root, id); err == nil {
			t.Errorf("LoadCanvasBoard(%q) should fail", id)
		}
	}

	// Ordinary ids still work.
	w = postJSON(t, r, "/api/boards/save", models.SaveBoardRequest{
		RootPath: root,
		Board:    models.CanvasBoard{ID: "my board-2.final", Name: "ok"},
	})
	if w.Code != http.StatusOK {
		t.Errorf("ordinary board id rejected: %d %s", w.Code, w.Body.String())
	}
}

func TestImportURLTargetFolderTraversalRejected(t *testing.T) {
	r, tempDir := setupTestServer(t)
	root := filepath.Join(tempDir, "lib")
	if err := os.MkdirAll(root, 0755); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.CloseVaultDb(root) })

	img := image.NewRGBA(image.Rect(0, 0, 8, 8))
	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	dataURI := "data:image/png;base64," + encodeB64(buf.Bytes())

	folder := "../../outside_import"
	w := postJSON(t, r, "/api/media/import-url", models.ImportMediaFromUrlRequest{
		RootPath:     root,
		URL:          dataURI,
		TargetFolder: &folder,
	})
	if exists(filepath.Join(tempDir, "outside_import")) {
		t.Fatalf("import-url wrote outside the library (status %d)", w.Code)
	}
	if w.Code != http.StatusBadRequest {
		t.Errorf("expected 400, got %d: %s", w.Code, w.Body.String())
	}
}

func TestMoveToProjectTargetFolderTraversalRejected(t *testing.T) {
	r, tempDir := setupTestServer(t)
	src := filepath.Join(tempDir, "src")
	tgt := filepath.Join(tempDir, "tgt")
	mustWrite(t, filepath.Join(src, "refvault_media", "photo.jpg"), "img")
	if err := os.MkdirAll(filepath.Join(tgt, "refvault_media"), 0755); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.CloseVaultDb(src); db.CloseVaultDb(tgt) })

	postJSON(t, r, "/api/media/move-to-project", models.MoveMediaToProjectRequest{
		SourceRootPath:     src,
		TargetProjectPath:  tgt,
		MediaRelativePaths: []string{"refvault_media/photo.jpg"},
		TargetFolder:       "../../escaped_move",
	})
	if exists(filepath.Join(tempDir, "escaped_move")) {
		t.Fatalf("move-to-project wrote outside the target project")
	}
	if !exists(filepath.Join(src, "refvault_media", "photo.jpg")) {
		t.Errorf("source file should be left in place when the target is rejected")
	}
}

func TestClipDeleteRejectsVideoDirOutsideRoot(t *testing.T) {
	r, tempDir := setupTestServer(t)
	root := filepath.Join(tempDir, "lib")
	t.Cleanup(func() { db.CloseVaultDb(root) })

	clip := filepath.Join(root, "refvault_videos", "v", "clips", "extra.mp4")
	mustWrite(t, clip, "c")
	outsideClips := filepath.Join(tempDir, "outside_vid", "clips.json")
	original := `{"extra":{"tags":["do-not-touch"]}}`
	mustWrite(t, outsideClips, original)

	w := postJSON(t, r, "/api/clips/delete", models.DeleteClipRequest{
		RootPath:          root,
		VideoRelativePath: "../outside_vid",
		ClipMediaPath:     "refvault_videos/v/clips/extra.mp4",
	})
	got, _ := os.ReadFile(outsideClips)
	if string(got) != original {
		t.Fatalf("clips.json outside the library was rewritten: %s", got)
	}
	if w.Code != http.StatusBadRequest {
		t.Errorf("expected 400, got %d: %s", w.Code, w.Body.String())
	}
	if !exists(clip) {
		t.Errorf("clip should not be deleted when the request is rejected")
	}
}

// ── Improvement 3: thumbnails ───────────────────────────────────────────────

// The generated image thumbnail must be cached as a regular file and served
// as the small JPEG on the next request (not the full-size original).
func TestImageThumbnailIsCachedAsFile(t *testing.T) {
	r, root := setupTestServer(t)
	imgPath := filepath.Join(root, "refvault_media", "big.png")
	if err := os.MkdirAll(filepath.Dir(imgPath), 0755); err != nil {
		t.Fatal(err)
	}
	writeNoisePNG(t, imgPath, 1600, 1200)
	origInfo, _ := os.Stat(imgPath)

	q := url.Values{}
	q.Set("rootPath", root)
	q.Set("mediaPath", "refvault_media/big.png")
	target := "/api/media/thumbnail?" + q.Encode()

	var last *httptest.ResponseRecorder
	for i := 0; i < 2; i++ {
		last = httptest.NewRecorder()
		r.ServeHTTP(last, httptest.NewRequest("GET", target, nil))
		if last.Code != http.StatusOK {
			t.Fatalf("request %d: expected 200, got %d: %s", i+1, last.Code, last.Body.String())
		}
	}

	thumb := filepath.Join(root, ".vault", "thumbs", "refvault_media__big_w300.jpg")
	info, err := os.Stat(thumb)
	if err != nil {
		t.Fatalf("thumbnail was not cached at %s: %v", thumb, err)
	}
	if !info.Mode().IsRegular() {
		t.Fatalf("thumbnail cache entry is not a regular file (mode %v)", info.Mode())
	}

	body := last.Body.Bytes()
	if len(body) < 2 || body[0] != 0xFF || body[1] != 0xD8 {
		t.Errorf("second response is not a JPEG thumbnail (content-type %q, %d bytes)", last.Header().Get("Content-Type"), len(body))
	}
	if int64(len(body)) >= origInfo.Size() {
		t.Errorf("second response (%d bytes) is not smaller than the original (%d bytes)", len(body), origInfo.Size())
	}
}

// A directory left at the thumbnail path by the old bug must not break serving.
func TestImageThumbnailRecoversFromStaleDirectory(t *testing.T) {
	r, root := setupTestServer(t)
	imgPath := filepath.Join(root, "refvault_media", "pic.png")
	if err := os.MkdirAll(filepath.Dir(imgPath), 0755); err != nil {
		t.Fatal(err)
	}
	writeNoisePNG(t, imgPath, 640, 480)

	stale := filepath.Join(root, ".vault", "thumbs", "refvault_media__pic_w300.jpg")
	if err := os.MkdirAll(stale, 0755); err != nil {
		t.Fatal(err)
	}

	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", fmt.Sprintf("/api/media/thumbnail?rootPath=%s&mediaPath=refvault_media/pic.png", url.QueryEscape(root)), nil))
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", w.Code)
	}
	info, err := os.Stat(stale)
	if err != nil || !info.Mode().IsRegular() {
		t.Fatalf("stale directory was not replaced by a thumbnail file (err %v)", err)
	}
}
