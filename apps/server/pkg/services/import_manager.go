package services

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"reference-vault/server/pkg/models"
)

type ImportJob struct {
	mu        sync.RWMutex
	ID        string
	Cancel    context.CancelFunc
	Progress  models.PinterestImportProgress
	Listeners map[chan models.PinterestImportProgress]struct{}
}

type ImportManager struct {
	mu   sync.RWMutex
	jobs map[string]*ImportJob
}

var globalImportManager = &ImportManager{
	jobs: make(map[string]*ImportJob),
}

func GetImportManager() *ImportManager {
	return globalImportManager
}

// StartPinterestImport creates a job and executes the download pipeline asynchronously in the background.
func (m *ImportManager) StartPinterestImport(rootPath string, req models.PinterestImportRequest) (string, error) {
	jobID := fmt.Sprintf("import_%d_%s", time.Now().Unix(), RandomShortUUID())

	ctx, cancel := context.WithCancel(context.Background())

	job := &ImportJob{
		ID:     jobID,
		Cancel: cancel,
		Progress: models.PinterestImportProgress{
			JobID:           jobID,
			Status:          "pending",
			BoardName:       "Pinterest Import",
			TargetFolder:    "pinterest",
			TotalPins:       0,
			DownloadedCount: 0,
			FailedCount:     0,
			DownloadedItems: make([]models.PinterestDownloadedItem, 0),
		},
		Listeners: make(map[chan models.PinterestImportProgress]struct{}),
	}

	m.mu.Lock()
	m.jobs[jobID] = job
	m.mu.Unlock()

	go m.runImportPipeline(ctx, job, rootPath, req)

	return jobID, nil
}

func (m *ImportManager) GetJob(jobID string) (*ImportJob, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	job, exists := m.jobs[jobID]
	return job, exists
}

func (m *ImportManager) CancelJob(jobID string) bool {
	m.mu.RLock()
	job, exists := m.jobs[jobID]
	m.mu.RUnlock()

	if !exists {
		return false
	}

	job.mu.Lock()
	if job.Cancel != nil {
		job.Cancel()
	}
	job.Progress.Status = "cancelled"
	job.mu.Unlock()

	job.broadcast()
	return true
}

func (job *ImportJob) GetProgress() models.PinterestImportProgress {
	job.mu.RLock()
	defer job.mu.RUnlock()
	return job.Progress
}

func (job *ImportJob) update(fn func(p *models.PinterestImportProgress)) {
	job.mu.Lock()
	fn(&job.Progress)
	job.mu.Unlock()
	job.broadcast()
}

func (job *ImportJob) broadcast() {
	// Sends are non-blocking, so holding the read lock is cheap; it also keeps
	// Unsubscribe from closing a channel between snapshotting and sending.
	job.mu.RLock()
	defer job.mu.RUnlock()
	snapshot := job.Progress
	for ch := range job.Listeners {
		select {
		case ch <- snapshot:
		default:
		}
	}
}

func (job *ImportJob) Subscribe() chan models.PinterestImportProgress {
	ch := make(chan models.PinterestImportProgress, 10)
	job.mu.Lock()
	// Send the initial snapshot before the channel is visible to broadcast,
	// so the buffer is guaranteed empty and this cannot block.
	ch <- job.Progress
	job.Listeners[ch] = struct{}{}
	job.mu.Unlock()
	return ch
}

func (job *ImportJob) Unsubscribe(ch chan models.PinterestImportProgress) {
	job.mu.Lock()
	delete(job.Listeners, ch)
	job.mu.Unlock()
	close(ch)
}

