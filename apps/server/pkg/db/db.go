package db

import (
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite"
)

var (
	dbCache = make(map[string]*sql.DB)
	mu      sync.Mutex
)

// buildVaultDbDSN constructs a properly escaped file: URI DSN ensuring that
// all connections in the pool inherit resilient SQLite PRAGMAs and immediate transaction locking.
func buildVaultDbDSN(dbPath string) string {
	cleanPath := filepath.ToSlash(filepath.Clean(dbPath))

	// Split by '/' to escape each path segment individually so '/' separators are preserved.
	parts := strings.Split(cleanPath, "/")
	for i, part := range parts {
		if i == 0 && strings.HasSuffix(part, ":") {
			// Retain Windows volume designation e.g. "C:"
			continue
		}
		parts[i] = url.PathEscape(part)
	}
	escapedPath := strings.Join(parts, "/")

	var fileURI string
	if strings.HasPrefix(escapedPath, "//") {
		// UNC path on Windows: file://server/share/path
		fileURI = "file:" + escapedPath
	} else if strings.HasPrefix(escapedPath, "/") {
		// Unix absolute path: file:///path
		fileURI = "file://" + escapedPath
	} else {
		// Windows drive letter: file:///C:/path
		fileURI = "file:///" + escapedPath
	}

	params := url.Values{}
	params.Add("_pragma", "busy_timeout(30000)")
	params.Add("_pragma", "journal_mode(WAL)")
	params.Add("_pragma", "synchronous(NORMAL)")
	params.Add("_pragma", "temp_store(MEMORY)")
	params.Add("_pragma", "cache_size(-64000)")
	params.Add("_pragma", "mmap_size(0)")
	params.Add("_txlock", "immediate")

	return fileURI + "?" + params.Encode()
}

// vaultDbFileSuffixes are the SQLite main, WAL and shared-memory files of a cache DB.
var vaultDbFileSuffixes = []string{"", "-wal", "-shm"}

// quarantineUnwritableDb moves a cache DB aside when this process cannot write to it
// (e.g. it was created by a root-owned Docker container or another user). SQLite would
// otherwise open it read-only and every sync would fail, leaving a stale index whose
// paths may not match the files on disk. The cache is derived data, so starting a fresh
// one is safe; the old files are kept as *.unwritable.bak.
func quarantineUnwritableDb(dbPath string) {
	unwritable := false
	for _, suffix := range vaultDbFileSuffixes {
		f, err := os.OpenFile(dbPath+suffix, os.O_WRONLY, 0)
		if err == nil {
			_ = f.Close()
			continue
		}
		if os.IsPermission(err) {
			unwritable = true
			break
		}
	}
	if !unwritable {
		return
	}

	// Move the main file last so a failure part-way never leaves a fresh DB beside an old WAL.
	for _, suffix := range []string{"-wal", "-shm", ""} {
		src := dbPath + suffix
		if _, err := os.Lstat(src); err != nil {
			continue
		}
		dst := src + ".unwritable.bak"
		_ = os.Remove(dst)
		if err := os.Rename(src, dst); err != nil {
			fmt.Fprintf(os.Stderr, "[db] cache %s is not writable and could not be moved aside: %v\n", src, err)
			return
		}
	}
	fmt.Fprintf(os.Stderr, "[db] cache %s was not writable; moved it aside and rebuilding\n", dbPath)
}

