package routes

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Uploading a file whose name already exists must not overwrite it.
func TestMediaUploadDoesNotOverwriteExistingFile(t *testing.T) {
	r, root := setupTestServer(t)
	existing := filepath.Join(root, "refvault_media", "pic.png")
	mustWrite(t, existing, "ORIGINAL")

	target := fmt.Sprintf("/api/media/upload?rootPath=%s&fileName=pic.png", url.QueryEscape(root))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("POST", target, bytes.NewBufferString("NEWDATA")))
	if w.Code != http.StatusOK {
		t.Fatalf("upload status %d: %s", w.Code, w.Body.String())
	}

	got, err := os.ReadFile(existing)
	if err != nil || string(got) != "ORIGINAL" {
		t.Fatalf("existing file was overwritten: %q, %v", got, err)
	}
	entries, _ := os.ReadDir(filepath.Join(root, "refvault_media"))
	files := 0
	for _, e := range entries {
		if strings.HasSuffix(e.Name(), ".tmp") {
			t.Errorf("temp file left behind: %s", e.Name())
		}
		// Hidden sidecars (".pic.png.json") are created by the post-upload scan.
		if !e.IsDir() && !strings.HasPrefix(e.Name(), ".") {
			files++
		}
	}
	if files != 2 {
		t.Fatalf("expected the original plus one uniquely named upload, got %d files", files)
	}

	// The response must name the file that was actually written, so clients
	// (the canvas) can reference it.
	var resp struct {
		RelativePath string `json:"relativePath"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("upload response is not JSON: %v", err)
	}
	if resp.RelativePath == "" || resp.RelativePath == "refvault_media/pic.png" || !strings.HasPrefix(resp.RelativePath, "refvault_media/") {
		t.Fatalf("unexpected relativePath %q", resp.RelativePath)
	}
	if b, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(resp.RelativePath))); err != nil || string(b) != "NEWDATA" {
		t.Fatalf("relativePath %q does not point at the uploaded file: %q, %v", resp.RelativePath, b, err)
	}
}

// A forced thumbnail refresh must never delete a real "<name>.jpg" that sits
// beside a video.
func TestVideoThumbnailForceKeepsSiblingJpg(t *testing.T) {
	r, root := setupTestServer(t)
	mustWrite(t, filepath.Join(root, "refvault_media", "cat.mp4"), "not-a-real-video")
	sibling := filepath.Join(root, "refvault_media", "cat.jpg")
	mustWrite(t, sibling, "USER-IMAGE")

	target := fmt.Sprintf("/api/media/thumbnail?rootPath=%s&mediaPath=refvault_media/cat.mp4&force=true", url.QueryEscape(root))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", target, nil))

	got, err := os.ReadFile(sibling)
	if err != nil || string(got) != "USER-IMAGE" {
		t.Fatalf("sibling jpg was removed or changed (status %d): %q, %v", w.Code, got, err)
	}
}
