package services

import (
	"os"
	"path/filepath"
	"sort"
	"testing"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
)

func cachedMediaPaths(t *testing.T, root string) []string {
	t.Helper()
	database, err := db.GetVaultDb(root)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := database.Query("SELECT relative_path FROM media_items")
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var p string
		if err := rows.Scan(&p); err != nil {
			t.Fatal(err)
		}
		out = append(out, p)
	}
	sort.Strings(out)
	return out
}

func assertPaths(t *testing.T, got, want []string) {
	t.Helper()
	sort.Strings(want)
	if len(got) != len(want) {
		t.Fatalf("cache rows = %v, want %v", got, want)
	}
	for i := range got {
		if got[i] != want[i] {
			t.Fatalf("cache rows = %v, want %v", got, want)
		}
	}
}

// LIKE treated "_" in a folder name as a wildcard, so renaming "a_b" also
// rewrote the cache rows of a sibling such as "aXb". The prefix range must not.
func TestRenameMediaFolderCacheUsesExactPrefix(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "a_b", "x.png"), "x")
	fsWrite(t, filepath.Join(mBase, "a_b", "deep", "y.png"), "y")
	fsWrite(t, filepath.Join(mBase, "aXb", "z.png"), "z")
	fsWrite(t, filepath.Join(mBase, "a_b2", "w.png"), "w")
	fsWrite(t, filepath.Join(mBase, "100%", "p.png"), "p")
	if err := SyncMediaCache(root); err != nil {
		t.Fatal(err)
	}

	if _, _, _, err := RenameMediaFolder(root, models.RenameMediaFolderRequest{FolderPath: "a_b", NewFolderName: "renamed"}); err != nil {
		t.Fatal(err)
	}
	if _, _, _, err := RenameMediaFolder(root, models.RenameMediaFolderRequest{FolderPath: "100%", NewFolderName: "full"}); err != nil {
		t.Fatal(err)
	}

	assertPaths(t, cachedMediaPaths(t, root), []string{
		"refvault_media/renamed/x.png",
		"refvault_media/renamed/deep/y.png",
		"refvault_media/aXb/z.png",
		"refvault_media/a_b2/w.png",
		"refvault_media/full/p.png",
	})
}

func TestBatchMoveAndDeleteUpdateCacheRows(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "src", "a.png"), "a")
	fsWrite(t, filepath.Join(mBase, "src", "b.png"), "b")
	fsWrite(t, filepath.Join(mBase, "dst", "c.png"), "c")
	if err := SyncMediaCache(root); err != nil {
		t.Fatal(err)
	}

	n, _, err := BatchMoveMedia(root, models.BatchMoveMediaRequest{
		MediaRelativePaths: []string{"refvault_media/src/a.png", "refvault_media/src/b.png", "refvault_media/dst/c.png"},
		TargetCategory:     "dst",
	})
	if err != nil || n != 3 {
		t.Fatalf("n=%d err=%v", n, err)
	}
	assertPaths(t, cachedMediaPaths(t, root), []string{
		"refvault_media/dst/a.png",
		"refvault_media/dst/b.png",
		"refvault_media/dst/c.png", // moved onto itself: row must survive
	})

	if _, err := BatchDeleteMedia(root, models.BatchDeleteMediaRequest{
		MediaRelativePaths: []string{"refvault_media/dst/a.png", "refvault_media/dst/c.png"},
	}); err != nil {
		t.Fatal(err)
	}
	assertPaths(t, cachedMediaPaths(t, root), []string{"refvault_media/dst/b.png"})
}

func TestMediaFolderTreeCountsUseCacheAndUnsyncedFiles(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "top.png"), "12")
	fsWrite(t, filepath.Join(mBase, "f", "a.png"), "123")
	fsWrite(t, filepath.Join(mBase, "f", "sub", "b.png"), "1234")
	if err := os.MkdirAll(filepath.Join(mBase, "empty"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := SyncMediaCache(root); err != nil {
		t.Fatal(err)
	}
	// Added after the sync: not in the cache, must still be counted.
	fsWrite(t, filepath.Join(mBase, "f", "new.png"), "12345")

	tree, total, totalBytes, err := GetMediaFolderTree(root)
	if err != nil {
		t.Fatal(err)
	}
	if total != 4 || totalBytes != 2+3+4+5 {
		t.Fatalf("total=%d bytes=%d", total, totalBytes)
	}
	if len(tree) != 2 || tree[0].Name != "empty" || tree[1].Name != "f" {
		t.Fatalf("tree roots = %+v", tree)
	}
	f := tree[1]
	if f.FileCount != 3 || f.TotalSizeBytes != 3+4+5 {
		t.Fatalf("f count=%d bytes=%d", f.FileCount, f.TotalSizeBytes)
	}
	if len(f.Subfolders) != 1 || f.Subfolders[0].FileCount != 1 || f.Subfolders[0].TotalSizeBytes != 4 {
		t.Fatalf("f/sub = %+v", f.Subfolders)
	}
	if tree[0].FileCount != 0 || !tree[0].IsLeaf {
		t.Fatalf("empty = %+v", tree[0])
	}
}

// A scan must not write anything into the library: folder-derived tags are
// computed, never persisted as sidecars.
func TestSyncMediaCacheWritesNoSidecars(t *testing.T) {
	root, mBase := newLib(t)
	img := filepath.Join(mBase, "cats", "a.png")
	fsWrite(t, img, "a")
	if err := SyncMediaCache(root); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(GetSidecarPath(img)); !os.IsNotExist(err) {
		t.Fatalf("scan created a sidecar: err=%v", err)
	}
	database, err := db.GetVaultDb(root)
	if err != nil {
		t.Fatal(err)
	}
	var tags string
	if err := database.QueryRow("SELECT tags_json FROM media_items WHERE relative_path = ?", "refvault_media/cats/a.png").Scan(&tags); err != nil {
		t.Fatal(err)
	}
	if tags == "[]" || tags == "" {
		t.Fatalf("expected folder-derived tags, got %q", tags)
	}
}

func TestCacheMediaFileAddsOneRow(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "old.png"), "o")
	if err := SyncMediaCache(root); err != nil {
		t.Fatal(err)
	}
	added := filepath.Join(mBase, "up", "new.png")
	fsWrite(t, added, "new")
	if err := CacheMediaFile(root, added); err != nil {
		t.Fatal(err)
	}
	assertPaths(t, cachedMediaPaths(t, root), []string{"refvault_media/old.png", "refvault_media/up/new.png"})
	if _, err := os.Stat(GetSidecarPath(added)); !os.IsNotExist(err) {
		t.Fatalf("CacheMediaFile created a sidecar: err=%v", err)
	}
}
