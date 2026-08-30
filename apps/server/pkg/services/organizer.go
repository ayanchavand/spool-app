package services

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
)

// GetMediaBaseDir returns the canonical path to refvault_media directory within libraryRoot.
func GetMediaBaseDir(libraryRoot string) string {
	mBase := filepath.Join(libraryRoot, "refvault_media")
	if _, err := os.Stat(mBase); os.IsNotExist(err) {
		altMBase := filepath.Join(libraryRoot, "refVault_Media")
		if info, err := os.Stat(altMBase); err == nil && info.IsDir() {
			return altMBase
		}
		_ = os.MkdirAll(mBase, 0755)
	}
	return mBase
}

// sanitizeFolderName ensures folder names do not contain invalid filesystem or path traversal characters.
func sanitizeFolderName(name string) string {
	name = strings.TrimSpace(name)
	reg := regexp.MustCompile(`[<>:"/\\|?*\x00-\x1F]`)
	cleaned := reg.ReplaceAllString(name, "_")
	cleaned = strings.Trim(cleaned, ". ")
	if cleaned == "" {
		cleaned = "unnamed_folder"
	}
	return cleaned
}

// isContainedStrict verifies that target path resides strictly inside base directory and is not equal to base directory.
func isContainedStrict(baseDir, targetPath string) bool {
	realBase, err1 := filepath.Abs(filepath.Clean(baseDir))
	realTarget, err2 := filepath.Abs(filepath.Clean(targetPath))
	if err1 != nil || err2 != nil {
		return false
	}
	rel, err := filepath.Rel(realBase, realTarget)
	if err != nil {
		return false
	}
	if rel == "." || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return false
	}
	return true
}

// GetMediaFolderTree recursively scans refvault_media and returns the folder hierarchy for images, videos, and gifs.
func GetMediaFolderTree(libraryRoot string) ([]models.MediaFolderNode, int, int64, error) {
	mBase := GetMediaBaseDir(libraryRoot)

	typeFolders := []string{"images", "videos", "gifs"}
	var roots []models.MediaFolderNode
	totalFiles := 0
	var totalBytes int64

	for _, t := range typeFolders {
		dirPath := filepath.Join(mBase, t)
		_ = os.MkdirAll(dirPath, 0755)

		node, fCount, bCount, err := scanFolderNode(mBase, dirPath, t, t)
		if err == nil {
			roots = append(roots, node)
			totalFiles += fCount
			totalBytes += bCount
		}
	}

	return roots, totalFiles, totalBytes, nil
}

func scanFolderNode(mBase, currentAbsPath, mediaType, relPathFromMBase string) (models.MediaFolderNode, int, int64, error) {
	entries, err := os.ReadDir(currentAbsPath)
	if err != nil {
		return models.MediaFolderNode{}, 0, 0, err
	}

	node := models.MediaFolderNode{
		Name:           filepath.Base(currentAbsPath),
		Path:           filepath.ToSlash(relPathFromMBase),
		MediaType:      mediaType,
		Subfolders:     make([]models.MediaFolderNode, 0),
		FileCount:      0,
		TotalSizeBytes: 0,
	}

	var directFileCount int
	var directSizeBytes int64

	for _, entry := range entries {
		name := entry.Name()
		if strings.HasPrefix(name, ".") || IsSidecarFile(name) {
			continue
		}

		fullChildPath := filepath.Join(currentAbsPath, name)
		if entry.IsDir() {
			childRel := filepath.Join(relPathFromMBase, name)
			childNode, cFiles, cBytes, err := scanFolderNode(mBase, fullChildPath, mediaType, childRel)
			if err == nil {
				node.Subfolders = append(node.Subfolders, childNode)
				node.FileCount += cFiles
				node.TotalSizeBytes += cBytes
			}
		} else {
			mType := inferMediaType(name)
			if mType != "" {
				if info, err := entry.Info(); err == nil {
					directFileCount++
					directSizeBytes += info.Size()
				}
			}
		}
	}

	node.FileCount += directFileCount
	node.TotalSizeBytes += directSizeBytes

	// Read folder metadata if present
	if meta, err := readFolderMetaFromDisk(currentAbsPath); err == nil && meta != nil {
		if strings.TrimSpace(meta.Description) != "" || len(meta.Sources) > 0 {
			node.HasMetadata = true
			node.Description = meta.Description
			node.SourcesCount = len(meta.Sources)
		}
	}

	sort.Slice(node.Subfolders, func(i, j int) bool {
		return strings.ToLower(node.Subfolders[i].Name) < strings.ToLower(node.Subfolders[j].Name)
	})

	return node, node.FileCount, node.TotalSizeBytes, nil
}

const FolderMetaFilename = ".folder_meta.json"
const legacyFolderMetaFilename = "folder_meta.json"

