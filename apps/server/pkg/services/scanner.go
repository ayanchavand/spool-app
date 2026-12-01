package services

import (
	"bufio"
	"database/sql"
	"encoding/json"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"math/rand"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
)

var uniquePathSuffixRe = regexp.MustCompile(`^(.*)_(\d+)$`)

func toForwardSlash(p string) string {
	return filepath.ToSlash(p)
}

func CopyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer out.Close()

	bufWriter := bufio.NewWriterSize(out, 4*1024*1024)
	if _, err = io.Copy(bufWriter, in); err != nil {
		return err
	}
	return bufWriter.Flush()
}

func GetUniqueDestPath(destDir, filename, srcPath string) string {
	destPath := filepath.Join(destDir, filename)
	if srcPath != "" && destPath == srcPath {
		return destPath
	}
	if _, err := os.Stat(destPath); os.IsNotExist(err) {
		return destPath
	}

	ext := filepath.Ext(filename)
	base := strings.TrimSuffix(filename, ext)

	prefix := base
	startNum := 1

	matches := uniquePathSuffixRe.FindStringSubmatch(base)
	if len(matches) == 3 {
		prefix = matches[1]
		if num, err := strconv.Atoi(matches[2]); err == nil {
			startNum = num + 1
		}
	}

	for i := startNum; ; i++ {
		candidateName := fmt.Sprintf("%s_%d%s", prefix, i, ext)
		candidatePath := filepath.Join(destDir, candidateName)
		if srcPath != "" && candidatePath == srcPath {
			return candidatePath
		}
		if _, err := os.Stat(candidatePath); os.IsNotExist(err) {
			return candidatePath
		}
	}
}

// The media cache (media_items) and the vault cache (videos + clips) are synced
// by different scans, so each gets its own in-flight flag and freshness stamp.
// Sharing one per library meant a video sync marked the media cache "fresh"
// (and vice versa) and silently dropped the other kind's sync request.
const (
	syncKindMedia = "media"
	syncKindVault = "vault"
)

func syncKey(kind, libraryRoot string) string {
	return kind + "|" + libraryRoot
}

var lastSyncTimes sync.Map // map[syncKey]time.Time

var (
	syncLocksMu sync.Mutex
	activeSyncs = make(map[string]bool) // keyed by syncKey
)

// probeVideoFn is ProbeVideo, replaceable in tests.
var probeVideoFn = ProbeVideo

// IsSyncing returns true if a background sync of either kind is currently running for the given library.
func IsSyncing(libraryRoot string) bool {
	syncLocksMu.Lock()
	defer syncLocksMu.Unlock()
	return activeSyncs[syncKey(syncKindMedia, libraryRoot)] || activeSyncs[syncKey(syncKindVault, libraryRoot)]
}

func triggerBackgroundSync(kind, libraryRoot string, run func(string) error) {
	key := syncKey(kind, libraryRoot)
	syncLocksMu.Lock()
	if activeSyncs[key] {
		syncLocksMu.Unlock()
		return
	}
	activeSyncs[key] = true
	syncLocksMu.Unlock()

	go func() {
		defer func() {
			syncLocksMu.Lock()
			delete(activeSyncs, key)
			syncLocksMu.Unlock()
		}()
		_ = run(libraryRoot)
	}()
}

// TriggerBackgroundMediaSync dispatches SyncMediaCache in a non-blocking background goroutine if a media sync is not already running.
func TriggerBackgroundMediaSync(libraryRoot string) {
	triggerBackgroundSync(syncKindMedia, libraryRoot, SyncMediaCache)
}

// TriggerBackgroundVaultSync dispatches SyncVaultCache in a non-blocking background goroutine if a vault sync is not already running.
func TriggerBackgroundVaultSync(libraryRoot string) {
	triggerBackgroundSync(syncKindVault, libraryRoot, SyncVaultCache)
}

func isCacheFresh(kind, libraryRoot string, maxAge time.Duration) bool {
	if t, ok := lastSyncTimes.Load(syncKey(kind, libraryRoot)); ok {
		return time.Since(t.(time.Time)) < maxAge
	}
	return false
}

// IsMediaCacheFresh reports whether media_items was synced within maxAge.
func IsMediaCacheFresh(libraryRoot string, maxAge time.Duration) bool {
	return isCacheFresh(syncKindMedia, libraryRoot, maxAge)
}

// IsVaultCacheFresh reports whether videos/clips were synced within maxAge.
func IsVaultCacheFresh(libraryRoot string, maxAge time.Duration) bool {
	return isCacheFresh(syncKindVault, libraryRoot, maxAge)
}

func SyncVaultCacheIfStale(libraryRoot string) error {
	if IsVaultCacheFresh(libraryRoot, 30*time.Second) {
		return nil
	}
	return SyncVaultCache(libraryRoot)
}

func SyncMediaCacheIfStale(libraryRoot string) error {
	if IsMediaCacheFresh(libraryRoot, 30*time.Second) {
		return nil
	}
	return SyncMediaCache(libraryRoot)
}