// GetVaultDb returns a cached *sql.DB connection pool for the given library root.
func GetVaultDb(libraryRootPath string) (*sql.DB, error) {
	mu.Lock()
	defer mu.Unlock()

	cleanRoot := filepath.ToSlash(filepath.Clean(libraryRootPath))
	if db, ok := dbCache[cleanRoot]; ok {
		return db, nil
	}

	vaultDir := filepath.Join(cleanRoot, ".vault")
	if err := os.MkdirAll(vaultDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create .vault directory: %w", err)
	}

	dbPath := filepath.Join(vaultDir, "cache.db")
	quarantineUnwritableDb(dbPath)
	dsn := buildVaultDbDSN(dbPath)

	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("failed to open sqlite db at %s: %w", dbPath, err)
	}

	if err := db.Ping(); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("failed to initialize/ping sqlite db at %s: %w", dbPath, err)
	}

	// Fallback check: if WAL is unsupported by the underlying filesystem (e.g. exFAT/FAT32 without
	// shared memory), fall back to TRUNCATE and pin pool to 1 connection to avoid rollback contention.
	var journalMode string
	if err := db.QueryRow("PRAGMA journal_mode;").Scan(&journalMode); err != nil || strings.ToUpper(journalMode) != "WAL" {
		_, _ = db.Exec("PRAGMA journal_mode = TRUNCATE;")
		db.SetMaxOpenConns(1)
		db.SetMaxIdleConns(1)
	} else {
		db.SetMaxOpenConns(10)
		db.SetMaxIdleConns(5)
	}
	db.SetConnMaxLifetime(30 * time.Minute)
	db.SetConnMaxIdleTime(5 * time.Minute)

	// Schema setup
	schema := `
	CREATE TABLE IF NOT EXISTS library_meta (
		key TEXT PRIMARY KEY,
		value TEXT NOT NULL,
		updated_at INTEGER NOT NULL
	);

	CREATE TABLE IF NOT EXISTS videos (
		relative_path TEXT PRIMARY KEY,
		main_video_path TEXT NOT NULL,
		thumbnail_path TEXT,
		metadata_path TEXT,
		metadata_json TEXT,
		clips_metadata_path TEXT,
		clips_metadata_json TEXT,
		width INTEGER,
		height INTEGER,
		framerate TEXT,
		has_main_video INTEGER DEFAULT 1,
		mtime_ms INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);

	CREATE TABLE IF NOT EXISTS clips (
		media_path TEXT PRIMARY KEY,
		video_relative_path TEXT NOT NULL,
		metadata_json TEXT,
		mtime_ms INTEGER NOT NULL
	);

	CREATE TABLE IF NOT EXISTS media_items (
		relative_path TEXT PRIMARY KEY,
		type TEXT NOT NULL,
		size_bytes INTEGER NOT NULL,
		tags_json TEXT NOT NULL,
		width INTEGER,
		height INTEGER,
		mtime_ms INTEGER NOT NULL
	);

	CREATE INDEX IF NOT EXISTS idx_clips_video ON clips(video_relative_path);
	CREATE INDEX IF NOT EXISTS idx_media_type ON media_items(type);
	`

	if _, err := db.Exec(schema); err != nil {
		db.Close()
		return nil, fmt.Errorf("failed to create sqlite tables: %w", err)
	}

	// Schema migrations for existing databases
	_, _ = db.Exec("ALTER TABLE media_items ADD COLUMN width INTEGER;")
	_, _ = db.Exec("ALTER TABLE media_items ADD COLUMN height INTEGER;")
	_, _ = db.Exec("ALTER TABLE videos ADD COLUMN has_main_video INTEGER DEFAULT 1;")

	dbCache[cleanRoot] = db
	return db, nil
}

// CloseVaultDb closes and removes the cached *sql.DB connection pool for a library root.
func CloseVaultDb(libraryRootPath string) {
	mu.Lock()
	defer mu.Unlock()

	cleanRoot := filepath.ToSlash(filepath.Clean(libraryRootPath))
	if database, ok := dbCache[cleanRoot]; ok {
		_ = database.Close()
		delete(dbCache, cleanRoot)
	}
}

// CloseDbsForDriveRoot closes and evicts all cached database instances located on the given drive root or volume.
func CloseDbsForDriveRoot(driveRoot string) {
	mu.Lock()
	defer mu.Unlock()

	cleanDrive := strings.ToLower(filepath.ToSlash(driveRoot))
	cleanDrive = strings.TrimSuffix(cleanDrive, "/")
	if !strings.HasSuffix(cleanDrive, "/") {
		cleanDrive += "/"
	}

	for path, database := range dbCache {
		pathLower := strings.ToLower(path)
		if strings.HasPrefix(pathLower, cleanDrive) {
			_ = database.Close()
			delete(dbCache, path)
		}
	}
}

// CloseAllVaultDbs closes and clears all cached database pools, cleanly flushing WAL checkpoints.
func CloseAllVaultDbs() {
	mu.Lock()
	defer mu.Unlock()

	for k, database := range dbCache {
		_ = database.Close()
		delete(dbCache, k)
	}
}