func readFolderMetaFromDisk(folderAbsPath string) (*models.FolderMetadata, error) {
	primaryPath := filepath.Join(folderAbsPath, FolderMetaFilename)
	data, err := os.ReadFile(primaryPath)
	if os.IsNotExist(err) {
		fallbackPath := filepath.Join(folderAbsPath, legacyFolderMetaFilename)
		data, err = os.ReadFile(fallbackPath)
	}

	if err != nil {
		if os.IsNotExist(err) {
			return &models.FolderMetadata{
				Description: "",
				Sources:     make([]models.FolderSource, 0),
			}, nil
		}
		return nil, err
	}

	var meta models.FolderMetadata
	if err := json.Unmarshal(data, &meta); err != nil {
		return &models.FolderMetadata{
			Description: "",
			Sources:     make([]models.FolderSource, 0),
		}, nil
	}
	if meta.Sources == nil {
		meta.Sources = make([]models.FolderSource, 0)
	}
	return &meta, nil
}

// ReadFolderMeta retrieves the description and sources for a given folder in refvault_media.
func ReadFolderMeta(libraryRoot, relFolderPath string) (*models.FolderMetadata, error) {
	mBase := GetMediaBaseDir(libraryRoot)
	cleanRel := filepath.Clean(filepath.ToSlash(strings.TrimSpace(relFolderPath)))
	if cleanRel == "." || cleanRel == "" {
		return readFolderMetaFromDisk(mBase)
	}

	targetDir := filepath.Join(mBase, cleanRel)
	if !isContainedStrict(mBase, targetDir) && filepath.Clean(mBase) != filepath.Clean(targetDir) {
		return nil, fmt.Errorf("invalid folder path outside media directory")
	}

	return readFolderMetaFromDisk(targetDir)
}

// WriteFolderMeta saves the description and sources into .folder_meta.json within the target folder.
func WriteFolderMeta(libraryRoot, relFolderPath string, meta models.FolderMetadata) (*models.FolderMetadata, error) {
	mBase := GetMediaBaseDir(libraryRoot)
	cleanRel := filepath.Clean(filepath.ToSlash(strings.TrimSpace(relFolderPath)))

	var targetDir string
	if cleanRel == "." || cleanRel == "" {
		targetDir = mBase
	} else {
		targetDir = filepath.Join(mBase, cleanRel)
		if !isContainedStrict(mBase, targetDir) && filepath.Clean(mBase) != filepath.Clean(targetDir) {
			return nil, fmt.Errorf("invalid folder path outside media directory")
		}
	}

	if err := os.MkdirAll(targetDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create directory: %w", err)
	}

	if meta.Sources == nil {
		meta.Sources = make([]models.FolderSource, 0)
	}
	meta.UpdatedAtMs = time.Now().UnixMilli()

	data, err := json.MarshalIndent(meta, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("failed to serialize folder metadata: %w", err)
	}

	metaFilePath := filepath.Join(targetDir, FolderMetaFilename)
	tmpPath := metaFilePath + ".tmp"
	if err := os.WriteFile(tmpPath, data, 0644); err != nil {
		return nil, fmt.Errorf("failed to write temporary metadata file: %w", err)
	}

	if err := os.Rename(tmpPath, metaFilePath); err != nil {
		_ = os.Remove(tmpPath)
		return nil, fmt.Errorf("failed to commit metadata file: %w", err)
	}

	return &meta, nil
}

// CreateMediaFolder creates a new folder inside refvault_media/<mediaType>/[parentFolder]/<folderName>.
func CreateMediaFolder(libraryRoot string, req models.CreateMediaFolderRequest) (string, error) {
	mBase := GetMediaBaseDir(libraryRoot)

	mType := strings.ToLower(strings.TrimSpace(req.MediaType))
	if mType != "images" && mType != "videos" && mType != "gifs" {
		mType = "images"
	}

	folderName := sanitizeFolderName(req.FolderName)
	if folderName == "" {
		return "", fmt.Errorf("folder name cannot be empty")
	}

	var relTarget string
	cleanParent := strings.Trim(filepath.ToSlash(req.ParentFolder), "/")
	cleanParent = strings.TrimPrefix(cleanParent, mType+"/")
	cleanParent = strings.TrimPrefix(cleanParent, mType)

	if cleanParent != "" {
		relTarget = filepath.Join(mType, cleanParent, folderName)
	} else {
		relTarget = filepath.Join(mType, folderName)
	}

	absTarget := filepath.Join(mBase, relTarget)
	if !isContainedStrict(mBase, absTarget) {
		return "", fmt.Errorf("target folder must stay within refvault_media")
	}

	if _, err := os.Stat(absTarget); err == nil {
		return "", fmt.Errorf("folder already exists: %s", filepath.ToSlash(relTarget))
	}

	if err := os.MkdirAll(absTarget, 0755); err != nil {
		return "", fmt.Errorf("failed to create directory: %w", err)
	}

	return filepath.ToSlash(relTarget), nil
}

