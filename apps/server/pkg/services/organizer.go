package services

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"time"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
)

// GetMediaBaseDir returns the project's media folder (legacy spelling when
// that is what exists). It does not create it: code that writes into it
// creates the folders it needs.
func GetMediaBaseDir(libraryRoot string) string {
	mBase, _ := MediaDirPath(libraryRoot)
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

// resolveRealPath returns p with symlinks resolved in every existing directory
// above it. The final element itself is not followed, so a symlink file inside
// the library still counts as being where it sits (deleting it removes only
// the link), while a symlinked folder that leads outside is caught.
func resolveRealPath(p string) (string, error) {
	abs, err := filepath.Abs(filepath.Clean(p))
	if err != nil {
		return "", err
	}
	dir, rest := filepath.Dir(abs), []string{filepath.Base(abs)}
	for {
		if real, err := filepath.EvalSymlinks(dir); err == nil {
			parts := append([]string{real}, rest...)
			return filepath.Join(parts...), nil
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return abs, nil
		}
		rest = append([]string{filepath.Base(dir)}, rest...)
		dir = parent
	}
}

// isContainedStrict verifies that target path resides strictly inside base directory and is not equal to base directory.
// Symlinked folders on the way are resolved, so a link inside the library
// pointing elsewhere does not count as inside.
func isContainedStrict(baseDir, targetPath string) bool {
	realBase, err1 := filepath.Abs(filepath.Clean(baseDir))
	if err1 == nil {
		if r, err := filepath.EvalSymlinks(realBase); err == nil {
			realBase = r
		}
	}
	realTarget, err2 := resolveRealPath(targetPath)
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

// ResolveMediaTargetDir turns a client-supplied destination folder (e.g.
// "concept/weapons" or "refvault_media/Concept Art") into an absolute
// directory inside mBase. Nested folders and existing names (case, spaces) are
// kept as given; each segment only loses characters that are invalid on disk.
// An empty target resolves to mBase itself. ".." segments are rejected rather
// than silently rewritten, so a path can never leave the media folder.
func ResolveMediaTargetDir(mBase, rawTarget string) (string, error) {
	cleaned := StripMediaPrefix(strings.ReplaceAll(strings.TrimSpace(rawTarget), "\\", "/"))

	segments := make([]string, 0)
	for _, seg := range strings.Split(cleaned, "/") {
		seg = strings.TrimSpace(seg)
		if seg == "" || seg == "." {
			continue
		}
		if seg == ".." {
			return "", fmt.Errorf("target folder must stay inside the library media folder")
		}
		segments = append(segments, sanitizeFolderName(seg))
	}
	if len(segments) == 0 {
		return mBase, nil
	}

	targetDir := filepath.Join(append([]string{mBase}, segments...)...)
	if !isContainedStrict(mBase, targetDir) {
		return "", fmt.Errorf("target folder must stay inside the library media folder")
	}
	return targetDir, nil
}

// GetMediaFolderTree recursively scans refvault_media and returns the unified folder hierarchy.
// Directories are listed from disk (the tree must show folders the cache has not
// seen yet), but file sizes come from the SQLite media cache: stat-ing every file
// made this endpoint O(files) syscalls on large libraries. A file missing from
// the cache (new, not yet synced) is stat-ed as before.
func GetMediaFolderTree(libraryRoot string) ([]models.MediaFolderNode, int, int64, error) {
	mBase := GetMediaBaseDir(libraryRoot)

	entries, err := os.ReadDir(mBase)
	if err != nil {
		return nil, 0, 0, err
	}

	w := &folderTreeWalker{sizes: loadCachedMediaSizes(libraryRoot)}
	if rel, relErr := filepath.Rel(libraryRoot, mBase); relErr == nil {
		w.mBaseRel = filepath.ToSlash(rel)
	}

	var roots []models.MediaFolderNode
	totalFiles := 0
	var totalBytes int64

	for _, entry := range entries {
		name := entry.Name()
		if strings.HasPrefix(name, ".") || IsSidecarFile(name) {
			continue
		}

		fullChildPath := filepath.Join(mBase, name)
		if entry.IsDir() {
			node, fCount, bCount, err := w.scan(fullChildPath, "", name)
			if err == nil {
				roots = append(roots, node)
				totalFiles += fCount
				totalBytes += bCount
			}
		} else if inferMediaType(name) != "" {
			if size, ok := w.fileSize(entry, name); ok {
				totalFiles++
				totalBytes += size
			}
		}
	}

	sort.Slice(roots, func(i, j int) bool {
		return strings.ToLower(roots[i].Name) < strings.ToLower(roots[j].Name)
	})

	return roots, totalFiles, totalBytes, nil
}

// loadCachedMediaSizes returns relative_path -> size_bytes from the media cache,
// or nil when the cache cannot be read.
func loadCachedMediaSizes(libraryRoot string) map[string]int64 {
	database, err := db.GetVaultDb(libraryRoot)
	if err != nil {
		return nil
	}
	rows, err := database.Query("SELECT relative_path, size_bytes FROM media_items")
	if err != nil {
		return nil
	}
	defer rows.Close()
	sizes := make(map[string]int64)
	for rows.Next() {
		var rel string
		var size int64
		if rows.Scan(&rel, &size) == nil {
			sizes[rel] = size
		}
	}
	return sizes
}

type folderTreeWalker struct {
	mBaseRel string           // media folder relative to the library root, slash-separated
	sizes    map[string]int64 // cached sizes keyed by library-relative path
	relDir   string           // library-relative dir of the folder being scanned
}

// fileSize returns the size of a media file in the folder being scanned,
// preferring the cache over a stat. ok is false when the file is gone.
func (w *folderTreeWalker) fileSize(entry os.DirEntry, name string) (int64, bool) {
	if w.sizes != nil {
		key := name
		if w.relDir != "" {
			key = w.relDir + "/" + name
		} else if w.mBaseRel != "" && w.mBaseRel != "." {
			key = w.mBaseRel + "/" + name
		}
		if size, ok := w.sizes[key]; ok {
			return size, true
		}
	}
	info, err := entry.Info()
	if err != nil {
		return 0, false
	}
	return info.Size(), true
}

func (w *folderTreeWalker) scan(currentAbsPath, mediaType, relPathFromMBase string) (models.MediaFolderNode, int, int64, error) {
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

	relDir := node.Path
	if w.mBaseRel != "" && w.mBaseRel != "." {
		relDir = w.mBaseRel + "/" + node.Path
	}

	var directFileCount int
	var directSizeBytes int64
	hasMetaFile := false
	var subdirs []string

	for _, entry := range entries {
		name := entry.Name()
		if strings.EqualFold(name, FolderMetaFilename) || strings.EqualFold(name, legacyFolderMetaFilename) {
			hasMetaFile = true
		}
		if strings.HasPrefix(name, ".") || IsSidecarFile(name) {
			continue
		}

		if entry.IsDir() {
			subdirs = append(subdirs, name)
		} else if inferMediaType(name) != "" {
			w.relDir = relDir
			if size, ok := w.fileSize(entry, name); ok {
				directFileCount++
				directSizeBytes += size
			}
		}
	}

	for _, name := range subdirs {
		childRel := filepath.Join(relPathFromMBase, name)
		childNode, cFiles, cBytes, err := w.scan(filepath.Join(currentAbsPath, name), mediaType, childRel)
		if err == nil {
			node.Subfolders = append(node.Subfolders, childNode)
			node.FileCount += cFiles
			node.TotalSizeBytes += cBytes
		}
	}

	node.FileCount += directFileCount
	node.TotalSizeBytes += directSizeBytes
	node.IsLeaf = len(node.Subfolders) == 0

	// Read folder metadata only when the listing shows a metadata file.
	if hasMetaFile {
		if meta, err := readFolderMetaFromDisk(currentAbsPath); err == nil && meta != nil {
			if strings.TrimSpace(meta.Description) != "" || len(meta.Sources) > 0 || len(meta.Attributes) > 0 || len(meta.EnabledGroups) > 0 {
				node.HasMetadata = true
				node.Description = meta.Description
				node.SourcesCount = len(meta.Sources)
				node.Attributes = meta.Attributes
				node.EnabledGroups = meta.EnabledGroups
			}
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
				Description:   "",
				Sources:       make([]models.FolderSource, 0),
				Attributes:    make(map[string]interface{}),
				EnabledGroups: make([]string, 0),
			}, nil
		}
		return nil, err
	}

	var meta models.FolderMetadata
	if err := json.Unmarshal(data, &meta); err != nil {
		return &models.FolderMetadata{
			Description:   "",
			Sources:       make([]models.FolderSource, 0),
			Attributes:    make(map[string]interface{}),
			EnabledGroups: make([]string, 0),
		}, nil
	}
	if meta.Sources == nil {
		meta.Sources = make([]models.FolderSource, 0)
	}
	if meta.Attributes == nil {
		meta.Attributes = make(map[string]interface{})
	}
	if meta.EnabledGroups == nil {
		meta.EnabledGroups = make([]string, 0)
	}
	return &meta, nil
}

// ReadFolderMeta retrieves the description, sources, custom attributes, and enabled groups for a given folder in refvault_media.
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

// WriteFolderMeta saves the description, sources, custom attributes, and enabled groups into .folder_meta.json within the target folder.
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
	if meta.Attributes == nil {
		meta.Attributes = make(map[string]interface{})
	}
	if meta.EnabledGroups == nil {
		meta.EnabledGroups = make([]string, 0)
	}
	meta.UpdatedAtMs = time.Now().UnixMilli()

	data, err := json.MarshalIndent(meta, "", "  ")
	if err != nil {
		return nil, fmt.Errorf("failed to serialize folder metadata: %w", err)
	}

	// WriteFileAtomic uses a unique temp name per call; a fixed ".tmp" name
	// made concurrent saves rename each other's temp file away.
	metaFilePath := filepath.Join(targetDir, FolderMetaFilename)
	if err := WriteFileAtomic(metaFilePath, data, 0644); err != nil {
		return nil, fmt.Errorf("failed to write folder metadata file: %w", err)
	}

	return &meta, nil
}