func inferMediaType(filename string) string {
	ext := strings.ToLower(filepath.Ext(filename))
	if ext == ".gif" {
		return "gif"
	}
	if ext == ".mp4" || ext == ".webm" || ext == ".mov" || ext == ".mkv" || ext == ".avi" || ext == ".m4v" || ext == ".flv" {
		return "video"
	}
	if ext == ".jpg" || ext == ".jpeg" || ext == ".png" || ext == ".webp" || ext == ".avif" || ext == ".bmp" || ext == ".svg" || ext == ".tif" || ext == ".tiff" || ext == ".tga" || ext == ".exr" || ext == ".hdr" {
		return "image"
	}
	return ""
}

func ExtractTagsFromPath(relativePath string) []string {
	parts := strings.Split(toForwardSlash(relativePath), "/")
	if len(parts) <= 1 {
		return []string{}
	}

	dirParts := parts[:len(parts)-1]
	strippedRoot := false

	// 1. Strip project media root container (refvault_media / refVault_Media / refvault_videos / media)
	if len(dirParts) > 0 {
		firstLower := strings.ToLower(dirParts[0])
		if firstLower == "refvault_media" || firstLower == "refvault_videos" || firstLower == "media" {
			dirParts = dirParts[1:]
			strippedRoot = true
		}
	}

	// 2. Fallback: if no recognized root container was stripped, strip top-level root directory if more than 1 segment
	if !strippedRoot && len(dirParts) > 1 {
		dirParts = dirParts[1:]
	}

	var tags []string
	var current string

	for _, segment := range dirParts {
		if segment == "" {
			continue
		}
		if current == "" {
			current = segment
		} else {
			current = current + "/" + segment
		}
		tags = append(tags, current)
	}

	return tags
}

type discoveredVideo struct {
	dirPath      string
	videoRelPath string
	mtimeMs      int64
	entries      []os.DirEntry
}

func findVideoDirs(rootPath, currentPath string) ([]discoveredVideo, error) {
	entries, err := os.ReadDir(currentPath)
	if err != nil {
		return nil, err
	}

	var results []discoveredVideo
	hasMainMP4 := false
	hasClipsDir := false
	var maxMtime int64

	for _, entry := range entries {
		name := strings.ToLower(entry.Name())
		if !entry.IsDir() && name == "main.mp4" {
			hasMainMP4 = true
			if info, err := entry.Info(); err == nil {
				if info.ModTime().UnixMilli() > maxMtime {
					maxMtime = info.ModTime().UnixMilli()
				}
			}
		} else if entry.IsDir() && name == "clips" {
			hasClipsDir = true
		} else if !entry.IsDir() && (name == "metadata.json" || name == "clips.json") {
			if info, err := entry.Info(); err == nil {
				if info.ModTime().UnixMilli() > maxMtime {
					maxMtime = info.ModTime().UnixMilli()
				}
			}
		}
	}

	if hasMainMP4 || hasClipsDir {
		relPath, _ := filepath.Rel(rootPath, currentPath)
		results = append(results, discoveredVideo{
			dirPath:      currentPath,
			videoRelPath: toForwardSlash(relPath),
			mtimeMs:      maxMtime,
			entries:      entries,
		})
	}

	for _, entry := range entries {
		name := entry.Name()
		if entry.IsDir() && name != ".vault" && name != "node_modules" && name != "clips" && name != "refvault_media" && name != "refVault_Media" {
			subResults, err := findVideoDirs(rootPath, filepath.Join(currentPath, entry.Name()))
			if err == nil {
				results = append(results, subResults...)
			}
		}
	}

	return results, nil
}

