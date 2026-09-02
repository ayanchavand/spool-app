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
	Explicit   *bool                  `json:"explicit,omitempty"`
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

// IsCensoredFile returns true if the media filename ends with "_censored" (case-insensitive) before its extension.
func IsCensoredFile(mediaPath string) bool {
	ext := filepath.Ext(mediaPath)
	stem := strings.TrimSuffix(filepath.Base(mediaPath), ext)
	return strings.HasSuffix(strings.ToLower(stem), "_censored")
}

// GetOriginalMediaPath returns the corresponding raw media path if mediaPath is a censored file.
// E.g., "/path/to/photo_censored.jpg" -> "/path/to/photo.jpg"
func GetOriginalMediaPath(mediaPath string) string {
	if !IsCensoredFile(mediaPath) {
		return mediaPath
	}
	dir := filepath.Dir(mediaPath)
	ext := filepath.Ext(mediaPath)
	stem := strings.TrimSuffix(filepath.Base(mediaPath), ext)
	cleanStem := censoredSuffixRegex.ReplaceAllString(stem, "")
	return filepath.Join(dir, cleanStem+ext)
}

// PurgeCensoredSidecar deletes any separate sidecar JSON that was previously created directly for a censored image.
func PurgeCensoredSidecar(mediaPath string) {
	invalidateCachedSidecar(mediaPath)
	invalidateCachedSidecar(GetOriginalMediaPath(mediaPath))

	if !IsCensoredFile(mediaPath) {
		return
	}
	dir := filepath.Dir(mediaPath)
	base := filepath.Base(mediaPath)
	_ = os.Remove(filepath.Join(dir, "."+base+".json"))
	_ = os.Remove(filepath.Join(dir, base+".json"))
	baseLower := strings.ToLower(base)
	if baseLower != base {
		_ = os.Remove(filepath.Join(dir, "."+baseLower+".json"))
		_ = os.Remove(filepath.Join(dir, baseLower+".json"))
	}
}

// GetSidecarPath returns the hidden dotfile sidecar path for a given media file.
// If mediaPath is a censored copy, it returns the sidecar path for the original image.
// E.g., "/path/to/photo.jpg" -> "/path/to/.photo.jpg.json"
// E.g., "/path/to/photo_censored.jpg" -> "/path/to/.photo.jpg.json"
func GetSidecarPath(mediaPath string) string {
	canonicalMedia := GetOriginalMediaPath(mediaPath)
	dir := filepath.Dir(canonicalMedia)
	base := filepath.Base(canonicalMedia)
	return filepath.Join(dir, "."+base+".json")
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
	// Check if trimmed contains a file extension (e.g. "photo.jpg" or "video.mp4")
	ext := filepath.Ext(trimmed)
	return ext != ""
}

