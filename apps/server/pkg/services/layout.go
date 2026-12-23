package services

import (
	"os"
	"path/filepath"
	"strings"

	"reference-vault/server/pkg/models"
)

// Project layout
//
// A project (library) is a folder holding the two content trees below, plus
// boards/ for canvas boards, library.json for library-wide settings and
// .vault/ for the derived cache:
//
//	<project>/refvault_videos/<video>/{main.mp4,metadata.json,clips.json,clips/}
//	<project>/refvault_media/...
//	<project>/boards/*.json
//	<project>/library.json
//
// Older libraries spell the content folders refVault_Videos / refVault_Media.
// They are still read and written in place, but never created: new folders
// always use the lowercase names. Every lookup of these folders goes through
// this file so the legacy spelling is handled the same way everywhere.
const (
	VideosDirName       = "refvault_videos"
	MediaDirName        = "refvault_media"
	BoardsDirName       = "boards"
	LibraryConfigName   = "library.json"
	legacyVideosDirName = "refVault_Videos"
	legacyMediaDirName  = "refVault_Media"
)

// findLayoutDir returns the existing content folder (canonical spelling first,
// then the legacy one) or the canonical path when neither exists.
func findLayoutDir(root, name, legacy string) (string, bool) {
	canonical := filepath.Join(root, name)
	if info, err := os.Stat(canonical); err == nil && info.IsDir() {
		return canonical, true
	}
	alt := filepath.Join(root, legacy)
	if info, err := os.Stat(alt); err == nil && info.IsDir() {
		return alt, true
	}
	return canonical, false
}

// MediaDirPath returns the project's media folder without creating it.
func MediaDirPath(root string) (string, bool) {
	return findLayoutDir(root, MediaDirName, legacyMediaDirName)
}

// VideosDirPath returns the project's videos folder without creating it.
func VideosDirPath(root string) (string, bool) {
	return findLayoutDir(root, VideosDirName, legacyVideosDirName)
}

// IsMediaDirName reports whether a folder name is the media folder (any spelling).
func IsMediaDirName(name string) bool { return strings.EqualFold(name, MediaDirName) }

// IsVideosDirName reports whether a folder name is the videos folder (any spelling).
func IsVideosDirName(name string) bool { return strings.EqualFold(name, VideosDirName) }

// StripMediaPrefix removes a leading media-folder segment (any spelling) from
// a slash path relative to the project, so "refvault_media/a/b" and "a/b"
// both name the same media subfolder. The media folder itself becomes "".
func StripMediaPrefix(rel string) string {
	rel = strings.Trim(filepath.ToSlash(rel), "/")
	first, rest, _ := strings.Cut(rel, "/")
	if IsMediaDirName(first) {
		return rest
	}
	return rel
}

// IsProjectDir reports whether dir is a project: it holds a videos or media
// folder (any spelling). Nothing else marks one. In particular the drive marker
// (.refvault.txt) only points at a project, so a drive root holding it is not a
// project itself, and plain folders are never adopted.
func IsProjectDir(dir string) bool {
	if _, ok := VideosDirPath(dir); ok {
		return true
	}
	_, ok := MediaDirPath(dir)
	return ok
}

// projectSearchDepth is how many folder levels below a root FindProjects looks:
// <root>/<project> and <root>/<group>/<project>.
const projectSearchDepth = 2

// FindProjects lists the projects in root: root itself when it is one, then the
// projects up to projectSearchDepth levels below. It is the only project search,
// used for the projects folder and for connected drives alike, so a project
// found in one place is always listed in the other. It never looks inside a
// project, never creates anything, and skips system and hidden folders.
func FindProjects(root string) []models.ProjectInfo {
	projects := []models.ProjectInfo{}
	depth := projectSearchDepth
	if IsProjectDir(root) {
		projects = append(projects, models.ProjectInfo{
			Name: projectDisplayName(root),
			Path: filepath.ToSlash(filepath.Clean(root)),
		})
		depth = 1 // the rest of this folder is the project's own content
	}
	var walk func(dir string, levels int)
	walk = func(dir string, levels int) {
		entries, err := os.ReadDir(dir)
		if err != nil {
			return
		}
		for _, entry := range entries {
			if !entry.IsDir() || skipProjectSearchDir(entry.Name()) {
				continue
			}
			path := filepath.Join(dir, entry.Name())
			if IsProjectDir(path) {
				projects = append(projects, models.ProjectInfo{Name: entry.Name(), Path: filepath.ToSlash(path)})
			} else if levels > 1 {
				walk(path, levels-1)
			}
		}
	}
	walk(root, depth)
	return projects
}

func skipProjectSearchDir(name string) bool {
	if strings.HasPrefix(name, ".") || strings.HasPrefix(name, "$") || IsVideosDirName(name) || IsMediaDirName(name) {
		return true
	}
	switch strings.ToLower(name) {
	case BoardsDirName, "node_modules", "system volume information", "recovery":
		return true
	}
	return false
}

func listsProject(projects []models.ProjectInfo, path string) bool {
	for _, p := range projects {
		if SamePath(p.Path, path) {
			return true
		}
	}
	return false
}

// projectDisplayName names a project folder. A drive root or container mount
// has no usable folder name.
func projectDisplayName(dir string) string {
	name := filepath.Base(dir)
	if name == "" || name == "." || name == "/" || name == "\\" || strings.HasSuffix(name, ":") {
		return "Main Vault"
	}
	return name
}

// InitProject creates the project scaffold in dir (dir itself, the videos and
// media folders and boards/). It only creates missing folders: existing files
// and folders, including legacy-spelled content folders, are left untouched.
// It is the only place that lays out a new project.
func InitProject(dir string) (videosDir, mediaDir string, err error) {
	if err := os.MkdirAll(dir, 0755); err != nil {
		return "", "", err
	}
	videosDir, ok := VideosDirPath(dir)
	if !ok {
		if err := os.MkdirAll(videosDir, 0755); err != nil {
			return "", "", err
		}
	}
	mediaDir, ok = MediaDirPath(dir)
	if !ok {
		if err := os.MkdirAll(mediaDir, 0755); err != nil {
			return "", "", err
		}
	}
	if err := os.MkdirAll(filepath.Join(dir, BoardsDirName), 0755); err != nil {
		return "", "", err
	}
	return videosDir, mediaDir, nil
}
