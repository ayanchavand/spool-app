package routes

// HTTP-level filesystem safety tests. Every endpoint that deletes, moves,
// renames or writes files is driven with hostile or unlucky inputs, and the
// test proves that nothing outside the intended target changed.

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"testing"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

// ─── helpers ────────────────────────────────────────────────────────────────

// newRouteLib returns a router and a populated library:
//
//	refvault_videos/shot/{main.mp4,metadata.json,clips.json,clips/scene_01.mp4,scene_02.mp4}
//	refvault_media/cats/{a.png,.a.png.json}, refvault_media/top.png
//	boards/b.json, library.json
func newRouteLib(t *testing.T) (*chi.Mux, string) {
	t.Helper()
	r, tempDir := setupTestServer(t)
	root := filepath.Join(tempDir, "lib")
	t.Cleanup(func() { db.CloseVaultDb(root) })
	t.Cleanup(func() {
		// Restore permissions so a permission-mangling bug is reported as
		// a failure, not as a TempDir cleanup error.
		_ = filepath.WalkDir(root, func(p string, d os.DirEntry, err error) error {
			if d != nil && d.Type()&os.ModeSymlink == 0 {
				if d.IsDir() {
					_ = os.Chmod(p, 0755)
				} else {
					_ = os.Chmod(p, 0644)
				}
			}
			return nil
		})
	})

	v := filepath.Join(root, "refvault_videos", "shot")
	mustWrite(t, filepath.Join(v, "main.mp4"), "main video")
	mustWrite(t, filepath.Join(v, "metadata.json"), `{"tags":["shot"]}`)
	mustWrite(t, filepath.Join(v, "clips.json"), `{"scene_01":{"tags":["a"]},"scene_02":{"tags":["b"]}}`)
	mustWrite(t, filepath.Join(v, "clips", "scene_01.mp4"), "clip one")
	mustWrite(t, filepath.Join(v, "clips", "scene_02.mp4"), "clip two")
	m := filepath.Join(root, "refvault_media")
	mustWrite(t, filepath.Join(m, "cats", "a.png"), "cat png")
	mustWrite(t, filepath.Join(m, "cats", ".a.png.json"), `{"tags":["cat"],"notes":"keep"}`)
	mustWrite(t, filepath.Join(m, "top.png"), "top png")
	mustWrite(t, filepath.Join(root, "boards", "b.json"), `{"id":"b"}`)
	mustWrite(t, filepath.Join(root, "library.json"), `{}`)
	return r, root
}

func putJSON(t *testing.T, r *chi.Mux, path string, body interface{}) *httptest.ResponseRecorder {
	t.Helper()
	data, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest("PUT", path, bytes.NewBuffer(data))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

// treeOf maps every file and folder under dir to its content, skipping the
// derived SQLite cache in .vault.
func treeOf(t *testing.T, dir string) map[string]string {
	t.Helper()
	out := map[string]string{}
	_ = filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		rel, _ := filepath.Rel(dir, p)
		rel = filepath.ToSlash(rel)
		if rel == ".vault" {
			return filepath.SkipDir
		}
		if d.IsDir() {
			out[rel+"/"] = ""
			return nil
		}
		b, _ := os.ReadFile(p)
		out[rel] = string(b)
		return nil
	})
	return out
}

func diffTrees(before, after map[string]string) []string {
	var diffs []string
	for k, v := range before {
		if av, ok := after[k]; !ok {
			diffs = append(diffs, "missing: "+k)
		} else if av != v {
			diffs = append(diffs, "changed: "+k)
		}
	}
	for k := range after {
		if _, ok := before[k]; !ok {
			diffs = append(diffs, "added: "+k)
		}
	}
	sort.Strings(diffs)
	return diffs
}

func requireUnchanged(t *testing.T, label string, before, after map[string]string) {
	t.Helper()
	if d := diffTrees(before, after); len(d) > 0 {
		t.Errorf("%s changed the library:\n  %s", label, strings.Join(d, "\n  "))
	}
}

