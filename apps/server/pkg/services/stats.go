package services

import (
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
)

// GetLibraryStats calculates library totals and breakdown by querying SQLite cache if populated, or scanning the filesystem.
func GetLibraryStats(rootPath string) (*models.GetLibraryStatsResponse, error) {
	cleanRoot := filepath.Clean(rootPath)

	if stats, err := getLibraryStatsFromDb(cleanRoot); err == nil && stats != nil {
		return stats, nil
	}

	return getLibraryStatsFromDisk(cleanRoot)
}

func getLibraryStatsFromDb(cleanRoot string) (*models.GetLibraryStatsResponse, error) {
	database, err := db.GetVaultDb(cleanRoot)
	if err != nil {
		return nil, err
	}

	categoryMap := make(map[string]*models.StorageCategoryBreakdown)
	extMap := make(map[string]*models.ExtensionBreakdown)
	tagSet := make(map[string]bool)

	getCategory := func(name string) *models.StorageCategoryBreakdown {
		if cat, exists := categoryMap[name]; exists {
			return cat
		}
		cat := &models.StorageCategoryBreakdown{Category: name, Count: 0, SizeBytes: 0}
		categoryMap[name] = cat
		return cat
	}

	getExtension := func(ext string) *models.ExtensionBreakdown {
		if ext == "" {
			ext = "none"
		}
		if e, exists := extMap[ext]; exists {
			return e
		}
		e := &models.ExtensionBreakdown{Extension: ext, Count: 0, SizeBytes: 0}
		extMap[ext] = e
		return e
	}

	var totalSizeBytes int64
	var totalFileCount int
	var totalMediaCount int
	var totalClipCount int
	var totalVideoCount int

	// 1. Query media_items from SQLite
	mRows, err := database.Query("SELECT relative_path, type, size_bytes, tags_json FROM media_items")
	if err != nil {
		return nil, err
	}
	defer mRows.Close()

	hasMedia := false
	for mRows.Next() {
		hasMedia = true
		var relPath, itemType, tagsJSON string
		var sizeBytes int64
		if err := mRows.Scan(&relPath, &itemType, &sizeBytes, &tagsJSON); err != nil {
			continue
		}

		totalSizeBytes += sizeBytes
		totalFileCount++
		totalMediaCount++

		ext := strings.ToLower(filepath.Ext(relPath))
		extItem := getExtension(ext)
		extItem.Count++
		extItem.SizeBytes += sizeBytes

		var catName string
		switch itemType {
		case "gif":
			catName = "GIFs"
		case "video":
			catName = "Standalone Videos"
		default:
			catName = "Images"
		}
		catItem := getCategory(catName)
		catItem.Count++
		catItem.SizeBytes += sizeBytes

		// Parse tags from tags_json
		if tagsJSON != "" && tagsJSON != "[]" {
			var tags []string
			if err := json.Unmarshal([]byte(tagsJSON), &tags); err == nil {
				for _, t := range tags {
					if t != "" {
						tagSet[t] = true
					}
				}
			}
		}

		// Extract tags from folder path structure
		extractedTags := ExtractTagsFromPath(filepath.ToSlash(relPath))
		for _, tag := range extractedTags {
			tagSet[tag] = true
		}
	}

	// 2. Query videos from SQLite
	type videoFolderStat struct {
		relPath   string
		title     string
		sizeBytes int64
		clipCount int
	}
	videoFolderMap := make(map[string]*videoFolderStat)

	vRows, err := database.Query("SELECT relative_path, main_video_path, metadata_json, has_main_video FROM videos")
	if err == nil {
		defer vRows.Close()
		for vRows.Next() {
			var relPath string
			// main_video_path and metadata_json are nullable (a video folder
			// without metadata.json); scanning NULL into a string would fail
			// and silently drop the video from the totals.
			var mainVidPathN, metaJSONN sql.NullString
			var hasMainVid int
			if err := vRows.Scan(&relPath, &mainVidPathN, &metaJSONN, &hasMainVid); err != nil {
				continue
			}
			mainVidPath, metaJSON := mainVidPathN.String, metaJSONN.String
			totalVideoCount++

			vTitle := filepath.Base(relPath)
			if metaJSON != "" && metaJSON != "{}" {
				var meta map[string]interface{}
				if err := json.Unmarshal([]byte(metaJSON), &meta); err == nil {
					if t, ok := meta["title"].(string); ok && strings.TrimSpace(t) != "" {
						vTitle = t
					}
					if tagsRaw, ok := meta["tags"].([]interface{}); ok {
						for _, tr := range tagsRaw {
							if tStr, ok := tr.(string); ok && tStr != "" {
								tagSet[tStr] = true
							}
						}
					}
				}
			}

			// Stat main video if present to get accurate size
			var vSize int64
			if hasMainVid == 1 && mainVidPath != "" {
				fullMain := filepath.Join(cleanRoot, mainVidPath)
				if info, sErr := os.Stat(fullMain); sErr == nil {
					vSize += info.Size()
					totalSizeBytes += info.Size()
					totalFileCount++

					ext := strings.ToLower(filepath.Ext(fullMain))
					extItem := getExtension(ext)
					extItem.Count++
					extItem.SizeBytes += info.Size()

					catItem := getCategory("Main Videos")
					catItem.Count++
					catItem.SizeBytes += info.Size()
				}
			}

			videoFolderMap[relPath] = &videoFolderStat{
				relPath:   relPath,
				title:     vTitle,
				sizeBytes: vSize,
				clipCount: 0,
			}
		}
	}

	// 3. Query clips from SQLite
	cRows, err := database.Query("SELECT media_path, video_relative_path FROM clips")
	if err == nil {
		defer cRows.Close()
		for cRows.Next() {
			var mediaPath, vRelPath string
			if err := cRows.Scan(&mediaPath, &vRelPath); err != nil {
				continue
			}
			totalClipCount++

			if vStat, ok := videoFolderMap[vRelPath]; ok {
				vStat.clipCount++
			}

			fullClip := filepath.Join(cleanRoot, mediaPath)
			if info, sErr := os.Stat(fullClip); sErr == nil {
				totalSizeBytes += info.Size()
				totalFileCount++

				if vStat, ok := videoFolderMap[vRelPath]; ok {
					vStat.sizeBytes += info.Size()
				}

				ext := strings.ToLower(filepath.Ext(fullClip))
				extItem := getExtension(ext)
				extItem.Count++
				extItem.SizeBytes += info.Size()

				catItem := getCategory("Video Clips")
				catItem.Count++
				catItem.SizeBytes += info.Size()
			}
		}
	}

	if !hasMedia && totalVideoCount == 0 {
		return nil, nil // empty database, use disk scan fallback
	}

	// 4. Include .vault directory metadata and cache files
	vaultDir := filepath.Join(cleanRoot, ".vault")
	if entries, err := os.ReadDir(vaultDir); err == nil {
		for _, entry := range entries {
			if !entry.IsDir() {
				if info, sErr := entry.Info(); sErr == nil {
					totalSizeBytes += info.Size()
					totalFileCount++

					ext := strings.ToLower(filepath.Ext(entry.Name()))
					extItem := getExtension(ext)
					extItem.Count++
					extItem.SizeBytes += info.Size()

					catItem := getCategory("Metadata & Database")
					catItem.Count++
					catItem.SizeBytes += info.Size()
				}
			}
		}
	}

	// Format category breakdown list sorted by sizeBytes desc
	categories := make([]models.StorageCategoryBreakdown, 0, len(categoryMap))
	for _, c := range categoryMap {
		categories = append(categories, *c)
	}
	sort.Slice(categories, func(i, j int) bool {
		return categories[i].SizeBytes > categories[j].SizeBytes
	})

	// Format extension breakdown list sorted by sizeBytes desc
	extensions := make([]models.ExtensionBreakdown, 0, len(extMap))
	for _, e := range extMap {
		extensions = append(extensions, *e)
	}
	sort.Slice(extensions, func(i, j int) bool {
		return extensions[i].SizeBytes > extensions[j].SizeBytes
	})

	// Top largest videos (up to 10)
	largestList := make([]models.VideoStorageInfo, 0, len(videoFolderMap))
	for _, vStat := range videoFolderMap {
		largestList = append(largestList, models.VideoStorageInfo{
			RelativePath: vStat.relPath,
			Title:        vStat.title,
			SizeBytes:    vStat.sizeBytes,
			ClipCount:    vStat.clipCount,
		})
	}
	sort.Slice(largestList, func(i, j int) bool {
		return largestList[i].SizeBytes > largestList[j].SizeBytes
	})
	if len(largestList) > 10 {
		largestList = largestList[:10]
	}

	return &models.GetLibraryStatsResponse{
		RootPath:        filepath.ToSlash(cleanRoot),
		TotalSizeBytes:  totalSizeBytes,
		TotalFileCount:  totalFileCount,
		TotalVideoCount: totalVideoCount,
		TotalClipCount:  totalClipCount,
		TotalMediaCount: totalMediaCount,
		TotalTagCount:   len(tagSet),
		Categories:      categories,
		Extensions:      extensions,
		LargestVideos:   largestList,
	}, nil
}

