package services

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"reference-vault/server/pkg/models"
)

func GetLibraryStats(rootPath string) (*models.GetLibraryStatsResponse, error) {
	cleanRoot := filepath.Clean(rootPath)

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