// ─── /api/videos/delete ─────────────────────────────────────────────────────

// Only a video folder (a folder directly inside refvault_videos) may be
// deleted. Whole trees like refvault_media, refvault_videos or boards must
// never be wiped by this endpoint.
func TestVideoDeleteOnlyDeletesVideoFolders(t *testing.T) {
	for _, rel := range []string{
		"refvault_videos", "refvault_videos/", "refVault_Videos",
		"refvault_media", "refvault_media/cats",
		"boards", ".vault", "refvault_videos/shot/clips",
		"refvault_videos/shot/..", "refvault_videos/../refvault_media",
		"library.json", "refvault_media/top.png",
	} {
		t.Run(strings.ReplaceAll(rel, "/", "|"), func(t *testing.T) {
			r, root := newRouteLib(t)
			before := treeOf(t, root)
			w := postJSON(t, r, "/api/videos/delete", models.DeleteVideoRequest{RootPath: root, VideoRelativePath: rel})
			if w.Code == http.StatusOK {
				t.Errorf("deleting %q returned 200", rel)
			}
			requireUnchanged(t, "video delete of "+rel, before, treeOf(t, root))
		})
	}
}

func TestVideoDeleteMainOnlyOnlyTouchesVideoFolders(t *testing.T) {
	r, root := newRouteLib(t)
	// A media file that happens to be called main.mp4.
	mustWrite(t, filepath.Join(root, "refvault_media", "main.mp4"), "media named main")
	before := treeOf(t, root)
	for _, rel := range []string{"refvault_media", ".", "boards"} {
		postJSON(t, r, "/api/videos/delete", models.DeleteVideoRequest{RootPath: root, VideoRelativePath: rel, DeleteMainVideoOnly: true})
	}
	requireUnchanged(t, "deleteMainVideoOnly outside a video folder", before, treeOf(t, root))
}

func TestVideoDeleteRemovesOnlyThatVideo(t *testing.T) {
	r, root := newRouteLib(t)
	mustWrite(t, filepath.Join(root, "refvault_videos", "shot-2", "main.mp4"), "other video")
	mustWrite(t, filepath.Join(root, "refvault_videos", "shotgun", "main.mp4"), "prefix-sharing video")
	before := treeOf(t, root)

	w := postJSON(t, r, "/api/videos/delete", models.DeleteVideoRequest{RootPath: root, VideoRelativePath: "refvault_videos/shot"})
	if w.Code != http.StatusOK {
		t.Fatalf("delete failed: %d %s", w.Code, w.Body.String())
	}
	after := treeOf(t, root)
	for k := range before {
		if strings.HasPrefix(k, "refvault_videos/shot/") {
			delete(before, k)
		}
	}
	requireUnchanged(t, "deleting one video", before, after)
}

// ─── /api/clips/delete ──────────────────────────────────────────────────────

// clipMediaPath must be a clip inside the given video's clips folder. Any
// other file (the main video, a media image, a board) must be left alone.
func TestClipDeleteOnlyDeletesClipsOfThatVideo(t *testing.T) {
	for _, clip := range []string{
		"refvault_videos/shot/main.mp4",
		"refvault_videos/shot/metadata.json",
		"refvault_media/top.png",
		"refvault_media/cats/a.png",
		"boards/b.json",
		"library.json",
		"refvault_videos/shot/clips",
		"refvault_videos/shot/clips/../main.mp4",
	} {
		t.Run(strings.ReplaceAll(clip, "/", "|"), func(t *testing.T) {
			r, root := newRouteLib(t)
			before := treeOf(t, root)
			w := postJSON(t, r, "/api/clips/delete", models.DeleteClipRequest{
				RootPath: root, VideoRelativePath: "refvault_videos/shot", ClipMediaPath: clip,
			})
			if w.Code == http.StatusOK {
				t.Errorf("deleting %q as a clip returned 200", clip)
			}
			requireUnchanged(t, "clip delete of "+clip, before, treeOf(t, root))
		})
	}
}

