package services

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// VideosBaseDir returns the library's videos folder (refvault_videos, or the
// legacy refVault_Videos spelling when that is what exists). It does not create
// it; CreateVideoFolder creates the folders it writes.
func VideosBaseDir(canonicalRoot string) string {
	vBase, _ := VideosDirPath(canonicalRoot)
	return vBase
}

// CreateVideoFolder creates a new, uniquely named video folder (with clips/ and
// metadata.json) under the library's videos folder. It returns the
// library-relative path (forward slashes) and the absolute folder path.
func CreateVideoFolder(canonicalRoot, title string, metadata map[string]interface{}) (string, string, error) {
	folderName := SanitizeDirectoryName(title)
	if folderName == "" {
		folderName = "unnamed-video"
	}
	// Keep folder names a sane length; imported titles can be very long.
	if len(folderName) > 80 {
		folderName = strings.Trim(folderName[:80], "-")
	}

	vBase := VideosBaseDir(canonicalRoot)

	finalName := folderName
	counter := 1
	for {
		if _, err := os.Stat(filepath.Join(vBase, finalName)); os.IsNotExist(err) {
			break
		}
		finalName = fmt.Sprintf("%s-%d", folderName, counter)
		counter++
	}

	videoDir := filepath.Join(vBase, finalName)
	if err := os.MkdirAll(filepath.Join(videoDir, "clips"), 0755); err != nil {
		return "", "", fmt.Errorf("failed to create video folder: %w", err)
	}

	if metadata == nil {
		metadata = map[string]interface{}{}
	}
	if _, ok := metadata["tags"]; !ok {
		metadata["tags"] = []string{}
	}
	if err := WriteJSONFile(filepath.Join(videoDir, "metadata.json"), metadata); err != nil {
		_ = os.RemoveAll(videoDir)
		return "", "", err
	}

	rel, err := filepath.Rel(canonicalRoot, videoDir)
	if err != nil {
		return "", "", err
	}
	return filepath.ToSlash(rel), videoDir, nil
}