// CreateMediaFolder creates a new folder inside refvault_media/[parentFolder]/<folderName>.
func CreateMediaFolder(libraryRoot string, req models.CreateMediaFolderRequest) (string, error) {
	mBase := GetMediaBaseDir(libraryRoot)

	folderName := sanitizeFolderName(req.FolderName)
	if folderName == "" {
		return "", fmt.Errorf("folder name cannot be empty")
	}

	var relTarget string
	cleanParent := StripMediaPrefix(req.ParentFolder)

	if cleanParent != "" && cleanParent != "." {
		relTarget = filepath.Join(cleanParent, folderName)
	} else {
		relTarget = folderName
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

	cleanOldRel := StripMediaPrefix(req.FolderPath)

	if cleanOldRel == "" || cleanOldRel == "." {
		return "", "", 0, fmt.Errorf("cannot rename root media directory")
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
		lo, hi := mediaPrefixRange(oldDbPrefix)
		rows, err := database.Query("SELECT relative_path, type, size_bytes, tags_json, width, height, mtime_ms FROM media_items WHERE relative_path >= ? AND relative_path < ?", lo, hi)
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
					r.tags = movedItemTagsJSON(filepath.Join(libraryRoot, filepath.FromSlash(r.newRel)), r.newRel)
					itemsToUpdate = append(itemsToUpdate, r)
				}
			}
			rows.Close()

			deletes := make([]string, 0, len(itemsToUpdate))
			upserts := make([]mediaCacheRow, 0, len(itemsToUpdate))
			for _, item := range itemsToUpdate {
				deletes = append(deletes, item.oldRel)
				upserts = append(upserts, mediaCacheRow{rel: item.newRel, mType: item.mType, size: item.size, tags: item.tags, width: item.width, height: item.height, mtime: item.mtime})
				movedCount++
			}
			flushMediaCacheOps(database, deletes, upserts)
		}
	}

	// Update moodboards / Canvas boards with the new folder prefix
	_, _ = UpdateBoardsFolderPrefix(libraryRoot, cleanOldRel, newRel)
	_ = RewriteFavoritePaths(libraryRoot, nil, map[string]string{cleanOldRel: newRel})
	moveFolderAnnotations(libraryRoot, mBase, cleanOldRel, newRel)

	return filepath.ToSlash(cleanOldRel), filepath.ToSlash(newRel), movedCount, nil
}

