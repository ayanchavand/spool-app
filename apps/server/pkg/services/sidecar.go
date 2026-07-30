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

// GetSidecarPath returns the hidden dotfile sidecar path for a given media file.
// E.g., "/path/to/video.mp4" -> "/path/to/.video.mp4.json"
func GetSidecarPath(mediaPath string) string {
	dir := filepath.Dir(mediaPath)
	base := filepath.Base(mediaPath)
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
// Checks hidden dotfile first (".video.mp4.json"), then non-hidden ("video.mp4.json").
func ReadSidecar(mediaPath string) (*SidecarMetadata, error) {
	primaryPath := GetSidecarPath(mediaPath)
	data, err := os.ReadFile(primaryPath)

	if os.IsNotExist(err) {
		// Fallback to non-hidden sidecar if user created one manually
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

	sidecarPath := GetSidecarPath(mediaPath)
	dir := filepath.Dir(sidecarPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}

	return os.WriteFile(sidecarPath, data, 0644)
}

// RemoveSidecar deletes the sidecar file associated with mediaPath, if it exists.
func RemoveSidecar(mediaPath string) error {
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