// ReadSidecar reads and parses the sidecar JSON file for a given media file.
// If mediaPath is a censored copy, it reads metadata from the original parent's sidecar.
func ReadSidecar(mediaPath string) (*SidecarMetadata, error) {
	canonicalMedia := GetOriginalMediaPath(mediaPath)
	if cached, ok := getCachedSidecar(canonicalMedia); ok {
		return cached, nil
	}

	primaryPath := GetSidecarPath(canonicalMedia)
	data, err := os.ReadFile(primaryPath)

	if os.IsNotExist(err) {
		// Fallback to non-hidden sidecar of original
		fallbackPath := canonicalMedia + ".json"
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

	setCachedSidecar(canonicalMedia, &meta)
	return &meta, nil
}

// WriteSidecar writes the sidecar metadata to the hidden dotfile sidecar path for mediaPath.
// If mediaPath is a censored image, it writes directly to the original companion image's sidecar.
func WriteSidecar(mediaPath string, meta *SidecarMetadata) error {
	if meta == nil {
		return errors.New("metadata cannot be nil")
	}

	if IsCensoredFile(mediaPath) {
		PurgeCensoredSidecar(mediaPath)
	}

	canonicalMedia := GetOriginalMediaPath(mediaPath)
	meta.UpdatedAt = time.Now().UnixMilli()
	if meta.Tags == nil {
		meta.Tags = []string{}
	}

	data, err := json.MarshalIndent(meta, "", "  ")
	if err != nil {
		return err
	}

	primaryPath := GetSidecarPath(canonicalMedia)
	dir := filepath.Dir(primaryPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}

	setCachedSidecar(canonicalMedia, meta)
	return os.WriteFile(primaryPath, data, 0644)
}

// MarkExplicitStatus updates the sidecar JSON for a given media file to record whether it is explicit or not explicit.
func MarkExplicitStatus(mediaPath string, isExplicit bool) error {
	canonicalMedia := GetOriginalMediaPath(mediaPath)
	meta, err := ReadSidecar(canonicalMedia)
	if err != nil || meta == nil {
		meta = &SidecarMetadata{
			Tags: []string{},
		}
	}
	meta.Explicit = &isExplicit
	if meta.CustomData == nil {
		meta.CustomData = make(map[string]interface{})
	}
	meta.CustomData["explicit"] = isExplicit
	if isExplicit {
		meta.CustomData["censor_status"] = "explicit"
	} else {
		meta.CustomData["censor_status"] = "not_explicit"
	}
	return WriteSidecar(canonicalMedia, meta)
}

// RemoveSidecar deletes the sidecar file associated with mediaPath, if it exists.
// If mediaPath is a censored copy, it only cleans up legacy censored sidecars, leaving the parent intact.
func RemoveSidecar(mediaPath string) error {
	invalidateCachedSidecar(mediaPath)
	invalidateCachedSidecar(GetOriginalMediaPath(mediaPath))

	if IsCensoredFile(mediaPath) {
		PurgeCensoredSidecar(mediaPath)
		return nil
	}
	primaryPath := GetSidecarPath(mediaPath)
	_ = os.Remove(primaryPath)

	fallbackPath := mediaPath + ".json"
	_ = os.Remove(fallbackPath)

	return nil
}

// RenameSidecar moves/renames the sidecar file and companion media files when a media file is moved or renamed.
func RenameSidecar(oldMediaPath, newMediaPath string) error {
	origOld := GetOriginalMediaPath(oldMediaPath)
	origNew := GetOriginalMediaPath(newMediaPath)

	invalidateCachedSidecar(origOld)
	invalidateCachedSidecar(origNew)
	invalidateCachedSidecar(oldMediaPath)
	invalidateCachedSidecar(newMediaPath)

	oldSidecar := GetSidecarPath(origOld)
	newSidecar := GetSidecarPath(origNew)

	if _, err := os.Stat(oldSidecar); err == nil {
		_ = os.MkdirAll(filepath.Dir(newSidecar), 0755)
		_ = os.Rename(oldSidecar, newSidecar)
	}

	// Fallback check
	oldFallback := origOld + ".json"
	newFallback := origNew + ".json"
	if _, err := os.Stat(oldFallback); err == nil {
		_ = os.MkdirAll(filepath.Dir(newFallback), 0755)
		_ = os.Rename(oldFallback, newFallback)
	}

	// If companion censored file also exists, rename/move it alongside so it stays with the original
	censoredOld := GetCensoredOutputPath(origOld)
	censoredNew := GetCensoredOutputPath(origNew)
	if _, err := os.Stat(censoredOld); err == nil && censoredOld != oldMediaPath {
		_ = os.MkdirAll(filepath.Dir(censoredNew), 0755)
		_ = os.Rename(censoredOld, censoredNew)
		PurgeCensoredSidecar(censoredOld)
		PurgeCensoredSidecar(censoredNew)
	}

	// If oldMediaPath was the censored copy, also move the original if it exists
	if IsCensoredFile(oldMediaPath) {
		if _, err := os.Stat(origOld); err == nil && origOld != oldMediaPath {
			_ = os.MkdirAll(filepath.Dir(origNew), 0755)
			_ = os.Rename(origOld, origNew)
		}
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