func TestClipDeleteFromAnotherVideoRejected(t *testing.T) {
	r, root := newRouteLib(t)
	mustWrite(t, filepath.Join(root, "refvault_videos", "other", "clips", "scene_01.mp4"), "other clip")
	mustWrite(t, filepath.Join(root, "refvault_videos", "other", "clips.json"), `{"scene_01":{}}`)
	before := treeOf(t, root)
	// videoRelativePath says "shot" but the clip belongs to "other": the
	// wrong clips.json would be resequenced.
	postJSON(t, r, "/api/clips/delete", models.DeleteClipRequest{
		RootPath: root, VideoRelativePath: "refvault_videos/shot", ClipMediaPath: "refvault_videos/other/clips/scene_01.mp4",
	})
	requireUnchanged(t, "cross-video clip delete", before, treeOf(t, root))
}

func TestClipDeleteResequencesSafely(t *testing.T) {
	r, root := newRouteLib(t)
	clips := filepath.Join(root, "refvault_videos", "shot", "clips")
	w := postJSON(t, r, "/api/clips/delete", models.DeleteClipRequest{
		RootPath: root, VideoRelativePath: "refvault_videos/shot", ClipMediaPath: "refvault_videos/shot/clips/scene_01.mp4",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("clip delete failed: %d %s", w.Code, w.Body.String())
	}
	if got, _ := os.ReadFile(filepath.Join(clips, "scene_01.mp4")); string(got) != "clip two" {
		t.Errorf("scene_02 not renumbered to scene_01: %q", got)
	}
	if exists(filepath.Join(clips, "scene_02.mp4")) {
		t.Error("scene_02.mp4 still present after resequence")
	}
	if got, _ := os.ReadFile(filepath.Join(root, "refvault_videos", "shot", "main.mp4")); string(got) != "main video" {
		t.Error("main video touched by clip delete")
	}
}

// ─── /api/media/delete ──────────────────────────────────────────────────────

func TestMediaDeleteNeverRemovesFoldersOrNonMedia(t *testing.T) {
	for _, rel := range []string{
		"refvault_media", "refvault_media/cats", "refvault_videos", "refvault_videos/shot",
		"boards", "boards/b.json", "library.json", ".", "",
		"refvault_media/../library.json",
	} {
		t.Run(strings.ReplaceAll(rel, "/", "|"), func(t *testing.T) {
			r, root := newRouteLib(t)
			before := treeOf(t, root)
			postJSON(t, r, "/api/media/delete", models.DeleteMediaRequest{RootPath: root, MediaRelativePath: rel})
			requireUnchanged(t, "media delete of "+rel, before, treeOf(t, root))
		})
	}
}

func TestMediaDeleteRemovesFileAndSidecarOnly(t *testing.T) {
	r, root := newRouteLib(t)
	before := treeOf(t, root)
	w := postJSON(t, r, "/api/media/delete", models.DeleteMediaRequest{RootPath: root, MediaRelativePath: "refvault_media/cats/a.png"})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	delete(before, "refvault_media/cats/a.png")
	delete(before, "refvault_media/cats/.a.png.json")
	requireUnchanged(t, "deleting one media file", before, treeOf(t, root))
}

// ─── /api/media/batch-delete, batch-move ────────────────────────────────────

func TestBatchDeleteRouteNeverRemovesOutsideMedia(t *testing.T) {
	r, root := newRouteLib(t)
	before := treeOf(t, root)
	postJSON(t, r, "/api/media/batch-delete", models.BatchDeleteMediaRequest{RootPath: root, MediaRelativePaths: []string{
		"refvault_videos/shot/main.mp4", "boards/b.json", "library.json", "refvault_media/cats", "refvault_media", "../x",
	}})
	requireUnchanged(t, "batch delete of non-media paths", before, treeOf(t, root))
}

func TestBatchMoveRouteNeverOverwrites(t *testing.T) {
	r, root := newRouteLib(t)
	mustWrite(t, filepath.Join(root, "refvault_media", "dogs", "a.png"), "dog png")
	w := postJSON(t, r, "/api/media/batch-move", models.BatchMoveMediaRequest{
		RootPath: root, MediaRelativePaths: []string{"refvault_media/cats/a.png"}, TargetCategory: "dogs",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	if got, _ := os.ReadFile(filepath.Join(root, "refvault_media", "dogs", "a.png")); string(got) != "dog png" {
		t.Errorf("existing file overwritten: %q", got)
	}
	found := false
	entries, _ := os.ReadDir(filepath.Join(root, "refvault_media", "dogs"))
	for _, e := range entries {
		if b, _ := os.ReadFile(filepath.Join(root, "refvault_media", "dogs", e.Name())); string(b) == "cat png" {
			found = true
		}
	}
	if !found {
		t.Error("moved file lost")
	}
}

// ─── /api/media/categorize ──────────────────────────────────────────────────

func TestCategorizeNeverOverwritesAndStaysInMedia(t *testing.T) {
	r, root := newRouteLib(t)
	mustWrite(t, filepath.Join(root, "refvault_media", "dogs", "a.png"), "dog png")
	mustWrite(t, filepath.Join(root, "refvault_media", "dogs", ".a.png.json"), `{"tags":["dog"]}`)

	cat := "dogs"
	w := postJSON(t, r, "/api/media/categorize", models.CategorizeMediaRequest{RootPath: root, MediaRelativePath: "refvault_media/cats/a.png", Category: &cat})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	if got, _ := os.ReadFile(filepath.Join(root, "refvault_media", "dogs", "a.png")); string(got) != "dog png" {
		t.Errorf("existing file overwritten: %q", got)
	}
	if got, _ := os.ReadFile(filepath.Join(root, "refvault_media", "dogs", ".a.png.json")); string(got) != `{"tags":["dog"]}` {
		t.Errorf("existing sidecar overwritten: %q", got)
	}

	before := treeOf(t, root)
	for _, bad := range []string{"..", "../refvault_videos", "../boards", "a/../../.."} {
		b := bad
		postJSON(t, r, "/api/media/categorize", models.CategorizeMediaRequest{RootPath: root, MediaRelativePath: "refvault_media/top.png", Category: &b})
	}
	requireUnchanged(t, "categorize outside media", before, treeOf(t, root))

	// Source outside the media folder must not be pulled into it.
	before = treeOf(t, root)
	for _, src := range []string{"refvault_videos/shot/main.mp4", "boards/b.json", "library.json"} {
		postJSON(t, r, "/api/media/categorize", models.CategorizeMediaRequest{RootPath: root, MediaRelativePath: src, Category: &cat})
	}
	requireUnchanged(t, "categorize of non-media source", before, treeOf(t, root))
}

// ─── /api/media/folder/* ────────────────────────────────────────────────────

func TestFolderRoutesNeverNestOrEscape(t *testing.T) {
	r, root := newRouteLib(t)
	mustWrite(t, filepath.Join(root, "refvault_media", "cats", "kittens", "k.png"), "kitten")
	before := treeOf(t, root)

	for _, target := range []string{"cats", "cats/kittens", "refvault_media/cats/kittens", "x/../cats/kittens", ".."} {
		w := postJSON(t, r, "/api/media/folder/move", models.MoveMediaFolderRequest{RootPath: root, SourceFolderPath: "cats", TargetFolderPath: target})
		if w.Code == http.StatusOK {
			t.Errorf("folder move into %q returned 200", target)
		}
	}
	for _, p := range []string{"", "refvault_media", "..", "cats/.."} {
		postJSON(t, r, "/api/media/folder/delete", models.DeleteMediaFolderRequest{RootPath: root, FolderPath: p, Mode: "delete_all"})
		postJSON(t, r, "/api/media/folder/rename", models.RenameMediaFolderRequest{RootPath: root, FolderPath: p, NewFolderName: "x"})
	}
	postJSON(t, r, "/api/media/folder/create", models.CreateMediaFolderRequest{RootPath: root, ParentFolder: "../..", FolderName: "escape"})
	postJSON(t, r, "/api/media/folder/create", models.CreateMediaFolderRequest{RootPath: root, FolderName: "cats"})
	postJSON(t, r, "/api/media/folder/rename", models.RenameMediaFolderRequest{RootPath: root, FolderPath: "cats/kittens", NewFolderName: "../../.."})

	after := treeOf(t, root)
	// A sanitized rename of kittens is fine as long as it stays a sibling.
	for k, v := range after {
		if strings.HasPrefix(k, "refvault_media/cats/") && !strings.HasPrefix(k, "refvault_media/cats/kittens") && v == "kitten" {
			delete(after, k)
			after["refvault_media/cats/kittens/k.png"] = v
		}
		if strings.HasPrefix(k, "refvault_media/cats/") && strings.HasSuffix(k, "/") && k != "refvault_media/cats/kittens/" && k != "refvault_media/cats/" {
			delete(after, k)
			after["refvault_media/cats/kittens/"] = ""
		}
	}
	requireUnchanged(t, "hostile folder operations", before, after)
	if exists(filepath.Join(filepath.Dir(root), "escape")) {
		t.Error("folder created outside the library")
	}
}

// ─── uploads ────────────────────────────────────────────────────────────────

func TestConcurrentUploadsSameNameKeepAll(t *testing.T) {
	r, root := newRouteLib(t)
	const n = 8
	var wg sync.WaitGroup
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			q := url.Values{}
			q.Set("rootPath", root)
			q.Set("fileName", "dup.png")
			q.Set("folder", "batch")
			req := httptest.NewRequest("POST", "/api/media/upload?"+q.Encode(), bytes.NewBufferString(fmt.Sprintf("upload-%d", i)))
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
		}(i)
	}
	wg.Wait()

	got := map[string]bool{}
	entries, _ := os.ReadDir(filepath.Join(root, "refvault_media", "batch"))
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), ".upload-") {
			t.Errorf("temp upload file left behind: %s", e.Name())
			continue
		}
		b, _ := os.ReadFile(filepath.Join(root, "refvault_media", "batch", e.Name()))
		got[string(b)] = true
	}
	for i := 0; i < n; i++ {
		if !got[fmt.Sprintf("upload-%d", i)] {
			t.Errorf("upload-%d was overwritten by a concurrent upload of the same name", i)
		}
	}
}

