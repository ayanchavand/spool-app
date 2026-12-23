//go:build !windows

package services

import (
	"bufio"
	"os"
	"os/user"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

var otherListenerOnce sync.Once

// externalMountBases are the parent directories under which removable / user-mounted
// drives appear: udisks2 on Arch/Fedora (/run/media/<user>/<label>), udisks2 on
// Debian/Ubuntu (/media/<user>/<label>), manual mounts (/mnt/<name>), and macOS (/Volumes/<name>).
var externalMountBases = []string{"/run/media", "/media", "/mnt", "/Volumes"}

// pseudoFilesystems are never user data drives, even when mounted under an external base.
var pseudoFilesystems = map[string]bool{
	"autofs": true, "proc": true, "sysfs": true, "tmpfs": true, "devtmpfs": true,
	"overlay": true, "squashfs": true, "nsfs": true, "cgroup": true, "cgroup2": true,
	"binfmt_misc": true, "fusectl": true, "securityfs": true, "debugfs": true,
	"tracefs": true, "configfs": true, "bpf": true, "pstore": true, "efivarfs": true,
}

const mountInfoPath = "/proc/self/mountinfo"

func setHiddenFile(path string) {
	// On Unix/macOS, dot-prefixed files are hidden by default
}

func getAvailableDriveRoots() []string {
	roots, ok := readExternalMounts(mountInfoPath)
	if !ok {
		// No /proc (macOS): fall back to listing mount directories.
		roots = scanExternalMountDirs()
	}
	if len(roots) == 0 {
		roots = append(roots, "/")
	}
	sort.Strings(roots)
	return roots
}

// readExternalMounts returns the mount points under externalMountBases listed in a
// /proc/<pid>/mountinfo file. ok is false when the file cannot be read.
func readExternalMounts(path string) (roots []string, ok bool) {
	f, err := os.Open(path)
	if err != nil {
		return nil, false
	}
	defer f.Close()
	return parseExternalMounts(bufio.NewScanner(f)), true
}

func parseExternalMounts(scanner *bufio.Scanner) []string {
	seen := make(map[string]bool)
	var roots []string
	for scanner.Scan() {
		// Format: id parent major:minor root mountpoint options [optional...] - fstype source superopts
		fields := strings.Fields(scanner.Text())
		if len(fields) < 7 {
			continue
		}
		sep := -1
		for i := 6; i < len(fields); i++ {
			if fields[i] == "-" {
				sep = i
				break
			}
		}
		if sep < 0 || sep+1 >= len(fields) {
			continue
		}
		fsType := fields[sep+1]
		if pseudoFilesystems[fsType] {
			continue
		}
		mountPoint := filepath.ToSlash(filepath.Clean(unescapeMountField(fields[4])))
		if !isUnderExternalBase(mountPoint) || seen[mountPoint] {
			continue
		}
		seen[mountPoint] = true
		roots = append(roots, mountPoint)
	}
	return roots
}

// unescapeMountField decodes the octal escapes (\040 space, \011 tab, \012 newline,
// \134 backslash) the kernel uses in mountinfo paths.
func unescapeMountField(s string) string {
	if !strings.Contains(s, `\`) {
		return s
	}
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+4 <= len(s) {
			if v, err := strconv.ParseUint(s[i+1:i+4], 8, 8); err == nil {
				b.WriteByte(byte(v))
				i += 3
				continue
			}
		}
		b.WriteByte(s[i])
	}
	return b.String()
}

func isUnderExternalBase(p string) bool {
	for _, base := range externalMountBases {
		if strings.HasPrefix(p, base+"/") {
			return true
		}
	}
	return false
}

// scanExternalMountDirs lists candidate drive directories when mountinfo is unavailable.
func scanExternalMountDirs() []string {
	var roots []string
	addChildren := func(dir string) {
		entries, err := os.ReadDir(dir)
		if err != nil {
			return
		}
		for _, entry := range entries {
			if entry.IsDir() {
				roots = append(roots, filepath.ToSlash(filepath.Join(dir, entry.Name())))
			}
		}
	}

	addChildren("/Volumes")
	addChildren("/mnt")
	// udisks2 mounts per user: /run/media/<user>/<label> and /media/<user>/<label>.
	for _, base := range []string{"/run/media", "/media"} {
		entries, err := os.ReadDir(base)
		if err != nil {
			continue
		}
		for _, entry := range entries {
			if entry.IsDir() {
				addChildren(filepath.Join(base, entry.Name()))
			}
		}
	}
	return roots
}

// mountRootForPath returns the drive root (mount point) that contains path. It prefers a
// currently mounted external drive; for unmounted paths it infers the root from the
// standard mount layouts so a vault can still be matched after a remount.
func mountRootForPath(path string) string {
	clean := filepath.ToSlash(filepath.Clean(path))

	best := ""
	for _, root := range getAvailableDriveRoots() {
		if root == "/" {
			continue
		}
		if (clean == root || strings.HasPrefix(clean, root+"/")) && len(root) > len(best) {
			best = root
		}
	}
	if best != "" {
		return best
	}

	parts := strings.Split(strings.TrimPrefix(clean, "/"), "/")
	depth := 0
	switch {
	case len(parts) >= 4 && parts[0] == "run" && parts[1] == "media":
		depth = 4 // /run/media/<user>/<label>
	case len(parts) >= 2 && (parts[0] == "mnt" || parts[0] == "Volumes"):
		depth = 2 // /mnt/<name>, /Volumes/<name>
	case len(parts) >= 2 && parts[0] == "media":
		depth = 2 // /media/<label>
		if len(parts) >= 3 && parts[1] == currentUsername() {
			depth = 3 // /media/<user>/<label>
		}
	}
	if depth > 0 {
		return "/" + strings.Join(parts[:depth], "/")
	}
	return "/"
}

func currentUsername() string {
	if u, err := user.Current(); err == nil {
		return u.Username
	}
	return os.Getenv("USER")
}

func isDriveRemovableOrExternal(driveRoot string) bool {
	return isUnderExternalBase(filepath.ToSlash(filepath.Clean(driveRoot)))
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
			ticker := time.NewTicker(4 * time.Second)
			defer ticker.Stop()
			for range ticker.C {
				driveService.pollDrives()
			}
		}()
	})
}