// RenameMediaFolder renames a folder inside refvault_media and updates all SQLite cache items in lockstep.
func RenameMediaFolder(libraryRoot string, req models.RenameMediaFolderRequest) (string, string, int, error) {
	mBase := GetMediaBaseDir(libraryRoot)

	cleanOldRel := strings.Trim(filepath.ToSlash(req.FolderPath), "/")
	cleanOldRel = strings.TrimPrefix(strings.TrimPrefix(cleanOldRel, "refvault_media/"), "refVault_Media/")

	// Disallow renaming the root type folders ("images", "videos", "gifs")
	if cleanOldRel == "images" || cleanOldRel == "videos" || cleanOldRel == "gifs" || cleanOldRel == "" {
		return "", "", 0, fmt.Errorf("cannot rename root media categories")
	}

	oldAbs := filepath.Join(mBase, cleanOldRel)
	if !isContainedStrict(mBase, oldAbs) {
		return "", "", 0, fmt.Errorf("folder path must stay within refvault_media")
	}

	info, err := os.Stat(oldAbs)
	if err != nil || !info.IsDir() {
		return "", "", 0, fmt.Errorf("source folder does not exist: %s", cleanOldRel)
	}

	newFolderName := sanitizeFolderName(req.NewFolderName)
	if newFolderName == "" {
		return "", "", 0, fmt.Errorf("new folder name cannot be empty")
	}

	parentDir := filepath.Dir(oldAbs)
	newAbs := filepath.Join(parentDir, newFolderName)
	if !isContainedStrict(mBase, newAbs) {
		return "", "", 0, fmt.Errorf("new folder path must stay within refvault_media")
	}

	if _, err := os.Stat(newAbs); err == nil {
		return "", "", 0, fmt.Errorf("a folder named '%s' already exists in this directory", newFolderName)
	}

	relParent, _ := filepath.Rel(mBase, parentDir)
	var newRel string
	if relParent == "." || relParent == "" {
		newRel = newFolderName
	} else {
		newRel = filepath.Join(relParent, newFolderName)
	}

	if err := os.Rename(oldAbs, newAbs); err != nil {
		return "", "", 0, fmt.Errorf("failed to rename folder on disk: %w", err)
	}

	// Update SQLite cache: replace prefixes
	movedCount := 0
	database, dbErr := db.GetVaultDb(libraryRoot)
	if dbErr == nil {
		mBaseRel, _ := filepath.Rel(libraryRoot, mBase)
		oldDbPrefix := filepath.ToSlash(filepath.Join(mBaseRel, cleanOldRel)) + "/"
		newDbPrefix := filepath.ToSlash(filepath.Join(mBaseRel, newRel)) + "/"

		// Find all media items matching the old prefix
		rows, err := database.Query("SELECT relative_path, type, size_bytes, tags_json, width, height, mtime_ms FROM media_items WHERE relative_path LIKE ?", oldDbPrefix+"%")
		if err == nil {
			type itemRecord struct {
				oldRel string
				newRel string
				mType  string
				size   int64
				tags   string
				width  interface{}
				height interface{}
				mtime  int64
			}
			var itemsToUpdate []itemRecord
			for rows.Next() {
				var r itemRecord
				var tagsJ string
				if err := rows.Scan(&r.oldRel, &r.mType, &r.size, &tagsJ, &r.width, &r.height, &r.mtime); err == nil {
					r.newRel = newDbPrefix + strings.TrimPrefix(r.oldRel, oldDbPrefix)
					newTags := ExtractTagsFromPath(r.newRel)
					tagsBytes, _ := json.Marshal(newTags)
					r.tags = string(tagsBytes)
					itemsToUpdate = append(itemsToUpdate, r)
				}
			}
			rows.Close()

			tx, txErr := database.Begin()
			if txErr == nil {
				for _, item := range itemsToUpdate {
					tx.Exec("DELETE FROM media_items WHERE relative_path = ?", item.oldRel)
					tx.Exec(`
						INSERT INTO media_items (relative_path, type, size_bytes, tags_json, width, height, mtime_ms)
						VALUES (?, ?, ?, ?, ?, ?, ?)
						ON CONFLICT(relative_path) DO UPDATE SET
							type = excluded.type,
							size_bytes = excluded.size_bytes,
							tags_json = excluded.tags_json,
							width = excluded.width,
							height = excluded.height,
							mtime_ms = excluded.mtime_ms
					`, item.newRel, item.mType, item.size, item.tags, item.width, item.height, item.mtime)
					movedCount++
				}
				_ = tx.Commit()
			}
		}
	}

	// Update moodboards / Canvas boards with the new folder prefix
	_, _ = UpdateBoardsFolderPrefix(libraryRoot, cleanOldRel, newRel)

	return filepath.ToSlash(cleanOldRel), filepath.ToSlash(newRel), movedCount, nil
}

