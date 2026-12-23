package services

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"

	"reference-vault/server/pkg/models"
)

type AppConfig struct {
	// ProjectsRoot is the folder that holds projects (one subfolder each).
	ProjectsRoot string `json:"projectsRoot"`
	// ActiveProject is the project last opened.
	ActiveProject string `json:"activeProject"`
	// LastLibraryRoot is the pre-split field. It used to hold either the
	// projects folder or a project; LoadConfig migrates it into the two fields
	// above and it is mirrored from ActiveProject for older clients.
	LastLibraryRoot string   `json:"lastLibraryRoot"`
	RecentLibraries []string `json:"recentLibraries"`
	// DriveID is the drive_id in the marker file of the drive holding
	// ProjectsRoot. It tells a drive that came back under another letter from
	// a different drive with the same folder names.
	DriveID string `json:"driveId,omitempty"`
	Port    int    `json:"port"`
	Theme   string `json:"theme"`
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

func defaultConfig() *AppConfig {
	return &AppConfig{RecentLibraries: []string{}, Port: 4320, Theme: "system"}
}

// LoadConfig reads the application config from disk or returns default configuration.
func LoadConfig() (*AppConfig, error) {
	configMu.RLock()
	defer configMu.RUnlock()
	cfg, err := readConfigLocked()
	if err != nil {
		return defaultConfig(), nil
	}
	return cfg, nil
}

func parseConfig(data []byte) (*AppConfig, error) {
	var cfg AppConfig
	if err := json.Unmarshal(data, &cfg); err != nil {
		return nil, err
	}
	return &cfg, nil
}

// readConfigLocked reads config.json, falling back to the last good copy when
// the file is damaged. A missing file is a fresh config; any other read error
// is returned, so a caller never saves defaults over settings it could not read.
func readConfigLocked() (*AppConfig, error) {
	cfgPath := GetConfigFile()
	data, err := os.ReadFile(cfgPath)
	if os.IsNotExist(err) {
		return defaultConfig(), nil
	}
	if err != nil {
		return nil, err
	}
	cfg, err := parseConfig(data)
	if err != nil {
		cfg = defaultConfig()
		if backup, readErr := os.ReadFile(cfgPath + ".bak"); readErr == nil {
			if restored, parseErr := parseConfig(backup); parseErr == nil {
				cfg = restored
			}
		}
	}
	if cfg.RecentLibraries == nil {
		cfg.RecentLibraries = []string{}
	}
	if cfg.Port == 0 {
		cfg.Port = 4320
	}
	migrateLibraryRoot(cfg)
	return cfg, nil
}

// migrateLibraryRoot fills ProjectsRoot / ActiveProject from the old single
// LastLibraryRoot field. A saved path that is itself a project becomes the
// active project (and its parent the projects folder, unless already set);
// any other path is the projects folder.
func migrateLibraryRoot(cfg *AppConfig) {
	last := strings.TrimSpace(cfg.LastLibraryRoot)
	if last == "" || (cfg.ProjectsRoot != "" && cfg.ActiveProject != "") {
		return
	}
	clean := filepath.ToSlash(filepath.Clean(last))
	if IsProjectDir(clean) {
		if cfg.ActiveProject == "" {
			cfg.ActiveProject = clean
		}
		if cfg.ProjectsRoot == "" {
			cfg.ProjectsRoot = filepath.ToSlash(filepath.Dir(clean))
		}
		return
	}
	if cfg.ProjectsRoot == "" {
		cfg.ProjectsRoot = clean
	}
}

// SaveConfig replaces the application config on disk. To change some fields of
// the current config use UpdateConfig, which cannot lose a concurrent change.
func SaveConfig(cfg *AppConfig) error {
	configMu.Lock()
	defer configMu.Unlock()
	return writeConfigLocked(cfg)
}

// UpdateConfig loads the config, applies change and saves it under one lock.
// Nothing is saved when change returns an error.
func UpdateConfig(change func(cfg *AppConfig) error) error {
	configMu.Lock()
	defer configMu.Unlock()
	cfg, err := readConfigLocked()
	if err != nil {
		return err
	}
	if err := change(cfg); err != nil {
		return err
	}
	return writeConfigLocked(cfg)
}

// writeConfigLocked saves atomically. The previous file is kept as .bak, or as
// .corrupt when it cannot be parsed, so no save ever destroys settings.
func writeConfigLocked(cfg *AppConfig) error {
	cfgPath := GetConfigFile()
	if err := os.MkdirAll(filepath.Dir(cfgPath), 0755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	if old, readErr := os.ReadFile(cfgPath); readErr == nil {
		if string(old) == string(data) {
			return nil
		}
		keepAs := cfgPath + ".bak"
		if _, parseErr := parseConfig(old); parseErr != nil {
			keepAs = cfgPath + ".corrupt"
		}
		if err := WriteFileAtomic(keepAs, old, 0644); err != nil {
			return err
		}
	}
	return WriteFileAtomic(cfgPath, data, 0644)
}

func cleanConfigPath(p string) string {
	p = strings.TrimSpace(p)
	if p == "" {
		return ""
	}
	return filepath.ToSlash(filepath.Clean(p))
}

// Errors for paths that cannot be stored in the config.
var (
	ErrNotAProject  = errors.New("this folder is not a project, or it no longer exists")
	ErrDriveOffline = errors.New("the drive holding this folder is not connected")
	ErrNotAFolder   = errors.New("this path is not a folder")
)

// SetActiveProject records the project last opened and moves it to the front
// of the recent list. The path must be an existing project: a path on an
// unplugged drive is refused, and never recreated on the system disk.
func SetActiveProject(projectPath string) error {
	cleanPath := cleanConfigPath(projectPath)
	if cleanPath == "" {
		return nil
	}
	if !PathDriveOnline(cleanPath) {
		return fmt.Errorf("%w: %s", ErrDriveOffline, cleanPath)
	}
	if !IsProjectDir(cleanPath) {
		return fmt.Errorf("%w: %s", ErrNotAProject, cleanPath)
	}

	// The marker on an external drive remembers the last project opened there.
	GetDriveService().WriteMarkerIfExternal(cleanPath)

	return UpdateConfig(func(cfg *AppConfig) error {
		cfg.ActiveProject = cleanPath
		cfg.LastLibraryRoot = cleanPath
		// The workspace follows the active project: when the current projects
		// folder does not list it (another drive, or nested too deep), the
		// workspace moves to the folder that holds it.
		if cfg.ProjectsRoot == "" || !listsProject(FindProjects(cfg.ProjectsRoot), cleanPath) {
			cfg.ProjectsRoot = filepath.ToSlash(filepath.Dir(cleanPath))
		}
		cfg.DriveID = driveIDForPath(cfg.ProjectsRoot)

		// Recents that are gone for good are dropped; those on an unplugged
		// drive are kept.
		recents := []string{cleanPath}
		for _, p := range cfg.RecentLibraries {
			if len(recents) == 10 {
				break
			}
			if SamePath(p, cleanPath) || (PathDriveOnline(p) && !IsProjectDir(p)) {
				continue
			}
			recents = append(recents, p)
		}
		cfg.RecentLibraries = recents
		return nil
	})
}

// SetProjectsRoot records the folder that holds projects. It may not exist yet
// (an empty drive's future workspace) and is never created here, but its drive
// must be connected.
func SetProjectsRoot(root string) error {
	cleanPath := cleanConfigPath(root)
	if cleanPath == "" {
		return nil
	}
	if !PathDriveOnline(cleanPath) {
		return fmt.Errorf("%w: %s", ErrDriveOffline, cleanPath)
	}
	if info, err := os.Stat(cleanPath); err == nil && !info.IsDir() {
		return fmt.Errorf("%w: %s", ErrNotAFolder, cleanPath)
	}
	return UpdateConfig(func(cfg *AppConfig) error {
		cfg.ProjectsRoot = cleanPath
		cfg.DriveID = driveIDForPath(cleanPath)
		return nil
	})
}

// SetLastLibraryRoot handles the pre-split setting from older clients: a
// project path selects that project, any other path sets the projects folder.
func SetLastLibraryRoot(libraryRoot string) error {
	cleanPath := cleanConfigPath(libraryRoot)
	if cleanPath == "" {
		return nil
	}
	if IsProjectDir(cleanPath) {
		return SetActiveProject(cleanPath)
	}
	return SetProjectsRoot(cleanPath)
}

// GetProjectsRoot returns the folder that holds projects. It never creates it.
func GetProjectsRoot() string {
	root, _ := ResolveProjectsRoot()
	return root
}

// ResolveProjectsRoot returns the folder that holds projects: from the
// environment (Docker), the saved config (following an external drive that came
// back under another letter), or the default folder in the user's home.
// offline is true when the saved folder is on a drive that is not connected:
// the root is then only a stand-in, and the saved config must be left alone so
// the workspace returns with the drive.
func ResolveProjectsRoot() (root string, offline bool) {
	// 1. Explicit environment variables (Docker container or custom runtime)
	if val := os.Getenv("DEFAULT_LIBRARY_PATH"); val != "" {
		return filepath.ToSlash(filepath.Clean(val)), false
	}
	if val := os.Getenv("LIBRARY_PATH"); val != "" {
		return filepath.ToSlash(filepath.Clean(val)), false
	}

	// 2. Saved config
	if cfg, err := LoadConfig(); err == nil && strings.TrimSpace(cfg.ProjectsRoot) != "" {
		clean := cleanConfigPath(cfg.ProjectsRoot)
		if fi, err := os.Stat(clean); err == nil && fi.IsDir() {
			return clean, false
		}
		if followed, ok := followRemountedDrive(clean); ok {
			return followed, false
		}
		if !PathDriveOnline(clean) {
			return DefaultLocalProjectsRoot(), true
		}
		// The drive is there but has no such folder yet: it simply has no
		// projects. Never show another drive's projects in its place.
		if isDriveRemovableOrExternal(ExtractDriveRoot(clean)) {
			return clean, false
		}
	}

	return DefaultLocalProjectsRoot(), false
}

// followRemountedDrive looks for the drive that held root under another letter
// or mount point and, when found, moves every saved path on it along.
func followRemountedDrive(root string) (string, bool) {
	cfg, err := LoadConfig()
	if err != nil {
		return "", false
	}
	oldDrive := ExtractDriveRoot(root)
	newDrive, ok := GetDriveService().findRemountedDrive(cfg, oldDrive)
	if !ok {
		return "", false
	}
	moved := rebasePath(root, oldDrive, newDrive)
	err = UpdateConfig(func(cfg *AppConfig) error {
		cfg.ProjectsRoot = rebasePath(cfg.ProjectsRoot, oldDrive, newDrive)
		cfg.ActiveProject = rebasePath(cfg.ActiveProject, oldDrive, newDrive)
		cfg.LastLibraryRoot = rebasePath(cfg.LastLibraryRoot, oldDrive, newDrive)
		for i, p := range cfg.RecentLibraries {
			cfg.RecentLibraries[i] = rebasePath(p, oldDrive, newDrive)
		}
		return nil
	})
	return moved, err == nil
}

// rebasePath moves path from one drive root to another; paths elsewhere are
// returned unchanged.
func rebasePath(path, oldRoot, newRoot string) string {
	if path == "" || !pathWithin(oldRoot, path) {
		return path
	}
	rel, err := filepath.Rel(filepath.FromSlash(oldRoot), filepath.FromSlash(path))
	if err != nil {
		return path
	}
	return filepath.ToSlash(filepath.Join(newRoot, rel))
}

// LastProjectIn returns the entry of projects that was opened most recently,
// from the saved config or the marker on the projects' drive, or "".
func LastProjectIn(root string, projects []models.ProjectInfo) string {
	var candidates []string
	if cfg, err := LoadConfig(); err == nil {
		candidates = append([]string{cfg.ActiveProject}, cfg.RecentLibraries...)
	}
	if m, err := readMarkerFile(ExtractDriveRoot(root)); err == nil {
		candidates = append(candidates, m.target)
	}
	for _, c := range candidates {
		for _, p := range projects {
			if c != "" && SamePath(c, p.Path) {
				return p.Path
			}
		}
	}
	return ""
}

// DefaultLocalProjectsRoot is the workspace on this computer: the first
// existing ReferenceVault folder in the user's home, else the preferred
// default. It never creates it.
func DefaultLocalProjectsRoot() string {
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

// GetDefaultLibraryRoot is the pre-split name of GetProjectsRoot.
func GetDefaultLibraryRoot() string { return GetProjectsRoot() }

// GetSystemHealth returns comprehensive system and service health info.
func GetSystemHealth() SystemHealthInfo {
	return SystemHealthInfo{
		Status:             "ok",
		Version:            "0.2.0",
		Platform:           runtime.GOOS,
		Arch:               runtime.GOARCH,
		ConfigDir:          GetConfigDir(),
		DefaultLibraryRoot: GetProjectsRoot(),
		Binaries:           GetBinaryInfo(),
	}
}

// pathWithin reports whether path is root itself or inside it.
func pathWithin(root, path string) bool {
	r := filepath.Clean(filepath.FromSlash(root))
	p := filepath.Clean(filepath.FromSlash(path))
	if runtime.GOOS == "windows" {
		r, p = strings.ToLower(r), strings.ToLower(p)
	}
	if r == p {
		return true
	}
	rel, err := filepath.Rel(r, p)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

// SamePath reports whether two paths name the same folder, ignoring case on Windows.
func SamePath(a, b string) bool { return pathWithin(a, b) && pathWithin(b, a) }
