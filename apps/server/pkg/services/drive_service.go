package services

import (
	"bufio"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
)

const (
	MarkerFileName = ".refvault.txt"
	FallbackMarker = "refvault.txt"
)

var (
	driveServiceInstance *DriveService
	driveServiceOnce     sync.Once
)

// DriveService coordinates drive scanning, marker file I/O, and event broadcasting.
type DriveService struct {
	mu          sync.RWMutex
	subscribers map[chan models.DriveEvent]struct{}
	isListening bool
	lastDrives  map[string]bool
	lastVaults  map[string]string
	stopPolling chan struct{}
}

// GetDriveService returns the singleton instance of DriveService.
func GetDriveService() *DriveService {
	driveServiceOnce.Do(func() {
		driveServiceInstance = &DriveService{
			subscribers: make(map[chan models.DriveEvent]struct{}),
			lastDrives:  make(map[string]bool),
			lastVaults:  make(map[string]string),
		}
	})
	return driveServiceInstance
}

// SubscribeDriveEvents registers an SSE / event subscriber channel.
func (s *DriveService) SubscribeDriveEvents() (<-chan models.DriveEvent, func()) {
	s.mu.Lock()
	defer s.mu.Unlock()

	ch := make(chan models.DriveEvent, 16)
	s.subscribers[ch] = struct{}{}

	unsubscribe := func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		if _, ok := s.subscribers[ch]; ok {
			delete(s.subscribers, ch)
			close(ch)
		}
	}

	return ch, unsubscribe
}

// BroadcastDriveEvent sends an event to all active subscribers.
func (s *DriveService) BroadcastDriveEvent(event models.DriveEvent) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	for ch := range s.subscribers {
		select {
		case ch <- event:
		default:
			// Buffer full, drop non-blocking to prevent stalling
		}
	}
}

// SetListening sets the listener status flag.
func (s *DriveService) SetListening(listening bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.isListening = listening
}

// IsListening returns whether native OS drive listening is active.
func (s *DriveService) IsListening() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.isListening
}

// ExtractDriveRoot returns the root drive directory for a given path (e.g. "E:\" on Windows or "/" on Unix).
func ExtractDriveRoot(path string) string {
	clean := filepath.Clean(path)
	vol := filepath.VolumeName(clean)
	if vol != "" {
		return filepath.ToSlash(vol + string(filepath.Separator))
	}
	// For Unix or relative paths
	if strings.HasPrefix(clean, "/") {
		return "/"
	}
	return ""
}

// IsBlacklistedDrive returns true if the drive is C: (or the OS system drive).
// The C: drive is strictly blacklisted from marker writes and external drive detection.
func IsBlacklistedDrive(driveRoot string) bool {
	clean := strings.ToUpper(filepath.Clean(driveRoot))
	clean = strings.ReplaceAll(clean, "\\", "/")
	vol := strings.ToUpper(filepath.VolumeName(clean))

	// Strictly blacklist C:
	if vol == "C:" || clean == "C:" || strings.HasPrefix(clean, "C:/") || strings.HasPrefix(clean, "C:") {
		return true
	}

	// Also blacklist OS system drive if defined
	systemDrive := strings.ToUpper(os.Getenv("SystemDrive"))
	if systemDrive != "" {
		systemDrive = strings.ReplaceAll(systemDrive, "\\", "/")
		if vol == systemDrive || clean == systemDrive || strings.HasPrefix(clean, systemDrive) {
			return true
		}
	}

	return false
}

// ComputeRelativeVaultPath calculates the vault path relative to the drive root.
func ComputeRelativeVaultPath(driveRoot, vaultPath string) string {
	cleanDrive := filepath.Clean(driveRoot)
	cleanVault := filepath.Clean(vaultPath)

	rel, err := filepath.Rel(cleanDrive, cleanVault)
	if err != nil || strings.HasPrefix(rel, "..") {
		return filepath.ToSlash(cleanVault)
	}
	return filepath.ToSlash(rel)
}

// WriteMarker writes the .refvault.txt marker file to the drive root with strict blacklist enforcement.
func (s *DriveService) WriteMarker(vaultPath string) (*models.DetectedVault, error) {
	return s.WriteMarkerEx(vaultPath, true)
}