// MoveMediaFolder moves a folder (and its enclosed files/subfolders) into another target folder.
func MoveMediaFolder(libraryRoot string, req models.MoveMediaFolderRequest) (string, string, int, error) {
	mBase := GetMediaBaseDir(libraryRoot)

	cleanSourceRel := strings.Trim(filepath.ToSlash(req.SourceFolderPath), "/")
	cleanSourceRel = strings.TrimPrefix(strings.TrimPrefix(cleanSourceRel, "refvault_media/"), "refVault_Media/")

	cleanTargetRel := strings.Trim(filepath.ToSlash(req.TargetFolderPath), "/")
	cleanTargetRel = strings.TrimPrefix(strings.TrimPrefix(cleanTargetRel, "refvault_media/"), "refVault_Media/")

	// Disallow moving the root type folders ("images", "videos", "gifs")
	if cleanSourceRel == "images" || cleanSourceRel == "videos" || cleanSourceRel == "gifs" || cleanSourceRel == "" {
		return "", "", 0, fmt.Errorf("cannot move root media categories")
	}

	sourceAbs := filepath.Join(mBase, cleanSourceRel)
	if !isContainedStrict(mBase, sourceAbs) {
		return "", "", 0, fmt.Errorf("source folder must stay within refvault_media")
	}

	targetAbs := filepath.Join(mBase, cleanTargetRel)
	if !isContainedStrict(mBase, targetAbs) && filepath.Clean(mBase) != filepath.Clean(targetAbs) {
		return "", "", 0, fmt.Errorf("target folder must stay within refvault_media")
	}

	sourceInfo, err := os.Stat(sourceAbs)
	if err != nil || !sourceInfo.IsDir() {
		return "", "", 0, fmt.Errorf("source folder does not exist: %s", cleanSourceRel)
	}

	targetInfo, err := os.Stat(targetAbs)
	if err != nil || !targetInfo.IsDir() {
		return "", "", 0, fmt.Errorf("target folder does not exist: %s", cleanTargetRel)
	}

	// Prevent moving folder into itself or into one of its own subdirectories
	if cleanSourceRel == cleanTargetRel || strings.HasPrefix(cleanTargetRel+"/", cleanSourceRel+"/") {
		return "", "", 0, fmt.Errorf("cannot move a folder into itself or a subfolder of itself")
	}

	// If source is already directly inside target, no-op
	if filepath.Clean(filepath.Dir(sourceAbs)) == filepath.Clean(targetAbs) {
		return filepath.ToSlash(cleanSourceRel), filepath.ToSlash(cleanSourceRel), 0, nil
	}

	folderName := filepath.Base(sourceAbs)
	destAbs := filepath.Join(targetAbs, folderName)

	if _, err := os.Stat(destAbs); err == nil {
		return "", "", 0, fmt.Errorf("a folder named '%s' already exists in '%s'", folderName, cleanTargetRel)
	}

	if err := os.Rename(sourceAbs, destAbs); err != nil {
		return "", "", 0, fmt.Errorf("failed to move folder on disk: %w", err)
	}

	newRel := filepath.ToSlash(filepath.Join(cleanTargetRel, folderName))

	// Update SQLite cache: replace prefixes
	movedCount := 0
	database, dbErr := db.GetVaultDb(libraryRoot)
	if dbErr == nil {
		mBaseRel, _ := filepath.Rel(libraryRoot, mBase)
		oldDbPrefix := filepath.ToSlash(filepath.Join(mBaseRel, cleanSourceRel)) + "/"
		newDbPrefix := filepath.ToSlash(filepath.Join(mBaseRel, newRel)) + "/"

		rows, err := database.Query("SELECT relative_path, type, size_bytes, tags_json, width, height, mtime_ms FROM media_items WHERE relative_path LIKE ?", oldDbPrefix+"%")
		if err == nil {
			type itemRecord struct {
				oldRel string
				newRel string
				mType  string
				size   int64
				tags   string
				width  interface{}
				height interface{}
				mtime  int64
			}
			var itemsToUpdate []itemRecord
			for rows.Next() {
				var r itemRecord
				var tagsJ string
				if err := rows.Scan(&r.oldRel, &r.mType, &r.size, &tagsJ, &r.width, &r.height, &r.mtime); err == nil {
					r.newRel = newDbPrefix + strings.TrimPrefix(r.oldRel, oldDbPrefix)
					newTags := ExtractTagsFromPath(r.newRel)
					tagsBytes, _ := json.Marshal(newTags)
					r.tags = string(tagsBytes)
					itemsToUpdate = append(itemsToUpdate, r)
				}
			}
			rows.Close()

			tx, txErr := database.Begin()
			if txErr == nil {
				for _, item := range itemsToUpdate {
					tx.Exec("DELETE FROM media_items WHERE relative_path = ?", item.oldRel)
					tx.Exec(`
						INSERT INTO media_items (relative_path, type, size_bytes, tags_json, width, height, mtime_ms)
						VALUES (?, ?, ?, ?, ?, ?, ?)
						ON CONFLICT(relative_path) DO UPDATE SET
							type = excluded.type,
							size_bytes = excluded.size_bytes,
							tags_json = excluded.tags_json,
							width = excluded.width,
							height = excluded.height,
							mtime_ms = excluded.mtime_ms
					`, item.newRel, item.mType, item.size, item.tags, item.width, item.height, item.mtime)
					movedCount++
				}
				_ = tx.Commit()
			}
		}
	}

	// Update moodboards / Canvas boards with the new folder prefix
	_, _ = UpdateBoardsFolderPrefix(libraryRoot, cleanSourceRel, newRel)

	return filepath.ToSlash(cleanSourceRel), filepath.ToSlash(newRel), movedCount, nil
}

