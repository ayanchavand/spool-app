package services

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"reference-vault/server/pkg/models"
)

var (
	annotationsMu sync.RWMutex
)

// normalizeAnnotationMediaPath normalizes a media path for consistent cross-platform hashing and storage.
func normalizeAnnotationMediaPath(p string) string {
	cleaned := strings.ReplaceAll(strings.TrimSpace(p), "\\", "/")
	cleaned = filepath.ToSlash(cleaned)
	cleaned = strings.TrimPrefix(cleaned, "./")
	return strings.Trim(cleaned, "/")
}

// GetAnnotationHash generates a safe deterministic hash filename for a media path.
func GetAnnotationHash(mediaPath string) string {
	norm := normalizeAnnotationMediaPath(mediaPath)
	h := sha256.Sum256([]byte(norm))
	hashStr := hex.EncodeToString(h[:])
	baseName := SanitizeDirectoryName(filepath.Base(norm))
	if baseName == "" {
		baseName = "media"
	}
	if len(baseName) > 24 {
		baseName = baseName[:24]
	}
	return baseName + "_" + hashStr[:16] + ".json"
}

// GetAnnotationsDir returns the directory where video frame annotations are saved (<rootPath>/.vault/annotations).
func GetAnnotationsDir(rootPath string) (string, error) {
	dir := filepath.Join(rootPath, ".vault", "annotations")
	if err := os.MkdirAll(dir, 0755); err != nil {
		return "", err
	}
	return dir, nil
}

// GetAnnotationFilePath returns the full absolute path to the annotation JSON file for a given media file.
func GetAnnotationFilePath(rootPath string, mediaPath string) (string, error) {
	dir, err := GetAnnotationsDir(rootPath)
	if err != nil {
		return "", err
	}
	fileName := GetAnnotationHash(mediaPath)
	return filepath.Join(dir, fileName), nil
}

// GetVideoAnnotations reads the frame annotations for the specified media file.
// If no annotations exist yet, an empty initialized object is returned with no error.
func GetVideoAnnotations(rootPath string, mediaPath string) (*models.VideoAnnotationsData, error) {
	normPath := normalizeAnnotationMediaPath(mediaPath)
	if normPath == "" {
		return nil, errors.New("mediaPath must not be empty")
	}

	annotationsMu.RLock()
	defer annotationsMu.RUnlock()

	filePath, err := GetAnnotationFilePath(rootPath, normPath)
	if err != nil {
		return nil, err
	}

	data, err := os.ReadFile(filePath)
	if err != nil {
		if os.IsNotExist(err) {
			return &models.VideoAnnotationsData{
				MediaPath: normPath,
				UpdatedAt: "",
				Frames:    make(map[string]models.VideoFrameAnnotation),
			}, nil
		}
		return nil, err
	}

	var parsed models.VideoAnnotationsData
	if err := json.Unmarshal(data, &parsed); err != nil {
		return nil, err
	}

	if parsed.Frames == nil {
		parsed.Frames = make(map[string]models.VideoFrameAnnotation)
	}
	if parsed.MediaPath == "" {
		parsed.MediaPath = normPath
	}

	return &parsed, nil
}

// SaveVideoAnnotations writes the frame annotations to <rootPath>/.vault/annotations/<hash>.json atomically.
func SaveVideoAnnotations(rootPath string, mediaPath string, data *models.VideoAnnotationsData) error {
	normPath := normalizeAnnotationMediaPath(mediaPath)
	if normPath == "" {
		return errors.New("mediaPath must not be empty")
	}
	if data == nil {
		return errors.New("annotation data must not be nil")
	}

	annotationsMu.Lock()
	defer annotationsMu.Unlock()

	filePath, err := GetAnnotationFilePath(rootPath, normPath)
	if err != nil {
		return err
	}

	data.MediaPath = normPath
	data.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	if data.Frames == nil {
		data.Frames = make(map[string]models.VideoFrameAnnotation)
	}

	encoded, err := json.MarshalIndent(data, "", "  ")
	if err != nil {
		return err
	}

	tmpPath := filePath + ".tmp"
	if err := os.WriteFile(tmpPath, encoded, 0644); err != nil {
		return err
	}

	return os.Rename(tmpPath, filePath)
}

// annotationPathKey is how annotation paths are compared: the way the
// filesystem compares names.
func annotationPathKey(p string) string {
	p = normalizeAnnotationMediaPath(p)
	if runtime.GOOS == "windows" || runtime.GOOS == "darwin" {
		return strings.ToLower(p)
	}
	return p
}

