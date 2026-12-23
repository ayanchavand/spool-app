package services

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
)

// SidecarMetadata stores tags and optional media metadata in a companion JSON file.
type SidecarMetadata struct {
	Tags       []string               `json:"tags"`
	Rating     int                    `json:"rating,omitempty"`
	Notes      string                 `json:"notes,omitempty"`
	CustomData map[string]interface{} `json:"custom_data,omitempty"`
	UpdatedAt  int64                  `json:"updated_at_ms,omitempty"`
}

type cachedSidecarEntry struct {
	meta     *SidecarMetadata
	cachedAt time.Time
}

var (
	sidecarCacheMu sync.RWMutex
	sidecarCache   = make(map[string]cachedSidecarEntry)
)

func getCachedSidecar(key string) (*SidecarMetadata, bool) {
	sidecarCacheMu.RLock()
	defer sidecarCacheMu.RUnlock()
	entry, ok := sidecarCache[key]
	if ok && time.Since(entry.cachedAt) < 30*time.Second {
		cpy := *entry.meta
		if entry.meta.Tags != nil {
			cpy.Tags = append([]string(nil), entry.meta.Tags...)
		}
		if entry.meta.CustomData != nil {
			cpy.CustomData = make(map[string]interface{}, len(entry.meta.CustomData))
			for k, v := range entry.meta.CustomData {
				cpy.CustomData[k] = v
			}
		}
		return &cpy, true
	}
	return nil, false
}

func setCachedSidecar(key string, meta *SidecarMetadata) {
	sidecarCacheMu.Lock()
	defer sidecarCacheMu.Unlock()
	sidecarCache[key] = cachedSidecarEntry{
		meta:     meta,
		cachedAt: time.Now(),
	}
}

func invalidateCachedSidecar(key string) {
	sidecarCacheMu.Lock()
	defer sidecarCacheMu.Unlock()
	delete(sidecarCache, key)
}

// GetSidecarPath returns the hidden dotfile sidecar path for a given media file.
// E.g., "/path/to/photo.jpg" -> "/path/to/.photo.jpg.json"
func GetSidecarPath(mediaPath string) string {
	dir := filepath.Dir(mediaPath)
	base := filepath.Base(mediaPath)
	return filepath.Join(dir, "."+base+".json")
}

// MediaPathForSidecar is the inverse of GetSidecarPath: given a sidecar file it
// returns the media file it describes. It understands both the hidden form
// (".photo.jpg.json" -> "photo.jpg") and the legacy visible form
// ("photo.jpg.json" -> "photo.jpg").
func MediaPathForSidecar(sidecarPath string) string {
	dir := filepath.Dir(sidecarPath)
	base := filepath.Base(sidecarPath)
	if len(base) > len(".json") && strings.EqualFold(base[len(base)-len(".json"):], ".json") {
		base = base[:len(base)-len(".json")]
	}
	if strings.HasPrefix(base, ".") {
		hiddenTarget := filepath.Join(dir, strings.TrimPrefix(base, "."))
		// A media file that itself starts with a dot keeps its visible sidecar name.
		if _, err := os.Stat(filepath.Join(dir, base)); err == nil {
			return filepath.Join(dir, base)
		}
		return hiddenTarget
	}
	return filepath.Join(dir, base)
}

// IsSidecarFile returns true if the filename represents a sidecar JSON file (hidden or visible) for a media item.
// It explicitly excludes system configuration files and folder metadata files (.folder_meta.json, folder_meta.json).
func IsSidecarFile(path string) bool {
	base := filepath.Base(path)
	baseLower := strings.ToLower(base)
	if !strings.HasSuffix(baseLower, ".json") {
		return false
	}
	// Protect folder descriptions / metadata and project config files
	if baseLower == ".folder_meta.json" || baseLower == "folder_meta.json" ||
		baseLower == "project.json" || baseLower == "library.json" ||
		baseLower == "config.json" || baseLower == "package.json" ||
		baseLower == "tsconfig.json" {
		return false
	}

	// Must be of the form .<media_file>.json or <media_file>.json
	trimmed := strings.TrimSuffix(baseLower, ".json")
	trimmed = strings.TrimPrefix(trimmed, ".")
	ext := filepath.Ext(trimmed)
	return ext != ""
}

