package db

import (
	"os"
	"path/filepath"
	"testing"
)

// A cache DB the server cannot write (e.g. created by a root-owned container) must be
// moved aside and rebuilt, not opened read-only with every sync failing.
func TestGetVaultDbRecoversFromUnwritableCache(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root can write read-only files")
	}
	root := t.TempDir()
	vaultDir := filepath.Join(root, ".vault")
	if err := os.MkdirAll(vaultDir, 0755); err != nil {
		t.Fatal(err)
	}

	// Create a valid DB, close it, then make it read-only.
	first, err := GetVaultDb(root)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := first.Exec("INSERT INTO videos (relative_path, main_video_path, mtime_ms, updated_at) VALUES ('stale/x', 'stale/x/main.mp4', 1, 1)"); err != nil {
		t.Fatal(err)
	}
	CloseVaultDb(root)
	dbPath := filepath.Join(vaultDir, "cache.db")
	if err := os.Chmod(dbPath, 0444); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { CloseVaultDb(root) })

	database, err := GetVaultDb(root)
	if err != nil {
		t.Fatalf("GetVaultDb: %v", err)
	}
	if _, err := database.Exec("INSERT INTO videos (relative_path, main_video_path, mtime_ms, updated_at) VALUES ('fresh/x', 'fresh/x/main.mp4', 1, 1)"); err != nil {
		t.Fatalf("write to rebuilt cache failed: %v", err)
	}
	var n int
	if err := database.QueryRow("SELECT COUNT(*) FROM videos WHERE relative_path = 'stale/x'").Scan(&n); err != nil || n != 0 {
		t.Errorf("stale row survived: n=%d err=%v", n, err)
	}
	if _, err := os.Stat(dbPath + ".unwritable.bak"); err != nil {
		t.Errorf("expected old cache kept as backup: %v", err)
	}
}
