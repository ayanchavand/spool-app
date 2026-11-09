package services

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sync"
)

var (
	cachedFFmpegPath  string
	cachedFFprobePath string
	resolverMu        sync.RWMutex
)

// BinaryInfo provides status of external binaries.
type BinaryInfo struct {
	FFmpegPath       string `json:"ffmpegPath"`
	FFmpegAvailable  bool   `json:"ffmpegAvailable"`
	FFprobePath      string `json:"ffprobePath"`
	FFprobeAvailable bool   `json:"ffprobeAvailable"`
	Platform         string `json:"platform"`
	Arch             string `json:"arch"`
}

// FindExecutable searches for an executable by name across environment variables,
// executable sibling paths (Tauri sidecar/resources bundle), current working directory,
// and the system PATH.
func FindExecutable(name string) (string, error) {
	ext := ""
	if runtime.GOOS == "windows" {
		ext = ".exe"
	}
	binaryName := name + ext

	// 1. Check environment variable override (e.g. FFMPEG_PATH, FFPROBE_PATH)
	envKey := fmt.Sprintf("%s_PATH", filepath.Base(name))
	if envVal := os.Getenv(envKey); envVal != "" {
		if fi, err := os.Stat(envVal); err == nil && !fi.IsDir() {
			return envVal, nil
		}
	}

	// 2. Check paths relative to current running executable
	if execPath, err := os.Executable(); err == nil {
		execDir := filepath.Dir(execPath)
		candidates := []string{
			filepath.Join(execDir, binaryName),
			filepath.Join(execDir, "bin", binaryName),
			filepath.Join(execDir, "resources", "bin", binaryName),
			filepath.Join(execDir, "resources", binaryName),
			// macOS .app bundle structure: <App>.app/Contents/MacOS/exec -> <App>.app/Contents/Resources/bin
			filepath.Join(execDir, "..", "Resources", "bin", binaryName),
			filepath.Join(execDir, "..", "Resources", binaryName),
			filepath.Join(execDir, "..", "bin", binaryName),
			filepath.Join(execDir, "..", "resources", "bin", binaryName),
			filepath.Join(execDir, "..", binaryName),
		}

		for _, candidate := range candidates {
			cleanCandidate := filepath.Clean(candidate)
			if fi, err := os.Stat(cleanCandidate); err == nil && !fi.IsDir() {
				return cleanCandidate, nil
			}
		}
	}

	// 3. Check paths relative to current working directory and walk up parent directories
	if cwd, err := os.Getwd(); err == nil {
		curr := cwd
		for i := 0; i < 6; i++ {
			candidates := []string{
				filepath.Join(curr, binaryName),
				filepath.Join(curr, "bin", binaryName),
				filepath.Join(curr, "resources", "bin", binaryName),
				filepath.Join(curr, "resources", binaryName),
				filepath.Join(curr, "apps", "desktop", "src-tauri", "resources", "bin", binaryName),
			}
			for _, candidate := range candidates {
				cleanCandidate := filepath.Clean(candidate)
				if fi, err := os.Stat(cleanCandidate); err == nil && !fi.IsDir() {
					return cleanCandidate, nil
				}
			}
			parent := filepath.Dir(curr)
			if parent == curr {
				break
			}
			curr = parent
		}
	}

	// 4. Check system PATH
	if lookedUp, err := exec.LookPath(binaryName); err == nil {
		return lookedUp, nil
	}
	if ext != "" {
		if lookedUp, err := exec.LookPath(name); err == nil {
			return lookedUp, nil
		}
	}

	return "", fmt.Errorf("executable %q not found in bundle, environment, or system PATH", binaryName)
}

// GetFFmpegPath returns the resolved path to ffmpeg. Fallbacks to "ffmpeg" if not found.
func GetFFmpegPath() string {
	resolverMu.RLock()
	if cachedFFmpegPath != "" {
		p := cachedFFmpegPath
		resolverMu.RUnlock()
		return p
	}
	resolverMu.RUnlock()

	resolverMu.Lock()
	defer resolverMu.Unlock()

	if cachedFFmpegPath != "" {
		return cachedFFmpegPath
	}

	p, err := FindExecutable("ffmpeg")
	if err != nil {
		cachedFFmpegPath = "ffmpeg"
	} else {
		cachedFFmpegPath = p
	}
	return cachedFFmpegPath
}

// GetFFprobePath returns the resolved path to ffprobe. Fallbacks to "ffprobe" if not found.
func GetFFprobePath() string {
	resolverMu.RLock()
	if cachedFFprobePath != "" {
		p := cachedFFprobePath
		resolverMu.RUnlock()
		return p
	}
	resolverMu.RUnlock()

	resolverMu.Lock()
	defer resolverMu.Unlock()

	if cachedFFprobePath != "" {
		return cachedFFprobePath
	}

	p, err := FindExecutable("ffprobe")
	if err != nil {
		cachedFFprobePath = "ffprobe"
	} else {
		cachedFFprobePath = p
	}
	return cachedFFprobePath
}

// IsFFmpegAvailable checks if ffmpeg can be executed successfully.
func IsFFmpegAvailable() bool {
	ffmpeg := GetFFmpegPath()
	cmd := exec.Command(ffmpeg, "-version")
	return cmd.Run() == nil
}

// IsFFprobeAvailable checks if ffprobe can be executed successfully.
func IsFFprobeAvailable() bool {
	ffprobe := GetFFprobePath()
	cmd := exec.Command(ffprobe, "-version")
	return cmd.Run() == nil
}

// GetBinaryInfo returns current binary resolution status.
func GetBinaryInfo() BinaryInfo {
	ffmpegPath := GetFFmpegPath()
	ffprobePath := GetFFprobePath()

	return BinaryInfo{
		FFmpegPath:       ffmpegPath,
		FFmpegAvailable:  IsFFmpegAvailable(),
		FFprobePath:      ffprobePath,
		FFprobeAvailable: IsFFprobeAvailable(),
		Platform:         runtime.GOOS,
		Arch:             runtime.GOARCH,
	}
}