// SyncVaultCache scans disk video directories and updates SQLite cache in a single atomic transaction.
func SyncVaultCache(libraryRoot string) error {
	database, err := db.GetVaultDb(libraryRoot)
	if err != nil {
		return err
	}

	videoRootDir := filepath.Join(libraryRoot, "refvault_videos")
	if _, err := os.Stat(videoRootDir); os.IsNotExist(err) {
		altVideoRootDir := filepath.Join(libraryRoot, "refVault_Videos")
		if info, err := os.Stat(altVideoRootDir); err == nil && info.IsDir() {
			videoRootDir = altVideoRootDir
		} else {
			videoRootDir = libraryRoot
		}
	}

	discovered, err := findVideoDirs(libraryRoot, videoRootDir)
	if err != nil {
		return fmt.Errorf("failed scanning video directories: %w", err)
	}

	// Phase 1: snapshot what the cache already knows, without a transaction.
	type existingVideoRow struct {
		mtimeMs   int64
		width     *int
		height    *int
		framerate *string
	}
	existing := make(map[string]existingVideoRow)
	if rows, qErr := database.Query("SELECT relative_path, mtime_ms, width, height, framerate FROM videos"); qErr == nil {
		for rows.Next() {
			var rel string
			var row existingVideoRow
			var mtime sql.NullInt64
			if err := rows.Scan(&rel, &mtime, &row.width, &row.height, &row.framerate); err == nil {
				row.mtimeMs = mtime.Int64
				existing[rel] = row
			}
		}
		rows.Close()
	}

	// Phase 2: read JSON files, list clips and run ffprobe with no database
	// lock held. ffprobe can take seconds per file; doing this inside the
	// write transaction used to block every other writer for the whole scan.
	type pendingVideo struct {
		relPath           string
		mainVideoPath     string
		thumbnailPath     *string
		metadataPath      *string
		metadataJSON      *string
		clipsMetadataPath *string
		clipsMetadataJSON *string
		probe             ProbeResult
		hasMainMP4        int
		mtimeMs           int64
		clips             []pendingClip
	}
	var toUpsert []pendingVideo
	foundRelPaths := make(map[string]bool)

	for _, v := range discovered {
		foundRelPaths[v.videoRelPath] = true

		prev, known := existing[v.videoRelPath]

		if !known || prev.mtimeMs < v.mtimeMs {
			mainVideoPath := toForwardSlash(filepath.Join(v.videoRelPath, "main.mp4"))

			var thumbnailPath *string
			var metadataPath *string
			var metadataJSON *string
			var clipsMetadataPath *string
			var clipsMetadataJSON *string
			hasMainMP4 := 0

			for _, entry := range v.entries {
				name := entry.Name()
				if !entry.IsDir() {
					if strings.ToLower(name) == "main.mp4" {
						hasMainMP4 = 1
					}
					if name == "thumbnail.jpg" {
						str := toForwardSlash(filepath.Join(v.videoRelPath, "thumbnail.jpg"))
						thumbnailPath = &str
					} else if name == "metadata.json" {
						str := toForwardSlash(filepath.Join(v.videoRelPath, "metadata.json"))
						metadataPath = &str
						if data, err := os.ReadFile(filepath.Join(v.dirPath, "metadata.json")); err == nil {
							s := string(data)
							metadataJSON = &s
						}
					} else if name == "clips.json" {
						str := toForwardSlash(filepath.Join(v.videoRelPath, "clips.json"))
						clipsMetadataPath = &str
						if data, err := os.ReadFile(filepath.Join(v.dirPath, "clips.json")); err == nil {
							s := string(data)
							clipsMetadataJSON = &s
						}
					}
				}
			}

			var probe ProbeResult
			if hasMainMP4 == 1 {
				if known && prev.width != nil && prev.height != nil {
					probe.Width = prev.width
					probe.Height = prev.height
					probe.Framerate = prev.framerate
				} else {
					probe, _ = probeVideoFn(filepath.Join(v.dirPath, "main.mp4"))
				}
			}

			toUpsert = append(toUpsert, pendingVideo{
				relPath:           v.videoRelPath,
				mainVideoPath:     mainVideoPath,
				thumbnailPath:     thumbnailPath,
				metadataPath:      metadataPath,
				metadataJSON:      metadataJSON,
				clipsMetadataPath: clipsMetadataPath,
				clipsMetadataJSON: clipsMetadataJSON,
				probe:             probe,
				hasMainMP4:        hasMainMP4,
				mtimeMs:           v.mtimeMs,
				// Only scan clips inside video directory when video has changed
				clips: collectClipsForVideo(libraryRoot, v.dirPath),
			})
		}
	}

	// Phase 3: one short write transaction with everything already in memory.
	tx, err := database.Begin()
	if err != nil {
		return fmt.Errorf("failed to begin sqlite transaction: %w", err)
	}
	defer tx.Rollback()

	now := time.Now().UnixMilli()
	for _, p := range toUpsert {
		// The WHERE guard keeps a row that a concurrent single-video sync
		// refreshed (with a newer mtime) while this scan was still probing.
		_, err = tx.Exec(`
			INSERT INTO videos (
				relative_path, main_video_path, thumbnail_path, metadata_path, metadata_json,
				clips_metadata_path, clips_metadata_json, width, height, framerate, has_main_video, mtime_ms, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(relative_path) DO UPDATE SET
				main_video_path = excluded.main_video_path,
				thumbnail_path = excluded.thumbnail_path,
				metadata_path = excluded.metadata_path,
				metadata_json = excluded.metadata_json,
				clips_metadata_path = excluded.clips_metadata_path,
				clips_metadata_json = excluded.clips_metadata_json,
				width = excluded.width,
				height = excluded.height,
				framerate = excluded.framerate,
				has_main_video = excluded.has_main_video,
				mtime_ms = excluded.mtime_ms,
				updated_at = excluded.updated_at
			WHERE videos.mtime_ms IS NULL OR excluded.mtime_ms >= videos.mtime_ms
		`, p.relPath, p.mainVideoPath, p.thumbnailPath, p.metadataPath, p.metadataJSON,
			p.clipsMetadataPath, p.clipsMetadataJSON, p.probe.Width, p.probe.Height, p.probe.Framerate, p.hasMainMP4, p.mtimeMs, now)

		if err != nil {
			fmt.Printf("Error inserting video into sqlite: %v\n", err)
		}

		writeClipsForVideo(tx, p.relPath, p.clips)
	}

	// Clean up stale or non-video/non-gif clips in DB
	tx.Exec(`
		DELETE FROM clips
		WHERE LOWER(media_path) NOT LIKE '%.mp4'
		  AND LOWER(media_path) NOT LIKE '%.webm'
		  AND LOWER(media_path) NOT LIKE '%.mov'
		  AND LOWER(media_path) NOT LIKE '%.gif'
	`)

	// Clean up stale video records in DB. Only rows that were already present
	// in the phase-1 snapshot are candidates: a video created by another
	// request while this scan was running was never looked for on disk.
	for rel := range existing {
		if !foundRelPaths[rel] {
			tx.Exec("DELETE FROM videos WHERE relative_path = ?", rel)
			tx.Exec("DELETE FROM clips WHERE video_relative_path = ?", rel)
		}
	}

	err = tx.Commit()
	if err == nil {
		lastSyncTimes.Store(syncKey(syncKindVault, libraryRoot), time.Now())
	}
	return err
}