// DeleteMediaFolder deletes a folder inside refvault_media.
// Mode "delete_all": permanently removes folder and all enclosed files and sidecars.
// Mode "move_to_parent": moves enclosed files to the parent directory and then removes the empty folder.
func DeleteMediaFolder(libraryRoot string, req models.DeleteMediaFolderRequest) (int, int, error) {
	mBase := GetMediaBaseDir(libraryRoot)

	cleanRel := strings.Trim(filepath.ToSlash(req.FolderPath), "/")
	cleanRel = strings.TrimPrefix(strings.TrimPrefix(cleanRel, "refvault_media/"), "refVault_Media/")

	// Disallow deleting the root type folders ("images", "videos", "gifs")
	if cleanRel == "images" || cleanRel == "videos" || cleanRel == "gifs" || cleanRel == "" {
		return 0, 0, fmt.Errorf("cannot delete root media categories")
	}

	targetAbs := filepath.Join(mBase, cleanRel)
	if !isContainedStrict(mBase, targetAbs) {
		return 0, 0, fmt.Errorf("folder path must stay within refvault_media")
	}

	info, err := os.Stat(targetAbs)
	if err != nil || !info.IsDir() {
		return 0, 0, fmt.Errorf("folder not found: %s", cleanRel)
	}

	parentDir := filepath.Dir(targetAbs)
	database, _ := db.GetVaultDb(libraryRoot)

	deletedCount := 0
	movedCount := 0

	if req.Mode == "move_to_parent" {
		movedMap := make(map[string]string)
		// Move all files inside targetAbs to parentDir
		_ = filepath.WalkDir(targetAbs, func(path string, d os.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			filename := d.Name()
			if IsSidecarFile(filename) {
				return nil
			}
			mType := inferMediaType(filename)
			if mType == "" {
				return nil
			}

			destPath := GetUniqueDestPath(parentDir, filename, path)
			if err := os.Rename(path, destPath); err != nil {
				if err := CopyFile(path, destPath); err == nil {
					_ = os.Remove(path)
				} else {
					return nil
				}
			}
			_ = RenameSidecar(path, destPath)

			// Update SQLite
			oldRel, _ := filepath.Rel(libraryRoot, path)
			newRel, _ := filepath.Rel(libraryRoot, destPath)
			oldSlash := filepath.ToSlash(oldRel)
			newSlash := filepath.ToSlash(newRel)
			movedMap[oldSlash] = newSlash

			if database != nil {
				database.Exec("DELETE FROM media_items WHERE relative_path = ?", oldSlash)
				tags := ExtractTagsFromPath(newSlash)
				tagsBytes, _ := json.Marshal(tags)
				info, _ := os.Stat(destPath)
				var size int64
				var mtime int64
				if info != nil {
					size = info.Size()
					mtime = info.ModTime().UnixMilli()
				}
				database.Exec(`
					INSERT INTO media_items (relative_path, type, size_bytes, tags_json, mtime_ms)
					VALUES (?, ?, ?, ?, ?)
					ON CONFLICT(relative_path) DO UPDATE SET
						type = excluded.type,
						size_bytes = excluded.size_bytes,
						tags_json = excluded.tags_json,
						mtime_ms = excluded.mtime_ms
				`, newSlash, mType, size, string(tagsBytes), mtime)
			}
			movedCount++
			return nil
		})

		if len(movedMap) > 0 {
			_, _ = UpdateBoardsMediaPaths(libraryRoot, movedMap)
		}

		_ = os.RemoveAll(targetAbs)
		return 0, movedCount, nil
	}

	// Default: "delete_all"
	// Collect all media items inside targetAbs to clean up from database
	mBaseRel, _ := filepath.Rel(libraryRoot, mBase)
	dbPrefix := filepath.ToSlash(filepath.Join(mBaseRel, cleanRel)) + "/"

	if database != nil {
		database.Exec("DELETE FROM media_items WHERE relative_path LIKE ? OR relative_path = ?", dbPrefix+"%", filepath.ToSlash(filepath.Join(mBaseRel, cleanRel)))
	}

	_ = filepath.WalkDir(targetAbs, func(path string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() && !IsSidecarFile(d.Name()) {
			deletedCount++
		}
		return nil
	})

	if err := os.RemoveAll(targetAbs); err != nil {
		return 0, 0, fmt.Errorf("failed to delete folder: %w", err)
	}

	return deletedCount, 0, nil
}

