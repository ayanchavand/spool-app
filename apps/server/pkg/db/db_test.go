package db

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func TestGetVaultDb(t *testing.T) {
	tempDir := t.TempDir()
	defer CloseVaultDb(tempDir)

	database, err := GetVaultDb(tempDir)
	if err != nil {
		t.Fatalf("GetVaultDb failed: %v", err)
	}

	if database == nil {
		t.Fatal("Expected non-nil database instance")
	}

	// Verify caching - calling again returns same database pointer
	cachedDb, err := GetVaultDb(tempDir)
	if err != nil {
		t.Fatalf("GetVaultDb cached call failed: %v", err)
	}

	if database != cachedDb {
		t.Error("Expected GetVaultDb to return cached instance for same root path")
	}

	// Verify tables were created
	var tableName string
	err = database.QueryRow("SELECT name FROM sqlite_master WHERE type='table' AND name='videos'").Scan(&tableName)
	if err != nil || tableName != "videos" {
		t.Errorf("Expected 'videos' table to exist, got %v", err)
	}

	dbPath := filepath.Join(tempDir, ".vault", "cache.db")
	_ = dbPath
}

func TestReplugDrive(t *testing.T) {
	tempDir := t.TempDir()
	driveRoot := filepath.VolumeName(tempDir)
	if driveRoot == "" {
		driveRoot = "/"
	}

	database, err := GetVaultDb(tempDir)
	if err != nil {
		t.Fatalf("Failed to open vault DB: %v", err)
	}

	_, err = database.Exec("INSERT INTO library_meta (key, value, updated_at) VALUES ('drive_test', 'persisted', 100)")
	if err != nil {
		t.Fatalf("Failed to write to DB: %v", err)
	}

	// Simulate drive removal
	CloseDbsForDriveRoot(driveRoot)

	// Verify it was evicted from cache
	mu.Lock()
	cleanRoot := filepath.ToSlash(filepath.Clean(tempDir))
	_, exists := dbCache[cleanRoot]
	mu.Unlock()
	if exists {
		t.Errorf("Expected dbCache to be evicted for %s after drive removal", cleanRoot)
	}

	// Simulate replug of the same drive
	reconnectedDb, err := GetVaultDb(tempDir)
	if err != nil {
		t.Fatalf("Failed to re-open vault DB after replug: %v", err)
	}
	defer CloseVaultDb(tempDir)

	var val string
	err = reconnectedDb.QueryRow("SELECT value FROM library_meta WHERE key='drive_test'").Scan(&val)
	if err != nil || val != "persisted" {
		t.Fatalf("Failed to read persisted data after replug: %v (val=%q)", err, val)
	}
}

func TestBuildDSN_UNCPath(t *testing.T) {
	uncPath := `\\nas-server\vaults\art_references\.vault\cache.db`
	dsn := buildVaultDbDSN(uncPath)

	// In SQLite RFC 8089 URI, UNC paths must format with authority: file://nas-server/vaults/...
	if !strings.HasPrefix(dsn, "file://nas-server/vaults/art_references/.vault/cache.db?") {
		t.Errorf("Unexpected UNC DSN format: %s", dsn)
	}
	if !strings.Contains(dsn, "_txlock=immediate") {
		t.Errorf("Expected DSN to contain _txlock=immediate, got: %s", dsn)
	}
}

func TestPathWithSpecialCharacters(t *testing.T) {
	// On Windows, '?' is not valid in directory names (OS error: The filename, directory name, or volume label syntax is incorrect).
	// But '#', '%', spaces, and unicode are very common on external/removable volumes.
	baseTemp := t.TempDir()
	specialDir := filepath.Join(baseTemp, "Vault #1 %20 [2026] special")
	if err := os.MkdirAll(specialDir, 0755); err != nil {
		t.Fatalf("Failed to create special dir: %v", err)
	}
	defer CloseVaultDb(specialDir)

	database, err := GetVaultDb(specialDir)
	if err != nil {
		t.Fatalf("Failed to open database with special characters: %v", err)
	}

	_, err = database.Exec("INSERT INTO library_meta (key, value, updated_at) VALUES ('test', 'val', 123)")
	if err != nil {
		t.Fatalf("Failed to write to database with special characters: %v", err)
	}

	var val string
	err = database.QueryRow("SELECT value FROM library_meta WHERE key='test'").Scan(&val)
	if err != nil || val != "val" {
		t.Fatalf("Failed to read from database: %v", err)
	}
}

