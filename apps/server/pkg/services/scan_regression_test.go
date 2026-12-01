package services

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"reference-vault/server/pkg/db"
)

func writeTestFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}
}

// While a scan is busy probing videos, other writers must not be locked out.
func TestSyncVaultCacheDoesNotHoldWriteLockWhileProbing(t *testing.T) {
	root := t.TempDir()
	defer db.CloseVaultDb(root)
	writeTestFile(t, filepath.Join(root, "refvault_videos", "slow", "main.mp4"), "not really a video")

	probing := make(chan struct{})
	release := make(chan struct{})
	orig := probeVideoFn
	probeVideoFn = func(string) (ProbeResult, error) {
		close(probing)
		<-release
		return ProbeResult{}, nil
	}
	defer func() { probeVideoFn = orig }()

	scanDone := make(chan error, 1)
	go func() { scanDone <- SyncVaultCache(root) }()

	select {
	case <-probing:
	case <-time.After(10 * time.Second):
		t.Fatal("scan never reached the probe")
	}

	// A concurrent write (what a tag save does) has to go through right away.
	database, err := db.GetVaultDb(root)
	if err != nil {
		t.Fatal(err)
	}
	writeDone := make(chan error, 1)
	go func() {
		_, err := database.Exec("INSERT OR REPLACE INTO media_items (relative_path, type, size_bytes, tags_json, mtime_ms) VALUES ('x.jpg','image',1,'[]',1)")
		writeDone <- err
	}()

	select {
	case err := <-writeDone:
		if err != nil {
			t.Errorf("concurrent write failed: %v", err)
		}
	case <-time.After(3 * time.Second):
		t.Errorf("concurrent write was blocked while the scan was probing")
	}

	close(release)
	if err := <-scanDone; err != nil {
		t.Fatalf("scan failed: %v", err)
	}

	videos, err := GetCachedVideos(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(videos) != 1 || videos[0].RelativePath != "refvault_videos/slow" {
		t.Fatalf("expected the scanned video in cache, got %+v", videos)
	}
}

// A video sync must not make the media cache look fresh, or the reverse.
func TestSyncFreshnessIsTrackedPerCache(t *testing.T) {
	root := t.TempDir()
	defer db.CloseVaultDb(root)
	writeTestFile(t, filepath.Join(root, "refvault_videos", "v", "clips", "scene_01.mp4"), "c")
	writeTestFile(t, filepath.Join(root, "refvault_media", "a.jpg"), "img")

	if err := SyncVaultCache(root); err != nil {
		t.Fatal(err)
	}
	if !IsVaultCacheFresh(root, time.Minute) {
		t.Errorf("vault cache should be fresh after a vault sync")
	}
	if IsMediaCacheFresh(root, time.Minute) {
		t.Errorf("media cache must not be marked fresh by a vault sync")
	}

	if err := SyncMediaCache(root); err != nil {
		t.Fatal(err)
	}
	if !IsMediaCacheFresh(root, time.Minute) {
		t.Errorf("media cache should be fresh after a media sync")
	}
}

// The restructured scan must still add, update and remove rows correctly.
func TestSyncVaultCacheAddsUpdatesAndRemoves(t *testing.T) {
	root := t.TempDir()
	defer db.CloseVaultDb(root)
	a := filepath.Join(root, "refvault_videos", "a")
	b := filepath.Join(root, "refvault_videos", "b")
	writeTestFile(t, filepath.Join(a, "clips", "scene_01.mp4"), "c")
	writeTestFile(t, filepath.Join(a, "clips", "scene_02.mp4"), "c")
	writeTestFile(t, filepath.Join(a, "metadata.json"), `{"title":"first"}`)
	writeTestFile(t, filepath.Join(b, "clips", "scene_01.mp4"), "c")

	if err := SyncVaultCache(root); err != nil {
		t.Fatal(err)
	}
	videos, _ := GetCachedVideos(root)
	if len(videos) != 2 {
		t.Fatalf("expected 2 videos, got %d", len(videos))
	}

	// Update a (newer metadata.json), remove b.
	future := time.Now().Add(5 * time.Second)
	writeTestFile(t, filepath.Join(a, "metadata.json"), `{"title":"second"}`)
	_ = os.Chtimes(filepath.Join(a, "metadata.json"), future, future)
	if err := os.RemoveAll(b); err != nil {
		t.Fatal(err)
	}

	if err := SyncVaultCache(root); err != nil {
		t.Fatal(err)
	}
	videos, _ = GetCachedVideos(root)
	if len(videos) != 1 {
		t.Fatalf("expected 1 video after removing one, got %d", len(videos))
	}
	if title, _ := videos[0].Metadata["title"].(string); title != "second" {
		t.Errorf("expected updated metadata title 'second', got %q", title)
	}
	if len(videos[0].Clips) != 2 {
		t.Errorf("expected 2 clips, got %d", len(videos[0].Clips))
	}
}