// BatchMoveMedia moves a list of media relative paths into targetCategory inside refvault_media.
// Transfers both original and companion censored media files (and their sidecars) together.
func BatchMoveMedia(libraryRoot string, req models.BatchMoveMediaRequest) (int, []models.BatchMoveMediaItemResult, error) {
	mBase := GetMediaBaseDir(libraryRoot)
	database, _ := db.GetVaultDb(libraryRoot)

	destCategory := strings.TrimSpace(req.TargetCategory)
	destCategoryClean := strings.TrimPrefix(strings.TrimPrefix(filepath.ToSlash(destCategory), "refvault_media/"), "refVault_Media/")
	destCategoryClean = strings.Trim(destCategoryClean, "/")

	var results []models.BatchMoveMediaItemResult
	movedCount := 0
	visitedOriginals := make(map[string]bool)
	boardPathReplacements := make(map[string]string)

	for _, srcRel := range req.MediaRelativePaths {
		origRel := GetOriginalMediaPath(srcRel)
		if visitedOriginals[origRel] {
			continue
		}
		visitedOriginals[origRel] = true

		origAbs := filepath.Join(libraryRoot, origRel)
		censoredRel := GetCensoredOutputPath(origRel)
		censoredAbs := filepath.Join(libraryRoot, censoredRel)

		origExists := false
		if info, err := os.Stat(origAbs); err == nil && !info.IsDir() {
			origExists = true
		}
		censoredExists := false
		if info, err := os.Stat(censoredAbs); err == nil && !info.IsDir() {
			censoredExists = true
		}

		if !origExists && !censoredExists {
			continue
		}

		if origExists && !isContainedStrict(mBase, origAbs) {
			continue
		}
		if censoredExists && !isContainedStrict(mBase, censoredAbs) {
			continue
		}

		filename := filepath.Base(origAbs)
		ext := strings.ToLower(filepath.Ext(filename))
		expectedSubfolder := "images"
		if ext == ".mp4" || ext == ".webm" || ext == ".mov" || ext == ".mkv" || ext == ".avi" || ext == ".m4v" || ext == ".flv" {
			expectedSubfolder = "videos"
		} else if ext == ".gif" {
			expectedSubfolder = "gifs"
		}

		targetRelDir := destCategoryClean
		if targetRelDir == "" {
			targetRelDir = expectedSubfolder
		} else if !strings.HasPrefix(targetRelDir, expectedSubfolder) {
			targetRelDir = filepath.Join(expectedSubfolder, targetRelDir)
		}

		destDir := filepath.Join(mBase, targetRelDir)
		if !isContainedStrict(mBase, destDir) && destDir != filepath.Join(mBase, expectedSubfolder) {
			continue
		}

		_ = os.MkdirAll(destDir, 0755)

		// 1. Calculate matching unique destination paths for original and companion censored
		destOrigPath := GetUniqueDestPath(destDir, filename, origAbs)
		destCensoredPath := GetCensoredOutputPath(destOrigPath)

		// 2. Move original if it exists
		if origExists && origAbs != destOrigPath {
			if err := os.Rename(origAbs, destOrigPath); err != nil {
				if err := CopyFile(origAbs, destOrigPath); err == nil {
					_ = os.Remove(origAbs)
				}
			}
			_ = RenameSidecar(origAbs, destOrigPath)
		}

		// 3. Move companion censored if it exists
		if censoredExists && censoredAbs != destCensoredPath {
			if err := os.Rename(censoredAbs, destCensoredPath); err != nil {
				if err := CopyFile(censoredAbs, destCensoredPath); err == nil {
					_ = os.Remove(censoredAbs)
				}
			}
			PurgeCensoredSidecar(censoredAbs)
			PurgeCensoredSidecar(destCensoredPath)
		}

		// 4. Update SQLite database records for both
		relNewOrig, _ := filepath.Rel(libraryRoot, destOrigPath)
		forwardRelNewOrig := filepath.ToSlash(relNewOrig)
		tags := ExtractTagsFromPath(forwardRelNewOrig)
		tagsBytes, _ := json.Marshal(tags)

		if origExists {
			boardPathReplacements[filepath.ToSlash(origRel)] = forwardRelNewOrig
			boardPathReplacements[srcRel] = forwardRelNewOrig
		}

		if database != nil {
			database.Exec("DELETE FROM media_items WHERE relative_path = ? OR relative_path = ?",
				filepath.ToSlash(origRel),
				filepath.ToSlash(censoredRel),
			)

			mType := inferMediaType(filename)

			if origExists {
				if info, err := os.Stat(destOrigPath); err == nil {
					database.Exec(`
						INSERT INTO media_items (relative_path, type, size_bytes, tags_json, mtime_ms)
						VALUES (?, ?, ?, ?, ?)
						ON CONFLICT(relative_path) DO UPDATE SET
							type = excluded.type,
							size_bytes = excluded.size_bytes,
							tags_json = excluded.tags_json,
							mtime_ms = excluded.mtime_ms
					`, forwardRelNewOrig, mType, info.Size(), string(tagsBytes), info.ModTime().UnixMilli())
				}
			}

			if censoredExists {
				relNewCensored, _ := filepath.Rel(libraryRoot, destCensoredPath)
				forwardRelNewCensored := filepath.ToSlash(relNewCensored)
				boardPathReplacements[filepath.ToSlash(censoredRel)] = forwardRelNewCensored
				if info, err := os.Stat(destCensoredPath); err == nil {
					database.Exec(`
						INSERT INTO media_items (relative_path, type, size_bytes, tags_json, mtime_ms)
						VALUES (?, ?, ?, ?, ?)
						ON CONFLICT(relative_path) DO UPDATE SET
							type = excluded.type,
							size_bytes = excluded.size_bytes,
							tags_json = excluded.tags_json,
							mtime_ms = excluded.mtime_ms
					`, forwardRelNewCensored, mType, info.Size(), string(tagsBytes), info.ModTime().UnixMilli())
				}
			}
		} else if censoredExists {
			relNewCensored, _ := filepath.Rel(libraryRoot, destCensoredPath)
			forwardRelNewCensored := filepath.ToSlash(relNewCensored)
			boardPathReplacements[filepath.ToSlash(censoredRel)] = forwardRelNewCensored
		}

		results = append(results, models.BatchMoveMediaItemResult{
			OldPath: srcRel,
			NewPath: forwardRelNewOrig,
			Tags:    tags,
		})
		movedCount++
	}

	if len(boardPathReplacements) > 0 {
		_, _ = UpdateBoardsMediaPaths(libraryRoot, boardPathReplacements)
	}

	return movedCount, results, nil
}

