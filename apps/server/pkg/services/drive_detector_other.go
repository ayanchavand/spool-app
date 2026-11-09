//go:build !windows

package services

import (
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

var otherListenerOnce sync.Once

func setHiddenFile(path string) {
	// On Unix/macOS, dot-prefixed files are hidden by default
}

func getAvailableDriveRoots() []string {
	var roots []string

	// Common Unix / macOS mount points
	checkDirs := []string{"/Volumes", "/media", "/mnt"}
	for _, dir := range checkDirs {
		if entries, err := os.ReadDir(dir); err == nil {
			for _, entry := range entries {
				if entry.IsDir() {
					roots = append(roots, filepath.ToSlash(filepath.Join(dir, entry.Name())))
				}
			}
		}
	}

	if len(roots) == 0 {
		roots = append(roots, "/")
	}

	return roots
}

func isDriveRemovableOrExternal(driveRoot string) bool {
	clean := filepath.ToSlash(filepath.Clean(driveRoot))
	return strings.HasPrefix(clean, "/Volumes/") ||
		strings.HasPrefix(clean, "/media/") ||
		strings.HasPrefix(clean, "/mnt/")
}

func getDriveLabel(driveRoot string) string {
	clean := filepath.Clean(driveRoot)
	if clean == "/" {
		return "Root"
	}
	return filepath.Base(clean)
}

func StartNativeDriveListener() {
	otherListenerOnce.Do(func() {
		driveService := GetDriveService()
		driveService.SetListening(true)

		go func() {
			knownDrives := make(map[string]bool)
			for _, d := range getAvailableDriveRoots() {
				knownDrives[d] = true
			}

			ticker := time.NewTicker(4 * time.Second)
			defer ticker.Stop()

			for range ticker.C {
				current := getAvailableDriveRoots()
				currMap := make(map[string]bool)
				for _, d := range current {
					currMap[d] = true
					if !knownDrives[d] {
						driveService.OnDriveArrival(d)
					}
				}

				for d := range knownDrives {
					if !currMap[d] {
						driveService.OnDriveRemoval(d)
					}
				}

				knownDrives = currMap
			}
		}()
	})
}
