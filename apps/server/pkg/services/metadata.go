package services

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"

	"reference-vault/server/pkg/models"
)

// ReadJSONFile reads and unmarshals any JSON file into target struct/map.
func ReadJSONFile(filePath string, target interface{}) error {
	data, err := os.ReadFile(filePath)
	if err != nil {
		return err
	}
	return json.Unmarshal(data, target)
}

// WriteJSONFile marshals and writes target struct/map as formatted JSON atomically.
func WriteJSONFile(filePath string, target interface{}) error {
	dir := filepath.Dir(filePath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return fmt.Errorf("failed to create parent directories for %s: %w", filePath, err)
	}

	data, err := json.MarshalIndent(target, "", "  ")
	if err != nil {
		return fmt.Errorf("failed to marshal json: %w", err)
	}
	data = append(data, '\n')

	tmpFile, err := os.CreateTemp(dir, fmt.Sprintf(".%s.*.tmp", filepath.Base(filePath)))
	if err != nil {
		return fmt.Errorf("failed to create temp json file in %s: %w", dir, err)
	}
	tmpName := tmpFile.Name()

	if _, err := tmpFile.Write(data); err != nil {
		_ = tmpFile.Close()
		_ = os.Remove(tmpName)
		return fmt.Errorf("failed to write temp json file %s: %w", tmpName, err)
	}
	if err := tmpFile.Close(); err != nil {
		_ = os.Remove(tmpName)
		return fmt.Errorf("failed to close temp json file %s: %w", tmpName, err)
	}

	if err := os.Rename(tmpName, filePath); err != nil {
		_ = os.Remove(tmpName)
		return fmt.Errorf("failed to rename temp json file to %s: %w", filePath, err)
	}

	return nil
}

// libraryConfigCandidates lists every place library.json has lived, newest
// layout first: the project root (which also covers the oldest layout, where
// the library root was itself the videos folder), then the videos folder in
// both spellings.
func libraryConfigCandidates(libraryRoot string) []string {
	out := []string{filepath.Join(libraryRoot, LibraryConfigName)}
	for _, name := range []string{VideosDirName, legacyVideosDirName} {
		out = append(out, filepath.Join(libraryRoot, name, LibraryConfigName))
	}
	return out
}

// resolveLibraryConfigReadPath returns the library.json to read. When copies
// exist in more than one place (a library that predates the move to the
// project root), the most recently written one wins, so a stale older copy
// can never shadow the settings the user saved last.
func resolveLibraryConfigReadPath(libraryRoot string) string {
	best := ""
	var bestTime int64
	for _, c := range libraryConfigCandidates(libraryRoot) {
		info, err := os.Stat(c)
		if err != nil || info.IsDir() {
			continue
		}
		if t := info.ModTime().UnixNano(); best == "" || t > bestTime {
			best, bestTime = c, t
		}
	}
	if best != "" {
		return best
	}
	return resolveLibraryConfigWritePath(libraryRoot)
}

// resolveLibraryConfigWritePath returns where library.json is saved: the
// project root. Older copies in the videos folder are left in place
// (untouched) as a backup; the newer root copy is read from then on.
func resolveLibraryConfigWritePath(libraryRoot string) string {
	return filepath.Join(libraryRoot, LibraryConfigName)
}

// GetLibraryConfig reads library.json or returns default empty fields config.
func GetLibraryConfig(libraryRoot string) (models.LibraryConfig, error) {
	configPath := resolveLibraryConfigReadPath(libraryRoot)
	var cfg models.LibraryConfig

	err := ReadJSONFile(configPath, &cfg)
	if os.IsNotExist(err) {
		return models.LibraryConfig{Fields: []models.LibraryConfigField{}}, nil
	} else if err != nil {
		return models.LibraryConfig{Fields: []models.LibraryConfigField{}}, err
	}

	if cfg.Fields == nil {
		cfg.Fields = []models.LibraryConfigField{}
	}
	return cfg, nil
}

// SaveLibraryConfig saves config to library.json in the video folder.
func SaveLibraryConfig(libraryRoot string, cfg models.LibraryConfig) error {
	configPath := resolveLibraryConfigWritePath(libraryRoot)
	return WriteJSONFile(configPath, cfg)
}
