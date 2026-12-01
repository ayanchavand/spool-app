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

// RenameSidecar moves/renames the sidecar file when a media file is moved or renamed.
func RenameSidecar(oldMediaPath, newMediaPath string) error {
	invalidateCachedSidecar(oldMediaPath)
	invalidateCachedSidecar(newMediaPath)

	oldSidecar := GetSidecarPath(oldMediaPath)
	newSidecar := GetSidecarPath(newMediaPath)

	if _, err := os.Stat(oldSidecar); err == nil {
		_ = os.MkdirAll(filepath.Dir(newSidecar), 0755)
		_ = os.Rename(oldSidecar, newSidecar)
	}

	// Fallback check
	oldFallback := oldMediaPath + ".json"
	newFallback := newMediaPath + ".json"
	if _, err := os.Stat(oldFallback); err == nil {
		_ = os.MkdirAll(filepath.Dir(newFallback), 0755)
		_ = os.Rename(oldFallback, newFallback)
	}

	return nil
}

// ResetAndRepopulateSidecars deletes all companion sidecar JSON files in canonicalRoot and recreates fresh ones with path tags.
// It explicitly preserves folder metadata (.folder_meta.json, folder_meta.json), moodboards (boards/*.json), and project config files.
func ResetAndRepopulateSidecars(canonicalRoot string) (models.RebuildSidecarsResponse, error) {
	t0 := time.Now()
	purgedCount := 0

	// 1. Walk library and delete only media sidecar JSON files
	_ = filepath.Walk(canonicalRoot, func(p string, info os.FileInfo, err error) error {
		if err != nil || info == nil || info.IsDir() {
			return nil
		}
		base := filepath.Base(p)
		baseLower := strings.ToLower(base)
		if !strings.HasSuffix(baseLower, ".json") {
			return nil
		}
		// Protect system and configuration files as well as folder descriptions / metadata
		if baseLower == "project.json" || baseLower == "library.json" || baseLower == "config.json" ||
			baseLower == "package.json" || baseLower == "tsconfig.json" ||
			baseLower == ".folder_meta.json" || baseLower == "folder_meta.json" {
			return nil
		}
		if strings.HasPrefix(filepath.ToSlash(p), filepath.ToSlash(filepath.Join(canonicalRoot, ".referencevault"))) ||
			strings.HasPrefix(filepath.ToSlash(p), filepath.ToSlash(filepath.Join(canonicalRoot, ".refvault"))) ||
			strings.HasPrefix(filepath.ToSlash(p), filepath.ToSlash(filepath.Join(canonicalRoot, "boards"))) {
			return nil
		}

		// Only remove if it is actually a media companion sidecar file
		if IsSidecarFile(p) {
			if err := os.Remove(p); err == nil {
				purgedCount++
			}
		}
		return nil
	})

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
		PurgedCount:      purgedCount,
		RepopulatedCount: len(items),
		ElapsedMs:        float64(time.Since(t0).Milliseconds()),
	}, nil
}