// SyncSingleVideoCache updates SQLite cache for a single specific video directory without scanning the entire library.
func SyncSingleVideoCache(libraryRoot, videoRelPath string) error {
	database, err := db.GetVaultDb(libraryRoot)
	if err != nil {
		return err
	}

	normVideoRelPath := toForwardSlash(videoRelPath)
	videoDirPath := filepath.Join(libraryRoot, filepath.FromSlash(videoRelPath))
	entries, err := os.ReadDir(videoDirPath)
	if err != nil {
		return err
	}

	var maxMtime int64
	hasMainMP4 := 0
	var thumbnailPath, metadataPath, metadataJSON, clipsMetadataPath, clipsMetadataJSON *string

	for _, entry := range entries {
		name := strings.ToLower(entry.Name())
		if !entry.IsDir() && name == "main.mp4" {
			hasMainMP4 = 1
			if info, err := entry.Info(); err == nil && info.ModTime().UnixMilli() > maxMtime {
				maxMtime = info.ModTime().UnixMilli()
			}
		} else if !entry.IsDir() && name == "thumbnail.jpg" {
			str := toForwardSlash(filepath.Join(normVideoRelPath, "thumbnail.jpg"))
			thumbnailPath = &str
		} else if !entry.IsDir() && name == "metadata.json" {
			str := toForwardSlash(filepath.Join(normVideoRelPath, "metadata.json"))
			metadataPath = &str
			if data, err := os.ReadFile(filepath.Join(videoDirPath, "metadata.json")); err == nil {
				s := string(data)
				metadataJSON = &s
			}
			if info, err := entry.Info(); err == nil && info.ModTime().UnixMilli() > maxMtime {
				maxMtime = info.ModTime().UnixMilli()
			}
		} else if !entry.IsDir() && name == "clips.json" {
			str := toForwardSlash(filepath.Join(normVideoRelPath, "clips.json"))
			clipsMetadataPath = &str
			if data, err := os.ReadFile(filepath.Join(videoDirPath, "clips.json")); err == nil {
				s := string(data)
				clipsMetadataJSON = &s
			}
			if info, err := entry.Info(); err == nil && info.ModTime().UnixMilli() > maxMtime {
				maxMtime = info.ModTime().UnixMilli()
			}
		}
	}

	mainVideoPath := toForwardSlash(filepath.Join(normVideoRelPath, "main.mp4"))
	tx, err := database.Begin()
	if err != nil {
		return fmt.Errorf("failed to begin sqlite transaction: %w", err)
	}
	defer tx.Rollback()

	var existingW, existingH *int
	var existingFps *string
	_ = tx.QueryRow("SELECT width, height, framerate FROM videos WHERE relative_path = ?", normVideoRelPath).Scan(&existingW, &existingH, &existingFps)

	var probe ProbeResult
	if existingW != nil && existingH != nil {
		probe.Width = existingW
		probe.Height = existingH
		probe.Framerate = existingFps
	} else if hasMainMP4 == 1 {
		probe, _ = ProbeVideo(filepath.Join(videoDirPath, "main.mp4"))
	}

	now := time.Now().UnixMilli()
	_, err = tx.Exec(`
		INSERT INTO videos (
			relative_path, main_video_path, thumbnail_path, metadata_path, metadata_json,
			clips_metadata_path, clips_metadata_json, width, height, framerate, has_main_video, mtime_ms, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(relative_path) DO UPDATE SET
			main_video_path = excluded.main_video_path,
			thumbnail_path = excluded.thumbnail_path,
			metadata_path = excluded.metadata_path,
			metadata_json = excluded.metadata_json,
			clips_metadata_path = excluded.clips_metadata_path,
			clips_metadata_json = excluded.clips_metadata_json,
			width = excluded.width,
			height = excluded.height,
			framerate = excluded.framerate,
			has_main_video = excluded.has_main_video,
			mtime_ms = excluded.mtime_ms,
			updated_at = excluded.updated_at
	`, normVideoRelPath, mainVideoPath, thumbnailPath, metadataPath, metadataJSON,
		clipsMetadataPath, clipsMetadataJSON, probe.Width, probe.Height, probe.Framerate, hasMainMP4, maxMtime, now)

	if err != nil {
		return fmt.Errorf("failed inserting video record: %w", err)
	}

	scanClipsForVideo(tx, libraryRoot, videoDirPath, normVideoRelPath)
	return tx.Commit()
}

