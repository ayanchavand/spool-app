package services

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"

	"reference-vault/server/pkg/models"
)

// normalizeSlashPath cleans a path by converting to slash, trimming spaces, and stripping leading/trailing slashes.
func normalizeSlashPath(p string) string {
	cleaned := filepath.ToSlash(strings.TrimSpace(p))
	cleaned = strings.TrimPrefix(cleaned, "./")
	return strings.Trim(cleaned, "/")
}

// UpdateBoardsMediaPaths updates relativePath in all CanvasBoard JSON files inside <libraryRoot>/boards
// based on an explicit map of old relative path -> new relative path.
// Returns the number of boards that were updated and saved.
func UpdateBoardsMediaPaths(libraryRoot string, replacements map[string]string) (int, error) {
	if len(replacements) == 0 {
		return 0, nil
	}

	boardsDir := filepath.Join(libraryRoot, "boards")
	entries, err := os.ReadDir(boardsDir)
	if err != nil {
		if os.IsNotExist(err) {
			return 0, nil
		}
		return 0, err
	}

	// Prepare normalized lookup maps
	normMap := make(map[string]string)
	lowerMap := make(map[string]string)

	for oldP, newP := range replacements {
		normOld := normalizeSlashPath(oldP)
		normNew := normalizeSlashPath(newP)
		if normOld == "" || normNew == "" || normOld == normNew {
			continue
		}
		normMap[normOld] = normNew
		lowerMap[strings.ToLower(normOld)] = normNew

		// Also handle companions without refvault_media or refVault_Media prefix
		cleanOld := strings.TrimPrefix(strings.TrimPrefix(normOld, "refvault_media/"), "refVault_Media/")
		cleanNew := strings.TrimPrefix(strings.TrimPrefix(normNew, "refvault_media/"), "refVault_Media/")
		if cleanOld != normOld {
			normMap[cleanOld] = cleanNew
			lowerMap[strings.ToLower(cleanOld)] = cleanNew
		}
	}

	if len(normMap) == 0 {
		return 0, nil
	}

	updatedBoardsCount := 0

	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(strings.ToLower(entry.Name()), ".json") {
			continue
		}

		filePath := filepath.Join(boardsDir, entry.Name())
		data, err := os.ReadFile(filePath)
		if err != nil {
			continue
		}

		var board models.CanvasBoard
		if err := json.Unmarshal(data, &board); err != nil {
			continue
		}

		boardModified := false
		for i := range board.Nodes {
			node := &board.Nodes[i]
			if node.RelativePath == nil || strings.TrimSpace(*node.RelativePath) == "" {
				continue
			}

			normNodePath := normalizeSlashPath(*node.RelativePath)
			if targetNew, ok := normMap[normNodePath]; ok {
				node.RelativePath = &targetNew
				boardModified = true
			} else if targetNew, ok := lowerMap[strings.ToLower(normNodePath)]; ok {
				node.RelativePath = &targetNew
				boardModified = true
			}
		}

		if boardModified {
			board.UpdatedAt = time.Now().Format(time.RFC3339)
			updatedData, err := json.MarshalIndent(board, "", "  ")
			if err == nil {
				if err := os.WriteFile(filePath, updatedData, 0644); err == nil {
					updatedBoardsCount++
				}
			}
		}
	}

	return updatedBoardsCount, nil
}

// UpdateBoardsFolderPrefix updates relativePath in all CanvasBoard JSON files inside <libraryRoot>/boards
// when a folder within refvault_media is renamed from cleanOldRel to cleanNewRel.
// Returns the number of boards that were updated and saved.
func UpdateBoardsFolderPrefix(libraryRoot string, cleanOldRel, cleanNewRel string) (int, error) {
	cleanOld := normalizeSlashPath(cleanOldRel)
	cleanNew := normalizeSlashPath(cleanNewRel)
	if cleanOld == "" || cleanNew == "" || cleanOld == cleanNew {
		return 0, nil
	}

	boardsDir := filepath.Join(libraryRoot, "boards")
	entries, err := os.ReadDir(boardsDir)
	if err != nil {
		if os.IsNotExist(err) {
			return 0, nil
		}
		return 0, err
	}

	oldFolderSlash := cleanOld + "/"
	oldFolderSlashLower := strings.ToLower(oldFolderSlash)
	updatedBoardsCount := 0

	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(strings.ToLower(entry.Name()), ".json") {
			continue
		}

		filePath := filepath.Join(boardsDir, entry.Name())
		data, err := os.ReadFile(filePath)
		if err != nil {
			continue
		}

		var board models.CanvasBoard
		if err := json.Unmarshal(data, &board); err != nil {
			continue
		}

		boardModified := false
		for i := range board.Nodes {
			node := &board.Nodes[i]
			if node.RelativePath == nil || strings.TrimSpace(*node.RelativePath) == "" {
				continue
			}

			normNodePath := normalizeSlashPath(*node.RelativePath)
			lowerNodePath := strings.ToLower(normNodePath)

			var newRel string
			matched := false

			if strings.HasPrefix(normNodePath, oldFolderSlash) {
				newRel = cleanNew + "/" + normNodePath[len(oldFolderSlash):]
				matched = true
			} else if strings.HasPrefix(lowerNodePath, oldFolderSlashLower) {
				newRel = cleanNew + "/" + normNodePath[len(oldFolderSlash):]
				matched = true
			} else {
				slashIdx := strings.Index(normNodePath, "/")
				if slashIdx != -1 {
					basePrefix := normNodePath[:slashIdx+1]
					rest := normNodePath[slashIdx+1:]
					restLower := strings.ToLower(rest)

					if strings.HasPrefix(rest, oldFolderSlash) {
						newRel = basePrefix + cleanNew + "/" + rest[len(oldFolderSlash):]
						matched = true
					} else if strings.HasPrefix(restLower, oldFolderSlashLower) {
						newRel = basePrefix + cleanNew + "/" + rest[len(oldFolderSlash):]
						matched = true
					}
				}
			}

			if matched {
				node.RelativePath = &newRel
				boardModified = true
			}
		}

		if boardModified {
			board.UpdatedAt = time.Now().Format(time.RFC3339)
			updatedData, err := json.MarshalIndent(board, "", "  ")
			if err == nil {
				if err := os.WriteFile(filePath, updatedData, 0644); err == nil {
					updatedBoardsCount++
				}
			}
		}
	}

	return updatedBoardsCount, nil
}