// moveFolderAnnotations carries analyzer annotations along when a media folder
// moves. Folder paths are relative to the media folder.
func moveFolderAnnotations(libraryRoot, mBase, oldRel, newRel string) {
	mediaDir := filepath.Base(mBase)
	folders := map[string]string{
		filepath.ToSlash(filepath.Join(mediaDir, oldRel)): filepath.ToSlash(filepath.Join(mediaDir, newRel)),
	}
	if err := MoveAnnotations(libraryRoot, libraryRoot, nil, folders); err != nil {
		log.Printf("[annotations] some did not follow a folder move in %s: %v", libraryRoot, err)
	}
}

// MoveFileAnnotations carries analyzer annotations along when files move. The media
// has already moved by then, so a failure is logged rather than undoing the move.
func MoveFileAnnotations(srcRoot, dstRoot string, moves map[string]string) {
	if err := MoveAnnotations(srcRoot, dstRoot, moves, nil); err != nil {
		log.Printf("[annotations] some did not follow a move in %s: %v", srcRoot, err)
	}
}

// MoveMediaFolder moves a folder (and its enclosed files/subfolders) into another target folder.
func MoveMediaFolder(libraryRoot string, req models.MoveMediaFolderRequest) (string, string, int, error) {
	mBase := GetMediaBaseDir(libraryRoot)

	cleanSourceRel := StripMediaPrefix(req.SourceFolderPath)

	cleanTargetRel := StripMediaPrefix(req.TargetFolderPath)

	if cleanSourceRel == "" || cleanSourceRel == "." {
		return "", "", 0, fmt.Errorf("cannot move root media directory")
	}

	sourceAbs := filepath.Join(mBase, cleanSourceRel)
	if !isContainedStrict(mBase, sourceAbs) {
		return "", "", 0, fmt.Errorf("source folder must stay within refvault_media")
	}

	var targetAbs string
	if cleanTargetRel == "" || cleanTargetRel == "." {
		targetAbs = mBase
	} else {
		targetAbs = filepath.Join(mBase, cleanTargetRel)
		if !isContainedStrict(mBase, targetAbs) {
			return "", "", 0, fmt.Errorf("target folder must stay within refvault_media")
		}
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

	var newRel string
	if cleanTargetRel == "" || cleanTargetRel == "." {
		newRel = folderName
	} else {
		newRel = filepath.ToSlash(filepath.Join(cleanTargetRel, folderName))
	}

	// Update SQLite cache: replace prefixes
	movedCount := 0
	database, dbErr := db.GetVaultDb(libraryRoot)
	if dbErr == nil {
		mBaseRel, _ := filepath.Rel(libraryRoot, mBase)
		oldDbPrefix := filepath.ToSlash(filepath.Join(mBaseRel, cleanSourceRel)) + "/"
		newDbPrefix := filepath.ToSlash(filepath.Join(mBaseRel, newRel)) + "/"

		lo, hi := mediaPrefixRange(oldDbPrefix)
		rows, err := database.Query("SELECT relative_path, type, size_bytes, tags_json, width, height, mtime_ms FROM media_items WHERE relative_path >= ? AND relative_path < ?", lo, hi)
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
					r.tags = movedItemTagsJSON(filepath.Join(libraryRoot, filepath.FromSlash(r.newRel)), r.newRel)
					itemsToUpdate = append(itemsToUpdate, r)
				}
			}
			rows.Close()

			deletes := make([]string, 0, len(itemsToUpdate))
			upserts := make([]mediaCacheRow, 0, len(itemsToUpdate))
			for _, item := range itemsToUpdate {
				deletes = append(deletes, item.oldRel)
				upserts = append(upserts, mediaCacheRow{rel: item.newRel, mType: item.mType, size: item.size, tags: item.tags, width: item.width, height: item.height, mtime: item.mtime})
				movedCount++
			}
			flushMediaCacheOps(database, deletes, upserts)
		}
	}

	// Update moodboards / Canvas boards with the new folder prefix
	_, _ = UpdateBoardsFolderPrefix(libraryRoot, cleanSourceRel, newRel)
	_ = RewriteFavoritePaths(libraryRoot, nil, map[string]string{cleanSourceRel: newRel})
	moveFolderAnnotations(libraryRoot, mBase, cleanSourceRel, newRel)

	return filepath.ToSlash(cleanSourceRel), filepath.ToSlash(newRel), movedCount, nil
}

