package routes

import (
	"bytes"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"reference-vault/server/pkg/db"
)

// Cross-site pages must not be able to drive the API with the user's browser.
func TestCORSRejectsForeignOrigin(t *testing.T) {
	r, tempDir := setupTestServer(t)

	// Read-only endpoint so the test never writes into the real default library.
	req := httptest.NewRequest("GET", "/health", nil)
	req.Header.Set("Origin", "https://evil.example")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if got := w.Header().Get("Access-Control-Allow-Origin"); got == "https://evil.example" || got == "*" {
		t.Errorf("foreign origin reflected in Access-Control-Allow-Origin: %q", got)
	}
	if w.Code != http.StatusForbidden {
		t.Errorf("expected 403 for foreign-origin request, got %d (body %s)", w.Code, w.Body.String())
	}
	_ = tempDir
}

func TestCORSAllowsLocalAndSameOrigin(t *testing.T) {
	r, _ := setupTestServer(t)

	cases := []struct{ origin, host string }{
		{"http://localhost:5173", "127.0.0.1:4320"},
		{"http://tauri.localhost", "127.0.0.1:4320"},
		{"tauri://localhost", "127.0.0.1:4320"},
		{"http://192.168.1.20:4310", "192.168.1.20:4310"}, // Docker on LAN, same origin
	}
	for _, c := range cases {
		req := httptest.NewRequest("GET", "/health", nil)
		req.Host = c.host
		req.Header.Set("Origin", c.origin)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Errorf("origin %s host %s: expected 200, got %d", c.origin, c.host, w.Code)
		}
		if got := w.Header().Get("Access-Control-Allow-Origin"); got != c.origin {
			t.Errorf("origin %s: expected ACAO echo, got %q", c.origin, got)
		}
	}

	// No Origin (curl, Blender add-on) stays allowed.
	req := httptest.NewRequest("GET", "/health", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Errorf("no-origin request: expected 200, got %d", w.Code)
	}
}

// The upload "folder" parameter must not escape the library root.
func TestUploadFolderTraversalRejected(t *testing.T) {
	r, tempDir := setupTestServer(t)
	root := filepath.Join(tempDir, "lib")
	if err := os.MkdirAll(root, 0755); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.CloseVaultDb(root) })

	q := url.Values{}
	q.Set("rootPath", root)
	q.Set("fileName", "escape.png")
	q.Set("folder", "../../outside")
	req := httptest.NewRequest("POST", "/api/media/upload?"+q.Encode(), bytes.NewBufferString("not really a png"))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	escaped := filepath.Join(tempDir, "outside", "escape.png")
	if _, err := os.Stat(escaped); err == nil {
		t.Fatalf("upload escaped library root: wrote %s (status %d)", escaped, w.Code)
	}
	if w.Code != http.StatusBadRequest {
		t.Errorf("expected 400, got %d (body %s)", w.Code, w.Body.String())
	}
}

// The upload "folder" parameter must stay inside the media folder, not just the
// library root: "../refvault_videos/x" used to write into the videos tree.
func TestUploadFolderCannotLeaveMediaFolder(t *testing.T) {
	r, tempDir := setupTestServer(t)
	root := filepath.Join(tempDir, "lib")
	if err := os.MkdirAll(filepath.Join(root, "refvault_media"), 0755); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.CloseVaultDb(root) })

	q := url.Values{}
	q.Set("rootPath", root)
	q.Set("fileName", "escape.png")
	q.Set("folder", "../refvault_videos/x")
	req := httptest.NewRequest("POST", "/api/media/upload?"+q.Encode(), bytes.NewBufferString("not really a png"))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusBadRequest {
		t.Errorf("expected 400, got %d (body %s)", w.Code, w.Body.String())
	}
	if _, err := os.Stat(filepath.Join(root, "refvault_videos", "x", "escape.png")); err == nil {
		t.Fatal("upload escaped the media folder into refvault_videos")
	}
}

// A nested folder that does not exist yet is created, and its name is kept.
func TestUploadCreatesNestedFolder(t *testing.T) {
	r, tempDir := setupTestServer(t)
	root := filepath.Join(tempDir, "lib")
	if err := os.MkdirAll(filepath.Join(root, "refvault_media"), 0755); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.CloseVaultDb(root) })

	q := url.Values{}
	q.Set("rootPath", root)
	q.Set("fileName", "pic.png")
	q.Set("folder", "refvault_media/Concept Art/batch_01")
	req := httptest.NewRequest("POST", "/api/media/upload?"+q.Encode(), bytes.NewBufferString("not really a png"))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d (body %s)", w.Code, w.Body.String())
	}
	if _, err := os.Stat(filepath.Join(root, "refvault_media", "Concept Art", "batch_01", "pic.png")); err != nil {
		t.Fatalf("file not written to nested folder: %v", err)
	}
	if !bytes.Contains(w.Body.Bytes(), []byte(`"refvault_media/Concept Art/batch_01/pic.png"`)) {
		t.Errorf("response does not report the landed path: %s", w.Body.String())
	}
}

// Concurrent waiters must see the leader's error, not a silent nil.
func TestThumbFlightWaitersReceiveLeaderError(t *testing.T) {
	t.Parallel()
	g := &thumbFlightGroup{m: make(map[string]*thumbFlight)}
	boom := errors.New("boom")
	started := make(chan struct{})
	release := make(chan struct{})

	var leaderErr error
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		leaderErr = g.Do("k", func() error {
			close(started)
			<-release
			return boom
		})
	}()
	<-started

	waiterErr := make(chan error, 1)
	go func() { waiterErr <- g.Do("k", func() error { return nil }) }()
	time.Sleep(50 * time.Millisecond) // let the waiter block on the in-flight call
	close(release)
	wg.Wait()

	if !errors.Is(leaderErr, boom) {
		t.Fatalf("leader got %v", leaderErr)
	}
	if err := <-waiterErr; !errors.Is(err, boom) {
		t.Fatalf("waiter got %v, want leader's error", err)
	}
}