// WriteMarkerEx writes the marker file, with optional blacklist checking for testing.
func (s *DriveService) WriteMarkerEx(vaultPath string, enforceBlacklist bool) (*models.DetectedVault, error) {
	driveRoot := ExtractDriveRoot(vaultPath)
	if driveRoot == "" {
		return nil, fmt.Errorf("could not determine drive root for path: %s", vaultPath)
	}

	if enforceBlacklist && IsBlacklistedDrive(driveRoot) {
		return nil, fmt.Errorf("drive %s is blacklisted (C: drive is protected)", driveRoot)
	}

	relPath := ComputeRelativeVaultPath(driveRoot, vaultPath)
	if relPath == "" || relPath == "." {
		return nil, fmt.Errorf("vault path cannot be the root of the drive")
	}

	markerPath := filepath.Join(driveRoot, MarkerFileName)
	content := fmt.Sprintf("# Reference Vault Drive Pointer\nversion=1\nvault_path=%s\n", relPath)

	if err := os.WriteFile(markerPath, []byte(content), 0644); err != nil {
		return nil, fmt.Errorf("failed to write marker file to %s: %w", markerPath, err)
	}

	// Set hidden attribute on Windows so it doesn't clutter drive root
	setHiddenFile(markerPath)

	isRemovable := isDriveRemovableOrExternal(driveRoot)
	label := getDriveLabel(driveRoot)

	return &models.DetectedVault{
		DriveRoot:    filepath.ToSlash(driveRoot),
		VaultPath:    filepath.ToSlash(filepath.Clean(vaultPath)),
		RelativePath: relPath,
		DriveLabel:   label,
		IsRemovable:  isRemovable,
	}, nil
}

// ReadMarker reads and parses the marker file on the specified drive root with strict blacklist enforcement.
func (s *DriveService) ReadMarker(driveRoot string) (*models.DetectedVault, error) {
	return s.ReadMarkerEx(driveRoot, true)
}

// ReadMarkerEx reads and parses the marker file with optional blacklist checking.
func (s *DriveService) ReadMarkerEx(driveRoot string, enforceBlacklist bool) (*models.DetectedVault, error) {
	if enforceBlacklist && IsBlacklistedDrive(driveRoot) {
		return nil, fmt.Errorf("drive %s is blacklisted (C: drive is protected)", driveRoot)
	}

	cleanRoot := filepath.Clean(driveRoot)
	markerCandidates := []string{
		filepath.Join(cleanRoot, MarkerFileName),
		filepath.Join(cleanRoot, MarkerFileName+".txt"), // catches Windows Notepad .refvault.txt.txt
		filepath.Join(cleanRoot, FallbackMarker),
		filepath.Join(cleanRoot, FallbackMarker+".txt"),  // catches refvault.txt.txt
		filepath.Join(cleanRoot, ".refvault"),
		filepath.Join(cleanRoot, "refvault"),
	}

	var markerPath string
	for _, candidate := range markerCandidates {
		if fi, err := os.Stat(candidate); err == nil && !fi.IsDir() {
			markerPath = candidate
			break
		}
	}

	if markerPath == "" {
		return nil, fmt.Errorf("no refvault marker found on %s", driveRoot)
	}

	file, err := os.Open(markerPath)
	if err != nil {
		return nil, err
	}
	defer file.Close()

	var relPath string
	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if strings.HasPrefix(line, "vault_path=") {
			relPath = strings.TrimSpace(strings.TrimPrefix(line, "vault_path="))
			break
		} else if relPath == "" {
			// First non-comment line fallback
			relPath = line
		}
	}

	if err := scanner.Err(); err != nil {
		return nil, err
	}

	if relPath == "" {
		return nil, fmt.Errorf("empty vault path in marker file %s", markerPath)
	}

	// Resolve target vault path
	targetVaultPath := filepath.Join(cleanRoot, filepath.FromSlash(relPath))
	fi, err := os.Stat(targetVaultPath)
	if err != nil || !fi.IsDir() {
		return nil, fmt.Errorf("vault folder specified in marker does not exist: %s", targetVaultPath)
	}

	isRemovable := isDriveRemovableOrExternal(driveRoot)
	label := getDriveLabel(driveRoot)

	return &models.DetectedVault{
		DriveRoot:    filepath.ToSlash(cleanRoot),
		VaultPath:    filepath.ToSlash(filepath.Clean(targetVaultPath)),
		RelativePath: filepath.ToSlash(relPath),
		DriveLabel:   label,
		IsRemovable:  isRemovable,
	}, nil
}