func TestUploadRejectsBadNamesWithoutWriting(t *testing.T) {
	r, root := newRouteLib(t)
	before := treeOf(t, root)
	for _, name := range []string{"../evil.png", "a/b.png", `a\b.png`, "..", "", "x.exe", ".a.png.json", "b.json"} {
		q := url.Values{}
		q.Set("rootPath", root)
		q.Set("fileName", name)
		req := httptest.NewRequest("POST", "/api/media/upload?"+q.Encode(), bytes.NewBufferString("payload"))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
	}
	requireUnchanged(t, "uploads with bad names", before, treeOf(t, root))
}

// ─── metadata writes ────────────────────────────────────────────────────────

// Writing metadata for a video that does not exist must not create folders
// (a typo or stale path would otherwise sprout stray directories).
func TestVideoMetadataWriteDoesNotCreateFolders(t *testing.T) {
	r, root := newRouteLib(t)
	before := treeOf(t, root)
	for _, rel := range []string{"refvault_videos/ghost", "refvault_media/new/deep", "boards/x", "", "refvault_media"} {
		putJSON(t, r, "/api/videos/metadata", models.PutVideoMetadataRequest{RootPath: root, VideoRelativePath: rel, Metadata: map[string]interface{}{"tags": []string{}}})
	}
	requireUnchanged(t, "metadata write for non-video paths", before, treeOf(t, root))
}