// MoveMediaToProject moves a list of media relative paths from sourceRootPath project to targetProjectPath project.
// Transfers media files and companion censored files (plus sidecars), registers them in target project's DB,
// and deletes them from source project's DB and disk.
func MoveMediaToProject(req models.MoveMediaToProjectRequest) (int, []string, error) {
	srcRoot := filepath.Clean(req.SourceRootPath)
	tgtRoot := filepath.Clean(req.TargetProjectPath)

	if srcRoot == "" || tgtRoot == "" {
		return 0, nil, fmt.Errorf("source and target project paths cannot be empty")
	}
	if srcRoot == tgtRoot {
		return 0, nil, fmt.Errorf("source and target projects must be different")
	}

	srcMBase := GetMediaBaseDir(srcRoot)
	tgtMBase := GetMediaBaseDir(tgtRoot)

	srcDb, _ := db.GetVaultDb(srcRoot)
	tgtDb, _ := db.GetVaultDb(tgtRoot)

	targetFolderClean := strings.TrimPrefix(strings.TrimPrefix(filepath.ToSlash(req.TargetFolder), "refvault_media/"), "refVault_Media/")
	targetFolderClean = strings.Trim(targetFolderClean, "/")

	movedCount := 0
	var movedItems []string
	visitedOriginals := make(map[string]bool)

	for _, srcRel := range req.MediaRelativePaths {
		origRel := GetOriginalMediaPath(srcRel)
		if visitedOriginals[origRel] {
			continue
		}
		visitedOriginals[origRel] = true

		origAbs := filepath.Join(srcRoot, origRel)
		censoredRel := GetCensoredOutputPath(origRel)
		censoredAbs := filepath.Join(srcRoot, censoredRel)

		origExists := false
		if info, err := os.Stat(origAbs); err == nil && !info.IsDir() {
			origExists = true
		}
		censoredExists := false
		if info, err := os.Stat(censoredAbs); err == nil && !info.IsDir() {
			censoredExists = true
		}

		if !origExists && !censoredExists {
			continue
		}

		if origExists && !isContainedStrict(srcMBase, origAbs) {
			continue
		}
		if censoredExists && !isContainedStrict(srcMBase, censoredAbs) {
			continue
		}

		filename := filepath.Base(origAbs)
		ext := strings.ToLower(filepath.Ext(filename))
		expectedSubfolder := "images"
		if ext == ".mp4" || ext == ".webm" || ext == ".mov" || ext == ".mkv" || ext == ".avi" || ext == ".m4v" || ext == ".flv" {
			expectedSubfolder = "videos"
		} else if ext == ".gif" {
			expectedSubfolder = "gifs"
		}

		targetRelDir := targetFolderClean
		if targetRelDir == "" {
			targetRelDir = expectedSubfolder
		} else if !strings.HasPrefix(targetRelDir, expectedSubfolder) {
			targetRelDir = filepath.Join(expectedSubfolder, targetRelDir)
		}

		destDir := filepath.Join(tgtMBase, targetRelDir)
		_ = os.MkdirAll(destDir, 0755)

		destOrigPath := GetUniqueDestPath(destDir, filename, origAbs)
		destCensoredPath := GetCensoredOutputPath(destOrigPath)

		// 1. Move original media file and its sidecar
		if origExists {
			if err := os.Rename(origAbs, destOrigPath); err != nil {
				if err := CopyFile(origAbs, destOrigPath); err == nil {
					_ = os.Remove(origAbs)
				}
			}
			origSidecar := GetSidecarPath(origAbs)
			destSidecar := GetSidecarPath(destOrigPath)
			if _, err := os.Stat(origSidecar); err == nil {
				_ = os.MkdirAll(filepath.Dir(destSidecar), 0755)
				if err := os.Rename(origSidecar, destSidecar); err != nil {
					if err := CopyFile(origSidecar, destSidecar); err == nil {
						_ = os.Remove(origSidecar)
					}
				}
			}
		}

		// 2. Move companion censored file if it exists
		if censoredExists {
			if err := os.Rename(censoredAbs, destCensoredPath); err != nil {
				if err := CopyFile(censoredAbs, destCensoredPath); err == nil {
					_ = os.Remove(censoredAbs)
				}
			}
			PurgeCensoredSidecar(censoredAbs)
			PurgeCensoredSidecar(destCensoredPath)
		}

		// 3. Delete from source SQLite database
		if srcDb != nil {
			srcDb.Exec("DELETE FROM media_items WHERE relative_path = ? OR relative_path = ?",
				filepath.ToSlash(origRel),
				filepath.ToSlash(censoredRel),
			)
		}

		// 4. Insert into target SQLite database
		relNewOrig, _ := filepath.Rel(tgtRoot, destOrigPath)
		forwardRelNewOrig := filepath.ToSlash(relNewOrig)
		tags := ExtractTagsFromPath(forwardRelNewOrig)
		tagsBytes, _ := json.Marshal(tags)
		mType := inferMediaType(filename)

		if tgtDb != nil && origExists {
			if info, err := os.Stat(destOrigPath); err == nil {
				tgtDb.Exec(`
					INSERT INTO media_items (relative_path, type, size_bytes, tags_json, mtime_ms)
					VALUES (?, ?, ?, ?, ?)
					ON CONFLICT(relative_path) DO UPDATE SET
						type = excluded.type,
						size_bytes = excluded.size_bytes,
						tags_json = excluded.tags_json,
						mtime_ms = excluded.mtime_ms
				`, forwardRelNewOrig, mType, info.Size(), string(tagsBytes), info.ModTime().UnixMilli())
			}
		}

		if tgtDb != nil && censoredExists {
			relNewCensored, _ := filepath.Rel(tgtRoot, destCensoredPath)
			forwardRelNewCensored := filepath.ToSlash(relNewCensored)
			if info, err := os.Stat(destCensoredPath); err == nil {
				tgtDb.Exec(`
					INSERT INTO media_items (relative_path, type, size_bytes, tags_json, mtime_ms)
					VALUES (?, ?, ?, ?, ?)
					ON CONFLICT(relative_path) DO UPDATE SET
						type = excluded.type,
						size_bytes = excluded.size_bytes,
						tags_json = excluded.tags_json,
						mtime_ms = excluded.mtime_ms
				`, forwardRelNewCensored, mType, info.Size(), string(tagsBytes), info.ModTime().UnixMilli())
			}
		}

		movedItems = append(movedItems, forwardRelNewOrig)
		movedCount++
	}

	return movedCount, movedItems, nil
}