// FindVaultsOnDrive scans a drive for an explicit marker or any vault project folder structures.
func (s *DriveService) FindVaultsOnDrive(driveRoot string) (*models.DetectedVault, []models.ProjectInfo) {
	return s.FindVaultsOnDriveEx(driveRoot, true)
}

// FindVaultsOnDriveEx scans a drive with optional blacklist enforcement.
func (s *DriveService) FindVaultsOnDriveEx(driveRoot string, enforceBlacklist bool) (*models.DetectedVault, []models.ProjectInfo) {
	if enforceBlacklist && IsBlacklistedDrive(driveRoot) {
		return nil, nil
	}

	cleanRoot := filepath.Clean(driveRoot)
	isRemovable := isDriveRemovableOrExternal(cleanRoot)
	label := getDriveLabel(cleanRoot)

	var detectedProjects []models.ProjectInfo
	seenProjects := make(map[string]bool)

	// 1. Check if marker file exists
	primaryVault, _ := s.ReadMarkerEx(cleanRoot, enforceBlacklist)
	if primaryVault != nil {
		projName := filepath.Base(primaryVault.VaultPath)
		if projName == "" || projName == "/" || projName == "\\" || strings.HasSuffix(projName, ":") {
			if label != "" {
				projName = label
			} else {
				projName = "Vault (" + strings.TrimSuffix(filepath.ToSlash(cleanRoot), "/") + ")"
			}
		}
		pInfo := models.ProjectInfo{
			Name: projName,
			Path: primaryVault.VaultPath,
		}
		detectedProjects = append(detectedProjects, pInfo)
		seenProjects[strings.ToLower(primaryVault.VaultPath)] = true
	}

	// 2. Check if drive root itself has refvault_videos or refvault_media
	rootHasVideos := false
	if fi, err := os.Stat(filepath.Join(cleanRoot, "refvault_videos")); err == nil && fi.IsDir() {
		rootHasVideos = true
	} else if fi, err := os.Stat(filepath.Join(cleanRoot, "refVault_Videos")); err == nil && fi.IsDir() {
		rootHasVideos = true
	} else if fi, err := os.Stat(filepath.Join(cleanRoot, "refvault_media")); err == nil && fi.IsDir() {
		rootHasVideos = true
	}

	if rootHasVideos {
		rootCleanSlash := filepath.ToSlash(cleanRoot)
		if !seenProjects[strings.ToLower(rootCleanSlash)] {
			name := label
			if name == "" {
				name = filepath.Base(cleanRoot)
				if name == "" || name == "/" || name == "\\" || strings.HasSuffix(name, ":") {
					name = "Vault (" + strings.TrimSuffix(rootCleanSlash, "/") + ")"
				}
			}
			detectedProjects = append(detectedProjects, models.ProjectInfo{
				Name: name,
				Path: rootCleanSlash,
			})
			seenProjects[strings.ToLower(rootCleanSlash)] = true
		}
	}

	// 3. Scan 1-level deep subdirectories for vault projects
	entries, err := os.ReadDir(cleanRoot)
	if err == nil {
		for _, entry := range entries {
			if !entry.IsDir() {
				continue
			}
			name := entry.Name()
			if strings.HasPrefix(name, "$") || strings.HasPrefix(name, ".") ||
				strings.EqualFold(name, "System Volume Information") ||
				strings.EqualFold(name, "node_modules") ||
				strings.EqualFold(name, "Recovery") ||
				strings.EqualFold(name, "refvault_videos") ||
				strings.EqualFold(name, "refvault_media") {
				continue
			}

			subDirPath := filepath.Join(cleanRoot, name)
			subDirSlash := filepath.ToSlash(subDirPath)
			if seenProjects[strings.ToLower(subDirSlash)] {
				continue
			}

			isProject := false
			// Check for refvault_videos, refvault_media, library.json, or .refvault.txt
			if fi, err := os.Stat(filepath.Join(subDirPath, "refvault_videos")); err == nil && fi.IsDir() {
				isProject = true
			} else if fi, err := os.Stat(filepath.Join(subDirPath, "refVault_Videos")); err == nil && fi.IsDir() {
				isProject = true
			} else if fi, err := os.Stat(filepath.Join(subDirPath, "refvault_media")); err == nil && fi.IsDir() {
				isProject = true
			} else if fi, err := os.Stat(filepath.Join(subDirPath, "library.json")); err == nil && !fi.IsDir() {
				isProject = true
			} else if fi, err := os.Stat(filepath.Join(subDirPath, MarkerFileName)); err == nil && !fi.IsDir() {
				isProject = true
			}

			if isProject {
				detectedProjects = append(detectedProjects, models.ProjectInfo{
					Name: name,
					Path: subDirSlash,
				})
				seenProjects[strings.ToLower(subDirSlash)] = true
			}
		}
	}

	if primaryVault == nil && len(detectedProjects) > 0 {
		firstProj := detectedProjects[0]
		primaryVault = &models.DetectedVault{
			DriveRoot:    filepath.ToSlash(cleanRoot),
			VaultPath:    firstProj.Path,
			RelativePath: ComputeRelativeVaultPath(cleanRoot, firstProj.Path),
			DriveLabel:   label,
			IsRemovable:  isRemovable,
			Projects:     detectedProjects,
		}
	} else if primaryVault != nil {
		primaryVault.Projects = detectedProjects
		primaryVault.DriveLabel = label
	}

	return primaryVault, detectedProjects
}

