package services

import (
	"os"
	"path/filepath"
	"testing"
)

func TestGetLibraryStats_DbAndDisk(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "rv_stats_test_*")
	if err != nil {
		t.Fatalf("Failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	// Create test folder structure
	mediaDir := filepath.Join(tempDir, "refvault_media", "environments")
	if err := os.MkdirAll(mediaDir, 0755); err != nil {
		t.Fatalf("Failed to create media dir: %v", err)
	}

	img1 := filepath.Join(mediaDir, "cyberpunk_city.jpg")
	if err := os.WriteFile(img1, []byte("fake image data 12345"), 0644); err != nil {
		t.Fatalf("Failed to write test image: %v", err)
	}

	// 1. Test disk-based stats before DB is synced
	diskStats, err := GetLibraryStats(tempDir)
	if err != nil {
		t.Fatalf("GetLibraryStats disk fallback failed: %v", err)
	}
	if diskStats.TotalFileCount == 0 {
		t.Errorf("Expected TotalFileCount > 0, got %d", diskStats.TotalFileCount)
	}

	// 2. Sync SQLite Media Cache
	if err := SyncMediaCache(tempDir); err != nil {
		t.Fatalf("SyncMediaCache failed: %v", err)
	}

	// 3. Test SQLite-accelerated stats
	dbStats, err := GetLibraryStats(tempDir)
	if err != nil {
		t.Fatalf("GetLibraryStats with DB failed: %v", err)
	}
	if dbStats.TotalFileCount != diskStats.TotalFileCount {
		t.Errorf("Expected TotalFileCount=%d, got %d", diskStats.TotalFileCount, dbStats.TotalFileCount)
	}
	if dbStats.TotalMediaCount != 1 {
		t.Errorf("Expected TotalMediaCount=1, got %d", dbStats.TotalMediaCount)
	}
}