// ReadSidecar reads and parses the sidecar JSON file for a given media file.
func ReadSidecar(mediaPath string) (*SidecarMetadata, error) {
	if cached, ok := getCachedSidecar(mediaPath); ok {
		return cached, nil
	}

	primaryPath := GetSidecarPath(mediaPath)
	data, err := os.ReadFile(primaryPath)

	if os.IsNotExist(err) {
		// Fallback to non-hidden sidecar
		fallbackPath := mediaPath + ".json"
		data, err = os.ReadFile(fallbackPath)
	}

	if err != nil {
		return nil, err
	}

	var meta SidecarMetadata
	if err := json.Unmarshal(data, &meta); err != nil {
		return nil, err
	}

	if meta.Tags == nil {
		meta.Tags = []string{}
	}

	setCachedSidecar(mediaPath, &meta)
	return &meta, nil
}

// WriteSidecar writes the sidecar metadata to the hidden dotfile sidecar path for mediaPath.
func WriteSidecar(mediaPath string, meta *SidecarMetadata) error {
	if meta == nil {
		return errors.New("metadata cannot be nil")
	}

	meta.UpdatedAt = time.Now().UnixMilli()
	if meta.Tags == nil {
		meta.Tags = []string{}
	}

	data, err := json.MarshalIndent(meta, "", "  ")
	if err != nil {
		return err
	}

	primaryPath := GetSidecarPath(mediaPath)
	dir := filepath.Dir(primaryPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}

	setCachedSidecar(mediaPath, meta)
	return WriteFileAtomic(primaryPath, data, 0644)
}

// RemoveSidecar deletes the sidecar file associated with mediaPath, if it exists.
func RemoveSidecar(mediaPath string) error {
	invalidateCachedSidecar(mediaPath)

	primaryPath := GetSidecarPath(mediaPath)
	_ = os.Remove(primaryPath)

	fallbackPath := mediaPath + ".json"
	_ = os.Remove(fallbackPath)

	return nil
}

// moveSidecarFile moves one sidecar file. A sidecar already at dst (an orphan
// left by an earlier move or crash) is never overwritten: it is kept beside it
// as "<name>.bak-<unix ms>". Falls back to copy+delete across volumes.
func moveSidecarFile(src, dst string) {
	if _, err := os.Stat(src); err != nil {
		return
	}
	if filepath.Clean(src) == filepath.Clean(dst) {
		return
	}
	_ = os.MkdirAll(filepath.Dir(dst), 0755)
	if _, err := os.Lstat(dst); err == nil {
		backup := fmt.Sprintf("%s.bak-%d", dst, time.Now().UnixMilli())
		if err := os.Rename(dst, backup); err != nil {
			return // keep both files where they are rather than lose one
		}
	}
	if err := os.Rename(src, dst); err != nil {
		if err := CopyFile(src, dst); err == nil {
			_ = os.Remove(src)
		} else {
			_ = os.Remove(dst)
		}
	}
}

// RenameSidecar moves/renames the sidecar file when a media file is moved or renamed.
func RenameSidecar(oldMediaPath, newMediaPath string) error {
	invalidateCachedSidecar(oldMediaPath)
	invalidateCachedSidecar(newMediaPath)

	moveSidecarFile(GetSidecarPath(oldMediaPath), GetSidecarPath(newMediaPath))
	// Legacy visible form
	moveSidecarFile(oldMediaPath+".json", newMediaPath+".json")
	return nil
}

// skipSidecarRefreshDir reports whether a directory is never part of the media
// tree (caches, boards, video folders, tooling) during a sidecar refresh.
func skipSidecarRefreshDir(name string) bool {
	switch strings.ToLower(name) {
	case ".vault", ".referencevault", ".refvault", "boards", "node_modules", ".git", "refvault_videos":
		return true
	}
	return false
}