// ScanDrives scans all connected drive roots and returns connected drives and detected vaults.
func (s *DriveService) ScanDrives() ([]string, []models.ConnectedDriveInfo, []models.DetectedVault, error) {
	driveRoots := getAvailableDriveRoots()
	var detected []models.DetectedVault
	var connected []models.ConnectedDriveInfo
	var filteredRoots []string

	for _, root := range driveRoots {
		if IsBlacklistedDrive(root) {
			continue
		}
		filteredRoots = append(filteredRoots, root)

		isRemovable := isDriveRemovableOrExternal(root)
		label := getDriveLabel(root)

		vault, projects := s.FindVaultsOnDrive(root)
		hasVault := vault != nil
		vaultPath := ""
		if vault != nil {
			detected = append(detected, *vault)
			vaultPath = vault.VaultPath
		}

		connected = append(connected, models.ConnectedDriveInfo{
			DriveRoot:   filepath.ToSlash(root),
			DriveLabel:  label,
			IsRemovable: isRemovable,
			HasVault:    hasVault,
			VaultPath:   vaultPath,
			Projects:    projects,
		})
	}

	return filteredRoots, connected, detected, nil
}

// WriteMarkerIfExternal checks if the given path is on an external or non-system drive,
// and if so, writes the marker file silently.
func (s *DriveService) WriteMarkerIfExternal(vaultPath string) {
	if strings.TrimSpace(vaultPath) == "" {
		return
	}
	driveRoot := ExtractDriveRoot(vaultPath)
	if driveRoot == "" || IsBlacklistedDrive(driveRoot) {
		return
	}

	if isDriveRemovableOrExternal(driveRoot) {
		_, _ = s.WriteMarker(vaultPath)
	}
}

// ResolveRemountedVault checks if a missing vault was remounted on another drive.
// If the vault path exists as-is, it returns (path, false).
// If missing, it scans all drives for a matching relative vault path.
func (s *DriveService) ResolveRemountedVault(currentPath string) (string, bool) {
	cleanCurrent := filepath.Clean(currentPath)
	if fi, err := os.Stat(cleanCurrent); err == nil && fi.IsDir() {
		return filepath.ToSlash(cleanCurrent), false
	}

	// Path is currently inaccessible. Check if any connected drive has a marker matching this relative path
	driveRoot := ExtractDriveRoot(currentPath)
	if IsBlacklistedDrive(driveRoot) {
		return currentPath, false
	}

	relPath := ComputeRelativeVaultPath(driveRoot, currentPath)
	if relPath == "" || relPath == "." {
		return currentPath, false
	}

	_, _, detected, err := s.ScanDrives()
	if err != nil {
		return currentPath, false
	}

	for _, vault := range detected {
		if strings.EqualFold(vault.RelativePath, relPath) {
			return vault.VaultPath, true
		}
	}

	return currentPath, false
}