// pendingClip is one clips row, gathered from disk before any transaction opens.
type pendingClip struct {
	mediaPath string
	metaJSON  *string
	mtimeMs   int64
}

func scanClipsForVideo(tx *sql.Tx, libraryRoot, videoDirPath, videoRelPath string) {
	writeClipsForVideo(tx, videoRelPath, collectClipsForVideo(libraryRoot, videoDirPath))
}

// writeClipsForVideo replaces the cached clip rows of one video.
func writeClipsForVideo(tx *sql.Tx, videoRelPath string, clips []pendingClip) {
	tx.Exec("DELETE FROM clips WHERE video_relative_path = ?", videoRelPath)
	for _, c := range clips {
		tx.Exec(`
			INSERT INTO clips (media_path, video_relative_path, metadata_json, mtime_ms)
			VALUES (?, ?, ?, ?)
			ON CONFLICT(media_path) DO UPDATE SET
				video_relative_path = excluded.video_relative_path,
				metadata_json = excluded.metadata_json,
				mtime_ms = excluded.mtime_ms
		`, c.mediaPath, videoRelPath, c.metaJSON, c.mtimeMs)
	}
}

// collectClipsForVideo reads a video's clips directory and clips.json. Pure
// filesystem work: safe to call without a database lock.
func collectClipsForVideo(libraryRoot, videoDirPath string) []pendingClip {
	var clips []pendingClip
	clipsDir := filepath.Join(videoDirPath, "clips")
	entries, err := os.ReadDir(clipsDir)
	if err != nil {
		return clips
	}

	clipsMetadataPath := filepath.Join(videoDirPath, "clips.json")
	var clipsMetadata map[string]interface{}
	if data, err := os.ReadFile(clipsMetadataPath); err == nil {
		_ = json.Unmarshal(data, &clipsMetadata)
	}

	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		mType := inferMediaType(name)
		if mType == "video" || mType == "gif" {
			fullPath := filepath.Join(clipsDir, name)
			info, err := entry.Info()
			if err != nil {
				continue
			}
			mtime := info.ModTime().UnixMilli()

			relMedia, _ := filepath.Rel(libraryRoot, fullPath)
			mediaPathStr := toForwardSlash(relMedia)

			clipKey := strings.TrimSuffix(name, filepath.Ext(name))
			var metaJSON *string
			if clipsMetadata != nil {
				if metaObj, ok := clipsMetadata[clipKey]; ok {
					if bytes, err := json.Marshal(metaObj); err == nil {
						s := string(bytes)
						metaJSON = &s
					}
				}
			}

			clips = append(clips, pendingClip{mediaPath: mediaPathStr, metaJSON: metaJSON, mtimeMs: mtime})
		}
	}
	return clips
}

