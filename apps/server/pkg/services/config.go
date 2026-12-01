package services

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
)

type AppConfig struct {
	LastLibraryRoot string   `json:"lastLibraryRoot"`
	RecentLibraries []string `json:"recentLibraries"`
	Port            int      `json:"port"`
	Theme           string   `json:"theme"`
}

type SystemHealthInfo struct {
	Status             string     `json:"status"`
	Version            string     `json:"version"`
	Platform           string     `json:"platform"`
	Arch               string     `json:"arch"`
	ConfigDir          string     `json:"configDir"`
	DefaultLibraryRoot string     `json:"defaultLibraryRoot"`
	Binaries           BinaryInfo `json:"binaries"`
}

var (
	configMu sync.RWMutex
)

// GetConfigDir returns the OS-specific application configuration directory.
func GetConfigDir() string {
	// Explicit override: lets tests (and portable installs) keep config out of
	// the user's real profile directory.
	if override := strings.TrimSpace(os.Getenv("REFVAULT_CONFIG_DIR")); override != "" {
		_ = os.MkdirAll(override, 0755)
		return filepath.ToSlash(filepath.Clean(override))
	}

	var baseDir string
	if userConfig, err := os.UserConfigDir(); err == nil && userConfig != "" {
		baseDir = userConfig
	} else if home, err := os.UserHomeDir(); err == nil && home != "" {
		if runtime.GOOS == "windows" {
			baseDir = filepath.Join(home, "AppData", "Roaming")
		} else if runtime.GOOS == "darwin" {
			baseDir = filepath.Join(home, "Library", "Application Support")
		} else {
			baseDir = filepath.Join(home, ".config")
		}
	} else {
		baseDir = "."
	}

	appName := "reference-vault"
	if runtime.GOOS == "windows" || runtime.GOOS == "darwin" {
		appName = "ReferenceVault"
	}

	appDir := filepath.Join(baseDir, appName)
	_ = os.MkdirAll(appDir, 0755)
	return filepath.ToSlash(appDir)
}

// GetConfigFile returns the full path to config.json.
func GetConfigFile() string {
	return filepath.ToSlash(filepath.Join(GetConfigDir(), "config.json"))
}

// LoadConfig reads the application config from disk or returns default configuration.
func LoadConfig() (*AppConfig, error) {
	configMu.RLock()
	defer configMu.RUnlock()

	cfgPath := GetConfigFile()
	data, err := os.ReadFile(cfgPath)
	if err != nil {
		return &AppConfig{
			LastLibraryRoot: "",
			RecentLibraries: []string{},
			Port:            4320,
			Theme:           "system",
		}, nil
	}

	var cfg AppConfig
	if err := json.Unmarshal(data, &cfg); err != nil {
		return &AppConfig{
			LastLibraryRoot: "",
			RecentLibraries: []string{},
			Port:            4320,
			Theme:           "system",
		}, nil
	}

	if cfg.RecentLibraries == nil {
		cfg.RecentLibraries = []string{}
	}
	if cfg.Port == 0 {
		cfg.Port = 4320
	}

	return &cfg, nil
}

// SaveConfig persists the application config to disk.
func SaveConfig(cfg *AppConfig) error {
	configMu.Lock()
	defer configMu.Unlock()

	cfgPath := GetConfigFile()
	dir := filepath.Dir(cfgPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}

	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}

	return os.WriteFile(cfgPath, data, 0644)
}

// SetLastLibraryRoot updates and saves the last used library root.
func SetLastLibraryRoot(libraryRoot string) error {
	cleanPath := filepath.ToSlash(filepath.Clean(strings.TrimSpace(libraryRoot)))
	if cleanPath == "" {
		return nil
	}

	// Ensure target directory exists on disk
	_ = os.MkdirAll(cleanPath, 0755)

	cfg, err := LoadConfig()
	if err != nil {
		cfg = &AppConfig{Port: 4320}
	}

	cfg.LastLibraryRoot = cleanPath

	// Prepend to recent libraries if not already present or move to front
	newRecents := []string{cleanPath}
	for _, p := range cfg.RecentLibraries {
		if filepath.Clean(p) != cleanPath && len(newRecents) < 10 {
			newRecents = append(newRecents, p)
		}
	}
	cfg.RecentLibraries = newRecents

	// Automatically write .refvault.txt marker if path is on an external / secondary drive
	go GetDriveService().WriteMarkerIfExternal(cleanPath)

	return SaveConfig(cfg)
}

// GetDefaultLibraryRoot determines the library root based on env vars, saved config, or user home folder.
func GetDefaultLibraryRoot() string {
	// 1. Explicit environment variables (Docker container or custom runtime)
	if val := os.Getenv("DEFAULT_LIBRARY_PATH"); val != "" {
		return filepath.ToSlash(filepath.Clean(val))
	}
	if val := os.Getenv("LIBRARY_PATH"); val != "" {
		return filepath.ToSlash(filepath.Clean(val))
	}

	// 2. Saved config
	if cfg, err := LoadConfig(); err == nil && strings.TrimSpace(cfg.LastLibraryRoot) != "" {
		clean := filepath.ToSlash(filepath.Clean(cfg.LastLibraryRoot))
		if fi, err := os.Stat(clean); err == nil && fi.IsDir() {
			return clean
		}
		// If the configured path is currently offline, check if its external drive was remounted under a different letter
		if remounted, ok := GetDriveService().ResolveRemountedVault(clean); ok {
			_ = SetLastLibraryRoot(remounted)
			return remounted
		}
	}

	// 3. User Pictures / Documents / Home directory
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		candidates := []string{
			filepath.Join(home, "Pictures", "ReferenceVault"),
			filepath.Join(home, "Documents", "ReferenceVault"),
			filepath.Join(home, "ReferenceVault"),
		}
		for _, c := range candidates {
			clean := filepath.ToSlash(filepath.Clean(c))
			if fi, err := os.Stat(clean); err == nil && fi.IsDir() {
				return clean
			}
		}
		// Return preferred default directory even if not created yet
		return filepath.ToSlash(filepath.Clean(candidates[0]))
	}

	// 4. Fallback working directory ./library
	cwd, err := os.Getwd()
	if err == nil {
		return filepath.ToSlash(filepath.Clean(filepath.Join(cwd, "library")))
	}

	return "./library"
}

// GetSystemHealth returns comprehensive system and service health info.
func GetSystemHealth() SystemHealthInfo {
	return SystemHealthInfo{
		Status:             "ok",
		Version:            "0.2.0",
		Platform:           runtime.GOOS,
		Arch:               runtime.GOARCH,
		ConfigDir:          GetConfigDir(),
		DefaultLibraryRoot: GetDefaultLibraryRoot(),
		Binaries:           GetBinaryInfo(),
	}
}
