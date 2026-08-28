package services

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
)

var censoredSuffixRegex = regexp.MustCompile(`(?i)(_censored)+$`)

func GetCensoredOutputPath(filePath string) string {
	ext := filepath.Ext(filePath)
	nameWithoutExt := strings.TrimSuffix(filePath, ext)
	cleanBase := censoredSuffixRegex.ReplaceAllString(nameWithoutExt, "")
	return fmt.Sprintf("%s_censored%s", cleanBase, ext)
}

var (
	censorClient = &http.Client{
		Timeout: 30 * time.Second,
	}
	videoCensorClient = &http.Client{
		Timeout: 0, // Governed by request context timeout (e.g. 30 minutes)
	}
	sidecarMu   sync.Mutex
	sidecarCmd  *exec.Cmd
	sidecarPort = 4315
)

func getCensorApiBaseUrl() string {
	if val := os.Getenv("CENSOR_API_URL"); val != "" {
		return strings.TrimRight(val, "/")
	}
	return fmt.Sprintf("http://127.0.0.1:%d", sidecarPort)
}

// FindPythonExecutable resolves the python executable path with PyTorch & YOLO installed.
func FindPythonExecutable() string {
	if envPy := os.Getenv("CENSOR_PYTHON_PATH"); envPy != "" {
		if _, err := os.Stat(envPy); err == nil {
			return envPy
		}
	}

	cwd, _ := os.Getwd()
	candidates := []string{
		filepath.Join(cwd, "erax-censor-cli", ".venv", "Scripts", "python.exe"),
		filepath.Join(cwd, "erax-censor-cli", ".venv", "bin", "python"),
		filepath.Join(cwd, "..", "erax-censor-cli", ".venv", "Scripts", "python.exe"),
		filepath.Join(cwd, "..", "erax-censor-cli", ".venv", "bin", "python"),
		filepath.Join(cwd, "..", "..", "erax-censor-cli", ".venv", "Scripts", "python.exe"),
		filepath.Join(cwd, "..", "..", "erax-censor-cli", ".venv", "bin", "python"),
	}

	// Also check user home/Desktop directory
	if home, err := os.UserHomeDir(); err == nil {
		candidates = append(candidates,
			filepath.Join(home, "Desktop", "projects", "erax-censor-cli", ".venv", "Scripts", "python.exe"),
			filepath.Join(home, "Desktop", "projects", "ref", "ref-vault", "erax-censor-cli", ".venv", "Scripts", "python.exe"),
			filepath.Join(home, "AppData", "Local", "Programs", "Python", "Python312", "python.exe"),
		)
	}

	for _, p := range candidates {
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}

	if runtime.GOOS == "windows" {
		return "python"
	}
	return "python3"
}

// FindCensorCliDir returns the directory containing censor.py / api_server.py
func FindCensorCliDir() string {
	cwd, _ := os.Getwd()
	candidates := []string{
		filepath.Join(cwd, "erax-censor-cli"),
		filepath.Join(cwd, "..", "erax-censor-cli"),
		filepath.Join(cwd, "..", "..", "erax-censor-cli"),
	}
	if home, err := os.UserHomeDir(); err == nil {
		candidates = append(candidates,
			filepath.Join(home, "Desktop", "projects", "erax-censor-cli"),
			filepath.Join(home, "Desktop", "projects", "ref", "ref-vault", "erax-censor-cli"),
		)
	}

	for _, dir := range candidates {
		if _, err := os.Stat(filepath.Join(dir, "censor.py")); err == nil {
			return dir
		}
	}
	return ""
}

// EnsureSidecarRunning starts the Python API sidecar if not already running
func EnsureSidecarRunning() {
	sidecarMu.Lock()
	defer sidecarMu.Unlock()

	// Check if already responding
	ctx, cancel := context.WithTimeout(context.Background(), 800*time.Millisecond)
	defer cancel()

	req, _ := http.NewRequestWithContext(ctx, "GET", getCensorApiBaseUrl()+"/health", nil)
	if resp, err := censorClient.Do(req); err == nil {
		resp.Body.Close()
		if resp.StatusCode == 200 {
			return
		}
	}

	// Try starting daemon
	cliDir := FindCensorCliDir()
	if cliDir == "" {
		return
	}

	pyExe := FindPythonExecutable()
	serverPy := filepath.Join(cliDir, "api_server.py")
	if _, err := os.Stat(serverPy); err != nil {
		return
	}

	cmd := exec.Command(pyExe, serverPy, "--port", fmt.Sprintf("%d", sidecarPort))
	cmd.Dir = cliDir
	if err := cmd.Start(); err == nil {
		sidecarCmd = cmd
		// Give daemon a moment to boot
		time.Sleep(1500 * time.Millisecond)
	}
}

// GetCensorStatus queries the sidecar or inspects local environment
func GetCensorStatus() (models.CensorStatusResponse, error) {
	EnsureSidecarRunning()

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, "GET", getCensorApiBaseUrl()+"/status", nil)
	if err == nil {
		resp, err := censorClient.Do(req)
		if err == nil && resp.StatusCode == 200 {
			defer resp.Body.Close()
			var res models.CensorStatusResponse
			if err := json.NewDecoder(resp.Body).Decode(&res); err == nil {
				res.UsingDaemon = true
				return res, nil
			}
		}
	}

	// Fallback to offline / CLI mode info
	cliDir := FindCensorCliDir()
	pyExe := FindPythonExecutable()

	hasCensor := cliDir != "" && pyExe != ""
	status := "offline"
	cudaAvailable := false

	if hasCensor {
		// Quick test if Python environment has PyTorch/ultralytics
		cmdCtx, cmdCancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cmdCancel()
		testCmd := exec.CommandContext(cmdCtx, pyExe, "-c", "import torch; print('CUDA' if torch.cuda.is_available() else 'CPU')")
		testCmd.Dir = cliDir
		if out, err := testCmd.Output(); err == nil {
			status = "ready_via_cli"
			cudaAvailable = strings.Contains(string(out), "CUDA")
		} else {
			status = "missing_dependencies"
		}
	}

	return models.CensorStatusResponse{
		Status:          status,
		Device:          "auto",
		CudaAvailable:   cudaAvailable,
		Model:           "medium",
		ModelFile:       "erax_nsfw_yolo11m.pt",
		AvailableStyles: []string{"blur", "pixelate", "blackout", "frosted_glass", "stamp", "vignette", "heart", "star", "glitch", "halftone", "neon"},
		AvailableClasses: []string{"anus", "make_love", "nipple", "penis", "vagina"},
		UsingDaemon:     false,
	}, nil
}