func getLibraryStatsFromDisk(cleanRoot string) (*models.GetLibraryStatsResponse, error) {
	var totalSizeBytes int64
	var totalFileCount int

	categoryMap := make(map[string]*models.StorageCategoryBreakdown)
	extMap := make(map[string]*models.ExtensionBreakdown)
	tagSet := make(map[string]bool)

	// Helper to ensure category exists
	getCategory := func(name string) *models.StorageCategoryBreakdown {
		if cat, exists := categoryMap[name]; exists {
			return cat
		}
		cat := &models.StorageCategoryBreakdown{Category: name, Count: 0, SizeBytes: 0}
		categoryMap[name] = cat
		return cat
	}

	// Helper to ensure extension exists
	getExtension := func(ext string) *models.ExtensionBreakdown {
		if ext == "" {
			ext = "none"
		}
		if e, exists := extMap[ext]; exists {
			return e
		}
		e := &models.ExtensionBreakdown{Extension: ext, Count: 0, SizeBytes: 0}
		extMap[ext] = e
		return e
	}

	// Track video folders for video breakdown
	type videoFolderStat struct {
		relPath   string
		title     string
		sizeBytes int64
		clipCount int
	}
	videoFolderMap := make(map[string]*videoFolderStat)

	// Pre-scan video directories using findVideoDirs
	discoveredVideos, err := findVideoDirs(cleanRoot, cleanRoot)
	totalVideoCount := 0
	totalClipCount := 0

	if err == nil {
		totalVideoCount = len(discoveredVideos)
		for _, dv := range discoveredVideos {
			vStat := &videoFolderStat{
				relPath: dv.videoRelPath,
				title:   filepath.Base(dv.dirPath),
			}

			// Read metadata.json if present for title & tags
			metaPath := filepath.Join(dv.dirPath, "metadata.json")
			if metaData, err := os.ReadFile(metaPath); err == nil {
				var meta map[string]interface{}
				if err := json.Unmarshal(metaData, &meta); err == nil {
					if t, ok := meta["title"].(string); ok && strings.TrimSpace(t) != "" {
						vStat.title = t
					}
					if tagsRaw, ok := meta["tags"].([]interface{}); ok {
						for _, tr := range tagsRaw {
							if tStr, ok := tr.(string); ok && tStr != "" {
								tagSet[tStr] = true
							}
						}
					}
				}
			}

			// Count clips inside clips/
			clipsDir := filepath.Join(dv.dirPath, "clips")
			if clipEntries, err := os.ReadDir(clipsDir); err == nil {
				for _, cEntry := range clipEntries {
					if !cEntry.IsDir() {
						cName := strings.ToLower(cEntry.Name())
						if strings.HasSuffix(cName, ".mp4") || strings.HasSuffix(cName, ".webm") || strings.HasSuffix(cName, ".mov") {
							vStat.clipCount++
							totalClipCount++
						}
					}
				}
			}

			videoFolderMap[dv.dirPath] = vStat
		}
	}

	// Media count (standalone images/gifs/videos in refvault_media or media roots)
	totalMediaCount := 0

	err = filepath.Walk(cleanRoot, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return nil // Skip unreadable paths
		}

		if info.IsDir() {
			name := info.Name()
			if name == ".git" || name == "node_modules" {
				return filepath.SkipDir
			}
			return nil
		}

		// File level processing
		fileSize := info.Size()
		totalSizeBytes += fileSize
		totalFileCount++

		relPath, _ := filepath.Rel(cleanRoot, path)
		forwardRel := filepath.ToSlash(relPath)
		fileNameLower := strings.ToLower(info.Name())
		ext := strings.ToLower(filepath.Ext(fileNameLower))

		// Extension breakdown
		extItem := getExtension(ext)
		extItem.Count++
		extItem.SizeBytes += fileSize

		// Track folder size for video folders
		for vDirPath, vStat := range videoFolderMap {
			if strings.HasPrefix(path, vDirPath) {
				vStat.sizeBytes += fileSize
				break
			}
		}

		// Categorize
		isClip := strings.Contains(forwardRel, "/clips/") || strings.HasPrefix(forwardRel, "clips/")
		isMediaFolder := strings.Contains(forwardRel, "refvault_media/") || strings.Contains(forwardRel, "refVault_Media/") || strings.HasPrefix(forwardRel, "media/")

		var catName string
		switch {
		case isClip:
			catName = "Video Clips"
		case fileNameLower == "main.mp4":
			catName = "Main Videos"
		case fileNameLower == "thumbnail.jpg" || fileNameLower == "thumbnail.png" || fileNameLower == "poster.jpg":
			catName = "Thumbnails"
		case ext == ".gif":
			catName = "GIFs"
			if isMediaFolder {
				totalMediaCount++
			}
		case ext == ".jpg" || ext == ".jpeg" || ext == ".png" || ext == ".webp" || ext == ".avif":
			catName = "Images"
			if isMediaFolder {
				totalMediaCount++
			}
		case ext == ".mp4" || ext == ".webm" || ext == ".mov" || ext == ".mkv":
			if isMediaFolder {
				catName = "Standalone Videos"
				totalMediaCount++
			} else {
				catName = "Main Videos"
			}
		case fileNameLower == "metadata.json" || fileNameLower == "clips.json" || fileNameLower == "config.json" || strings.HasPrefix(forwardRel, ".vault/"):
			catName = "Metadata & Database"
		default:
			catName = "Other"
		}

		catItem := getCategory(catName)
		catItem.Count++
		catItem.SizeBytes += fileSize

		// Extract tags from folder path structure
		extractedTags := ExtractTagsFromPath(forwardRel)
		for _, tag := range extractedTags {
			tagSet[tag] = true
		}

		return nil
	})

	if err != nil {
		return nil, err
	}

	// Format category breakdown list sorted by sizeBytes desc
	categories := make([]models.StorageCategoryBreakdown, 0, len(categoryMap))
	for _, c := range categoryMap {
		categories = append(categories, *c)
	}
	sort.Slice(categories, func(i, j int) bool {
		return categories[i].SizeBytes > categories[j].SizeBytes
	})

	// Format extension breakdown list sorted by sizeBytes desc
	extensions := make([]models.ExtensionBreakdown, 0, len(extMap))
	for _, e := range extMap {
		extensions = append(extensions, *e)
	}
	sort.Slice(extensions, func(i, j int) bool {
		return extensions[i].SizeBytes > extensions[j].SizeBytes
	})

	// Top largest videos (up to 10)
	largestList := make([]models.VideoStorageInfo, 0, len(videoFolderMap))
	for _, vStat := range videoFolderMap {
		largestList = append(largestList, models.VideoStorageInfo{
			RelativePath: vStat.relPath,
			Title:        vStat.title,
			SizeBytes:    vStat.sizeBytes,
			ClipCount:    vStat.clipCount,
		})
	}
	sort.Slice(largestList, func(i, j int) bool {
		return largestList[i].SizeBytes > largestList[j].SizeBytes
	})
	if len(largestList) > 10 {
		largestList = largestList[:10]
	}

	return &models.GetLibraryStatsResponse{
		RootPath:        filepath.ToSlash(cleanRoot),
		TotalSizeBytes:  totalSizeBytes,
		TotalFileCount:  totalFileCount,
		TotalVideoCount: totalVideoCount,
		TotalClipCount:  totalClipCount,
		TotalMediaCount: totalMediaCount,
		TotalTagCount:   len(tagSet),
		Categories:      categories,
		Extensions:      extensions,
		LargestVideos:   largestList,
	}, nil
}