func TestRepro_SecondaryConnection_BusyTimeoutZero(t *testing.T) {
	tempDir := t.TempDir()
	defer CloseVaultDb(tempDir)

	database, err := GetVaultDb(tempDir)
	if err != nil {
		t.Fatalf("GetVaultDb failed: %v", err)
	}

	// Checkout connection 1 (which received the PRAGMA on db.Exec during GetVaultDb)
	conn1, err := database.Conn(t.Context())
	if err != nil {
		t.Fatalf("Failed to checkout conn1: %v", err)
	}
	defer conn1.Close()

	// Checkout connection 2 (spawned newly by pool)
	conn2, err := database.Conn(t.Context())
	if err != nil {
		t.Fatalf("Failed to checkout conn2: %v", err)
	}
	defer conn2.Close()

	var timeout1, timeout2 int
	if err := conn1.QueryRowContext(t.Context(), "PRAGMA busy_timeout;").Scan(&timeout1); err != nil {
		t.Fatalf("Failed to query conn1 busy_timeout: %v", err)
	}
	if err := conn2.QueryRowContext(t.Context(), "PRAGMA busy_timeout;").Scan(&timeout2); err != nil {
		t.Fatalf("Failed to query conn2 busy_timeout: %v", err)
	}

	t.Logf("conn1 busy_timeout: %d ms, conn2 busy_timeout: %d ms", timeout1, timeout2)

	// In the unpatched code, conn2 has busy_timeout == 0
	if timeout2 == 0 {
		t.Errorf("BUG CONFIRMED: conn2 in pool has busy_timeout == 0 (unscoped PRAGMA)")
	}
}

func TestConcurrentTransactions_ImmediatePass(t *testing.T) {
	tempDir := t.TempDir()
	defer CloseVaultDb(tempDir)

	database, err := GetVaultDb(tempDir)
	if err != nil {
		t.Fatalf("GetVaultDb failed: %v", err)
	}

	const numGoroutines = 8
	var wg sync.WaitGroup
	errChan := make(chan error, numGoroutines)

	startBarrier := make(chan struct{})

	for i := 0; i < numGoroutines; i++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			<-startBarrier // All start simultaneously

			tx, err := database.Begin()
			if err != nil {
				errChan <- fmt.Errorf("goroutine %d Begin failed: %w", id, err)
				return
			}
			defer tx.Rollback()

			// Read and write in same transaction
			var cnt int
			if err := tx.QueryRow("SELECT COUNT(*) FROM library_meta").Scan(&cnt); err != nil {
				errChan <- fmt.Errorf("goroutine %d read failed: %w", id, err)
				return
			}

			key := fmt.Sprintf("key_%d", id)
			val := fmt.Sprintf("val_%d", id)
			if _, err := tx.Exec("INSERT INTO library_meta (key, value, updated_at) VALUES (?, ?, ?)", key, val, cnt); err != nil {
				errChan <- fmt.Errorf("goroutine %d write failed: %w", id, err)
				return
			}

			if err := tx.Commit(); err != nil {
				errChan <- fmt.Errorf("goroutine %d commit failed: %w", id, err)
				return
			}
		}(i)
	}

	close(startBarrier)
	wg.Wait()
	close(errChan)

	for err := range errChan {
		if err != nil {
			t.Fatalf("Concurrent transaction error under immediate mode: %v", err)
		}
	}

	// Verify all records were written
	var count int
	if err := database.QueryRow("SELECT COUNT(*) FROM library_meta").Scan(&count); err != nil || count != numGoroutines {
		t.Fatalf("Expected %d rows, got %d (err: %v)", numGoroutines, count, err)
	}
}