// CensorImage processes an image using sidecar HTTP or CLI fallback
func CensorImage(canonicalRoot string, req models.CensorImageRequest) (models.CensorImageResponse, error) {
	absInput := filepath.Join(canonicalRoot, req.MediaRelativePath)
	if _, err := os.Stat(absInput); err != nil {
		return models.CensorImageResponse{}, fmt.Errorf("input image does not exist: %s", req.MediaRelativePath)
	}

	style := req.Style
	if style == "" {
		style = "blur"
	}

	ext := filepath.Ext(absInput)
	var absOutput string
	if req.SaveAsNew {
		absOutput = GetCensoredOutputPath(absInput)
	} else {
		// Replace original with backup
		backupDir := filepath.Join(filepath.Dir(absInput), ".backups")
		_ = os.MkdirAll(backupDir, 0755)
		backupFile := filepath.Join(backupDir, filepath.Base(absInput))
		if _, err := os.Stat(backupFile); os.IsNotExist(err) {
			inputData, err := os.ReadFile(absInput)
			if err == nil {
				_ = os.WriteFile(backupFile, inputData, 0644)
			}
		}
		absOutput = absInput
	}

	// Try reading file bytes for container-to-host base64 bridging
	inputBytes, readErr := os.ReadFile(absInput)

	// Try sidecar HTTP API first
	payload := map[string]interface{}{
		"imagePath":   absInput,
		"outputPath":  absOutput,
		"style":       style,
		"scale":       req.Scale,
		"margin":      req.Margin,
		"feather":     req.Feather,
		"blurRadius":  req.BlurRadius,
		"pixelSize":   req.PixelSize,
		"conf":        req.Conf,
		"adaptive":    req.Adaptive == nil || *req.Adaptive,
		"targets":     req.Targets,
		"format":      strings.TrimPrefix(ext, "."),
	}
	if readErr == nil {
		payload["imageBase64"] = base64.StdEncoding.EncodeToString(inputBytes)
	}
	if req.Scale <= 0 {
		payload["scale"] = 1.0
	}
	if req.Margin <= 0 {
		payload["margin"] = 0.12
	}
	if req.Feather <= 0 {
		payload["feather"] = 0.25
	}
	if req.StyleOptions != nil {
		payload["styleOptions"] = req.StyleOptions
	}

	bodyBytes, _ := json.Marshal(payload)

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	httpReq, err := http.NewRequestWithContext(ctx, "POST", getCensorApiBaseUrl()+"/api/censor/apply", bytes.NewReader(bodyBytes))
	if err == nil {
		httpReq.Header.Set("Content-Type", "application/json")
		resp, err := censorClient.Do(httpReq)
		if err == nil && resp.StatusCode == 200 {
			defer resp.Body.Close()
			var sidecarRes struct {
				Success         bool    `json:"success"`
				OutputPath      string  `json:"outputPath"`
				CensoredBase64  string  `json:"censoredBase64"`
				DetectionsCount int     `json:"detectionsCount"`
				ElapsedMs       float64 `json:"elapsedMs"`
				Style           string  `json:"style"`
			}
			if err := json.NewDecoder(resp.Body).Decode(&sidecarRes); err == nil && sidecarRes.Success {
				if sidecarRes.DetectionsCount > 0 {
					if sidecarRes.CensoredBase64 != "" {
						if dec, err := base64.StdEncoding.DecodeString(sidecarRes.CensoredBase64); err == nil {
							_ = os.WriteFile(absOutput, dec, 0644)
						}
					}
					_ = MarkExplicitStatus(absInput, true)
					relOut, _ := filepath.Rel(canonicalRoot, absOutput)
					_ = SyncMediaCache(canonicalRoot)
					return models.CensorImageResponse{
						Success:              true,
						CensoredRelativePath: filepath.ToSlash(relOut),
						DetectionsCount:      sidecarRes.DetectionsCount,
						ElapsedMs:            sidecarRes.ElapsedMs,
						Style:                style,
					}, nil
				} else {
					// 0 detections: mark not explicit in sidecar, do not create duplicate
					_ = MarkExplicitStatus(absInput, false)
					relIn, _ := filepath.Rel(canonicalRoot, absInput)
					_ = SyncMediaCache(canonicalRoot)
					return models.CensorImageResponse{
						Success:              true,
						CensoredRelativePath: filepath.ToSlash(relIn),
						DetectionsCount:      0,
						ElapsedMs:            sidecarRes.ElapsedMs,
						Style:                style,
					}, nil
				}
			}
		}
	}

	// CLI Fallback
	cliDir := FindCensorCliDir()
	if cliDir == "" {
		return models.CensorImageResponse{}, fmt.Errorf("censor engine not found")
	}

	pyExe := FindPythonExecutable()
	args := []string{
		filepath.Join(cliDir, "censor.py"),
		"--input", absInput,
		"--output", absOutput,
		"--style", style,
		"--scale", fmt.Sprintf("%.2f", payload["scale"]),
		"--margin", fmt.Sprintf("%.2f", payload["margin"]),
		"--feather", fmt.Sprintf("%.2f", payload["feather"]),
	}
	if len(req.Targets) > 0 {
		args = append(args, "--targets")
		args = append(args, req.Targets...)
	}

	cmdCtx, cmdCancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cmdCancel()

	t0 := time.Now()
	cmd := exec.CommandContext(cmdCtx, pyExe, args...)
	cmd.Dir = cliDir
	var stderr bytes.Buffer
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		return models.CensorImageResponse{}, fmt.Errorf("censor CLI failed: %w (stderr: %s)", err, stderr.String())
	}
	elapsed := float64(time.Since(t0).Milliseconds())

	relOut, _ := filepath.Rel(canonicalRoot, absOutput)
	_ = SyncMediaCache(canonicalRoot)

	return models.CensorImageResponse{
		Success:              true,
		CensoredRelativePath: filepath.ToSlash(relOut),
		DetectionsCount:      1,
		ElapsedMs:            elapsed,
		Style:                style,
	}, nil
}