func (m *ImportManager) runImportPipeline(ctx context.Context, job *ImportJob, rootPath string, req models.PinterestImportRequest) {
	defer func() {
		if r := recover(); r != nil {
			errStr := fmt.Sprintf("internal panic during import: %v", r)
			job.update(func(p *models.PinterestImportProgress) {
				p.Status = "failed"
				p.Error = &errStr
			})
		}
	}()

	job.update(func(p *models.PinterestImportProgress) {
		p.Status = "fetching_pins"
	})

	target, err := ResolvePinterestURL(req.URL)
	if err != nil {
		errStr := err.Error()
		job.update(func(p *models.PinterestImportProgress) {
			p.Status = "failed"
			p.Error = &errStr
		})
		return
	}

	maxPins := 0
	if req.MaxPins != nil && *req.MaxPins > 0 {
		maxPins = *req.MaxPins
	}

	pins, preview, err := FetchAllPinterestPins(ctx, target, maxPins)
	if ctx.Err() != nil {
		// Cancelled while fetching: CancelJob already reported "cancelled";
		// don't overwrite it with the fetch error the cancellation caused.
		return
	}
	if err != nil {
		errStr := fmt.Sprintf("Failed to fetch pins from Pinterest: %v", err)
		job.update(func(p *models.PinterestImportProgress) {
			p.Status = "failed"
			p.Error = &errStr
		})
		return
	}

	if len(pins) == 0 {
		errStr := "No pins found in the specified Pinterest board. Please verify the URL."
		job.update(func(p *models.PinterestImportProgress) {
			p.Status = "failed"
			p.Error = &errStr
		})
		return
	}

	boardName := preview.BoardName
	if boardName == "" {
		boardName = "Pinterest Board"
	}

	// Prepare destination folder inside refvault_media. A user-chosen target
	// (possibly nested, possibly an existing folder like "Concept Art") is
	// kept as given; only the auto-derived default is slugified.
	mBase := GetMediaBaseDir(rootPath)
	var destDir string
	if req.TargetFolder != nil && strings.TrimSpace(*req.TargetFolder) != "" {
		resolved, rErr := ResolveMediaTargetDir(mBase, *req.TargetFolder)
		if rErr != nil {
			errStr := rErr.Error()
			job.update(func(p *models.PinterestImportProgress) {
				p.Status = "failed"
				p.Error = &errStr
			})
			return
		}
		destDir = resolved
	} else {
		folderName := SanitizeDirectoryName(boardName)
		if folderName == "" {
			folderName = "pinterest-" + RandomShortUUID()
		}
		destDir = filepath.Join(mBase, folderName)
	}
	folderName := ""
	if rel, relErr := filepath.Rel(mBase, destDir); relErr == nil && rel != "." {
		folderName = filepath.ToSlash(rel)
	}

	if err := os.MkdirAll(destDir, 0755); err != nil {
		errStr := fmt.Sprintf("Failed to create destination folder: %v", err)
		job.update(func(p *models.PinterestImportProgress) {
			p.Status = "failed"
			p.Error = &errStr
		})
		return
	}

	job.update(func(p *models.PinterestImportProgress) {
		p.Status = "downloading"
		p.BoardName = boardName
		p.TargetFolder = folderName
		p.TotalPins = len(pins)
	})

	httpClient := &http.Client{
		Timeout: 30 * time.Second,
	}

	preferOriginal := true
	if req.PreferOriginalQuality != nil {
		preferOriginal = *req.PreferOriginalQuality
	}

	// Base tags
	baseTags := []string{"pinterest"}
	cleanBoardTag := strings.ToLower(strings.ReplaceAll(boardName, " ", "-"))
	if cleanBoardTag != "" && cleanBoardTag != "pinterest" {
		baseTags = append(baseTags, cleanBoardTag)
	}
	for _, t := range req.Tags {
		ct := strings.TrimSpace(t)
		if ct != "" && !containsString(baseTags, ct) {
			baseTags = append(baseTags, ct)
		}
	}

	// Concurrent worker queue
	type pinTask struct {
		Index int
		Pin   models.PinterestPinItem
	}

	tasksChan := make(chan pinTask, len(pins))
	for i, pin := range pins {
		tasksChan <- pinTask{Index: i, Pin: pin}
	}
	close(tasksChan)

	const numWorkers = 4
	var wg sync.WaitGroup
	var downloadMu sync.Mutex

	downloadedItems := make([]models.PinterestDownloadedItem, 0, len(pins))

	for w := 0; w < numWorkers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for task := range tasksChan {
				select {
				case <-ctx.Done():
					return
				default:
				}

				pin := task.Pin
				ext := guessExtensionFromURL(pin.ImageURL)
				baseTitle := pin.Title
				if baseTitle == "" {
					baseTitle = fmt.Sprintf("pin_%03d", task.Index+1)
				}
				fileName := fmt.Sprintf("%03d_%s%s", task.Index+1, sanitizeMediaFilename(baseTitle), ext)
				destPath := filepath.Join(destDir, fileName)

				// Unique name if duplicate exists
				if _, err := os.Stat(destPath); err == nil {
					fileName = fmt.Sprintf("%03d_%s_%s%s", task.Index+1, sanitizeMediaFilename(baseTitle), RandomShortUUID(), ext)
					destPath = filepath.Join(destDir, fileName)
				}

				dlErr := DownloadPinterestMediaItem(ctx, httpClient, pin.ImageURL, destPath, preferOriginal)

				downloadMu.Lock()
				if dlErr == nil {
					relPath, _ := filepath.Rel(rootPath, destPath)
					relSlash := filepath.ToSlash(relPath)

					// Write sidecar metadata
					sidecarData := SidecarMetadata{
						Tags:      baseTags,
						Notes:     pin.Description,
						UpdatedAt: time.Now().UnixMilli(),
						CustomData: map[string]interface{}{
							"source_url":         pin.SourceURL,
							"pinner":             pin.Pinner,
							"pinterest_board":    boardName,
							"original_image_url": pin.ImageURL,
							"imported_at_ms":     time.Now().UnixMilli(),
						},
					}
					sidecarPath := GetSidecarPath(destPath)
					if sData, sErr := json.MarshalIndent(sidecarData, "", "  "); sErr == nil {
						_ = os.WriteFile(sidecarPath, sData, 0644)
					}

					item := models.PinterestDownloadedItem{
						RelativePath: relSlash,
						Title:        pin.Title,
						ThumbnailURL: &pin.ThumbnailURL,
					}
					downloadedItems = append(downloadedItems, item)

					currentTitle := pin.Title
					currentThumb := pin.ThumbnailURL
					job.update(func(p *models.PinterestImportProgress) {
						p.DownloadedCount++
						p.CurrentPinTitle = &currentTitle
						p.CurrentPinThumb = &currentThumb
						p.DownloadedItems = append(p.DownloadedItems, item)
					})
				} else {
					job.update(func(p *models.PinterestImportProgress) {
						p.FailedCount++
					})
				}
				downloadMu.Unlock()
			}
		}()
	}

	wg.Wait()

	if ctx.Err() != nil {
		job.update(func(p *models.PinterestImportProgress) {
			p.Status = "cancelled"
		})
		return
	}

	// Canvas Moodboard Generation
	var createdBoardID *string
	createBoard := true
	if req.CreateCanvasBoard != nil {
		createBoard = *req.CreateCanvasBoard
	}

	if createBoard && len(downloadedItems) > 0 {
		job.update(func(p *models.PinterestImportProgress) {
			p.Status = "creating_board"
		})

		boardTitle := boardName
		if req.CanvasBoardName != nil && strings.TrimSpace(*req.CanvasBoardName) != "" {
			boardTitle = strings.TrimSpace(*req.CanvasBoardName)
		}
		boardID := fmt.Sprintf("board_pinterest_%s_%s", SanitizeDirectoryName(boardTitle), RandomShortUUID())

		board := GenerateMasonryCanvasBoard(boardID, boardTitle, downloadedItems)
		if savedBoard, bErr := SaveCanvasBoard(rootPath, board); bErr == nil {
			createdBoardID = &savedBoard.ID
		}
	}

	// Sync local media cache so images appear in Media Wall & Organizer immediately
	_ = SyncMediaCache(rootPath)

	job.update(func(p *models.PinterestImportProgress) {
		p.Status = "completed"
		p.CreatedCanvasBoardID = createdBoardID
	})
}

func containsString(arr []string, target string) bool {
	for _, s := range arr {
		if strings.EqualFold(s, target) {
			return true
		}
	}
	return false
}