// retireAnnotationFile sets an annotation file aside under a .bak name, so its
// path is free without its contents being lost.
func retireAnnotationFile(filePath string) error {
	if _, err := os.Lstat(filePath); os.IsNotExist(err) {
		return nil
	}
	return os.Rename(filePath, filePath+".bak-"+strconv.FormatInt(time.Now().UnixNano(), 10))
}

// RetireAnnotations sets a deleted file's annotations aside, so another file that
// later takes the same path doesn't pick them up.
func RetireAnnotations(rootPath, mediaPath string) error {
	annotationsMu.Lock()
	defer annotationsMu.Unlock()
	return retireAnnotationFile(filepath.Join(rootPath, ".vault", "annotations", GetAnnotationHash(mediaPath)))
}

// MoveAnnotations keeps annotations with their media when it moves. Annotation
// files are named after the media path, so each one is rewritten under its new
// name. files maps old to new file paths and folders old to new folder paths; all
// are relative to their project and include the media folder. srcRoot and dstRoot
// differ when media moves to another project.
func MoveAnnotations(srcRoot, dstRoot string, files, folders map[string]string) error {
	if len(files) == 0 && len(folders) == 0 {
		return nil
	}
	fileMoves := make(map[string]string, len(files))
	for oldP, newP := range files {
		fileMoves[annotationPathKey(oldP)] = normalizeAnnotationMediaPath(newP)
	}
	folderMoves := make(map[string]string, len(folders))
	for oldP, newP := range folders {
		folderMoves[annotationPathKey(oldP)+"/"] = normalizeAnnotationMediaPath(newP) + "/"
	}
	newPathFor := func(mediaPath string) string {
		key := annotationPathKey(mediaPath)
		if newP, ok := fileMoves[key]; ok {
			return newP
		}
		for oldPrefix, newPrefix := range folderMoves {
			if strings.HasPrefix(key, oldPrefix) {
				// Count segments, not bytes: lowercasing can change a name's length.
				parts := strings.Split(normalizeAnnotationMediaPath(mediaPath), "/")
				return newPrefix + strings.Join(parts[strings.Count(oldPrefix, "/"):], "/")
			}
		}
		return ""
	}

	annotationsMu.Lock()
	defer annotationsMu.Unlock()

	srcDir := filepath.Join(srcRoot, ".vault", "annotations")
	entries, err := os.ReadDir(srcDir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil // nothing in this project was ever annotated
		}
		return err
	}

	type move struct {
		dst  string
		data []byte
	}
	pending := make(map[string]move) // by current file path
	var errs []error
	for _, entry := range entries {
		if entry.IsDir() || filepath.Ext(entry.Name()) != ".json" {
			continue
		}
		src := filepath.Join(srcDir, entry.Name())
		raw, err := os.ReadFile(src)
		if err != nil {
			errs = append(errs, err)
			continue
		}
		// Kept as raw fields so nothing this version doesn't know about is dropped.
		var doc map[string]json.RawMessage
		var mediaPath string
		if json.Unmarshal(raw, &doc) != nil || json.Unmarshal(doc["mediaPath"], &mediaPath) != nil {
			continue
		}
		newPath := newPathFor(mediaPath)
		if newPath == "" {
			continue
		}
		dst, err := GetAnnotationFilePath(dstRoot, newPath)
		if err != nil {
			errs = append(errs, err)
			continue
		}
		if dst == src {
			continue
		}
		doc["mediaPath"], _ = json.Marshal(newPath)
		data, err := json.MarshalIndent(doc, "", "  ")
		if err != nil {
			errs = append(errs, err)
			continue
		}
		pending[src] = move{dst, data}
	}

	// Renumbered clips move onto each other's names (3 to 2, 4 to 3), so a file only
	// moves once its destination has moved out of the way.
	for len(pending) > 0 {
		progressed := false
		for src, m := range pending {
			if _, waiting := pending[m.dst]; waiting {
				continue
			}
			if err := retireAnnotationFile(m.dst); err != nil {
				return errors.Join(append(errs, err)...)
			}
			if err := WriteFileAtomic(m.dst, m.data, 0644); err != nil {
				return errors.Join(append(errs, err)...)
			}
			if err := os.Remove(src); err != nil {
				errs = append(errs, err)
			}
			delete(pending, src)
			progressed = true
		}
		if !progressed {
			errs = append(errs, errors.New("annotation moves form a cycle"))
			break
		}
	}
	return errors.Join(errs...)
}
