package services

import (
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"

	"reference-vault/server/pkg/db"
)

// movedItemTagsJSON returns the tags JSON for an item that was just moved or
// renamed. The sidecar travels with the file, so its tags win; folder-derived
// tags are only a fallback for items that have no readable sidecar.
func movedItemTagsJSON(absPath, forwardRel string) string {
	var tags []string
	if meta, err := ReadSidecar(absPath); err == nil && meta != nil {
		tags = meta.Tags
	} else {
		tags = ExtractTagsFromPath(forwardRel)
	}
	if tags == nil {
		tags = []string{}
	}
	b, _ := json.Marshal(tags)
	return string(b)
}

// lookupMediaDims returns the cached width/height of an item (nil when unknown)
// so a move can carry them over to the new cache row.
func lookupMediaDims(database *sql.DB, rel string) (interface{}, interface{}) {
	var w, h interface{}
	if err := database.QueryRow("SELECT width, height FROM media_items WHERE relative_path = ?", rel).Scan(&w, &h); err != nil {
		return nil, nil
	}
	return w, h
}

// mediaCacheRow is a media_items row to upsert after a move.
type mediaCacheRow struct {
	rel    string
	mType  string
	size   int64
	tags   string
	width  interface{}
	height interface{}
	mtime  int64
}

const upsertMediaItemSQL = `
	INSERT INTO media_items (relative_path, type, size_bytes, tags_json, width, height, mtime_ms)
	VALUES (?, ?, ?, ?, ?, ?, ?)
	ON CONFLICT(relative_path) DO UPDATE SET
		type = excluded.type,
		size_bytes = excluded.size_bytes,
		tags_json = excluded.tags_json,
		width = excluded.width,
		height = excluded.height,
		mtime_ms = excluded.mtime_ms
`

// flushMediaCacheOps applies cache row deletes, then upserts, in a single
// transaction. Batch file operations collect their row changes and flush them
// once at the end: one commit instead of one per statement, and no write lock
// is held while files are being moved or copied.
func flushMediaCacheOps(database *sql.DB, deletes []string, upserts []mediaCacheRow) {
	if database == nil || (len(deletes) == 0 && len(upserts) == 0) {
		return
	}
	tx, err := database.Begin()
	if err != nil {
		return
	}
	if len(deletes) > 0 {
		if stmt, err := tx.Prepare("DELETE FROM media_items WHERE relative_path = ?"); err == nil {
			for _, rel := range deletes {
				_, _ = stmt.Exec(rel)
			}
			stmt.Close()
		}
	}
	if len(upserts) > 0 {
		if stmt, err := tx.Prepare(upsertMediaItemSQL); err == nil {
			for _, r := range upserts {
				_, _ = stmt.Exec(r.rel, r.mType, r.size, r.tags, r.width, r.height, r.mtime)
			}
			stmt.Close()
		}
	}
	_ = tx.Commit()
}

// mediaPrefixRange returns the bounds of every relative_path under dirPrefix
// (which must end in "/"): relative_path >= lo AND relative_path < hi. Unlike
// LIKE it uses the primary key index and has no wildcard characters to escape.
func mediaPrefixRange(dirPrefix string) (lo, hi string) {
	return dirPrefix, strings.TrimSuffix(dirPrefix, "/") + "0" // '0' sorts right after '/'
}

// CacheMediaFile adds or refreshes the media_items row of one file, so a
// single upload does not need a full SyncMediaCache walk of the library.
// Tags come from the sidecar when there is one, else from the folder path.
func CacheMediaFile(libraryRoot, absPath string) error {
	database, err := db.GetVaultDb(libraryRoot)
	if err != nil {
		return err
	}
	info, err := os.Stat(absPath)
	if err != nil {
		return err
	}
	mType := inferMediaType(absPath)
	if mType == "" || !info.Mode().IsRegular() {
		return nil
	}
	rel, err := filepath.Rel(libraryRoot, absPath)
	if err != nil {
		return err
	}
	forwardRel := filepath.ToSlash(rel)
	var width, height interface{}
	if mType == "image" || mType == "gif" {
		if w, h := probeImageDimensions(absPath); w > 0 && h > 0 {
			width, height = w, h
		}
	}
	flushMediaCacheOps(database, nil, []mediaCacheRow{{
		rel:    forwardRel,
		mType:  mType,
		size:   info.Size(),
		tags:   movedItemTagsJSON(absPath, forwardRel),
		width:  width,
		height: height,
		mtime:  info.ModTime().UnixMilli(),
	}})
	return nil
}

// MediaPrefixRange is mediaPrefixRange for callers outside this package.
func MediaPrefixRange(dirPrefix string) (lo, hi string) {
	return mediaPrefixRange(dirPrefix)
}
