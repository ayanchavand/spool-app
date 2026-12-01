package services

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"reference-vault/server/pkg/models"
)

// RandomShortUUID generates an 8-character random hex string.
func RandomShortUUID() string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// SanitizeDirectoryName cleans a title into a valid cross-platform directory name.
func SanitizeDirectoryName(title string) string {
	reg := regexp.MustCompile(`[^a-zA-Z0-9-_]`)
	s := reg.ReplaceAllString(strings.TrimSpace(strings.ToLower(title)), "-")
	regMulti := regexp.MustCompile(`-+`)
	s = regMulti.ReplaceAllString(s, "-")
	return strings.Trim(s, "-")
}

// normalizeSlashPath cleans a path by converting to slash, trimming spaces, and stripping leading/trailing slashes.
func normalizeSlashPath(p string) string {
	cleaned := filepath.ToSlash(strings.TrimSpace(p))
	cleaned = strings.TrimPrefix(cleaned, "./")
	return strings.Trim(cleaned, "/")
}

// GetBoardsDir returns the boards directory inside libraryRoot and creates it if it doesn't exist.
func GetBoardsDir(rootPath string) (string, error) {
	boardsDir := filepath.Join(rootPath, "boards")
	if err := os.MkdirAll(boardsDir, 0755); err != nil {
		return "", err
	}
	return boardsDir, nil
}

// ErrInvalidBoardID is returned when a board id could name a file outside the boards directory.
var ErrInvalidBoardID = errors.New("invalid board id")

// boardFilePath maps a board id to its JSON file inside dir. The id comes
// straight from the client, so anything that could act as a path (separators,
// a drive colon, "." / "..") is rejected rather than joined.
func boardFilePath(dir, id string) (string, error) {
	trimmed := strings.TrimSpace(id)
	if trimmed == "" || trimmed == "." || trimmed == ".." || strings.ContainsAny(trimmed, "/\\:\x00") {
		return "", ErrInvalidBoardID
	}
	fileName := trimmed
	if !strings.HasSuffix(strings.ToLower(fileName), ".json") {
		fileName += ".json"
	}
	filePath := filepath.Join(dir, fileName)
	if filepath.Dir(filePath) != filepath.Clean(dir) {
		return "", ErrInvalidBoardID
	}
	return filePath, nil
}

// ListCanvasBoards returns metadata for all board JSON files in <rootPath>/boards.
func ListCanvasBoards(rootPath string) ([]models.CanvasBoardInfo, error) {
	dir, err := GetBoardsDir(rootPath)
	if err != nil {
		return nil, err
	}

	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}

	var boards []models.CanvasBoardInfo
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(strings.ToLower(entry.Name()), ".json") {
			continue
		}
		filePath := filepath.Join(dir, entry.Name())
		data, err := os.ReadFile(filePath)
		if err != nil {
			continue
		}
		var b models.CanvasBoard
		if err := json.Unmarshal(data, &b); err != nil {
			continue
		}
		boards = append(boards, models.CanvasBoardInfo{
			ID:        b.ID,
			Name:      b.Name,
			CreatedAt: b.CreatedAt,
			UpdatedAt: b.UpdatedAt,
			NodeCount: len(b.Nodes),
		})
	}

	if len(boards) == 0 {
		defaultBoard := models.CanvasBoard{
			ID:        "main_board",
			Name:      "Main Board",
			CreatedAt: time.Now().Format(time.RFC3339),
			UpdatedAt: time.Now().Format(time.RFC3339),
			Viewport:  models.CanvasViewport{X: 0, Y: 0, Zoom: 1.0},
			Nodes:     []models.CanvasNode{},
		}
		saved, err := SaveCanvasBoard(rootPath, defaultBoard)
		if err == nil {
			boards = append(boards, models.CanvasBoardInfo{
				ID:        saved.ID,
				Name:      saved.Name,
				CreatedAt: saved.CreatedAt,
				UpdatedAt: saved.UpdatedAt,
				NodeCount: 0,
			})
		}
	}

	return boards, nil
}

// LoadCanvasBoard loads a single CanvasBoard by ID.
func LoadCanvasBoard(rootPath, id string) (models.CanvasBoard, error) {
	dir, err := GetBoardsDir(rootPath)
	if err != nil {
		return models.CanvasBoard{}, err
	}

	filePath, err := boardFilePath(dir, id)
	if err != nil {
		return models.CanvasBoard{}, err
	}

	data, err := os.ReadFile(filePath)
	if err != nil {
		if id == "main_board" {
			defaultBoard := models.CanvasBoard{
				ID:        "main_board",
				Name:      "Main Board",
				CreatedAt: time.Now().Format(time.RFC3339),
				UpdatedAt: time.Now().Format(time.RFC3339),
				Viewport:  models.CanvasViewport{X: 0, Y: 0, Zoom: 1.0},
				Nodes:     []models.CanvasNode{},
			}
			return SaveCanvasBoard(rootPath, defaultBoard)
		}
		return models.CanvasBoard{}, err
	}

	var board models.CanvasBoard
	if err := json.Unmarshal(data, &board); err != nil {
		return models.CanvasBoard{}, err
	}
	return board, nil
}

// SaveCanvasBoard persists a CanvasBoard JSON to <rootPath>/boards/<id>.json.
func SaveCanvasBoard(rootPath string, board models.CanvasBoard) (models.CanvasBoard, error) {
	dir, err := GetBoardsDir(rootPath)
	if err != nil {
		return models.CanvasBoard{}, err
	}

	if board.ID == "" {
		board.ID = fmt.Sprintf("board_%d", time.Now().Unix())
	}
	if board.Name == "" {
		board.Name = "Untitled Board"
	}
	now := time.Now().Format(time.RFC3339)
	if board.CreatedAt == "" {
		board.CreatedAt = now
	}
	board.UpdatedAt = now
	if board.Nodes == nil {
		board.Nodes = []models.CanvasNode{}
	}

	filePath, err := boardFilePath(dir, board.ID)
	if err != nil {
		return models.CanvasBoard{}, err
	}

	data, err := json.MarshalIndent(board, "", "  ")
	if err != nil {
		return models.CanvasBoard{}, err
	}

	if err := WriteFileAtomic(filePath, data, 0644); err != nil {
		return models.CanvasBoard{}, err
	}

	return board, nil
}

// DeleteCanvasBoard deletes a canvas board by ID.
func DeleteCanvasBoard(rootPath, id string) error {
	dir, err := GetBoardsDir(rootPath)
	if err != nil {
		return err
	}

	filePath, err := boardFilePath(dir, id)
	if err != nil {
		return err
	}
	return os.Remove(filePath)
}

// UpdateBoardsMediaPaths updates relativePath in all CanvasBoard JSON files inside <libraryRoot>/boards
// based on an explicit map of old relative path -> new relative path.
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
				if err := WriteFileAtomic(filePath, updatedData, 0644); err == nil {
					updatedBoardsCount++
				}
			}
		}
	}

	return updatedBoardsCount, nil
}

// UpdateBoardsFolderPrefix updates relativePath in all CanvasBoard JSON files inside <libraryRoot>/boards
// when a folder within refvault_media is renamed from cleanOldRel to cleanNewRel.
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
				if err := WriteFileAtomic(filePath, updatedData, 0644); err == nil {
					updatedBoardsCount++
				}
			}
		}
	}

	return updatedBoardsCount, nil
}
