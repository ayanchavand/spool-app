package services

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"reference-vault/server/pkg/models"
)

var (
	favoritesMu sync.RWMutex
)

// normalizeMediaPath normalizes a media file relative path for cross-platform consistency.
func normalizeMediaPath(p string) string {
	cleaned := strings.ReplaceAll(strings.TrimSpace(p), "\\", "/")
	cleaned = filepath.ToSlash(cleaned)
	cleaned = strings.TrimPrefix(cleaned, "./")
	return strings.Trim(cleaned, "/")
}

// GetFavoritesFilePath returns the path to favorites.json for the given library root.
func GetFavoritesFilePath(rootPath string) string {
	return filepath.Join(rootPath, ".vault", "favorites.json")
}

// GetProjectFavorites retrieves the list of favorited media paths for a project.
func GetProjectFavorites(rootPath string) ([]string, string, error) {
	favoritesMu.RLock()
	defer favoritesMu.RUnlock()
	return readFavoritesLocked(rootPath)
}

// readFavoritesLocked reads favorites.json. Caller must hold favoritesMu.
func readFavoritesLocked(rootPath string) ([]string, string, error) {
	favPath := GetFavoritesFilePath(rootPath)
	data, err := os.ReadFile(favPath)
	if err != nil {
		if os.IsNotExist(err) {
			return []string{}, "", nil
		}
		return []string{}, "", err
	}

	var parsed models.ProjectFavoritesData
	if err := json.Unmarshal(data, &parsed); err != nil {
		return []string{}, "", err
	}

	seen := make(map[string]bool)
	normalized := make([]string, 0, len(parsed.Favorites))
	for _, f := range parsed.Favorites {
		norm := normalizeMediaPath(f)
		if norm != "" && !seen[norm] {
			seen[norm] = true
			normalized = append(normalized, norm)
		}
	}

	return normalized, parsed.UpdatedAt, nil
}

// SaveProjectFavorites writes the favorites list to .vault/favorites.json.
func SaveProjectFavorites(rootPath string, favorites []string) error {
	favoritesMu.Lock()
	defer favoritesMu.Unlock()
	return writeFavoritesLocked(rootPath, favorites)
}

// writeFavoritesLocked writes favorites.json atomically. Caller must hold favoritesMu for writing.
func writeFavoritesLocked(rootPath string, favorites []string) error {
	vaultDir := filepath.Join(rootPath, ".vault")
	if err := os.MkdirAll(vaultDir, 0755); err != nil {
		return err
	}

	seen := make(map[string]bool)
	normalized := make([]string, 0, len(favorites))
	for _, f := range favorites {
		norm := normalizeMediaPath(f)
		if norm != "" && !seen[norm] {
			seen[norm] = true
			normalized = append(normalized, norm)
		}
	}

	data := models.ProjectFavoritesData{
		Favorites: normalized,
		UpdatedAt: time.Now().UTC().Format(time.RFC3339),
	}

	encoded, err := json.MarshalIndent(data, "", "  ")
	if err != nil {
		return err
	}

	favPath := GetFavoritesFilePath(rootPath)
	tmpPath := favPath + ".tmp"
	if err := os.WriteFile(tmpPath, encoded, 0644); err != nil {
		return err
	}

	return os.Rename(tmpPath, favPath)
}

// ToggleProjectFavorite adds or removes a media path from the project favorites.
func ToggleProjectFavorite(rootPath string, mediaPath string, explicitState *bool) ([]string, bool, error) {
	normTarget := normalizeMediaPath(mediaPath)
	if normTarget == "" {
		return nil, false, errors.New("mediaPath must not be empty")
	}

	// One write lock across read-modify-write, so concurrent toggles cannot
	// overwrite each other's change.
	favoritesMu.Lock()
	defer favoritesMu.Unlock()

	existing, _, err := readFavoritesLocked(rootPath)
	if err != nil {
		return nil, false, err
	}

	targetIndex := -1
	for i, f := range existing {
		if f == normTarget {
			targetIndex = i
			break
		}
	}

	var isFavorite bool
	if explicitState != nil {
		isFavorite = *explicitState
	} else {
		isFavorite = targetIndex == -1
	}

	var nextFavorites []string
	if isFavorite {
		if targetIndex == -1 {
			nextFavorites = append(append(make([]string, 0, len(existing)+1), existing...), normTarget)
		} else {
			nextFavorites = existing
		}
	} else {
		if targetIndex != -1 {
			nextFavorites = make([]string, 0, len(existing)-1)
			for i, f := range existing {
				if i != targetIndex {
					nextFavorites = append(nextFavorites, f)
				}
			}
		} else {
			nextFavorites = existing
		}
	}

	if err := writeFavoritesLocked(rootPath, nextFavorites); err != nil {
		return nil, false, err
	}

	return nextFavorites, isFavorite, nil
}