func TestVideoMetadataWriteKeepsVideoFiles(t *testing.T) {
	r, root := newRouteLib(t)
	w := putJSON(t, r, "/api/videos/metadata", models.PutVideoMetadataRequest{
		RootPath: root, VideoRelativePath: "refvault_videos/shot", Metadata: map[string]interface{}{"tags": []string{"new"}},
	})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	v := filepath.Join(root, "refvault_videos", "shot")
	for f, want := range map[string]string{"main.mp4": "main video", "clips/scene_01.mp4": "clip one", "clips/scene_02.mp4": "clip two"} {
		if got, _ := os.ReadFile(filepath.Join(v, f)); string(got) != want {
			t.Errorf("%s changed by metadata write", f)
		}
	}
	var meta map[string]interface{}
	if err := services.ReadJSONFile(filepath.Join(v, "metadata.json"), &meta); err != nil {
		t.Fatalf("metadata.json unreadable: %v", err)
	}
}

func TestClipMetadataWriteOnlyTouchesClipsJSON(t *testing.T) {
	r, root := newRouteLib(t)
	before := treeOf(t, root)
	w := putJSON(t, r, "/api/clips/metadata", models.PutClipMetadataRequest{
		RootPath: root, VideoRelativePath: "refvault_videos/shot", ClipMediaPath: "refvault_videos/shot/clips/scene_02.mp4",
		Metadata: map[string]interface{}{"tags": []string{"z"}},
	})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	after := treeOf(t, root)
	var clips map[string]interface{}
	_ = json.Unmarshal([]byte(after["refvault_videos/shot/clips.json"]), &clips)
	if clips["scene_01"] == nil {
		t.Error("other clip's metadata lost when saving scene_02")
	}
	delete(before, "refvault_videos/shot/clips.json")
	delete(after, "refvault_videos/shot/clips.json")
	requireUnchanged(t, "clip metadata write", before, after)
}