// OnDriveArrival handles detection when a drive is attached.
func (s *DriveService) OnDriveArrival(driveRoot string) {
	if IsBlacklistedDrive(driveRoot) {
		return
	}

	cleanRoot := filepath.ToSlash(filepath.Clean(driveRoot))
	label := getDriveLabel(cleanRoot)
	vault, projects := s.FindVaultsOnDrive(driveRoot)

	s.BroadcastDriveEvent(models.DriveEvent{
		Type:       "drive_connected",
		Drive:      cleanRoot,
		DriveLabel: label,
		Vault:      vault,
		Projects:   projects,
	})
}

// OnDriveRemoval handles detection when a drive is detached.
func (s *DriveService) OnDriveRemoval(driveRoot string) {
	if IsBlacklistedDrive(driveRoot) {
		return
	}

	cleanRoot := filepath.ToSlash(filepath.Clean(driveRoot))
	s.mu.Lock()
	if s.lastVaults != nil {
		delete(s.lastVaults, cleanRoot)
	}
	s.mu.Unlock()

	// Evict and cleanly close cached *sql.DB instances on this detached drive
	db.CloseDbsForDriveRoot(cleanRoot)

	s.BroadcastDriveEvent(models.DriveEvent{
		Type:  "drive_disconnected",
		Drive: cleanRoot,
	})
}

// StartDrivePolling starts an active background polling loop.
func (s *DriveService) StartDrivePolling() {
	s.mu.Lock()
	if s.stopPolling != nil {
		s.mu.Unlock()
		return
	}
	s.stopPolling = make(chan struct{})
	stopCh := s.stopPolling
	s.mu.Unlock()

	go func() {
		// Initial check
		s.pollDrives()

		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-stopCh:
				return
			case <-ticker.C:
				s.pollDrives()
			}
		}
	}()
}

// StopDrivePolling cleanly terminates the background drive polling loop.
func (s *DriveService) StopDrivePolling() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stopPolling != nil {
		close(s.stopPolling)
		s.stopPolling = nil
	}
}

func (s *DriveService) pollDrives() {
	currentRoots := getAvailableDriveRoots()
	currMap := make(map[string]bool)
	for _, r := range currentRoots {
		if !IsBlacklistedDrive(r) {
			currMap[r] = true
		}
	}

	s.mu.Lock()
	if s.lastDrives == nil {
		s.lastDrives = make(map[string]bool)
	}
	if s.lastVaults == nil {
		s.lastVaults = make(map[string]string)
	}
	prevMap := s.lastDrives

	// Detect new drives
	var newlyAdded []string
	for r := range currMap {
		if !prevMap[r] {
			newlyAdded = append(newlyAdded, r)
		}
	}

	// Detect removed drives
	var newlyRemoved []string
	for r := range prevMap {
		if !currMap[r] {
			newlyRemoved = append(newlyRemoved, r)
		}
	}

	s.lastDrives = currMap
	s.mu.Unlock()

	for _, r := range newlyAdded {
		s.OnDriveArrival(r)
	}

	for _, r := range newlyRemoved {
		s.OnDriveRemoval(r)
	}

	// Also check if any existing drive just had a marker or vault created on it
	for r := range currMap {
		cleanR := filepath.ToSlash(filepath.Clean(r))
		vault, _ := s.FindVaultsOnDrive(r)
		var currentVaultPath string
		if vault != nil {
			currentVaultPath = vault.VaultPath
		}

		s.mu.Lock()
		prevVaultPath := s.lastVaults[cleanR]
		if currentVaultPath != "" && currentVaultPath != prevVaultPath {
			s.lastVaults[cleanR] = currentVaultPath
			s.mu.Unlock()

			// Broadcast vault_detected only on new vault discovery
			s.BroadcastDriveEvent(models.DriveEvent{
				Type:       "vault_detected",
				Drive:      cleanR,
				DriveLabel: vault.DriveLabel,
				Vault:      vault,
				Projects:   vault.Projects,
			})
		} else {
			if currentVaultPath == "" {
				delete(s.lastVaults, cleanR)
			}
			s.mu.Unlock()
		}
	}
}