// SetProjectFavorites sets the full favorites list for a project.
func SetProjectFavorites(rootPath string, favorites []string) ([]string, error) {
	if err := SaveProjectFavorites(rootPath, favorites); err != nil {
		return nil, err
	}
	saved, _, err := GetProjectFavorites(rootPath)
	return saved, err
}

// splitMediaPrefix separates the media root prefix ("refvault_media/") from a
// normalized path, so favorites match whether or not a caller included it.
func splitMediaPrefix(p string) (prefix, rest string) {
	lower := strings.ToLower(p)
	if strings.HasPrefix(lower, "refvault_media/") {
		return p[:len("refvault_media/")], p[len("refvault_media/"):]
	}
	return "", p
}

// RewriteFavoritePaths keeps favorites pointing at media after it moves.
// fileMoves maps old to new file paths; folderMoves maps old to new folder
// paths (with or without the media root prefix). Matching ignores case and the
// media root prefix. Favorites that match nothing are left unchanged.
func RewriteFavoritePaths(rootPath string, fileMoves, folderMoves map[string]string) error {
	if len(fileMoves) == 0 && len(folderMoves) == 0 {
		return nil
	}
	files := make(map[string]string, len(fileMoves))
	for oldP, newP := range fileMoves {
		_, oldRest := splitMediaPrefix(normalizeMediaPath(oldP))
		_, newRest := splitMediaPrefix(normalizeMediaPath(newP))
		if oldRest != "" && newRest != "" {
			files[strings.ToLower(oldRest)] = newRest
		}
	}
	type folderMove struct{ oldLower, newRest string }
	var folders []folderMove
	for oldP, newP := range folderMoves {
		_, oldRest := splitMediaPrefix(normalizeMediaPath(oldP))
		_, newRest := splitMediaPrefix(normalizeMediaPath(newP))
		if oldRest != "" && newRest != "" {
			folders = append(folders, folderMove{strings.ToLower(oldRest), newRest})
		}
	}

	favoritesMu.Lock()
	defer favoritesMu.Unlock()
	existing, _, err := readFavoritesLocked(rootPath)
	if err != nil || len(existing) == 0 {
		return err
	}
	changed := false
	next := make([]string, 0, len(existing))
	for _, fav := range existing {
		prefix, rest := splitMediaPrefix(fav)
		lowerRest := strings.ToLower(rest)
		if newRest, ok := files[lowerRest]; ok {
			next = append(next, prefix+newRest)
			changed = true
			continue
		}
		moved := false
		for _, fm := range folders {
			if strings.HasPrefix(lowerRest, fm.oldLower+"/") {
				next = append(next, prefix+fm.newRest+rest[len(fm.oldLower):])
				moved, changed = true, true
				break
			}
		}
		if !moved {
			next = append(next, fav)
		}
	}
	if !changed {
		return nil
	}
	return writeFavoritesLocked(rootPath, next)
}

// RemoveFavoritePaths drops favorites for deleted files, and for everything
// inside deleted folders. Matching ignores case and the media root prefix.
func RemoveFavoritePaths(rootPath string, files, folders []string) error {
	if len(files) == 0 && len(folders) == 0 {
		return nil
	}
	fileSet := make(map[string]bool, len(files))
	for _, f := range files {
		_, rest := splitMediaPrefix(normalizeMediaPath(f))
		if rest != "" {
			fileSet[strings.ToLower(rest)] = true
		}
	}
	var folderPrefixes []string
	for _, f := range folders {
		_, rest := splitMediaPrefix(normalizeMediaPath(f))
		if rest != "" {
			folderPrefixes = append(folderPrefixes, strings.ToLower(rest)+"/")
		}
	}

	favoritesMu.Lock()
	defer favoritesMu.Unlock()
	existing, _, err := readFavoritesLocked(rootPath)
	if err != nil || len(existing) == 0 {
		return err
	}
	next := make([]string, 0, len(existing))
	for _, fav := range existing {
		_, rest := splitMediaPrefix(fav)
		lowerRest := strings.ToLower(rest)
		drop := fileSet[lowerRest]
		for _, p := range folderPrefixes {
			if strings.HasPrefix(lowerRest, p) {
				drop = true
				break
			}
		}
		if !drop {
			next = append(next, fav)
		}
	}
	if len(next) == len(existing) {
		return nil
	}
	return writeFavoritesLocked(rootPath, next)
}