func TestMediaTagsUpdateKeepsOtherSidecarFields(t *testing.T) {
	r, root := newRouteLib(t)
	w := postJSON(t, r, "/api/media/tags", models.UpdateMediaTagsRequest{RootPath: root, MediaRelativePath: "refvault_media/cats/a.png", Tags: []string{"new"}})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	b, _ := os.ReadFile(filepath.Join(root, "refvault_media", "cats", ".a.png.json"))
	if !strings.Contains(string(b), `"keep"`) {
		t.Errorf("notes lost on tag update: %s", b)
	}
	before := treeOf(t, root)
	for _, p := range []string{"refvault_media/ghost.png", "refvault_media/cats", "../x.png", "refvault_media/new/deep/x.png"} {
		postJSON(t, r, "/api/media/tags", models.UpdateMediaTagsRequest{RootPath: root, MediaRelativePath: p, Tags: []string{"t"}})
	}
	requireUnchanged(t, "tag updates on missing paths", before, treeOf(t, root))
}

// ─── library init ───────────────────────────────────────────────────────────

func TestLibraryInitNeverTouchesExistingFiles(t *testing.T) {
	r, root := newRouteLib(t)
	before := treeOf(t, root)
	w := postJSON(t, r, "/api/library/init", models.InitLibraryRequest{TargetPath: root})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	after := treeOf(t, root)
	for k := range after {
		if _, ok := before[k]; !ok && strings.HasSuffix(k, "/") {
			delete(after, k) // new empty scaffold folders are fine
		}
	}
	requireUnchanged(t, "library init on a non-empty folder", before, after)
}
