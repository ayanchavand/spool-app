package services

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// SidecarMetadata stores tags and optional media metadata in a companion JSON file.
type SidecarMetadata struct {
	Tags       []string               `json:"tags"`
	Rating     int                    `json:"rating,omitempty"`
	Notes      string                 `json:"notes,omitempty"`
	CustomData map[string]interface{} `json:"custom_data,omitempty"`
	UpdatedAt  int64                  `json:"updated_at_ms,omitempty"`
}

// IsCensoredFile returns true if the media filename ends with "_censored" before its extension.
func IsCensoredFile(mediaPath string) bool {
	ext := filepath.Ext(mediaPath)
	stem := strings.TrimSuffix(filepath.Base(mediaPath), ext)
	return strings.HasSuffix(stem, "_censored")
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
	if !IsCensoredFile(mediaPath) {
		return
	}
	dir := filepath.Dir(mediaPath)
	base := filepath.Base(mediaPath)
	_ = os.Remove(filepath.Join(dir, "."+base+".json"))
	_ = os.Remove(filepath.Join(dir, base+".json"))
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

// IsSidecarFile returns true if the filename represents a sidecar JSON file (hidden or visible).
func IsSidecarFile(path string) bool {
	base := filepath.Base(path)
	if strings.HasSuffix(base, ".json") {
		// e.g. .video.mp4.json or video.mp4.json
		return true
	}
	return false
}

// ReadSidecar reads and parses the sidecar JSON file for a given media file.
// If mediaPath is a censored copy, it reads metadata from the original parent's sidecar.
func ReadSidecar(mediaPath string) (*SidecarMetadata, error) {
	primaryPath := GetSidecarPath(mediaPath)
	data, err := os.ReadFile(primaryPath)

	if os.IsNotExist(err) {
		// Fallback to non-hidden sidecar of original
		canonicalMedia := GetOriginalMediaPath(mediaPath)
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

	return &meta, nil
}

// WriteSidecar writes the sidecar metadata to the hidden dotfile sidecar path for mediaPath.
// If mediaPath is a censored image, it writes directly to the original companion image's sidecar.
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

	sidecarPath := GetSidecarPath(mediaPath)
	dir := filepath.Dir(sidecarPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}

	return os.WriteFile(sidecarPath, data, 0644)
}

// RemoveSidecar deletes the sidecar file associated with mediaPath, if it exists.
// If mediaPath is a censored copy, it only cleans up legacy censored sidecars, leaving the parent intact.
func RemoveSidecar(mediaPath string) error {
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

// RenameSidecar moves/renames the sidecar file when a media file is moved or renamed.
func RenameSidecar(oldMediaPath, newMediaPath string) error {
	oldSidecar := GetSidecarPath(oldMediaPath)
	newSidecar := GetSidecarPath(newMediaPath)

	if _, err := os.Stat(oldSidecar); err == nil {
		_ = os.MkdirAll(filepath.Dir(newSidecar), 0755)
		return os.Rename(oldSidecar, newSidecar)
	}

	// Fallback check
	oldFallback := oldMediaPath + ".json"
	newFallback := newMediaPath + ".json"
	if _, err := os.Stat(oldFallback); err == nil {
		_ = os.MkdirAll(filepath.Dir(newFallback), 0755)
		return os.Rename(oldFallback, newFallback)
	}

	return nil
}