// ResequenceSceneClips handles deleting scene_XX.mp4, resequencing remaining scene clips, updating clips.json & split_plan.json, and re-syncing cache.
func ResequenceSceneClips(libraryRoot, videoDirPath, videoRelPath, clipPath string) error {
	clipFileName := filepath.Base(clipPath)
	re := regexp.MustCompile(`(?i)^scene_(\d+)\.mp4$`)
	match := re.FindStringSubmatch(clipFileName)

	// Remove target clip file with retry for Windows file locks
	_ = RobustRemove(clipPath)

	clipsMetadataPath := filepath.Join(videoDirPath, "clips.json")
	var clipsMetadata map[string]interface{}
	_ = ReadJSONFile(clipsMetadataPath, &clipsMetadata)
	if clipsMetadata == nil {
		clipsMetadata = make(map[string]interface{})
	}

	clipKey := strings.TrimSuffix(clipFileName, filepath.Ext(clipFileName))

	if match == nil {
		// Non-scene clip: just delete key from clips.json if present
		delete(clipsMetadata, clipKey)
		_ = WriteJSONFile(clipsMetadataPath, clipsMetadata)
		return syncVideoAfterClipChange(libraryRoot, videoRelPath)
	}

	// Resequence scene clips
	var deletedIndex int
	fmt.Sscanf(match[1], "%d", &deletedIndex)
	clipsDir := filepath.Dir(clipPath)

	entries, _ := os.ReadDir(clipsDir)
	var remainingIndices []int
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		if m := re.FindStringSubmatch(entry.Name()); m != nil {
			var idx int
			fmt.Sscanf(m[1], "%d", &idx)
			if idx > deletedIndex {
				remainingIndices = append(remainingIndices, idx)
			}
		}
	}

	sort.Ints(remainingIndices)

	for _, idx := range remainingIndices {
		oldName := fmt.Sprintf("scene_%02d.mp4", idx)
		newName := fmt.Sprintf("scene_%02d.mp4", idx-1)
		_ = os.Rename(filepath.Join(clipsDir, oldName), filepath.Join(clipsDir, newName))
	}

	// Update clips.json keys
	updatedMetadata := make(map[string]interface{})
	keyRe := regexp.MustCompile(`(?i)^scene_(\d+)$`)
	for k, v := range clipsMetadata {
		if m := keyRe.FindStringSubmatch(k); m != nil {
			var idx int
			fmt.Sscanf(m[1], "%d", &idx)
			if idx == deletedIndex {
				continue
			} else if idx > deletedIndex {
				newKey := fmt.Sprintf("scene_%02d", idx-1)
				updatedMetadata[newKey] = v
			} else {
				updatedMetadata[k] = v
			}
		} else {
			updatedMetadata[k] = v
		}
	}
	_ = WriteJSONFile(clipsMetadataPath, updatedMetadata)

	// Sync split_plan.json if exists
	splitPlanPath := filepath.Join(videoDirPath, "split_plan.json")
	var splitPlan map[string]interface{}
	if err := ReadJSONFile(splitPlanPath, &splitPlan); err == nil && splitPlan != nil {
		if segsRaw, ok := splitPlan["segments"].([]interface{}); ok && len(segsRaw) > 0 {
			segmentIndex := deletedIndex - 1
			if segmentIndex >= 0 && segmentIndex < len(segsRaw) {
				splitPlan["segments"] = append(segsRaw[:segmentIndex], segsRaw[segmentIndex+1:]...)
				_ = WriteJSONFile(splitPlanPath, splitPlan)
			}
		}
	}

	return syncVideoAfterClipChange(libraryRoot, videoRelPath)
}

// syncVideoAfterClipChange refreshes just the affected video's cache rows,
// falling back to a full scan if the targeted sync cannot run.
func syncVideoAfterClipChange(libraryRoot, videoRelPath string) error {
	rel := strings.Trim(toForwardSlash(filepath.Clean(filepath.FromSlash(videoRelPath))), "/")
	if rel != "" && rel != "." {
		if err := SyncSingleVideoCache(libraryRoot, rel); err == nil {
			return nil
		}
	}
	return SyncVaultCache(libraryRoot)
}

