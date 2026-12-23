package services

import (
	"bufio"
	"crypto/rand"
	"encoding/hex"
	"errors"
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
	lastDrives  map[string]bool   // connected drives; nil until first looked at
	lastVaults  map[string]string // vault last reported per drive
	stopPolling chan struct{}

	scanMu sync.Mutex
	scans  map[string]driveScan
}

// driveScanTTL bounds how long a drive's project list is reused. The UI and the
// poller ask every few seconds; without this each would walk every drive. The
// app's own changes, drive arrivals and "Scan Drives" refresh it at once.
const driveScanTTL = 60 * time.Second

type driveScan struct {
	at       time.Time
	vault    *models.DetectedVault
	projects []models.ProjectInfo
}

// GetDriveService returns the singleton instance of DriveService.
func GetDriveService() *DriveService {
	driveServiceOnce.Do(func() {
		driveServiceInstance = &DriveService{
			subscribers: make(map[chan models.DriveEvent]struct{}),
			lastVaults:  make(map[string]string),
			scans:       make(map[string]driveScan),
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

// ExtractDriveRoot returns the root drive directory for a given path: "E:/" on Windows,
// or on Unix the mount point of the external drive holding it (e.g.
// "/run/media/user/Drive"), falling back to "/".
func ExtractDriveRoot(path string) string {
	clean := filepath.Clean(path)
	vol := filepath.VolumeName(clean)
	if vol != "" {
		return filepath.ToSlash(vol + string(filepath.Separator))
	}
	// For Unix or relative paths
	if strings.HasPrefix(clean, "/") {
		return mountRootForPath(clean)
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
	// The drive keeps its id for good, so it is recognized under any letter.
	driveID := ""
	if m, err := readMarkerFile(driveRoot); err == nil {
		driveID = m.driveID
	}
	if driveID == "" {
		id := make([]byte, 8)
		if _, err := rand.Read(id); err != nil {
			return nil, err
		}
		driveID = hex.EncodeToString(id)
	}
	content := fmt.Sprintf("# Reference Vault Drive Pointer\nversion=1\nvault_path=%s\ndrive_id=%s\n", relPath, driveID)

	if old, err := os.ReadFile(markerPath); err != nil || string(old) != content {
		if err := os.WriteFile(markerPath, []byte(content), 0644); err != nil {
			return nil, fmt.Errorf("failed to write marker file to %s: %w", markerPath, err)
		}
		// Set hidden attribute on Windows so it doesn't clutter drive root
		setHiddenFile(markerPath)
	}

	// The app made this change itself: it is not a detection to announce.
	s.invalidateScan(driveRoot)
	s.mu.Lock()
	s.lastVaults[driveKey(driveRoot)] = filepath.ToSlash(filepath.Clean(vaultPath))
	s.mu.Unlock()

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

	marker, err := readMarkerFile(driveRoot)
	if err != nil {
		return nil, err
	}
	fi, err := os.Stat(marker.target)
	if err != nil || !fi.IsDir() {
		return nil, fmt.Errorf("vault folder specified in marker does not exist: %s", marker.target)
	}

	return &models.DetectedVault{
		DriveRoot:    driveKey(driveRoot),
		VaultPath:    marker.target,
		RelativePath: marker.rel,
		DriveLabel:   getDriveLabel(driveRoot),
		IsRemovable:  isDriveRemovableOrExternal(driveRoot),
	}, nil
}

type driveMarker struct {
	rel     string // vault_path as written, relative to the drive root
	target  string // absolute vault path; it may not exist
	driveID string
}

// readMarkerFile parses the marker on a drive root without checking its target.
func readMarkerFile(driveRoot string) (driveMarker, error) {
	var m driveMarker
	if driveRoot == "" {
		return m, errors.New("no drive root")
	}
	cleanRoot := filepath.Clean(driveRoot)
	var markerPath string
	for _, name := range []string{
		MarkerFileName,
		MarkerFileName + ".txt", // Windows Notepad: .refvault.txt.txt
		FallbackMarker,
		FallbackMarker + ".txt",
		".refvault",
		"refvault",
	} {
		candidate := filepath.Join(cleanRoot, name)
		if fi, err := os.Stat(candidate); err == nil && !fi.IsDir() {
			markerPath = candidate
			break
		}
	}
	if markerPath == "" {
		return m, fmt.Errorf("no refvault marker found on %s", driveRoot)
	}

	file, err := os.Open(markerPath)
	if err != nil {
		return m, err
	}
	defer file.Close()

	bare := "" // a hand-written marker may hold just the path
	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, isPair := strings.Cut(line, "=")
		switch {
		case isPair && key == "vault_path":
			m.rel = filepath.ToSlash(strings.TrimSpace(value))
		case isPair && key == "drive_id":
			m.driveID = strings.TrimSpace(value)
		case isPair && key == "version":
		case bare == "":
			bare = filepath.ToSlash(line)
		}
	}
	if err := scanner.Err(); err != nil {
		return m, err
	}
	if m.rel == "" {
		m.rel = bare
	}
	if m.rel == "" {
		return m, fmt.Errorf("empty vault path in marker file %s", markerPath)
	}
	m.target = filepath.ToSlash(filepath.Join(cleanRoot, filepath.FromSlash(m.rel)))
	if !pathWithin(cleanRoot, m.target) {
		return m, fmt.Errorf("marker file %s points outside its drive", markerPath)
	}
	return m, nil
}

// driveKey is the one spelling of a drive root used in maps, events and responses.
func driveKey(driveRoot string) string { return filepath.ToSlash(filepath.Clean(driveRoot)) }

// driveIDForPath returns the marker id of the external drive holding path, or "".
func driveIDForPath(path string) string {
	root := ExtractDriveRoot(path)
	if root == "" || IsBlacklistedDrive(root) {
		return ""
	}
	m, err := readMarkerFile(root)
	if err != nil {
		return ""
	}
	return m.driveID
}

// PathDriveOnline reports whether the drive holding path is connected. The
// path itself may not exist.
func PathDriveOnline(path string) bool {
	root := ExtractDriveRoot(path)
	if root == "" || IsBlacklistedDrive(root) {
		return true
	}
	for _, r := range getAvailableDriveRoots() {
		if strings.EqualFold(driveKey(r), driveKey(root)) {
			return true
		}
	}
	// On Unix an unmounted drive's mount folder may linger as an empty folder
	// on the system disk, so an external path counts only when mounted.
	if filepath.VolumeName(filepath.Clean(path)) == "" && isDriveRemovableOrExternal(root) {
		return false
	}
	info, err := os.Stat(root) // system disk or network share
	return err == nil && info.IsDir()
}

// FindVaultsOnDrive returns the projects on a drive and the one to open first.
// Results are reused for driveScanTTL and must not be modified.
func (s *DriveService) FindVaultsOnDrive(driveRoot string) (*models.DetectedVault, []models.ProjectInfo) {
	key := driveKey(driveRoot)
	s.scanMu.Lock()
	defer s.scanMu.Unlock()
	if c, ok := s.scans[key]; ok && time.Since(c.at) < driveScanTTL {
		return c.vault, c.projects
	}
	vault, projects := s.FindVaultsOnDriveEx(driveRoot, true)
	s.scans[key] = driveScan{at: time.Now(), vault: vault, projects: projects}
	return vault, projects
}

func (s *DriveService) invalidateScan(driveRoot string) {
	s.scanMu.Lock()
	defer s.scanMu.Unlock()
	delete(s.scans, driveKey(driveRoot))
}

// InvalidateScans makes the next lookup read every drive again.
func (s *DriveService) InvalidateScans() {
	s.scanMu.Lock()
	defer s.scanMu.Unlock()
	clear(s.scans)
}

// FindVaultsOnDriveEx scans a drive with optional blacklist enforcement. The
// marker is only a hint for where to look and what to open first: a drive has
// a vault only when a real project is found on it.
func (s *DriveService) FindVaultsOnDriveEx(driveRoot string, enforceBlacklist bool) (*models.DetectedVault, []models.ProjectInfo) {
	if enforceBlacklist && IsBlacklistedDrive(driveRoot) {
		return nil, nil
	}

	cleanRoot := filepath.Clean(driveRoot)
	label := getDriveLabel(cleanRoot)

	projects := FindProjects(cleanRoot)
	add := func(found []models.ProjectInfo) {
		for _, p := range found {
			if !listsProject(projects, p.Path) {
				projects = append(projects, p)
			}
		}
	}
	first := ""
	if marker, err := s.ReadMarkerEx(cleanRoot, enforceBlacklist); err == nil {
		if IsProjectDir(marker.VaultPath) {
			first = marker.VaultPath
			// Its folder may be deeper than the search above reaches.
			add(FindProjects(filepath.Dir(filepath.FromSlash(marker.VaultPath))))
			add([]models.ProjectInfo{{Name: projectDisplayName(marker.VaultPath), Path: marker.VaultPath}})
		} else if inside := FindProjects(marker.VaultPath); len(inside) > 0 {
			// Older markers point at the folder that holds the projects.
			first = inside[0].Path
			add(inside)
		}
	}
	if len(projects) == 0 {
		return nil, nil
	}
	for i := range projects {
		if label != "" && SamePath(projects[i].Path, cleanRoot) {
			projects[i].Name = label
		}
		if first != "" && SamePath(projects[i].Path, first) {
			opened := projects[i]
			copy(projects[1:i+1], projects[:i])
			projects[0] = opened
		}
	}

	return &models.DetectedVault{
		DriveRoot:    driveKey(cleanRoot),
		VaultPath:    projects[0].Path,
		RelativePath: ComputeRelativeVaultPath(cleanRoot, projects[0].Path),
		DriveLabel:   label,
		IsRemovable:  isDriveRemovableOrExternal(cleanRoot),
		Projects:     projects,
	}, projects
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
			DriveRoot:     filepath.ToSlash(root),
			DriveLabel:    label,
			IsRemovable:   isRemovable,
			HasVault:      hasVault,
			VaultPath:     vaultPath,
			WorkspaceRoot: driveWorkspaceRoot(root, vaultPath, projects),
			Projects:      projects,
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

// findRemountedDrive returns the connected drive that is the one cfg's projects
// folder was on (oldDrive), now under another letter or mount point.
//
// The drive id decides when it is known. Folder names alone are ambiguous (two
// drives can both hold ReferenceVault/default), so without an id the marker must
// name the saved project or projects folder, on exactly one connected drive.
func (s *DriveService) findRemountedDrive(cfg *AppConfig, oldDrive string) (string, bool) {
	if oldDrive == "" || IsBlacklistedDrive(oldDrive) {
		return "", false
	}
	var matches []string
	for _, drive := range getAvailableDriveRoots() {
		if IsBlacklistedDrive(drive) || SamePath(drive, oldDrive) {
			continue
		}
		marker, err := readMarkerFile(drive)
		if err != nil {
			continue
		}
		root := rebasePath(cfg.ProjectsRoot, oldDrive, drive)
		if info, err := os.Stat(root); err != nil || !info.IsDir() {
			continue
		}
		if cfg.DriveID != "" {
			if marker.driveID == cfg.DriveID {
				return driveKey(drive), true
			}
			continue
		}
		namesProject := cfg.ActiveProject != "" && SamePath(marker.target, rebasePath(cfg.ActiveProject, oldDrive, drive))
		namesRoot := !SamePath(root, drive) && SamePath(marker.target, root)
		if namesProject || namesRoot {
			matches = append(matches, driveKey(drive))
		}
	}
	if len(matches) != 1 {
		return "", false
	}
	return matches[0], true
}

// setDrivePresent records a drive as connected or not and reports whether that
// is news. The OS listener and the poller both call it, so whichever notices a
// change first announces it and the other stays quiet.
func (s *DriveService) setDrivePresent(drive string, present bool) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.seedDrivesLocked()
	if s.lastDrives[drive] == present {
		return false
	}
	if present {
		s.lastDrives[drive] = true
	} else {
		delete(s.lastDrives, drive)
		delete(s.lastVaults, drive)
	}
	return true
}

// seedDrivesLocked takes the drives connected at startup as the baseline: they
// were not just plugged in.
func (s *DriveService) seedDrivesLocked() {
	if s.lastDrives != nil {
		return
	}
	s.lastDrives = make(map[string]bool)
	for _, r := range getAvailableDriveRoots() {
		if !IsBlacklistedDrive(r) {
			s.lastDrives[driveKey(r)] = true
		}
	}
}

// noteVault records the vault seen on a drive and reports whether the drive had
// none before. A different project on the same drive is not a new detection.
func (s *DriveService) noteVault(drive string, vault *models.DetectedVault) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if vault == nil {
		delete(s.lastVaults, drive)
		return false
	}
	isNew := s.lastVaults[drive] == ""
	s.lastVaults[drive] = vault.VaultPath
	return isNew
}

// OnDriveArrival handles detection when a drive is attached.
func (s *DriveService) OnDriveArrival(driveRoot string) {
	drive := driveKey(driveRoot)
	if IsBlacklistedDrive(drive) || !s.setDrivePresent(drive, true) {
		return
	}

	s.invalidateScan(drive)
	vault, projects := s.FindVaultsOnDrive(drive)
	s.noteVault(drive, vault)

	s.BroadcastDriveEvent(models.DriveEvent{
		Type:       "drive_connected",
		Drive:      drive,
		DriveLabel: getDriveLabel(drive),
		Vault:      vault,
		Projects:   projects,
	})
}

// OnDriveRemoval handles detection when a drive is detached.
func (s *DriveService) OnDriveRemoval(driveRoot string) {
	drive := driveKey(driveRoot)
	if IsBlacklistedDrive(drive) || !s.setDrivePresent(drive, false) {
		return
	}

	s.invalidateScan(drive)
	// Evict and cleanly close cached *sql.DB instances on this detached drive
	db.CloseDbsForDriveRoot(drive)

	s.BroadcastDriveEvent(models.DriveEvent{
		Type:  "drive_disconnected",
		Drive: drive,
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

// pollDrives compares the connected drives with the last known ones and
// announces what changed.
func (s *DriveService) pollDrives() {
	s.mu.Lock()
	firstLook := s.lastDrives == nil
	s.seedDrivesLocked()
	known := make([]string, 0, len(s.lastDrives))
	for d := range s.lastDrives {
		known = append(known, d)
	}
	s.mu.Unlock()

	current := make(map[string]bool)
	for _, r := range getAvailableDriveRoots() {
		if !IsBlacklistedDrive(r) {
			current[driveKey(r)] = true
		}
	}
	for d := range current {
		s.OnDriveArrival(d)
	}
	for _, d := range known {
		if !current[d] {
			s.OnDriveRemoval(d)
		}
	}

	// A project may also appear on a drive that was already connected.
	for d := range current {
		vault, projects := s.FindVaultsOnDrive(d)
		if s.noteVault(d, vault) && !firstLook {
			s.BroadcastDriveEvent(models.DriveEvent{
				Type:       "vault_detected",
				Drive:      d,
				DriveLabel: vault.DriveLabel,
				Vault:      vault,
				Projects:   projects,
			})
		}
	}
}

// driveWorkspaceRoot is the folder on a drive that holds its projects: the one
// folder they share, else the drive root, else (no projects yet)
// <drive>/ReferenceVault.
func driveWorkspaceRoot(driveRoot, vaultPath string, projects []models.ProjectInfo) string {
	if vaultPath == "" {
		return filepath.ToSlash(filepath.Join(driveRoot, "ReferenceVault"))
	}
	parent := filepath.Dir(filepath.Clean(vaultPath))
	if !pathWithin(driveRoot, parent) {
		return driveKey(driveRoot)
	}
	for _, p := range projects {
		if !pathWithin(parent, p.Path) {
			return driveKey(driveRoot)
		}
	}
	return filepath.ToSlash(parent)
}