// ResetAndRepopulateSidecars refreshes the folder-derived tags of every media
// sidecar in canonicalRoot without losing user data.
//
// For each sidecar it removes tags that name a folder in the library (stale
// folder tags left behind by moves), adds the item's current folder tags, and
// keeps every other tag and every other field untouched (rating, notes,
// custom_data, source_url, pinner, ...). The original bytes of each rewritten
// sidecar are first copied to .vault/sidecar-backups/<timestamp>/ so a refresh
// can always be undone by hand. Sidecars whose media file is gone are left
// alone. Folder metadata, boards and project config files are never touched.
func ResetAndRepopulateSidecars(canonicalRoot string) (models.RebuildSidecarsResponse, error) {
	t0 := time.Now()
	refreshedCount := 0

	// 1. Collect every folder tag the current folder structure can produce.
	folderTags := make(map[string]bool)
	type sidecarEntry struct{ sidecarPath, mediaPath string }
	var sidecars []sidecarEntry
	_ = filepath.WalkDir(canonicalRoot, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			if p != canonicalRoot && skipSidecarRefreshDir(d.Name()) {
				return filepath.SkipDir
			}
			if rel, relErr := filepath.Rel(canonicalRoot, p); relErr == nil && rel != "." {
				for _, tag := range ExtractTagsFromPath(toForwardSlash(rel) + "/_") {
					folderTags[strings.ToLower(tag)] = true
				}
			}
			return nil
		}
		if !IsSidecarFile(p) {
			return nil
		}
		mediaPath := MediaPathForSidecar(p)
		if info, statErr := os.Stat(mediaPath); statErr != nil || info.IsDir() || inferMediaType(mediaPath) == "" {
			return nil // orphan or not a media sidecar: leave it alone
		}
		sidecars = append(sidecars, sidecarEntry{sidecarPath: p, mediaPath: mediaPath})
		return nil
	})

	// 2. Rewrite tags in place, preserving every other field.
	backupRoot := filepath.Join(canonicalRoot, ".vault", "sidecar-backups", t0.Format("20060102-150405"))
	for _, sc := range sidecars {
		original, err := os.ReadFile(sc.sidecarPath)
		if err != nil {
			continue
		}
		raw := map[string]interface{}{}
		if err := json.Unmarshal(original, &raw); err != nil {
			continue // unreadable sidecar: never overwrite it
		}

		rel, err := filepath.Rel(canonicalRoot, sc.mediaPath)
		if err != nil {
			continue
		}
		currentFolderTags := ExtractTagsFromPath(toForwardSlash(rel))

		seen := make(map[string]bool)
		newTags := make([]string, 0, len(currentFolderTags))
		for _, tag := range currentFolderTags {
			if key := strings.ToLower(tag); !seen[key] {
				seen[key] = true
				newTags = append(newTags, tag)
			}
		}
		if existing, ok := raw["tags"].([]interface{}); ok {
			for _, v := range existing {
				tag, ok := v.(string)
				if !ok || strings.TrimSpace(tag) == "" {
					continue
				}
				key := strings.ToLower(tag)
				if folderTags[key] || seen[key] {
					continue
				}
				seen[key] = true
				newTags = append(newTags, tag)
			}
		}

		raw["tags"] = newTags
		updated, err := json.MarshalIndent(raw, "", "  ")
		if err != nil {
			continue
		}
		if string(updated) == string(original) {
			continue
		}

		sidecarRel, err := filepath.Rel(canonicalRoot, sc.sidecarPath)
		if err != nil {
			continue
		}
		backupPath := filepath.Join(backupRoot, sidecarRel)
		if err := os.MkdirAll(filepath.Dir(backupPath), 0755); err != nil {
			return models.RebuildSidecarsResponse{}, fmt.Errorf("failed to back up sidecars: %w", err)
		}
		if err := WriteFileAtomic(backupPath, original, 0644); err != nil {
			return models.RebuildSidecarsResponse{}, fmt.Errorf("failed to back up sidecars: %w", err)
		}
		invalidateCachedSidecar(sc.mediaPath)
		if err := WriteFileAtomic(sc.sidecarPath, updated, 0644); err != nil {
			continue
		}
		refreshedCount++
	}

	// 2. Clear SQLite database cache
	if database, err := db.GetVaultDb(canonicalRoot); err == nil {
		_, _ = database.Exec("DELETE FROM media_items")
	}

	// 3. Force rescan and repopulate fresh sidecars and tags from directory hierarchy
	if err := SyncMediaCache(canonicalRoot); err != nil {
		return models.RebuildSidecarsResponse{}, fmt.Errorf("failed to repopulate media: %w", err)
	}

	items, _ := GetCachedMediaItems(canonicalRoot)

	return models.RebuildSidecarsResponse{
		Success:          true,
		PurgedCount:      refreshedCount,
		RepopulatedCount: len(items),
		ElapsedMs:        float64(time.Since(t0).Milliseconds()),
	}, nil
}