// GetCachedVideos fetches all scanned videos and clips from SQLite cache in 2 bulk queries (0 N+1 overhead).
func GetCachedVideos(libraryRoot string) ([]models.ScannedVideo, error) {
	database, err := db.GetVaultDb(libraryRoot)
	if err != nil {
		return nil, err
	}

	// 1. Fetch all clips in 1 bulk query
	clipRows, err := database.Query(`
		SELECT media_path, video_relative_path, metadata_json 
		FROM clips 
		WHERE (
			LOWER(media_path) LIKE '%.mp4' OR 
			LOWER(media_path) LIKE '%.webm' OR 
			LOWER(media_path) LIKE '%.mov' OR 
			LOWER(media_path) LIKE '%.gif'
		)
		ORDER BY media_path ASC
	`)
	if err != nil {
		return nil, err
	}
	defer clipRows.Close()

	clipsMap := make(map[string][]models.ScannedClip)
	for clipRows.Next() {
		var c models.ScannedClip
		var videoRelPath string
		var cMetaJ sql.NullString

		if err := clipRows.Scan(&c.MediaPath, &videoRelPath, &cMetaJ); err == nil {
			mType := inferMediaType(c.MediaPath)
			if mType != "video" && mType != "gif" {
				continue
			}
			if cMetaJ.Valid {
				var cm map[string]interface{}
				if err := json.Unmarshal([]byte(cMetaJ.String), &cm); err == nil {
					c.Metadata = cm
				}
			}
			clipsMap[videoRelPath] = append(clipsMap[videoRelPath], c)
		}
	}

	// 2. Fetch all videos in 1 bulk query
	rows, err := database.Query(`
		SELECT relative_path, main_video_path, thumbnail_path, metadata_path, metadata_json, clips_metadata_path, COALESCE(has_main_video, 1)
		FROM videos
		ORDER BY relative_path ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	result := make([]models.ScannedVideo, 0)

	for rows.Next() {
		var v models.ScannedVideo
		var thumb, metaP, metaJ, clipsP sql.NullString
		var hasMainVid int

		if err := rows.Scan(&v.RelativePath, &v.MainVideoPath, &thumb, &metaP, &metaJ, &clipsP, &hasMainVid); err != nil {
			continue
		}

		if thumb.Valid {
			v.ThumbnailPath = thumb.String
		}
		if metaP.Valid {
			v.MetadataPath = metaP.String
		}
		if metaJ.Valid {
			var m map[string]interface{}
			if err := json.Unmarshal([]byte(metaJ.String), &m); err == nil {
				v.Metadata = m
			}
		}
		if clipsP.Valid {
			v.ClipsMetadataPath = clipsP.String
		}

		clips, exists := clipsMap[v.RelativePath]
		if exists {
			v.Clips = clips
		} else {
			v.Clips = []models.ScannedClip{}
		}

		v.HasMainVideo = hasMainVid == 1

		result = append(result, v)
	}

	return result, nil
}

func probeImageDimensions(fullPath string) (int, int) {
	file, err := os.Open(fullPath)
	if err != nil {
		return 0, 0
	}
	defer file.Close()

	reader := bufio.NewReaderSize(file, 4096)
	cfg, _, err := image.DecodeConfig(reader)
	if err != nil || cfg.Width <= 0 || cfg.Height <= 0 {
		return 0, 0
	}
	return cfg.Width, cfg.Height
}

// SyncMediaCache scans all media items in library and populates media_items SQLite table.
// Filesystem traversal, sidecar I/O, and image dimension probing are executed outside
// the database transaction to prevent locking the database during lengthy disk scans.
func SyncMediaCache(libraryRoot string) error {
	database, err := db.GetVaultDb(libraryRoot)
	if err != nil {
		return err
	}

	mediaRootDir := filepath.Join(libraryRoot, "refvault_media")
	if _, err := os.Stat(mediaRootDir); os.IsNotExist(err) {
		altMediaRootDir := filepath.Join(libraryRoot, "refVault_Media")
		if info, err := os.Stat(altMediaRootDir); err == nil && info.IsDir() {
			mediaRootDir = altMediaRootDir
		} else {
			mediaRootDir = libraryRoot
		}
	}

	// Phase 1: Query existing modification times non-transactionally (shared read lock)
	existingMtimes := make(map[string]int64)
	if rows, err := database.Query("SELECT relative_path, mtime_ms FROM media_items"); err == nil {
		for rows.Next() {
			var rel string
			var mtime int64
			if err := rows.Scan(&rel, &mtime); err == nil {
				existingMtimes[rel] = mtime
			}
		}
		rows.Close()
	}

	foundPaths := make(map[string]bool)

	type pendingMediaItem struct {
		forwardRel string
		mType      string
		size       int64
		tagsJSON   string
		width      int
		height     int
		mtime      int64
	}

	var toUpsert []pendingMediaItem

	// Phase 2: Walk filesystem and probe media without holding any DB locks
	err = filepath.WalkDir(mediaRootDir, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}

		if d.IsDir() {
			name := d.Name()
			if name == ".vault" || name == "node_modules" || name == ".git" || name == "refvault_videos" || name == "refVault_Videos" {
				return filepath.SkipDir
			}
			return nil
		}

		if IsSidecarFile(d.Name()) {
			return nil
		}

		mType := inferMediaType(d.Name())
		if mType == "" {
			return nil
		}

		relPath, _ := filepath.Rel(libraryRoot, path)
		forwardRel := toForwardSlash(relPath)
		foundPaths[forwardRel] = true

		info, err := d.Info()
		if err != nil {
			return nil
		}

		mtime := info.ModTime().UnixMilli()
		if existingMtime, ok := existingMtimes[forwardRel]; ok && existingMtime == mtime {
			return nil
		}

		var tags []string
		sidecarMeta, err := ReadSidecar(path)
		if err == nil && sidecarMeta != nil {
			tags = sidecarMeta.Tags
		} else {
			tags = ExtractTagsFromPath(forwardRel)
			// Only create a sidecar when none exists. A sidecar that exists but
			// failed to read/parse must not be overwritten with folder-derived tags.
			if os.IsNotExist(err) {
				_ = WriteSidecar(path, &SidecarMetadata{
					Tags: tags,
				})
			}
		}
		tagsBytes, _ := json.Marshal(tags)

		var width, height int
		if mType == "image" || mType == "gif" {
			width, height = probeImageDimensions(path)
		}

		toUpsert = append(toUpsert, pendingMediaItem{
			forwardRel: forwardRel,
			mType:      mType,
			size:       info.Size(),
			tagsJSON:   string(tagsBytes),
			width:      width,
			height:     height,
			mtime:      info.ModTime().UnixMilli(),
		})

		return nil
	})

	if err != nil {
		return err
	}

	// Phase 3: Short atomic database transaction committing all prepared items
	tx, err := database.Begin()
	if err != nil {
		return fmt.Errorf("failed to begin sqlite transaction: %w", err)
	}
	defer tx.Rollback()

	if len(toUpsert) > 0 {
		stmt, err := tx.Prepare(`
			INSERT INTO media_items (relative_path, type, size_bytes, tags_json, width, height, mtime_ms)
			VALUES (?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(relative_path) DO UPDATE SET
				type = excluded.type,
				size_bytes = excluded.size_bytes,
				tags_json = excluded.tags_json,
				width = excluded.width,
				height = excluded.height,
				mtime_ms = excluded.mtime_ms
		`)
		if err != nil {
			return fmt.Errorf("failed to prepare media insert: %w", err)
		}
		defer stmt.Close()

		for _, item := range toUpsert {
			if _, err := stmt.Exec(item.forwardRel, item.mType, item.size, item.tagsJSON, item.width, item.height, item.mtime); err != nil {
				return fmt.Errorf("failed to insert media item %s: %w", item.forwardRel, err)
			}
		}
	}

	// Purge deleted items
	rows, err := tx.Query("SELECT relative_path FROM media_items")
	if err == nil {
		var stale []string
		for rows.Next() {
			var rel string
			if err := rows.Scan(&rel); err == nil {
				if !foundPaths[rel] {
					stale = append(stale, rel)
				}
			}
		}
		rows.Close()
		for _, rel := range stale {
			if _, err := tx.Exec("DELETE FROM media_items WHERE relative_path = ?", rel); err != nil {
				return fmt.Errorf("failed to delete stale media item %s: %w", rel, err)
			}
		}
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("failed to commit media sync transaction: %w", err)
	}

	lastSyncTimes.Store(syncKey(syncKindMedia, libraryRoot), time.Now())
	return nil
}

// GetCachedMediaItems returns scanned media items shuffled for Tinder-style browser.
func GetCachedMediaItems(libraryRoot string) ([]models.ScannedMediaItem, error) {
	database, err := db.GetVaultDb(libraryRoot)
	if err != nil {
		return nil, err
	}

	rows, err := database.Query("SELECT relative_path, type, size_bytes, tags_json, width, height FROM media_items")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]models.ScannedMediaItem, 0)

	for rows.Next() {
		var item models.ScannedMediaItem
		var tagsJ string
		var wNull, hNull sql.NullInt64

		if err := rows.Scan(&item.RelativePath, &item.Type, &item.SizeBytes, &tagsJ, &wNull, &hNull); err == nil {
			var tags []string
			_ = json.Unmarshal([]byte(tagsJ), &tags)
			item.Tags = tags
			if item.Tags == nil {
				item.Tags = []string{}
			}
			if wNull.Valid && hNull.Valid && wNull.Int64 > 0 && hNull.Int64 > 0 {
				w := int(wNull.Int64)
				h := int(hNull.Int64)
				item.Width = w
				item.Height = h
				item.AspectRatio = float64(w) / float64(h)
			}
			items = append(items, item)
		}
	}

	// Shuffle
	rand.Shuffle(len(items), func(i, j int) {
		items[i], items[j] = items[j], items[i]
	})

	return items, nil
}

// GetSingleCachedVideo fetches a single scanned video and its clips from SQLite cache
func GetSingleCachedVideo(libraryRoot, videoRelPath string) (*models.ScannedVideo, error) {
	database, err := db.GetVaultDb(libraryRoot)
	if err != nil {
		return nil, err
	}

	var v models.ScannedVideo
	var thumb, metaP, metaJ, clipsP sql.NullString
	var hasMainVid int

	err = database.QueryRow(`
		SELECT relative_path, main_video_path, thumbnail_path, metadata_path, metadata_json, clips_metadata_path, COALESCE(has_main_video, 1)
		FROM videos 
		WHERE relative_path = ?
	`, videoRelPath).Scan(&v.RelativePath, &v.MainVideoPath, &thumb, &metaP, &metaJ, &clipsP, &hasMainVid)
	
	if err != nil {
		if err == sql.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}

	if thumb.Valid {
		v.ThumbnailPath = thumb.String
	}
	if metaP.Valid {
		v.MetadataPath = metaP.String
	}
	if metaJ.Valid {
		var m map[string]interface{}
		if err := json.Unmarshal([]byte(metaJ.String), &m); err == nil {
			v.Metadata = m
		}
	}
	if clipsP.Valid {
		v.ClipsMetadataPath = clipsP.String
	}

	clipRows, err := database.Query(`
		SELECT media_path, metadata_json 
		FROM clips 
		WHERE video_relative_path = ? 
		AND (LOWER(media_path) LIKE '%.mp4' OR LOWER(media_path) LIKE '%.webm' OR LOWER(media_path) LIKE '%.mov' OR LOWER(media_path) LIKE '%.gif') 
		ORDER BY media_path ASC
	`, videoRelPath)
	if err != nil {
		return nil, err
	}
	defer clipRows.Close()

	var clips []models.ScannedClip
	for clipRows.Next() {
		var c models.ScannedClip
		var cMetaJ sql.NullString

		if err := clipRows.Scan(&c.MediaPath, &cMetaJ); err == nil {
			if cMetaJ.Valid {
				var cm map[string]interface{}
				if err := json.Unmarshal([]byte(cMetaJ.String), &cm); err == nil {
					c.Metadata = cm
				}
			}
			clips = append(clips, c)
		}
	}

	if clips == nil {
		clips = []models.ScannedClip{}
	}
	v.Clips = clips
	v.HasMainVideo = hasMainVid == 1

	return &v, nil
}