// GenerateShowcase generates all 11 style variations and composite grid
func GenerateShowcase(canonicalRoot string, req models.GenerateShowcaseRequest) (models.GenerateShowcaseResponse, error) {
	absInput := filepath.Join(canonicalRoot, req.MediaRelativePath)
	if _, err := os.Stat(absInput); err != nil {
		return models.GenerateShowcaseResponse{}, fmt.Errorf("input image does not exist: %s", req.MediaRelativePath)
	}

	stem := strings.TrimSuffix(filepath.Base(absInput), filepath.Ext(absInput))
	outputDir := filepath.Join(filepath.Dir(absInput), stem+"_showcase")
	_ = os.MkdirAll(outputDir, 0755)

	payload := map[string]interface{}{
		"imagePath": absInput,
		"outputDir": outputDir,
		"scale":     req.Scale,
		"margin":    req.Margin,
		"feather":   req.Feather,
		"targets":   req.Targets,
	}
	if req.Scale <= 0 {
		payload["scale"] = 1.0
	}
	if req.Margin <= 0 {
		payload["margin"] = 0.12
	}
	if req.Feather <= 0 {
		payload["feather"] = 0.25
	}

	bodyBytes, _ := json.Marshal(payload)

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	httpReq, err := http.NewRequestWithContext(ctx, "POST", getCensorApiBaseUrl()+"/api/censor/showcase", bytes.NewReader(bodyBytes))
	if err == nil {
		httpReq.Header.Set("Content-Type", "application/json")
		resp, err := censorClient.Do(httpReq)
		if err == nil && resp.StatusCode == 200 {
			defer resp.Body.Close()
			var sidecarRes struct {
				Success       bool              `json:"success"`
				GridPath      string            `json:"gridPath"`
				StyleVariants map[string]string `json:"styleVariants"`
				ElapsedMs     float64           `json:"elapsedMs"`
			}
			if err := json.NewDecoder(resp.Body).Decode(&sidecarRes); err == nil && sidecarRes.Success {
				relGrid, _ := filepath.Rel(canonicalRoot, sidecarRes.GridPath)
				relVariants := make(map[string]string)
				for k, v := range sidecarRes.StyleVariants {
					r, _ := filepath.Rel(canonicalRoot, v)
					relVariants[k] = filepath.ToSlash(r)
				}
				_ = SyncMediaCache(canonicalRoot)
				return models.GenerateShowcaseResponse{
					Success:          true,
					GridRelativePath: filepath.ToSlash(relGrid),
					StyleVariants:    relVariants,
					ElapsedMs:        sidecarRes.ElapsedMs,
				}, nil
			}
		}
	}

	// CLI Fallback
	cliDir := FindCensorCliDir()
	if cliDir == "" {
		return models.GenerateShowcaseResponse{}, fmt.Errorf("censor engine not found")
	}

	pyExe := FindPythonExecutable()
	args := []string{
		filepath.Join(cliDir, "censor.py"),
		"--input", absInput,
		"--output", outputDir,
		"--showcase",
	}

	t0 := time.Now()
	cmd := exec.Command(pyExe, args...)
	cmd.Dir = cliDir
	var stderr bytes.Buffer
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		return models.GenerateShowcaseResponse{}, fmt.Errorf("showcase CLI failed: %w (stderr: %s)", err, stderr.String())
	}
	elapsed := float64(time.Since(t0).Milliseconds())

	gridFile := filepath.Join(outputDir, fmt.Sprintf("%s_showcase_grid.jpg", stem))
	relGrid, _ := filepath.Rel(canonicalRoot, gridFile)

	_ = SyncMediaCache(canonicalRoot)

	return models.GenerateShowcaseResponse{
		Success:          true,
		GridRelativePath: filepath.ToSlash(relGrid),
		StyleVariants:    map[string]string{},
		ElapsedMs:        elapsed,
	}, nil
}

