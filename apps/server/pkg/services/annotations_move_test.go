package services

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"reference-vault/server/pkg/models"
)

// annotated creates a media file with annotations whose note is its own path, so a
// test can tell whose annotations it is looking at.
func annotated(t *testing.T, root string, paths ...string) {
	t.Helper()
	for _, p := range paths {
		abs := filepath.Join(root, filepath.FromSlash(p))
		if err := os.MkdirAll(filepath.Dir(abs), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(abs, []byte(p), 0644); err != nil {
			t.Fatal(err)
		}
		if err := SaveVideoAnnotations(root, p, &models.VideoAnnotationsData{
			Frames: map[string]models.VideoFrameAnnotation{"5": {FrameIndex: 5, Note: p, Unmarked: true}},
			Tracks: []models.MotionTrack{{ID: "t"}},
		}); err != nil {
			t.Fatal(err)
		}
	}
}

// wantNote checks which file's annotations are found at path ("" for none).
func wantNote(t *testing.T, root, path, want string) {
	t.Helper()
	got, err := GetVideoAnnotations(root, path)
	if err != nil {
		t.Fatal(err)
	}
	if note := got.Frames["5"].Note; note != want {
		t.Errorf("annotations at %s: got %q, want %q", path, note, want)
	}
	if want != "" && (got.MediaPath != path || len(got.Tracks) != 1 || !got.Frames["5"].Unmarked) {
		t.Errorf("annotations at %s were changed by the move: %+v", path, got)
	}
}

func TestAnnotationsFollowMovedFiles(t *testing.T) {
	root, _ := newLib(t)
	annotated(t, root, "refvault_media/a.mp4", "refvault_media/keep.mp4")
	if _, _, err := BatchMoveMedia(root, models.BatchMoveMediaRequest{
		MediaRelativePaths: []string{"refvault_media/a.mp4"}, TargetCategory: "runs",
	}); err != nil {
		t.Fatal(err)
	}
	wantNote(t, root, "refvault_media/runs/a.mp4", "refvault_media/a.mp4")
	wantNote(t, root, "refvault_media/a.mp4", "")
	wantNote(t, root, "refvault_media/keep.mp4", "refvault_media/keep.mp4")
}

func TestAnnotationsFollowFolders(t *testing.T) {
	root, _ := newLib(t)
	annotated(t, root, "refvault_media/run/a.mp4", "refvault_media/run/deep/b.mp4", "refvault_media/running/c.mp4")
	if err := os.MkdirAll(filepath.Join(root, "refvault_media", "study"), 0755); err != nil {
		t.Fatal(err)
	}

	if _, _, _, err := RenameMediaFolder(root, models.RenameMediaFolderRequest{FolderPath: "run", NewFolderName: "sprint"}); err != nil {
		t.Fatal(err)
	}
	wantNote(t, root, "refvault_media/sprint/a.mp4", "refvault_media/run/a.mp4")
	wantNote(t, root, "refvault_media/sprint/deep/b.mp4", "refvault_media/run/deep/b.mp4")
	wantNote(t, root, "refvault_media/running/c.mp4", "refvault_media/running/c.mp4")

	if _, _, _, err := MoveMediaFolder(root, models.MoveMediaFolderRequest{SourceFolderPath: "sprint", TargetFolderPath: "study"}); err != nil {
		t.Fatal(err)
	}
	wantNote(t, root, "refvault_media/study/sprint/a.mp4", "refvault_media/run/a.mp4")

	if _, _, err := DeleteMediaFolder(root, models.DeleteMediaFolderRequest{FolderPath: "study/sprint", Mode: "move_to_parent"}); err != nil {
		t.Fatal(err)
	}
	wantNote(t, root, "refvault_media/study/a.mp4", "refvault_media/run/a.mp4")
}

func TestAnnotationsFollowMediaToAnotherProject(t *testing.T) {
	src, _ := newLib(t)
	dst, _ := newLib(t)
	annotated(t, src, "refvault_media/a.mp4")
	annotated(t, dst, "refvault_media/a.mp4")
	if _, _, err := MoveMediaToProject(models.MoveMediaToProjectRequest{
		SourceRootPath: src, TargetProjectPath: dst,
		MediaRelativePaths: []string{"refvault_media/a.mp4"}, TargetFolder: "in",
	}); err != nil {
		t.Fatal(err)
	}
	wantNote(t, dst, "refvault_media/in/a.mp4", "refvault_media/a.mp4")
	wantNote(t, src, "refvault_media/a.mp4", "")
}

// Deleting a scene renumbers the ones after it; each keeps its own annotations.
func TestAnnotationsFollowRenumberedClips(t *testing.T) {
	root, _ := newLib(t)
	clips := "refvault_videos/v/clips/"
	annotated(t, root, clips+"scene_01.mp4", clips+"scene_02.mp4", clips+"scene_03.mp4", clips+"scene_04.mp4", clips+"scene_06.mp4")
	// scene_05 exists but was never annotated.
	if err := os.WriteFile(filepath.Join(root, filepath.FromSlash(clips+"scene_05.mp4")), nil, 0644); err != nil {
		t.Fatal(err)
	}
	videoDir := filepath.Join(root, "refvault_videos", "v")
	if err := ResequenceSceneClips(root, videoDir, "refvault_videos/v", filepath.Join(videoDir, "clips", "scene_02.mp4")); err != nil {
		t.Fatal(err)
	}
	wantNote(t, root, clips+"scene_01.mp4", clips+"scene_01.mp4")
	wantNote(t, root, clips+"scene_02.mp4", clips+"scene_03.mp4")
	wantNote(t, root, clips+"scene_03.mp4", clips+"scene_04.mp4")
	wantNote(t, root, clips+"scene_04.mp4", "")
	wantNote(t, root, clips+"scene_05.mp4", clips+"scene_06.mp4")
	wantNote(t, root, clips+"scene_06.mp4", "")

	// The deleted clip's annotations are set aside, not destroyed.
	entries, err := os.ReadDir(filepath.Join(root, ".vault", "annotations"))
	if err != nil {
		t.Fatal(err)
	}
	backups := 0
	for _, e := range entries {
		if strings.Contains(e.Name(), ".json.bak-") {
			backups++
		}
	}
	if backups != 1 {
		t.Errorf("got %d backups, want 1", backups)
	}
}

func TestMoveAnnotationsWithoutAnyLeavesNoFolder(t *testing.T) {
	root, _ := newLib(t)
	if err := MoveAnnotations(root, root, map[string]string{"refvault_media/a.mp4": "refvault_media/b.mp4"}, nil); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, ".vault")); !os.IsNotExist(err) {
		t.Errorf("a move created .vault: %v", err)
	}
}