// DeleteMediaFolder deletes a folder inside refvault_media.
// Mode "delete_all": permanently removes folder and all enclosed files and sidecars.
// Mode "move_to_parent": moves enclosed files to the parent directory and then removes the empty folder.
func DeleteMediaFolder(libraryRoot string, req models.DeleteMediaFolderRequest) (int, int, error) {
	mBase := GetMediaBaseDir(libraryRoot)

	cleanRel := StripMediaPrefix(req.FolderPath)

	if cleanRel == "" || cleanRel == "." {
		return 0, 0, fmt.Errorf("cannot delete root media directory")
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
		var cacheDeletes []string
		var cacheUpserts []mediaCacheRow
		failedCount := 0
		// Move all files inside targetAbs to parentDir
		_ = filepath.WalkDir(targetAbs, func(path string, d os.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			filename := d.Name()
			// The folder's own description describes the folder being removed.
			if strings.EqualFold(filename, FolderMetaFilename) || strings.EqualFold(filename, legacyFolderMetaFilename) {
				return nil
			}
			// Already moved along with its media file.
			if _, statErr := os.Lstat(path); os.IsNotExist(statErr) {
				return nil
			}
			// A sidecar travels with its media file; only an orphan sidecar is
			// moved on its own (as a plain file, below).
			if IsSidecarFile(filename) {
				if _, statErr := os.Stat(MediaPathForSidecar(path)); statErr == nil {
					return nil
				}
			}

			// Every other file is kept, media or not (notes, .psd, .blend, ...):
			// the folder is removed afterwards, so skipping a file deletes it.
			destPath, err := MoveFileUnique(path, parentDir, filename)
			if err != nil {
				failedCount++
				return nil
			}
			mType := inferMediaType(filename)
			if mType == "" || IsSidecarFile(filename) {
				movedCount++
				return nil
			}
			_ = RenameSidecar(path, destPath)

			// Update SQLite
			oldRel, _ := filepath.Rel(libraryRoot, path)
			newRel, _ := filepath.Rel(libraryRoot, destPath)
			oldSlash := filepath.ToSlash(oldRel)
			newSlash := filepath.ToSlash(newRel)
			movedMap[oldSlash] = newSlash

			if database != nil {
				w, h := lookupMediaDims(database, oldSlash)
				cacheDeletes = append(cacheDeletes, oldSlash)
				var size, mtime int64
				if info, _ := os.Stat(destPath); info != nil {
					size = info.Size()
					mtime = info.ModTime().UnixMilli()
				}
				cacheUpserts = append(cacheUpserts, mediaCacheRow{rel: newSlash, mType: mType, size: size, tags: movedItemTagsJSON(destPath, newSlash), width: w, height: h, mtime: mtime})
			}
			movedCount++
			return nil
		})

		flushMediaCacheOps(database, cacheDeletes, cacheUpserts)

		if len(movedMap) > 0 {
			_, _ = UpdateBoardsMediaPaths(libraryRoot, movedMap)
			_ = RewriteFavoritePaths(libraryRoot, movedMap, nil)
			MoveFileAnnotations(libraryRoot, libraryRoot, movedMap)
		}

		// Never delete the folder while it still holds files that failed to move.
		if failedCount > 0 {
			return 0, movedCount, fmt.Errorf("%d file(s) could not be moved; the folder was kept", failedCount)
		}
		if err := RobustRemoveAll(targetAbs); err != nil {
			return 0, movedCount, fmt.Errorf("files were moved but the folder could not be removed: %w", err)
		}
		return 0, movedCount, nil
	}

	// Default: "delete_all"
	// Collect all media items inside targetAbs to clean up from database
	mBaseRel, _ := filepath.Rel(libraryRoot, mBase)
	dbPrefix := filepath.ToSlash(filepath.Join(mBaseRel, cleanRel)) + "/"

	if database != nil {
		lo, hi := mediaPrefixRange(dbPrefix)
		database.Exec("DELETE FROM media_items WHERE (relative_path >= ? AND relative_path < ?) OR relative_path = ?", lo, hi, filepath.ToSlash(filepath.Join(mBaseRel, cleanRel)))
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
	_ = RemoveFavoritePaths(libraryRoot, nil, []string{cleanRel})

	return deletedCount, 0, nil
}

// BatchMoveMedia moves a list of media relative paths into targetCategory inside refvault_media.
func BatchMoveMedia(libraryRoot string, req models.BatchMoveMediaRequest) (int, []models.BatchMoveMediaItemResult, error) {
	mBase := GetMediaBaseDir(libraryRoot)
	database, _ := db.GetVaultDb(libraryRoot)

	destCategory := strings.TrimSpace(req.TargetCategory)
	destCategoryClean := StripMediaPrefix(destCategory)

	var results []models.BatchMoveMediaItemResult
	movedCount := 0
	visited := make(map[string]bool)
	boardPathReplacements := make(map[string]string)
	var cacheDeletes []string
	var cacheUpserts []mediaCacheRow

	for _, srcRel := range req.MediaRelativePaths {
		if visited[srcRel] {
			continue
		}
		visited[srcRel] = true

		origAbs := filepath.Join(libraryRoot, srcRel)
		if info, err := os.Stat(origAbs); err != nil || info.IsDir() {
			continue
		}

		if !isContainedStrict(mBase, origAbs) {
			continue
		}

		filename := filepath.Base(origAbs)
		targetRelDir := destCategoryClean

		var destDir string
		if targetRelDir == "" || targetRelDir == "." {
			destDir = mBase
		} else {
			destDir = filepath.Join(mBase, targetRelDir)
			if !isContainedStrict(mBase, destDir) {
				continue
			}
		}

		_ = os.MkdirAll(destDir, 0755)

		destOrigPath, err := MoveFileUnique(origAbs, destDir, filename)
		if err != nil {
			// Not moved: leave the file, its sidecar and its cache row alone.
			continue
		}
		if destOrigPath != origAbs {
			_ = RenameSidecar(origAbs, destOrigPath)
		}

		relNewOrig, _ := filepath.Rel(libraryRoot, destOrigPath)
		forwardRelNewOrig := filepath.ToSlash(relNewOrig)
		tagsJSON := movedItemTagsJSON(destOrigPath, forwardRelNewOrig)
		var tags []string
		_ = json.Unmarshal([]byte(tagsJSON), &tags)

		boardPathReplacements[filepath.ToSlash(srcRel)] = forwardRelNewOrig

		if database != nil {
			w, h := lookupMediaDims(database, filepath.ToSlash(srcRel))
			cacheDeletes = append(cacheDeletes, filepath.ToSlash(srcRel))
			if info, err := os.Stat(destOrigPath); err == nil {
				cacheUpserts = append(cacheUpserts, mediaCacheRow{rel: forwardRelNewOrig, mType: inferMediaType(filename), size: info.Size(), tags: tagsJSON, width: w, height: h, mtime: info.ModTime().UnixMilli()})
			}
		}

		results = append(results, models.BatchMoveMediaItemResult{
			OldPath: srcRel,
			NewPath: forwardRelNewOrig,
			Tags:    tags,
		})
		movedCount++
	}

	flushMediaCacheOps(database, cacheDeletes, cacheUpserts)

	if len(boardPathReplacements) > 0 {
		_, _ = UpdateBoardsMediaPaths(libraryRoot, boardPathReplacements)
		_ = RewriteFavoritePaths(libraryRoot, boardPathReplacements, nil)
		MoveFileAnnotations(libraryRoot, libraryRoot, boardPathReplacements)
	}

	return movedCount, results, nil
}

// MoveFileUnique moves src into destDir under filename, or a free variant of
// it when that name is taken, and returns the new path. The destination name
// is claimed exclusively first (ReserveUniquePath), so a concurrent move or
// upload of the same name can never be overwritten. When src already sits at
// destDir/filename it is left in place.
func MoveFileUnique(src, destDir, filename string) (string, error) {
	if same := filepath.Join(destDir, filename); filepath.Clean(same) == filepath.Clean(src) {
		return src, nil
	}
	dst, err := ReserveUniquePath(destDir, filename)
	if err != nil {
		return "", err
	}
	if err := moveFileStrict(src, dst); err != nil {
		_ = os.Remove(dst)
		return "", err
	}
	return dst, nil
}

// moveFileStrict moves src to dst, falling back to copy+delete across volumes.
// It only reports success when the file exists at dst and is gone from src; on
// failure it removes any partial copy so the original stays the only version.
func moveFileStrict(src, dst string) error {
	if err := os.Rename(src, dst); err == nil {
		return nil
	}
	if err := CopyFile(src, dst); err != nil {
		_ = os.Remove(dst)
		return err
	}
	if err := RobustRemove(src); err != nil {
		_ = os.Remove(dst)
		return err
	}
	return nil
}

// MoveMediaToProject moves a list of media relative paths from sourceRootPath project to targetProjectPath project.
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

	targetFolderClean := StripMediaPrefix(req.TargetFolder)

	// The destination folder is client input; it may be the target project's
	// media folder or any subfolder of it, nothing else. Checked before any
	// file is touched so a rejected request moves nothing.
	if targetFolderClean != "" && targetFolderClean != "." {
		destCheck := filepath.Join(tgtMBase, targetFolderClean)
		if filepath.Clean(destCheck) != filepath.Clean(tgtMBase) && !isContainedStrict(tgtMBase, destCheck) {
			return 0, nil, fmt.Errorf("target folder must stay inside the target project's media folder")
		}
	}

	movedCount := 0
	var movedItems []string
	movedPaths := make(map[string]string)
	visited := make(map[string]bool)
	var srcDeletes []string
	var tgtUpserts []mediaCacheRow

	for _, srcRel := range req.MediaRelativePaths {
		if visited[srcRel] {
			continue
		}
		visited[srcRel] = true

		origAbs := filepath.Join(srcRoot, srcRel)
		if info, err := os.Stat(origAbs); err != nil || info.IsDir() {
			continue
		}

		if !isContainedStrict(srcMBase, origAbs) {
			continue
		}

		filename := filepath.Base(origAbs)
		targetRelDir := targetFolderClean

		var destDir string
		if targetRelDir == "" || targetRelDir == "." {
			destDir = tgtMBase
		} else {
			destDir = filepath.Join(tgtMBase, targetRelDir)
		}
		_ = os.MkdirAll(destDir, 0755)

		destOrigPath, err := MoveFileUnique(origAbs, destDir, filename)
		if err != nil {
			// Not moved: keep the sidecar and cache row with the original file.
			continue
		}
		// Sidecars follow their file, across volumes too, and never replace a
		// sidecar already at the destination.
		_ = RenameSidecar(origAbs, destOrigPath)

		var w, h interface{}
		if srcDb != nil {
			w, h = lookupMediaDims(srcDb, filepath.ToSlash(srcRel))
			srcDeletes = append(srcDeletes, filepath.ToSlash(srcRel))
		}

		relNewOrig, _ := filepath.Rel(tgtRoot, destOrigPath)
		forwardRelNewOrig := filepath.ToSlash(relNewOrig)
		tagsJSON := movedItemTagsJSON(destOrigPath, forwardRelNewOrig)
		mType := inferMediaType(filename)

		if tgtDb != nil {
			if info, err := os.Stat(destOrigPath); err == nil {
				tgtUpserts = append(tgtUpserts, mediaCacheRow{rel: forwardRelNewOrig, mType: mType, size: info.Size(), tags: tagsJSON, width: w, height: h, mtime: info.ModTime().UnixMilli()})
			}
		}

		movedItems = append(movedItems, forwardRelNewOrig)
		movedPaths[filepath.ToSlash(srcRel)] = forwardRelNewOrig
		movedCount++

		// Carry the favorite star over to the target project.
		if favs, _, err := GetProjectFavorites(srcRoot); err == nil {
			_, srcRest := splitMediaPrefix(normalizeMediaPath(srcRel))
			for _, f := range favs {
				if _, rest := splitMediaPrefix(f); strings.EqualFold(rest, srcRest) {
					_ = RemoveFavoritePaths(srcRoot, []string{srcRel}, nil)
					on := true
					_, _, _ = ToggleProjectFavorite(tgtRoot, forwardRelNewOrig, &on)
					break
				}
			}
		}
	}

	flushMediaCacheOps(srcDb, srcDeletes, nil)
	flushMediaCacheOps(tgtDb, nil, tgtUpserts)
	MoveFileAnnotations(srcRoot, tgtRoot, movedPaths)

	return movedCount, movedItems, nil
}