// BatchCensor processes multiple media items
func BatchCensor(canonicalRoot string, req models.BatchCensorRequest) (models.BatchCensorResponse, error) {
	var validFiles []string
	var validOutputs []string

	style := req.Style
	if style == "" {
		style = "blur"
	}

	for _, rel := range req.MediaRelativePaths {
		absPath := filepath.Join(canonicalRoot, rel)
		if _, err := os.Stat(absPath); err == nil {
			validFiles = append(validFiles, absPath)
			validOutputs = append(validOutputs, GetCensoredOutputPath(absPath))
		}
	}

	if len(validFiles) == 0 {
		return models.BatchCensorResponse{}, fmt.Errorf("no valid input images found")
	}

	var imagesPayload []map[string]interface{}
	for i, absPath := range validFiles {
		if data, err := os.ReadFile(absPath); err == nil {
			relIn, _ := filepath.Rel(canonicalRoot, absPath)
			ext := filepath.Ext(absPath)
			imagesPayload = append(imagesPayload, map[string]interface{}{
				"path":        filepath.ToSlash(relIn),
				"outputPath":  validOutputs[i],
				"imageBase64": base64.StdEncoding.EncodeToString(data),
				"format":      strings.TrimPrefix(ext, "."),
			})
		}
	}

	payload := map[string]interface{}{
		"files":       validFiles,
		"outputPaths": validOutputs,
		"images":      imagesPayload,
		"style":       style,
		"scale":       req.Scale,
		"margin":      req.Margin,
		"feather":     req.Feather,
		"adaptive":    req.Adaptive == nil || *req.Adaptive,
		"targets":     req.Targets,
	}
	if req.Scale <= 0 {
		payload["scale"] = 1.0
	}
	if req.Margin <= 0 {
		payload["margin"] = 0.12
	}
	if req.Feather <= 0 {
		payload["feather"] = 0.25
	}
	if req.StyleOptions != nil {
		payload["styleOptions"] = req.StyleOptions
	}

	bodyBytes, _ := json.Marshal(payload)

	ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
	defer cancel()

	EnsureSidecarRunning()

	// Try sidecar HTTP API first
	httpReq, err := http.NewRequestWithContext(ctx, "POST", getCensorApiBaseUrl()+"/api/censor/batch", bytes.NewReader(bodyBytes))
	if err == nil {
		httpReq.Header.Set("Content-Type", "application/json")
		resp, err := videoCensorClient.Do(httpReq)
		if err == nil && resp.StatusCode == 200 {
			defer resp.Body.Close()
			var sidecarRes struct {
				Success         bool    `json:"success"`
				ProcessedCount  int     `json:"processedCount"`
				TotalDetections int     `json:"totalDetections"`
				ElapsedMs       float64 `json:"elapsedMs"`
				Items           []struct {
					Path           string  `json:"path"`
					Success        bool    `json:"success"`
					CensoredBase64 string  `json:"censoredBase64"`
					Detections     int     `json:"detections"`
					ElapsedSec     float64 `json:"elapsedSec"`
				} `json:"items"`
			}
			if err := json.NewDecoder(resp.Body).Decode(&sidecarRes); err == nil && sidecarRes.Success {
				// Map each relative path to its target container output path and input file path
				outputPathMap := make(map[string]string)
				inputAbsPathMap := make(map[string]string)
				for i, absPath := range validFiles {
					relIn, _ := filepath.Rel(canonicalRoot, absPath)
					slashRel := filepath.ToSlash(relIn)
					outputPathMap[slashRel] = validOutputs[i]
					inputAbsPathMap[slashRel] = absPath
				}

				censoredCount := 0
				cleanCount := 0
				totalDets := 0
				for _, item := range sidecarRes.Items {
					if item.Success {
						targetOut, exists := outputPathMap[item.Path]
						origAbs, origExists := inputAbsPathMap[item.Path]
						if !origExists {
							origAbs = filepath.Join(canonicalRoot, filepath.FromSlash(item.Path))
						}

						if item.Detections > 0 {
							// Explicit anatomy detected: write censored copy
							if exists && item.CensoredBase64 != "" {
								if dec, err := base64.StdEncoding.DecodeString(item.CensoredBase64); err == nil {
									_ = os.WriteFile(targetOut, dec, 0644)
									censoredCount++
									totalDets += item.Detections
								}
							} else if exists {
								censoredCount++
								totalDets += item.Detections
							}
							_ = MarkExplicitStatus(origAbs, true)
						} else {
							// 0 detections: clean / not explicit / already censored!
							// DO NOT write duplicate file to disk. Mark in sidecar JSON.
							_ = MarkExplicitStatus(origAbs, false)
							cleanCount++
						}
					}
				}

				processedCount := censoredCount + cleanCount
				if processedCount > 0 {
					_ = SyncMediaCache(canonicalRoot)
					return models.BatchCensorResponse{
						Success:         true,
						ProcessedCount:  processedCount,
						CensoredCount:   censoredCount,
						CleanCount:      cleanCount,
						TotalDetections: totalDets,
						ElapsedMs:       sidecarRes.ElapsedMs,
					}, nil
				}
			}
		}
	}

	// Sequential fallback if sidecar fails
	censoredCount := 0
	cleanCount := 0
	dets := 0
	t0 := time.Now()
	var lastErr error
	for _, f := range validFiles {
		relIn, _ := filepath.Rel(canonicalRoot, f)
		singleRes, err := CensorImage(canonicalRoot, models.CensorImageRequest{
			RootPath:          canonicalRoot,
			MediaRelativePath: filepath.ToSlash(relIn),
			Style:             style,
			Scale:             req.Scale,
			Margin:            req.Margin,
			Feather:           req.Feather,
			SaveAsNew:         true,
		})
		if err == nil && singleRes.Success {
			if singleRes.DetectionsCount > 0 {
				censoredCount++
				dets += singleRes.DetectionsCount
				_ = MarkExplicitStatus(f, true)
			} else {
				cleanCount++
				_ = MarkExplicitStatus(f, false)
			}
		} else if err != nil {
			lastErr = err
		}
	}

	processed := censoredCount + cleanCount
	if processed == 0 && len(validFiles) > 0 {
		if lastErr != nil {
			return models.BatchCensorResponse{}, fmt.Errorf("batch censor failed on all %d images: %w", len(validFiles), lastErr)
		}
		return models.BatchCensorResponse{}, fmt.Errorf("batch censor failed on all %d images", len(validFiles))
	}

	_ = SyncMediaCache(canonicalRoot)
	return models.BatchCensorResponse{
		Success:         true,
		ProcessedCount:  processed,
		CensoredCount:   censoredCount,
		CleanCount:      cleanCount,
		TotalDetections: dets,
		ElapsedMs:       float64(time.Since(t0).Milliseconds()),
	}, nil
}

// PurgeAllCensoredCopies removes all generated censored copies (*_censored.*) from the library while keeping originals intact.
func PurgeAllCensoredCopies(canonicalRoot string) (models.PurgeCensoredMediaResponse, error) {
	mediaRootDir := filepath.Join(canonicalRoot, "refvault_media")
	if _, err := os.Stat(mediaRootDir); os.IsNotExist(err) {
		alt := filepath.Join(canonicalRoot, "refVault_Media")
		if info, err := os.Stat(alt); err == nil && info.IsDir() {
			mediaRootDir = alt
		} else {
			mediaRootDir = canonicalRoot
		}
	}

	removedCount := 0
	var freedBytes int64 = 0

	err := filepath.WalkDir(mediaRootDir, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			name := d.Name()
			if name == ".vault" || name == "node_modules" || name == ".git" {
				return filepath.SkipDir
			}
			return nil
		}

		if IsCensoredFile(path) {
			info, statErr := d.Info()
			if statErr == nil {
				freedBytes += info.Size()
			}
			if removeErr := os.Remove(path); removeErr == nil {
				removedCount++
				PurgeCensoredSidecar(path)
			}
		}
		return nil
	})

	if err != nil {
		return models.PurgeCensoredMediaResponse{}, fmt.Errorf("failed walking media directory: %w", err)
	}

	_ = SyncMediaCache(canonicalRoot)

	return models.PurgeCensoredMediaResponse{
		Success:      true,
		RemovedCount: removedCount,
		FreedBytes:   freedBytes,
	}, nil
}