// BatchDeleteMedia deletes a list of media relative paths from refvault_media.
// Deletes both original and companion censored media files (and their sidecars) together.
func BatchDeleteMedia(libraryRoot string, req models.BatchDeleteMediaRequest) (int, error) {
	mBase := GetMediaBaseDir(libraryRoot)
	database, _ := db.GetVaultDb(libraryRoot)

	deletedCount := 0
	visited := make(map[string]bool)

	for _, rel := range req.MediaRelativePaths {
		origRel := GetOriginalMediaPath(rel)
		if visited[origRel] {
			continue
		}
		visited[origRel] = true

		origAbs := filepath.Join(libraryRoot, origRel)
		censoredRel := GetCensoredOutputPath(origRel)
		censoredAbs := filepath.Join(libraryRoot, censoredRel)

		origExists := false
		if _, err := os.Stat(origAbs); err == nil {
			origExists = true
		}
		censoredExists := false
		if _, err := os.Stat(censoredAbs); err == nil {
			censoredExists = true
		}

		if !origExists && !censoredExists {
			continue
		}

		if origExists && !isContainedStrict(mBase, origAbs) {
			continue
		}
		if censoredExists && !isContainedStrict(mBase, censoredAbs) {
			continue
		}

		if origExists {
			_ = os.Remove(origAbs)
			_ = RemoveSidecar(origAbs)
		}

		if censoredExists {
			_ = os.Remove(censoredAbs)
			PurgeCensoredSidecar(censoredAbs)
			_ = RemoveSidecar(censoredAbs)
		}

		if database != nil {
			database.Exec("DELETE FROM media_items WHERE relative_path = ? OR relative_path = ?",
				filepath.ToSlash(origRel),
				filepath.ToSlash(censoredRel),
			)
		}
		deletedCount++
	}

	return deletedCount, nil
}

// CleanOrphans scans refvault_media, prunes empty subfolders (keeping top-level images/videos/gifs), and removes dangling sidecars.
func CleanOrphans(libraryRoot string) (int, int, error) {
	mBase := GetMediaBaseDir(libraryRoot)

	prunedFolders := 0
	removedSidecars := 0

	// 1. Remove dangling sidecar files
	_ = filepath.WalkDir(mBase, func(path string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		if IsSidecarFile(d.Name()) {
			baseMediaPath := strings.TrimSuffix(path, ".json")
			if _, err := os.Stat(baseMediaPath); os.IsNotExist(err) {
				_ = os.Remove(path)
				removedSidecars++
			}
		}
		return nil
	})

	// 2. Prune empty subfolders from bottom up (up to 10 passes for deep nesting)
	topLevelDirs := map[string]bool{
		filepath.Clean(filepath.Join(mBase, "images")): true,
		filepath.Clean(filepath.Join(mBase, "videos")): true,
		filepath.Clean(filepath.Join(mBase, "gifs")):   true,
		filepath.Clean(mBase):                         true,
	}

	for pass := 0; pass < 10; pass++ {
		passPruned := 0
		_ = filepath.WalkDir(mBase, func(path string, d os.DirEntry, err error) error {
			if err != nil || !d.IsDir() {
				return nil
			}
			cleanPath := filepath.Clean(path)
			if topLevelDirs[cleanPath] {
				return nil
			}

			entries, err := os.ReadDir(cleanPath)
			if err == nil && len(entries) == 0 {
				if err := os.Remove(cleanPath); err == nil {
					passPruned++
					prunedFolders++
				}
			}
			return nil
		})
		if passPruned == 0 {
			break
		}
	}

	return prunedFolders, removedSidecars, nil
}