// BatchDeleteMedia deletes a list of media relative paths from refvault_media.
func BatchDeleteMedia(libraryRoot string, req models.BatchDeleteMediaRequest) (int, error) {
	mBase := GetMediaBaseDir(libraryRoot)
	database, _ := db.GetVaultDb(libraryRoot)

	deletedCount := 0
	var deletedPaths []string
	visited := make(map[string]bool)

	for _, rel := range req.MediaRelativePaths {
		if visited[rel] {
			continue
		}
		visited[rel] = true

		origAbs := filepath.Join(libraryRoot, rel)
		if _, err := os.Stat(origAbs); err != nil {
			continue
		}

		if !isContainedStrict(mBase, origAbs) {
			continue
		}

		if err := RobustRemove(origAbs); err != nil {
			// Still on disk (e.g. locked): keep its sidecar and cache row.
			continue
		}
		_ = RemoveSidecar(origAbs)

		deletedPaths = append(deletedPaths, rel)
		deletedCount++
	}

	cacheDeletes := make([]string, 0, len(deletedPaths))
	for _, rel := range deletedPaths {
		cacheDeletes = append(cacheDeletes, filepath.ToSlash(rel))
	}
	flushMediaCacheOps(database, cacheDeletes, nil)

	_ = RemoveFavoritePaths(libraryRoot, deletedPaths, nil)
	return deletedCount, nil
}