func resolveVideoFile(canonicalRoot, relPath string) (string, error) {
	relPath = strings.TrimSpace(relPath)
	if relPath == "" {
		return "", errors.New("media relative path is required")
	}

	// 0. URL-decode if needed
	if unescaped, err := url.QueryUnescape(relPath); err == nil && unescaped != "" {
		relPath = unescaped
	}

	// 1. Direct check if relPath is already an existing absolute or relative path
	if info, err := os.Stat(relPath); err == nil && !info.IsDir() {
		absP, _ := filepath.Abs(relPath)
		return absP, nil
	}

	// Clean slash representations
	forwardRel := filepath.ToSlash(relPath)
	cleanRel := strings.TrimPrefix(forwardRel, "/")

	// 2. Direct join candidates with canonicalRoot and common directory structures
	var candidates []string

	prefixes := []string{
		"",
		"Reference Library",
		"Reference Library/refvault",
		"Reference Library/refvault/refVault_Videos",
		"Reference Library/refvault/refVault_Media",
		"refvault",
		"refvault_videos",
		"refVault_Videos",
		"refvault/refvault_videos",
		"refvault/refVault_Videos",
		"refvault_media",
		"refVault_Media",
		"refvault/refvault_media",
		"refvault/refVault_Media",
		"media",
	}

	for _, pfx := range prefixes {
		candidates = append(candidates, filepath.Join(canonicalRoot, filepath.FromSlash(pfx), filepath.FromSlash(cleanRel)))
	}

	// Strip common redundant prefixes from cleanRel if present
	for _, pfx := range []string{
		"refvault_videos/", "refVault_Videos/", "refvault/refvault_videos/", "refvault/refVault_Videos/",
		"refvault_media/", "refVault_Media/", "refvault/refvault_media/", "refvault/refVault_Media/",
		"media/", "refvault/", "Reference Library/",
	} {
		if strings.HasPrefix(strings.ToLower(cleanRel), strings.ToLower(pfx)) {
			noPrefix := cleanRel[len(pfx):]
			for _, sub := range prefixes {
				candidates = append(candidates, filepath.Join(canonicalRoot, filepath.FromSlash(sub), filepath.FromSlash(noPrefix)))
			}
		}
	}

	for _, cand := range candidates {
		if info, err := os.Stat(cand); err == nil && !info.IsDir() {
			absP, _ := filepath.Abs(cand)
			return absP, nil
		}
	}

	// 3. Query SQLite vault database
	if database, err := db.GetVaultDb(canonicalRoot); err == nil {
		var foundRel string
		queries := []string{
			"SELECT media_path FROM clips WHERE media_path = ? OR media_path LIKE ? LIMIT 1",
			"SELECT main_video_path FROM videos WHERE main_video_path = ? OR relative_path = ? OR main_video_path LIKE ? LIMIT 1",
			"SELECT relative_path FROM media_items WHERE relative_path = ? OR relative_path LIKE ? LIMIT 1",
		}
		for _, q := range queries {
			errRow := database.QueryRow(q, cleanRel, "%/"+cleanRel).Scan(&foundRel)
			if errRow == nil && foundRel != "" {
				cand := filepath.Join(canonicalRoot, filepath.FromSlash(foundRel))
				if info, err := os.Stat(cand); err == nil && !info.IsDir() {
					absP, _ := filepath.Abs(cand)
					return absP, nil
				}
				for _, sub := range prefixes {
					subCand := filepath.Join(canonicalRoot, filepath.FromSlash(sub), filepath.FromSlash(foundRel))
					if info, err := os.Stat(subCand); err == nil && !info.IsDir() {
						absP, _ := filepath.Abs(subCand)
						return absP, nil
					}
				}
			}
		}
	}

	// 4. Suffix-matching WalkDir search across canonicalRoot (prioritize matching clip directory + filename)
	fileName := filepath.Base(cleanRel)
	clipParent := filepath.Base(filepath.Dir(cleanRel))
	videoParent := filepath.Base(filepath.Dir(filepath.Dir(cleanRel)))

	var exactSuffixMatch string
	var clipDirMatch string
	var baseMatch string

	_ = filepath.WalkDir(canonicalRoot, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			name := d.Name()
			if name == ".git" || name == "node_modules" || name == ".vault" {
				return filepath.SkipDir
			}
			return nil
		}

		if strings.EqualFold(d.Name(), fileName) {
			slashP := filepath.ToSlash(p)
			if videoParent != "." && videoParent != "" && strings.Contains(strings.ToLower(slashP), strings.ToLower(videoParent)) {
				exactSuffixMatch = p
				return filepath.SkipAll
			}
			if clipParent != "." && clipParent != "" && strings.Contains(strings.ToLower(slashP), strings.ToLower(clipParent)) {
				clipDirMatch = p
			} else if baseMatch == "" {
				baseMatch = p
			}
		}
		return nil
	})

	if exactSuffixMatch != "" {
		absP, _ := filepath.Abs(exactSuffixMatch)
		return absP, nil
	}
	if clipDirMatch != "" {
		absP, _ := filepath.Abs(clipDirMatch)
		return absP, nil
	}
	if baseMatch != "" {
		absP, _ := filepath.Abs(baseMatch)
		return absP, nil
	}

	return "", fmt.Errorf("video file not found: %s", relPath)
}

