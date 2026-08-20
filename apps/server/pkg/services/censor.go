package services

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"

	"reference-vault/server/pkg/models"
)

var censoredSuffixRegex = regexp.MustCompile(`(_censored)+$`)

func GetCensoredOutputPath(filePath string) string {
	ext := filepath.Ext(filePath)
	nameWithoutExt := strings.TrimSuffix(filePath, ext)
	cleanBase := censoredSuffixRegex.ReplaceAllString(nameWithoutExt, "")
	return fmt.Sprintf("%s_censored%s", cleanBase, ext)
}

var (
	censorClient = &http.Client{
		Timeout: 60 * time.Second,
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
				if sidecarRes.CensoredBase64 != "" {
					if dec, err := base64.StdEncoding.DecodeString(sidecarRes.CensoredBase64); err == nil {
						_ = os.WriteFile(absOutput, dec, 0644)
					}
				}
				relOut, _ := filepath.Rel(canonicalRoot, absOutput)
				_ = SyncMediaCache(canonicalRoot)
				return models.CensorImageResponse{
					Success:              true,
					CensoredRelativePath: filepath.ToSlash(relOut),
					DetectionsCount:      sidecarRes.DetectionsCount,
					ElapsedMs:            sidecarRes.ElapsedMs,
					Style:                style,
				}, nil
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
		resp, err := censorClient.Do(httpReq)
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
				// Map each relative path to its target container output path
				outputPathMap := make(map[string]string)
				for i, absPath := range validFiles {
					relIn, _ := filepath.Rel(canonicalRoot, absPath)
					outputPathMap[filepath.ToSlash(relIn)] = validOutputs[i]
				}

				writtenCount := 0
				totalDets := 0
				for _, item := range sidecarRes.Items {
					if item.Success {
						if targetOut, exists := outputPathMap[item.Path]; exists {
							if item.CensoredBase64 != "" {
								if dec, err := base64.StdEncoding.DecodeString(item.CensoredBase64); err == nil {
									_ = os.WriteFile(targetOut, dec, 0644)
									writtenCount++
									totalDets += item.Detections
								}
							} else {
								writtenCount++
								totalDets += item.Detections
							}
						}
					}
				}

				if writtenCount > 0 {
					_ = SyncMediaCache(canonicalRoot)
					return models.BatchCensorResponse{
						Success:         true,
						ProcessedCount:  writtenCount,
						TotalDetections: totalDets,
						ElapsedMs:       sidecarRes.ElapsedMs,
					}, nil
				} else if sidecarRes.ProcessedCount > 0 {
					_ = SyncMediaCache(canonicalRoot)
					return models.BatchCensorResponse{
						Success:         true,
						ProcessedCount:  sidecarRes.ProcessedCount,
						TotalDetections: sidecarRes.TotalDetections,
						ElapsedMs:       sidecarRes.ElapsedMs,
					}, nil
				}
			}
		}
	}

	// Sequential fallback if sidecar fails
	processed := 0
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
			processed++
			dets += singleRes.DetectionsCount
		} else if err != nil {
			lastErr = err
		}
	}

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
		TotalDetections: dets,
		ElapsedMs:       float64(time.Since(t0).Milliseconds()),
	}, nil
}