// CleanOrphans scans refvault_media, prunes empty subfolders, and removes dangling sidecars.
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
			baseMediaPath := MediaPathForSidecar(path)
			if _, err := os.Stat(baseMediaPath); os.IsNotExist(err) {
				if os.Remove(path) == nil {
					removedSidecars++
				}
			}
		}
		return nil
	})

	// 2. Prune empty subfolders from bottom up (up to 10 passes for deep nesting)
	topLevelDirs := map[string]bool{
		filepath.Clean(mBase): true,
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

// RobustRemoveAll recursively removes a directory or file on Windows, clearing read-only attributes
// and retrying if a file is temporarily locked by media players or background indexers.
func RobustRemoveAll(targetPath string) error {
	if _, err := os.Stat(targetPath); os.IsNotExist(err) {
		return nil
	}

	// First pass: Clear read-only flags so Windows NTFS allows deletion.
	// Only regular files, and only on Windows: on POSIX, permissions do not
	// block unlinking, and chmod 0666 on a directory removes its execute bit,
	// which makes the tree untraversable and the delete fail half-way. Symlinks
	// are skipped so a link's target outside the tree is never modified.
	if runtime.GOOS == "windows" {
		_ = filepath.WalkDir(targetPath, func(path string, d os.DirEntry, err error) error {
			if err == nil && d.Type().IsRegular() {
				_ = os.Chmod(path, 0666)
			}
			return nil
		})
	}

	var lastErr error
	for attempt := 0; attempt < 6; attempt++ {
		lastErr = os.RemoveAll(targetPath)
		if lastErr == nil {
			return nil
		}
		if _, statErr := os.Stat(targetPath); os.IsNotExist(statErr) {
			return nil
		}
		time.Sleep(time.Duration(attempt*50+50) * time.Millisecond)
	}

	return lastErr
}

// RobustRemove removes a single file on Windows, clearing read-only attributes and retrying if temporarily locked.
func RobustRemove(targetPath string) error {
	info, err := os.Lstat(targetPath)
	if os.IsNotExist(err) {
		return nil
	}
	// Clear the read-only flag of regular files only (Windows): see RobustRemoveAll.
	if runtime.GOOS == "windows" && err == nil && info.Mode().IsRegular() {
		_ = os.Chmod(targetPath, 0666)
	}

	var lastErr error
	for attempt := 0; attempt < 6; attempt++ {
		lastErr = os.Remove(targetPath)
		if lastErr == nil || os.IsNotExist(lastErr) {
			return nil
		}
		time.Sleep(time.Duration(attempt*50+50) * time.Millisecond)
	}
	return lastErr
}