// GetVideoCensorProgress queries the sidecar for live video censoring progress of a given jobId.
func GetVideoCensorProgress(jobId string) (models.CensorVideoProgress, error) {
	if jobId == "" {
		return models.CensorVideoProgress{}, errors.New("jobId is required")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	reqUrl := fmt.Sprintf("%s/api/censor/video/progress?jobId=%s", getCensorApiBaseUrl(), url.QueryEscape(jobId))
	httpReq, err := http.NewRequestWithContext(ctx, "GET", reqUrl, nil)
	if err != nil {
		return models.CensorVideoProgress{}, err
	}

	resp, err := censorClient.Do(httpReq)
	if err != nil {
		return models.CensorVideoProgress{
			JobId:  jobId,
			Status: "processing",
		}, nil
	}
	defer resp.Body.Close()

	var progress models.CensorVideoProgress
	if err := json.NewDecoder(resp.Body).Decode(&progress); err != nil {
		return models.CensorVideoProgress{
			JobId:  jobId,
			Status: "processing",
		}, nil
	}

	return progress, nil
}

// CensorVideo runs NSFW detection on a video file and produces a censored companion copy.
func CensorVideo(canonicalRoot string, req models.CensorVideoRequest) (models.CensorVideoResponse, error) {
	EnsureSidecarRunning()

	absInput, err := resolveVideoFile(canonicalRoot, req.MediaRelativePath)
	if err != nil {
		return models.CensorVideoResponse{}, err
	}

	jobId := req.JobId
	if jobId == "" {
		jobId = fmt.Sprintf("job_%d", time.Now().UnixNano()/1000000)
	}

	absOutput := GetCensoredOutputPath(absInput)
	style := req.Style
	if style == "" {
		style = "blur"
	}

	scale := req.Scale
	if scale <= 0 {
		scale = 1.0
	}
	margin := req.Margin
	if margin <= 0 {
		margin = 0.12
	}
	feather := req.Feather
	if feather <= 0 {
		feather = 0.25
	}

	relPath, _ := filepath.Rel(canonicalRoot, absInput)
	if relPath == "" || relPath == "." {
		relPath = req.MediaRelativePath
	}

	payload := map[string]interface{}{
		"jobId":           jobId,
		"videoPath":       absInput,
		"outputPath":      absOutput,
		"relativePath":    filepath.ToSlash(relPath),
		"hostLibraryPath": os.Getenv("HOST_LIBRARY_PATH"),
		"style":           style,
		"scale":           scale,
		"margin":          margin,
		"feather":         feather,
		"adaptive":        req.Adaptive,
	}
	if len(req.Targets) > 0 {
		payload["targets"] = req.Targets
	}
	if req.Shape != "" {
		payload["shape"] = req.Shape
	}
	if req.StyleOptions != nil {
		payload["styleOptions"] = req.StyleOptions
	}

	bodyBytes, _ := json.Marshal(payload)

	// Up to 30 minutes timeout for video censoring
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
	defer cancel()

	httpReq, err := http.NewRequestWithContext(ctx, "POST", getCensorApiBaseUrl()+"/api/censor/video", bytes.NewReader(bodyBytes))
	if err != nil {
		return models.CensorVideoResponse{}, fmt.Errorf("failed creating HTTP request: %w", err)
	}

	httpReq.Header.Set("Content-Type", "application/json")
	resp, err := videoCensorClient.Do(httpReq)
	if err != nil {
		return models.CensorVideoResponse{}, fmt.Errorf("video censor API request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		var errRes struct {
			Error string `json:"error"`
		}
		_ = json.NewDecoder(resp.Body).Decode(&errRes)
		if errRes.Error != "" {
			return models.CensorVideoResponse{}, fmt.Errorf("video censor failed: %s", errRes.Error)
		}
		return models.CensorVideoResponse{}, fmt.Errorf("video censor returned status %d", resp.StatusCode)
	}

	var sidecarRes struct {
		Success         bool    `json:"success"`
		OutputPath      string  `json:"outputPath"`
		DetectionsCount int     `json:"detectionsCount"`
		TotalFrames     int     `json:"totalFrames"`
		DurationSec     float64 `json:"durationSec"`
		ElapsedMs       float64 `json:"elapsedMs"`
		JobId           string  `json:"jobId"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&sidecarRes); err != nil {
		return models.CensorVideoResponse{}, fmt.Errorf("failed to decode censor response: %w", err)
	}

	if sidecarRes.OutputPath != "" && sidecarRes.OutputPath != absOutput {
		if info, err := os.Stat(sidecarRes.OutputPath); err == nil && !info.IsDir() {
			absOutput = sidecarRes.OutputPath
		}
	}

	if sidecarRes.DetectionsCount > 0 {
		_ = MarkExplicitStatus(absInput, true)
	} else {
		_ = MarkExplicitStatus(absInput, false)
	}

	relOut, _ := filepath.Rel(canonicalRoot, absOutput)
	_ = SyncMediaCache(canonicalRoot)
	_ = SyncVaultCache(canonicalRoot)

	return models.CensorVideoResponse{
		Success:              true,
		CensoredRelativePath: filepath.ToSlash(relOut),
		DetectionsCount:      sidecarRes.DetectionsCount,
		TotalFrames:          sidecarRes.TotalFrames,
		DurationSec:          sidecarRes.DurationSec,
		ElapsedMs:            sidecarRes.ElapsedMs,
		JobId:                jobId,
	}, nil
}

// SampleVideoCensor extracts and censors N representative sample frames from a video.
func SampleVideoCensor(req models.SampleVideoCensorRequest) (models.SampleVideoCensorResponse, error) {
	canonicalRoot := filepath.Clean(req.RootPath)
	relPath := strings.TrimPrefix(req.MediaRelativePath, "/")
	absInput := filepath.Join(canonicalRoot, relPath)

	if _, err := os.Stat(absInput); err != nil {
		return models.SampleVideoCensorResponse{}, fmt.Errorf("video file not found: %s", absInput)
	}

	EnsureSidecarRunning()

	frameCount := req.FrameCount
	if frameCount <= 0 {
		frameCount = 6
	}

	style := req.Style
	if style == "" {
		style = "blur"
	}
	scale := req.Scale
	if scale <= 0 {
		scale = 1.0
	}
	margin := req.Margin
	if margin < 0 {
		margin = 0.12
	}
	feather := req.Feather
	if feather <= 0 {
		feather = 0.25
	}

	payload := map[string]interface{}{
		"videoPath":       absInput,
		"relativePath":    filepath.ToSlash(relPath),
		"hostLibraryPath": os.Getenv("HOST_LIBRARY_PATH"),
		"frameCount":      frameCount,
		"style":           style,
		"scale":           scale,
		"margin":          margin,
		"feather":         feather,
		"adaptive":        req.Adaptive,
	}
	if len(req.Targets) > 0 {
		payload["targets"] = req.Targets
	}
	if req.Shape != "" {
		payload["shape"] = req.Shape
	}
	if req.StyleOptions != nil {
		payload["styleOptions"] = req.StyleOptions
	}

	bodyBytes, _ := json.Marshal(payload)

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	httpReq, err := http.NewRequestWithContext(ctx, "POST", getCensorApiBaseUrl()+"/api/censor/video/sample", bytes.NewReader(bodyBytes))
	if err != nil {
		return models.SampleVideoCensorResponse{}, fmt.Errorf("failed creating HTTP request: %w", err)
	}

	httpReq.Header.Set("Content-Type", "application/json")
	resp, err := censorClient.Do(httpReq)
	if err != nil {
		return models.SampleVideoCensorResponse{}, fmt.Errorf("sample video API request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		var errRes struct {
			Error string `json:"error"`
		}
		_ = json.NewDecoder(resp.Body).Decode(&errRes)
		if errRes.Error != "" {
			return models.SampleVideoCensorResponse{}, fmt.Errorf("sample video failed: %s", errRes.Error)
		}
		return models.SampleVideoCensorResponse{}, fmt.Errorf("sample video returned status %d", resp.StatusCode)
	}

	var res models.SampleVideoCensorResponse
	if err := json.NewDecoder(resp.Body).Decode(&res); err != nil {
		return models.SampleVideoCensorResponse{}, fmt.Errorf("failed to decode sample response: %w", err)
	}

	return res, nil
}

// evaluateAspectFilter tests whether the detected classes satisfy the sorting criteria.
func evaluateAspectFilter(detectedClasses []string, req models.SortMediaByAspectsRequest) bool {
	detectedSet := make(map[string]bool)
	for _, c := range detectedClasses {
		detectedSet[strings.ToLower(strings.TrimSpace(c))] = true
	}

	preset := strings.ToLower(strings.TrimSpace(req.Preset))

	switch preset {
	case "breast_only", "breasts_only", "breast":
		// Has nipple, and NO vagina, penis, anus, make_love
		return detectedSet["nipple"] && !detectedSet["vagina"] && !detectedSet["penis"] && !detectedSet["anus"] && !detectedSet["make_love"]

	case "breast_and_vagina", "breast_vagina", "breasts_and_vagina":
		// Has nipple AND vagina, and NO penis, anus, make_love
		return detectedSet["nipple"] && detectedSet["vagina"] && !detectedSet["penis"] && !detectedSet["anus"] && !detectedSet["make_love"]

	case "breast_and_penis", "breast_penis", "breasts_and_penis":
		// Has nipple AND penis, and NO vagina, anus, make_love
		return detectedSet["nipple"] && detectedSet["penis"] && !detectedSet["vagina"] && !detectedSet["anus"] && !detectedSet["make_love"]

	case "genitals_only", "genital_only", "genitals":
		// Has at least one genital (vagina, penis, anus) and NO nipple
		return (detectedSet["vagina"] || detectedSet["penis"] || detectedSet["anus"]) && !detectedSet["nipple"]

	case "sexual_acts", "sexual_act", "make_love":
		// Has make_love detection
		return detectedSet["make_love"]

	default:
		// Custom rules: check requiredClasses and excludedClasses
		if len(req.RequiredClasses) == 0 && len(req.ExcludedClasses) == 0 {
			// If no explicit filter provided, default to requiring at least one detection
			return len(detectedSet) > 0
		}

		// Check excluded classes
		for _, ex := range req.ExcludedClasses {
			exClean := strings.ToLower(strings.TrimSpace(ex))
			if detectedSet[exClean] {
				return false
			}
		}

		matchMode := strings.ToLower(strings.TrimSpace(req.MatchMode))
		if len(req.RequiredClasses) > 0 {
			reqSet := make(map[string]bool)
			for _, r := range req.RequiredClasses {
				reqSet[strings.ToLower(strings.TrimSpace(r))] = true
			}

			if matchMode == "exact" {
				if len(detectedSet) != len(reqSet) {
					return false
				}
				for r := range reqSet {
					if !detectedSet[r] {
						return false
					}
				}
				return true
			} else if matchMode == "contains_any" {
				anyMatch := false
				for r := range reqSet {
					if detectedSet[r] {
						anyMatch = true
						break
					}
				}
				return anyMatch
			} else { // "contains_all" (default)
				for r := range reqSet {
					if !detectedSet[r] {
						return false
					}
				}
				return true
			}
		}

		return true
	}
}

// SortMediaByAspects scans media in canonicalRoot/refvault_media/images, classifies them via EraX YOLO11 sidecar,
// and moves matching images into the requested folder within refvault_media/images/<folderName>.
func SortMediaByAspects(canonicalRoot string, req models.SortMediaByAspectsRequest) (models.SortMediaByAspectsResponse, error) {
	t0 := time.Now()

	// 1. Sanitize folder name
	cleanFolderName := strings.TrimSpace(req.FolderName)
	cleanFolderName = strings.ReplaceAll(cleanFolderName, "\\", "/")
	cleanFolderName = strings.Trim(cleanFolderName, "/")
	cleanFolderName = filepath.Clean(cleanFolderName)
	cleanFolderName = filepath.Base(cleanFolderName)
	if cleanFolderName == "." || cleanFolderName == "" || strings.HasPrefix(cleanFolderName, "..") {
		cleanFolderName = "sorted_media"
	}

	// 2. Locate images container directory inside canonicalRoot
	mBase := filepath.Join(canonicalRoot, "refvault_media")
	if _, err := os.Stat(mBase); os.IsNotExist(err) {
		altMBase := filepath.Join(canonicalRoot, "refVault_Media")
		if info, err := os.Stat(altMBase); err == nil && info.IsDir() {
			mBase = altMBase
		} else {
			_ = os.MkdirAll(mBase, 0755)
		}
	}

	imagesRoot := filepath.Join(mBase, "images")
	if _, err := os.Stat(imagesRoot); os.IsNotExist(err) {
		_ = os.MkdirAll(imagesRoot, 0755)
	}

	targetDestDir := filepath.Join(imagesRoot, cleanFolderName)
	_ = os.MkdirAll(targetDestDir, 0755)

	targetRelDir, _ := filepath.Rel(canonicalRoot, targetDestDir)
	targetRelDir = filepath.ToSlash(targetRelDir)

	// 3. Determine source directory and recursion mode
	sourceDir := imagesRoot
	cleanSource := strings.TrimSpace(req.SourceSubfolder)
	if cleanSource != "" && cleanSource != "." && cleanSource != "/" {
		cleanSource = filepath.ToSlash(cleanSource)
		cleanSource = strings.TrimPrefix(cleanSource, "refvault_media/images/")
		cleanSource = strings.TrimPrefix(cleanSource, "refVault_Media/images/")
		cleanSource = strings.TrimPrefix(cleanSource, "images/")
		cleanSource = strings.Trim(cleanSource, "/")
		if cleanSource != "" {
			customSourceDir := filepath.Join(imagesRoot, cleanSource)
			if info, err := os.Stat(customSourceDir); err == nil && info.IsDir() {
				sourceDir = customSourceDir
			}
		}
	}

	includeSubs := true
	if req.IncludeSubfolders != nil {
		includeSubs = *req.IncludeSubfolders
	}

	var candidateAbsPaths []string
	var candidateRelPaths []string

	if len(req.MediaRelativePaths) > 0 {
		for _, rel := range req.MediaRelativePaths {
			abs := filepath.Join(canonicalRoot, rel)
			if info, err := os.Stat(abs); err == nil && !info.IsDir() && !IsCensoredFile(abs) && !IsSidecarFile(abs) {
				// Don't process files already in the target directory
				if filepath.Dir(abs) != targetDestDir {
					candidateAbsPaths = append(candidateAbsPaths, abs)
					candidateRelPaths = append(candidateRelPaths, filepath.ToSlash(rel))
				}
			}
		}
	} else if includeSubs {
		// Scan recursively in sourceDir
		_ = filepath.Walk(sourceDir, func(p string, info os.FileInfo, err error) error {
			if err != nil || info == nil || info.IsDir() {
				return nil
			}
			if filepath.Dir(p) == targetDestDir {
				return nil
			}
			if IsCensoredFile(p) || IsSidecarFile(p) {
				return nil
			}
			ext := strings.ToLower(filepath.Ext(p))
			if ext == ".jpg" || ext == ".jpeg" || ext == ".png" || ext == ".webp" || ext == ".bmp" || ext == ".avif" || ext == ".gif" {
				rel, _ := filepath.Rel(canonicalRoot, p)
				candidateAbsPaths = append(candidateAbsPaths, p)
				candidateRelPaths = append(candidateRelPaths, filepath.ToSlash(rel))
			}
			return nil
		})
	} else {
		// Scan only immediate root level inside sourceDir (skip all subdirectories)
		if entries, err := os.ReadDir(sourceDir); err == nil {
			for _, entry := range entries {
				if entry.IsDir() {
					continue
				}
				p := filepath.Join(sourceDir, entry.Name())
				if filepath.Dir(p) == targetDestDir {
					continue
				}
				if IsCensoredFile(p) || IsSidecarFile(p) {
					continue
				}
				ext := strings.ToLower(filepath.Ext(p))
				if ext == ".jpg" || ext == ".jpeg" || ext == ".png" || ext == ".webp" || ext == ".bmp" || ext == ".avif" || ext == ".gif" {
					rel, _ := filepath.Rel(canonicalRoot, p)
					candidateAbsPaths = append(candidateAbsPaths, p)
					candidateRelPaths = append(candidateRelPaths, filepath.ToSlash(rel))
				}
			}
		}
	}

	totalScanned := len(candidateAbsPaths)
	if totalScanned == 0 {
		return models.SortMediaByAspectsResponse{
			Success:           true,
			TotalScanned:      0,
			MatchedCount:      0,
			MovedCount:        0,
			TargetFolder:      cleanFolderName,
			TargetRelativeDir: targetRelDir,
			ElapsedMs:         float64(time.Since(t0).Milliseconds()),
		}, nil
	}

	EnsureSidecarRunning()

	confThresh := 0.15
	if req.ConfThreshold != nil && *req.ConfThreshold > 0 {
		confThresh = *req.ConfThreshold
	}

	// 4. Batch classify via sidecar
	const batchSize = 16
	var movedFiles []string
	matchedCount := 0
	movedCount := 0
	movedBoardMap := make(map[string]string)

	database, _ := db.GetVaultDb(canonicalRoot)

	for i := 0; i < totalScanned; i += batchSize {
		end := i + batchSize
		if end > totalScanned {
			end = totalScanned
		}

		batchAbs := candidateAbsPaths[i:end]
		batchRel := candidateRelPaths[i:end]

		// Build in-memory base64 payload
		var imagesPayload []map[string]interface{}
		for idx, absP := range batchAbs {
			if data, err := os.ReadFile(absP); err == nil {
				imagesPayload = append(imagesPayload, map[string]interface{}{
					"path":        batchRel[idx],
					"imageBase64": base64.StdEncoding.EncodeToString(data),
				})
			}
		}

		classifyPayload := map[string]interface{}{
			"files":  batchAbs,
			"images": imagesPayload,
			"conf":   confThresh,
		}
		bodyBytes, _ := json.Marshal(classifyPayload)

		ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
		httpReq, err := http.NewRequestWithContext(ctx, "POST", getCensorApiBaseUrl()+"/api/censor/classify", bytes.NewReader(bodyBytes))
		if err != nil {
			cancel()
			return models.SortMediaByAspectsResponse{}, fmt.Errorf("failed creating classification request: %w", err)
		}

		httpReq.Header.Set("Content-Type", "application/json")
		resp, errDo := censorClient.Do(httpReq)
		if errDo != nil {
			cancel()
			return models.SortMediaByAspectsResponse{}, fmt.Errorf("censor sidecar unreachable (%s): %w", getCensorApiBaseUrl(), errDo)
		}

		if resp.StatusCode != http.StatusOK {
			body, _ := io.ReadAll(resp.Body)
			resp.Body.Close()
			cancel()
			return models.SortMediaByAspectsResponse{}, fmt.Errorf("censor sidecar returned status %d: %s", resp.StatusCode, string(body))
		}

		var sidecarRes models.ClassifyResponse
		if errDecode := json.NewDecoder(resp.Body).Decode(&sidecarRes); errDecode != nil {
			resp.Body.Close()
			cancel()
			return models.SortMediaByAspectsResponse{}, fmt.Errorf("failed decoding classification response: %w", errDecode)
		}
		resp.Body.Close()
		cancel()

		// Map results by path
		classMap := make(map[string][]string)
		for _, item := range sidecarRes.Items {
			classMap[item.Path] = item.Classes
		}

		for idx, absP := range batchAbs {
			relP := batchRel[idx]
			classes, ok := classMap[relP]
			if !ok {
				classes = classMap[absP]
			}

			// Evaluate rule condition
			isMatch := evaluateAspectFilter(classes, req)
			if !isMatch {
				continue
			}

			matchedCount++

			// Perform MOVE operation
			filename := filepath.Base(absP)
			destPath := GetUniqueDestPath(targetDestDir, filename, absP)
			if destPath == absP {
				continue
			}

			// Move file
			moveOk := false
			if err := os.Rename(absP, destPath); err == nil {
				moveOk = true
			} else {
				if err := CopyFile(absP, destPath); err == nil {
					_ = os.Remove(absP)
					moveOk = true
				}
			}

			if moveOk {
				_ = RenameSidecar(absP, destPath)
				relNew, _ := filepath.Rel(canonicalRoot, destPath)
				slashNew := filepath.ToSlash(relNew)
				movedBoardMap[relP] = slashNew

				// Update SQLite database
				if database != nil {
					database.Exec("DELETE FROM media_items WHERE relative_path = ? OR relative_path = ?", relP, filepath.ToSlash(absP))

					tags := ExtractTagsFromPath(slashNew)
					tagsBytes, _ := json.Marshal(tags)
					mType := inferMediaType(filename)
					if srcInfo, err := os.Stat(destPath); err == nil {
						database.Exec(`
							INSERT INTO media_items (relative_path, type, size_bytes, tags_json, mtime_ms)
							VALUES (?, ?, ?, ?, ?)
							ON CONFLICT(relative_path) DO UPDATE SET
								type = excluded.type,
								size_bytes = excluded.size_bytes,
								tags_json = excluded.tags_json,
								mtime_ms = excluded.mtime_ms
						`, slashNew, mType, srcInfo.Size(), string(tagsBytes), srcInfo.ModTime().UnixMilli())
					}
				}

				movedFiles = append(movedFiles, slashNew)
				movedCount++
			}
		}
	}

	if len(movedBoardMap) > 0 {
		_, _ = UpdateBoardsMediaPaths(canonicalRoot, movedBoardMap)
	}

	return models.SortMediaByAspectsResponse{
		Success:           true,
		TotalScanned:      totalScanned,
		MatchedCount:      matchedCount,
		MovedCount:        movedCount,
		TargetFolder:      cleanFolderName,
		TargetRelativeDir: targetRelDir,
		MovedFiles:        movedFiles,
		ElapsedMs:         float64(time.Since(t0).Milliseconds()),
	}, nil
}
