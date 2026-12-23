package services

// Filesystem safety tests for every service that creates, moves, renames,
// overwrites or deletes files in the user's library. The library is the
// user's only copy of their data, so each test checks the invariant that
// matters most: no file is lost, overwritten, or written outside the folder
// it belongs to, and no folder is nested inside itself.

import (
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"testing"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
)

// ─── helpers ────────────────────────────────────────────────────────────────

// newLib creates an empty library root with a media folder and closes its
// cache DB when the test ends.
func newLib(t *testing.T) (root, mBase string) {
	t.Helper()
	root = t.TempDir()
	mBase = filepath.Join(root, "refvault_media")
	if err := os.MkdirAll(mBase, 0755); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.CloseVaultDb(root) })
	restorePermsOnCleanup(t, root)
	return root, mBase
}

// tempDir is t.TempDir with permissions restored before removal, so a test
// that catches a permission-mangling bug reports the bug, not a cleanup error.
func tempDir(t *testing.T) string {
	t.Helper()
	d := t.TempDir()
	restorePermsOnCleanup(t, d)
	return d
}

func restorePermsOnCleanup(t *testing.T, dir string) {
	t.Cleanup(func() {
		_ = os.Chmod(dir, 0755)
		_ = filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
			if d != nil && d.Type()&os.ModeSymlink != 0 {
				return nil
			}
			if d != nil && d.IsDir() {
				_ = os.Chmod(p, 0755)
			} else if err == nil {
				_ = os.Chmod(p, 0644)
			}
			if err != nil && d != nil && d.IsDir() {
				return nil
			}
			return nil
		})
	})
}

func fsWrite(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}
}

func fsRead(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("expected %s to exist: %v", path, err)
	}
	return string(b)
}

func fsExists(path string) bool {
	_, err := os.Lstat(path)
	return err == nil
}

func assertContent(t *testing.T, path, want string) {
	t.Helper()
	if got := fsRead(t, path); got != want {
		t.Errorf("%s: content %q, want %q", path, got, want)
	}
}

func assertGone(t *testing.T, path string) {
	t.Helper()
	if fsExists(path) {
		t.Errorf("%s should not exist", path)
	}
}

// snapshot returns every file under dir (relative, slash form) with its
// content, so a test can prove an operation left a tree byte-for-byte alone.
func snapshot(t *testing.T, dir string) map[string]string {
	t.Helper()
	out := map[string]string{}
	_ = filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		rel, _ := filepath.Rel(dir, p)
		rel = filepath.ToSlash(rel)
		// The SQLite cache is derived data, rebuilt by scanning.
		if rel == ".vault" || strings.HasPrefix(rel, ".vault/") || strings.Contains(rel, "/.vault") {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if d.IsDir() {
			out[rel+"/"] = ""
			return nil
		}
		if d.Type()&os.ModeSymlink != 0 {
			target, _ := os.Readlink(p)
			out[rel] = "-> " + target
			return nil
		}
		b, _ := os.ReadFile(p)
		out[rel] = string(b)
		return nil
	})
	return out
}

func assertSameTree(t *testing.T, before, after map[string]string) {
	t.Helper()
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
	if len(diffs) > 0 {
		t.Errorf("tree changed:\n  %s", strings.Join(diffs, "\n  "))
	}
}

func skipIfNoSymlinks(t *testing.T) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("symlinks need privileges on Windows")
	}
}

// ─── low-level primitives ───────────────────────────────────────────────────

func TestRobustRemoveAllRemovesNestedTree(t *testing.T) {
	dir := filepath.Join(tempDir(t), "victim")
	fsWrite(t, filepath.Join(dir, "a.png"), "a")
	fsWrite(t, filepath.Join(dir, "sub", "b.png"), "b")
	fsWrite(t, filepath.Join(dir, "sub", "deeper", "c.png"), "c")

	if err := RobustRemoveAll(dir); err != nil {
		t.Fatalf("RobustRemoveAll failed on a plain nested tree: %v", err)
	}
	assertGone(t, dir)
}

func TestRobustRemoveAllMissingPathIsNoop(t *testing.T) {
	if err := RobustRemoveAll(filepath.Join(tempDir(t), "nope")); err != nil {
		t.Fatalf("expected nil for missing path, got %v", err)
	}
	if err := RobustRemove(filepath.Join(tempDir(t), "nope.png")); err != nil {
		t.Fatalf("expected nil for missing file, got %v", err)
	}
}

// Deleting a folder that contains a symlink must remove the link only: never
// the file it points at, and never change that file's permissions.
func TestRobustRemoveAllLeavesSymlinkTargetsAlone(t *testing.T) {
	skipIfNoSymlinks(t)
	base := tempDir(t)
	outsideFile := filepath.Join(base, "outside", "keep.png")
	outsideDir := filepath.Join(base, "outside", "dir")
	fsWrite(t, outsideFile, "precious")
	fsWrite(t, filepath.Join(outsideDir, "inner.png"), "inner")
	if err := os.Chmod(outsideFile, 0600); err != nil {
		t.Fatal(err)
	}

	victim := filepath.Join(base, "victim")
	fsWrite(t, filepath.Join(victim, "x.png"), "x")
	if err := os.Symlink(outsideFile, filepath.Join(victim, "link.png")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outsideDir, filepath.Join(victim, "linkdir")); err != nil {
		t.Fatal(err)
	}

	_ = RobustRemoveAll(victim)

	assertContent(t, outsideFile, "precious")
	assertContent(t, filepath.Join(outsideDir, "inner.png"), "inner")
	if info, err := os.Stat(outsideFile); err == nil && info.Mode().Perm() != 0600 {
		t.Errorf("symlink target permissions changed: %v, want 0600", info.Mode().Perm())
	}
}

func TestRobustRemoveDoesNotRemoveNonEmptyDir(t *testing.T) {
	dir := filepath.Join(tempDir(t), "folder")
	fsWrite(t, filepath.Join(dir, "keep.png"), "k")
	if err := RobustRemove(dir); err == nil {
		t.Error("RobustRemove on a non-empty directory should fail")
	}
	assertContent(t, filepath.Join(dir, "keep.png"), "k")
}

// Copying a file onto itself must never truncate it (os.Create truncates dst
// before src is read).
func TestCopyFileOntoItselfKeepsContent(t *testing.T) {
	p := filepath.Join(tempDir(t), "same.png")
	fsWrite(t, p, "original bytes")
	_ = CopyFile(p, p)
	assertContent(t, p, "original bytes")
}

func TestCopyFileOntoItselfViaAliasKeepsContent(t *testing.T) {
	skipIfNoSymlinks(t)
	base := tempDir(t)
	real := filepath.Join(base, "real")
	fsWrite(t, filepath.Join(real, "a.png"), "original bytes")
	alias := filepath.Join(base, "alias")
	if err := os.Symlink(real, alias); err != nil {
		t.Fatal(err)
	}
	_ = CopyFile(filepath.Join(real, "a.png"), filepath.Join(alias, "a.png"))
	assertContent(t, filepath.Join(real, "a.png"), "original bytes")
}

func TestMoveFileStrict(t *testing.T) {
	base := tempDir(t)
	src := filepath.Join(base, "a", "src.png")
	dst := filepath.Join(base, "b", "dst.png")
	fsWrite(t, src, "data")
	if err := os.MkdirAll(filepath.Dir(dst), 0755); err != nil {
		t.Fatal(err)
	}
	if err := moveFileStrict(src, dst); err != nil {
		t.Fatal(err)
	}
	assertGone(t, src)
	assertContent(t, dst, "data")

	// Missing source: error, and nothing created at dst.
	dst2 := filepath.Join(base, "b", "dst2.png")
	if err := moveFileStrict(filepath.Join(base, "missing.png"), dst2); err == nil {
		t.Error("expected error moving a missing file")
	}
	assertGone(t, dst2)
}

func TestWriteFileAtomicReplacesWithoutLeftovers(t *testing.T) {
	dir := tempDir(t)
	p := filepath.Join(dir, "board.json")
	fsWrite(t, p, "old")
	if err := WriteFileAtomic(p, []byte("new"), 0644); err != nil {
		t.Fatal(err)
	}
	assertContent(t, p, "new")
	entries, _ := os.ReadDir(dir)
	if len(entries) != 1 {
		var names []string
		for _, e := range entries {
			names = append(names, e.Name())
		}
		t.Errorf("temp files left behind: %v", names)
	}
}

func TestWriteFileAtomicFailureKeepsOriginal(t *testing.T) {
	if runtime.GOOS == "windows" || os.Geteuid() == 0 {
		t.Skip("needs POSIX permissions and a non-root user")
	}
	dir := filepath.Join(tempDir(t), "ro")
	p := filepath.Join(dir, "board.json")
	fsWrite(t, p, "old")
	if err := os.Chmod(dir, 0555); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(dir, 0755) })

	if err := WriteFileAtomic(p, []byte("new"), 0644); err == nil {
		t.Error("expected error writing into read-only dir")
	}
	assertContent(t, p, "old")
}

func TestWriteJSONFileUnmarshalableKeepsOriginal(t *testing.T) {
	dir := tempDir(t)
	p := filepath.Join(dir, "metadata.json")
	fsWrite(t, p, `{"keep":true}`)
	if err := WriteJSONFile(p, map[string]interface{}{"bad": func() {}}); err == nil {
		t.Fatal("expected marshal error")
	}
	assertContent(t, p, `{"keep":true}`)
	entries, _ := os.ReadDir(dir)
	if len(entries) != 1 {
		t.Errorf("expected only metadata.json, found %d entries", len(entries))
	}
}

func TestGetUniqueDestPathNeverReturnsExistingFile(t *testing.T) {
	dir := tempDir(t)
	for _, n := range []string{"a.png", "a_1.png", "a_2.png", "b_7.png", "noext"} {
		fsWrite(t, filepath.Join(dir, n), n)
	}
	for _, name := range []string{"a.png", "a_1.png", "b_7.png", "noext", "fresh.png"} {
		got := GetUniqueDestPath(dir, name, "")
		if filepath.Dir(got) != dir {
			t.Errorf("%s: result %s left the destination folder", name, got)
		}
		if name != "fresh.png" && fsExists(got) {
			t.Errorf("%s: returned existing path %s", name, got)
		}
		if name == "fresh.png" && filepath.Base(got) != "fresh.png" {
			t.Errorf("free name was changed: %s", got)
		}
	}
	// srcPath equal to the destination means "already in place".
	self := filepath.Join(dir, "a.png")
	if got := GetUniqueDestPath(dir, "a.png", self); got != self {
		t.Errorf("same-path move should keep the name, got %s", got)
	}
}

// ─── sidecars ───────────────────────────────────────────────────────────────

func TestRenameSidecarMovesBothForms(t *testing.T) {
	dir := tempDir(t)
	oldMedia := filepath.Join(dir, "a.png")
	newMedia := filepath.Join(dir, "sub", "b.png")
	fsWrite(t, oldMedia, "img")
	fsWrite(t, GetSidecarPath(oldMedia), `{"tags":["hidden"]}`)
	fsWrite(t, oldMedia+".json", `{"tags":["legacy"]}`)

	if err := RenameSidecar(oldMedia, newMedia); err != nil {
		t.Fatal(err)
	}
	assertGone(t, GetSidecarPath(oldMedia))
	assertGone(t, oldMedia+".json")
	assertContent(t, GetSidecarPath(newMedia), `{"tags":["hidden"]}`)
	assertContent(t, newMedia+".json", `{"tags":["legacy"]}`)
}

func TestRemoveSidecarOnlyTouchesItsOwnFiles(t *testing.T) {
	dir := tempDir(t)
	media := filepath.Join(dir, "a.png")
	fsWrite(t, media, "img")
	fsWrite(t, GetSidecarPath(media), "{}")
	fsWrite(t, filepath.Join(dir, ".a.png.json.bak"), "backup")
	fsWrite(t, filepath.Join(dir, ".ab.png.json"), "other")
	fsWrite(t, filepath.Join(dir, FolderMetaFilename), "folder")

	_ = RemoveSidecar(media)

	assertContent(t, media, "img")
	assertGone(t, GetSidecarPath(media))
	assertContent(t, filepath.Join(dir, ".a.png.json.bak"), "backup")
	assertContent(t, filepath.Join(dir, ".ab.png.json"), "other")
	assertContent(t, filepath.Join(dir, FolderMetaFilename), "folder")
}

func TestWriteSidecarConcurrentWritesStayValid(t *testing.T) {
	media := filepath.Join(tempDir(t), "a.png")
	fsWrite(t, media, "img")
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_ = WriteSidecar(media, &SidecarMetadata{Tags: []string{"t", strings.Repeat("x", i)}})
		}(i)
	}
	wg.Wait()
	invalidateCachedSidecar(media)
	if _, err := ReadSidecar(media); err != nil {
		t.Fatalf("sidecar corrupted by concurrent writes: %v", err)
	}
	entries, _ := os.ReadDir(filepath.Dir(media))
	for _, e := range entries {
		if strings.HasSuffix(e.Name(), ".tmp") {
			t.Errorf("temp file left behind: %s", e.Name())
		}
	}
}

// ─── media folder create / rename / move / delete ───────────────────────────

func TestCreateMediaFolderNeverEscapesOrClobbers(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "existing", "keep.png"), "k")
	fsWrite(t, filepath.Join(root, "outside.txt"), "o")
	before := snapshot(t, root)

	bad := []models.CreateMediaFolderRequest{
		{FolderName: "existing"},                        // already exists
		{ParentFolder: "..", FolderName: "escape"},      // parent escapes
		{ParentFolder: "../..", FolderName: "escape"},   // parent escapes further
		{ParentFolder: "a/../../..", FolderName: "esc"}, // hidden traversal
		{ParentFolder: "refvault_media/..", FolderName: "esc"},
	}
	for _, req := range bad {
		req.RootPath = root
		if _, err := CreateMediaFolder(root, req); err == nil {
			t.Errorf("CreateMediaFolder(%+v) should fail", req)
		}
	}
	// ".." as a name is sanitized, never used as a path step.
	if rel, err := CreateMediaFolder(root, models.CreateMediaFolderRequest{FolderName: ".."}); err == nil {
		if !isContainedStrict(mBase, filepath.Join(mBase, rel)) {
			t.Errorf("folder name '..' created %q outside media", rel)
		}
		_ = os.RemoveAll(filepath.Join(mBase, rel))
	}
	assertSameTree(t, before, snapshot(t, root))
}

func TestCreateMediaFolderNested(t *testing.T) {
	root, mBase := newLib(t)
	rel, err := CreateMediaFolder(root, models.CreateMediaFolderRequest{ParentFolder: "a/b", FolderName: "c"})
	if err != nil {
		t.Fatal(err)
	}
	if rel != "a/b/c" {
		t.Errorf("got %q, want a/b/c", rel)
	}
	if info, err := os.Stat(filepath.Join(mBase, "a", "b", "c")); err != nil || !info.IsDir() {
		t.Error("nested folder not created")
	}
	// Folder name with a slash must not create extra nesting.
	rel, err = CreateMediaFolder(root, models.CreateMediaFolderRequest{FolderName: "x/y"})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(rel, "/") {
		t.Errorf("slash in folder name created nested path %q", rel)
	}
}

func TestRenameMediaFolderSafety(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "a", "one.png"), "1")
	fsWrite(t, filepath.Join(mBase, "b", "two.png"), "2")
	fsWrite(t, filepath.Join(root, "outside.txt"), "o")
	before := snapshot(t, root)

	bad := []models.RenameMediaFolderRequest{
		{FolderPath: "a", NewFolderName: "b"}, // target exists: must not merge or clobber
		{FolderPath: "a", NewFolderName: "a"}, // same name
		{FolderPath: "", NewFolderName: "x"},  // root
		{FolderPath: ".", NewFolderName: "x"}, // root
		{FolderPath: "refvault_media", NewFolderName: "x"},
		{FolderPath: "..", NewFolderName: "x"},   // escape
		{FolderPath: "a/..", NewFolderName: "x"}, // resolves to root
		{FolderPath: "missing", NewFolderName: "x"},
	}
	for _, req := range bad {
		req.RootPath = root
		if _, _, _, err := RenameMediaFolder(root, req); err == nil {
			t.Errorf("RenameMediaFolder(%+v) should fail", req)
		}
	}
	assertSameTree(t, before, snapshot(t, root))

	// Traversal in the new name stays a single sibling folder.
	_, newRel, _, err := RenameMediaFolder(root, models.RenameMediaFolderRequest{FolderPath: "a", NewFolderName: "../../escaped"})
	if err == nil {
		if !isContainedStrict(mBase, filepath.Join(mBase, newRel)) || strings.Contains(newRel, "/") {
			t.Errorf("rename to traversal name produced %q", newRel)
		}
		assertContent(t, filepath.Join(mBase, newRel, "one.png"), "1")
	}
	assertGone(t, filepath.Join(root, "escaped"))
	assertGone(t, filepath.Join(filepath.Dir(root), "escaped"))
}

func TestRenameMediaFolderKeepsContentsAndSidecars(t *testing.T) {
	root, mBase := newLib(t)
	img := filepath.Join(mBase, "cats", "sub", "c.png")
	fsWrite(t, img, "cat")
	fsWrite(t, GetSidecarPath(img), `{"tags":["fluffy"]}`)
	fsWrite(t, filepath.Join(mBase, "cats", FolderMetaFilename), `{"description":"d"}`)

	if _, _, _, err := RenameMediaFolder(root, models.RenameMediaFolderRequest{FolderPath: "cats", NewFolderName: "Felines"}); err != nil {
		t.Fatal(err)
	}
	newImg := filepath.Join(mBase, "Felines", "sub", "c.png")
	assertContent(t, newImg, "cat")
	assertContent(t, GetSidecarPath(newImg), `{"tags":["fluffy"]}`)
	assertContent(t, filepath.Join(mBase, "Felines", FolderMetaFilename), `{"description":"d"}`)
	assertGone(t, filepath.Join(mBase, "cats"))
}

func TestMoveMediaFolderNeverNestsIntoItself(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "a", "sub", "deep", "x.png"), "x")
	fsWrite(t, filepath.Join(mBase, "a", "y.png"), "y")
	fsWrite(t, filepath.Join(mBase, "other", "z.png"), "z")
	before := snapshot(t, root)

	for _, target := range []string{
		"a",                    // into itself
		"a/sub",                // into child
		"a/sub/deep",           // into grandchild
		"refvault_media/a/sub", // prefixed form
		"a/sub/",               // trailing slash
		"/a/sub",               // leading slash
		"other/../a/sub",       // unclean path that resolves to a child
		"./a/sub",              // dot prefix
		"a//sub",               // double slash
		"..",                   // escape
		"../..",                // escape
		"missing",              // nonexistent target
	} {
		_, _, _, err := MoveMediaFolder(root, models.MoveMediaFolderRequest{SourceFolderPath: "a", TargetFolderPath: target})
		if err == nil {
			t.Errorf("moving 'a' into %q should fail", target)
		}
	}
	for _, src := range []string{"", ".", "..", "refvault_media", "a/.."} {
		if _, _, _, err := MoveMediaFolder(root, models.MoveMediaFolderRequest{SourceFolderPath: src, TargetFolderPath: "other"}); err == nil {
			t.Errorf("moving source %q should fail", src)
		}
	}
	assertSameTree(t, before, snapshot(t, root))
}

// Moving into a symlink that points back inside the source must not create a
// loop or lose data.
func TestMoveMediaFolderIntoSymlinkToOwnChild(t *testing.T) {
	skipIfNoSymlinks(t)
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "a", "sub", "x.png"), "x")
	if err := os.Symlink(filepath.Join(mBase, "a", "sub"), filepath.Join(mBase, "link")); err != nil {
		t.Fatal(err)
	}
	_, _, _, err := MoveMediaFolder(root, models.MoveMediaFolderRequest{SourceFolderPath: "a", TargetFolderPath: "link"})
	if err == nil {
		t.Error("moving a folder into a symlink to its own child should fail")
	}
	assertContent(t, filepath.Join(mBase, "a", "sub", "x.png"), "x")
}

func TestMoveMediaFolderSimilarPrefixIsAllowed(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "a", "x.png"), "x")
	fsWrite(t, filepath.Join(mBase, "ab", "y.png"), "y")
	if _, newRel, _, err := MoveMediaFolder(root, models.MoveMediaFolderRequest{SourceFolderPath: "a", TargetFolderPath: "ab"}); err != nil {
		t.Fatalf("'a' into 'ab' is not a self-move: %v", err)
	} else if newRel != "ab/a" {
		t.Errorf("newRel %q, want ab/a", newRel)
	}
	assertContent(t, filepath.Join(mBase, "ab", "a", "x.png"), "x")
	assertContent(t, filepath.Join(mBase, "ab", "y.png"), "y")
}

func TestMoveMediaFolderNameClashDoesNotMerge(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "a", "dup", "1.png"), "from a")
	fsWrite(t, filepath.Join(mBase, "b", "dup", "1.png"), "from b")
	before := snapshot(t, root)
	if _, _, _, err := MoveMediaFolder(root, models.MoveMediaFolderRequest{SourceFolderPath: "a/dup", TargetFolderPath: "b"}); err == nil {
		t.Error("moving onto an existing folder name should fail")
	}
	assertSameTree(t, before, snapshot(t, root))
}

func TestMoveMediaFolderToRootAndBack(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "p", "c", "x.png"), "x")
	if _, _, _, err := MoveMediaFolder(root, models.MoveMediaFolderRequest{SourceFolderPath: "p/c", TargetFolderPath: ""}); err != nil {
		t.Fatal(err)
	}
	assertContent(t, filepath.Join(mBase, "c", "x.png"), "x")
	if _, _, _, err := MoveMediaFolder(root, models.MoveMediaFolderRequest{SourceFolderPath: "c", TargetFolderPath: "p"}); err != nil {
		t.Fatal(err)
	}
	assertContent(t, filepath.Join(mBase, "p", "c", "x.png"), "x")
	// Already in place: no-op, nothing lost.
	if _, _, _, err := MoveMediaFolder(root, models.MoveMediaFolderRequest{SourceFolderPath: "p/c", TargetFolderPath: "p"}); err != nil {
		t.Fatal(err)
	}
	assertContent(t, filepath.Join(mBase, "p", "c", "x.png"), "x")
}

func TestDeleteMediaFolderRejectsRootAndEscapes(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "a", "x.png"), "x")
	fsWrite(t, filepath.Join(root, "refvault_videos", "v", "main.mp4"), "video")
	fsWrite(t, filepath.Join(root, "boards", "b.json"), "{}")
	before := snapshot(t, root)

	for _, mode := range []string{"delete_all", "move_to_parent"} {
		for _, p := range []string{"", ".", "/", "refvault_media", "refvault_media/", "..", "../refvault_videos", "a/..", "a/../..", "missing"} {
			if _, _, err := DeleteMediaFolder(root, models.DeleteMediaFolderRequest{FolderPath: p, Mode: mode}); err == nil {
				t.Errorf("DeleteMediaFolder(%q, %s) should fail", p, mode)
			}
		}
	}
	assertSameTree(t, before, snapshot(t, root))
}

func TestDeleteMediaFolderOnlyDeletesTarget(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "a", "x.png"), "x")
	fsWrite(t, filepath.Join(mBase, "ab", "y.png"), "y")  // shares the prefix "a"
	fsWrite(t, filepath.Join(mBase, "a b", "z.png"), "z") // shares the prefix "a"
	fsWrite(t, filepath.Join(mBase, "top.png"), "t")
	if err := SyncMediaCache(root); err != nil {
		t.Fatal(err)
	}

	if _, _, err := DeleteMediaFolder(root, models.DeleteMediaFolderRequest{FolderPath: "a", Mode: "delete_all"}); err != nil {
		t.Fatal(err)
	}
	assertGone(t, filepath.Join(mBase, "a"))
	assertContent(t, filepath.Join(mBase, "ab", "y.png"), "y")
	assertContent(t, filepath.Join(mBase, "a b", "z.png"), "z")
	assertContent(t, filepath.Join(mBase, "top.png"), "t")

	items, err := GetCachedMediaItems(root)
	if err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	for _, it := range items {
		seen[it.RelativePath] = true
	}
	for _, want := range []string{"refvault_media/ab/y.png", "refvault_media/a b/z.png", "refvault_media/top.png"} {
		if !seen[want] {
			t.Errorf("cache row for %s was dropped by deleting a sibling folder", want)
		}
	}
}

// "Delete folder, keep files" must keep every file: non-media files (notes,
// .psd, .blend, ...) and files in nested subfolders included.
func TestDeleteMediaFolderMoveToParentKeepsEveryFile(t *testing.T) {
	root, mBase := newLib(t)
	dir := filepath.Join(mBase, "proj", "refs")
	fsWrite(t, filepath.Join(dir, "a.png"), "a")
	fsWrite(t, GetSidecarPath(filepath.Join(dir, "a.png")), `{"tags":["t"]}`)
	fsWrite(t, filepath.Join(dir, "notes.txt"), "my notes")
	fsWrite(t, filepath.Join(dir, "sketch.psd"), "psd")
	fsWrite(t, filepath.Join(dir, "nested", "b.png"), "b")
	fsWrite(t, filepath.Join(mBase, "proj", "a.png"), "existing parent file")

	_, _, err := DeleteMediaFolder(root, models.DeleteMediaFolderRequest{FolderPath: "proj/refs", Mode: "move_to_parent"})

	parent := filepath.Join(mBase, "proj")
	// The existing parent file must never be overwritten.
	assertContent(t, filepath.Join(parent, "a.png"), "existing parent file")

	// Every byte of user data must still exist somewhere under the parent.
	found := map[string]bool{}
	_ = filepath.WalkDir(parent, func(p string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			b, _ := os.ReadFile(p)
			found[string(b)] = true
		}
		return nil
	})
	for _, content := range []string{"a", "my notes", "psd", "b", `{"tags":["t"]}`} {
		if !found[content] {
			t.Errorf("file with content %q was lost (err=%v)", content, err)
		}
	}
}

// ─── batch move / delete / move to project ──────────────────────────────────

func TestBatchMoveMediaNeverOverwrites(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "src", "a.png"), "moving")
	fsWrite(t, GetSidecarPath(filepath.Join(mBase, "src", "a.png")), `{"tags":["moving"]}`)
	fsWrite(t, filepath.Join(mBase, "dst", "a.png"), "existing")
	fsWrite(t, GetSidecarPath(filepath.Join(mBase, "dst", "a.png")), `{"tags":["existing"]}`)

	n, res, err := BatchMoveMedia(root, models.BatchMoveMediaRequest{
		MediaRelativePaths: []string{"refvault_media/src/a.png", "refvault_media/src/a.png"},
		TargetCategory:     "dst",
	})
	if err != nil || n != 1 || len(res) != 1 {
		t.Fatalf("n=%d res=%v err=%v", n, res, err)
	}
	assertContent(t, filepath.Join(mBase, "dst", "a.png"), "existing")
	assertContent(t, GetSidecarPath(filepath.Join(mBase, "dst", "a.png")), `{"tags":["existing"]}`)
	moved := filepath.Join(root, filepath.FromSlash(res[0].NewPath))
	assertContent(t, moved, "moving")
	assertContent(t, GetSidecarPath(moved), `{"tags":["moving"]}`)
	assertGone(t, filepath.Join(mBase, "src", "a.png"))
}

func TestBatchMoveMediaIgnoresPathsOutsideMedia(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(root, "refvault_videos", "v", "main.mp4"), "video")
	fsWrite(t, filepath.Join(root, "boards", "b.json"), "{}")
	fsWrite(t, filepath.Join(root, "root.png"), "r")
	fsWrite(t, filepath.Join(mBase, "ok.png"), "ok")
	before := snapshot(t, root)

	n, _, _ := BatchMoveMedia(root, models.BatchMoveMediaRequest{
		MediaRelativePaths: []string{
			"refvault_videos/v/main.mp4", "boards/b.json", "root.png",
			"refvault_media/../root.png", "../outside.png", "refvault_media",
		},
		TargetCategory: "dst",
	})
	if n != 0 {
		t.Errorf("moved %d items from outside the media folder", n)
	}
	// A bad target never moves anything either.
	for _, target := range []string{"..", "../refvault_videos", "a/../../.."} {
		if n, _, _ := BatchMoveMedia(root, models.BatchMoveMediaRequest{
			MediaRelativePaths: []string{"refvault_media/ok.png"}, TargetCategory: target,
		}); n != 0 {
			t.Errorf("target %q accepted", target)
		}
	}
	after := snapshot(t, root)
	delete(after, "refvault_media/dst/") // an empty dst folder is harmless
	assertSameTree(t, before, after)
}

func TestBatchMoveMediaSameFolderIsNoop(t *testing.T) {
	root, mBase := newLib(t)
	p := filepath.Join(mBase, "cat", "a.png")
	fsWrite(t, p, "a")
	if _, _, err := BatchMoveMedia(root, models.BatchMoveMediaRequest{
		MediaRelativePaths: []string{"refvault_media/cat/a.png"}, TargetCategory: "cat",
	}); err != nil {
		t.Fatal(err)
	}
	assertContent(t, p, "a")
	entries, _ := os.ReadDir(filepath.Dir(p))
	if len(entries) != 1 {
		t.Errorf("moving into the same folder created copies: %d entries", len(entries))
	}
}

func TestBatchDeleteMediaOnlyDeletesMediaFiles(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(root, "refvault_videos", "v", "main.mp4"), "video")
	fsWrite(t, filepath.Join(root, "boards", "b.json"), "{}")
	fsWrite(t, filepath.Join(root, "library.json"), "{}")
	fsWrite(t, filepath.Join(mBase, "folder", "keep.png"), "keep")
	fsWrite(t, filepath.Join(mBase, "empty", ".keep"), "")
	before := snapshot(t, root)

	n, _ := BatchDeleteMedia(root, models.BatchDeleteMediaRequest{MediaRelativePaths: []string{
		"refvault_videos/v/main.mp4", "boards/b.json", "library.json",
		"refvault_media/../library.json", "../x.png", "refvault_media",
		"refvault_media/folder", "", ".",
	}})
	if n != 0 {
		t.Errorf("deleted %d paths that are not media files", n)
	}
	assertSameTree(t, before, snapshot(t, root))
}

func TestBatchDeleteMediaThroughSymlinkedFolderStaysInside(t *testing.T) {
	skipIfNoSymlinks(t)
	root, mBase := newLib(t)
	outside := filepath.Join(filepath.Dir(root), filepath.Base(root)+"-outside")
	fsWrite(t, filepath.Join(outside, "precious.png"), "precious")
	t.Cleanup(func() { _ = os.RemoveAll(outside) })
	if err := os.Symlink(outside, filepath.Join(mBase, "linked")); err != nil {
		t.Fatal(err)
	}

	_, _ = BatchDeleteMedia(root, models.BatchDeleteMediaRequest{MediaRelativePaths: []string{"refvault_media/linked/precious.png"}})
	assertContent(t, filepath.Join(outside, "precious.png"), "precious")
}

func TestBatchDeleteMediaRemovesFileAndSidecar(t *testing.T) {
	root, mBase := newLib(t)
	p := filepath.Join(mBase, "a.png")
	fsWrite(t, p, "a")
	fsWrite(t, GetSidecarPath(p), "{}")
	fsWrite(t, filepath.Join(mBase, "b.png"), "b")
	if n, _ := BatchDeleteMedia(root, models.BatchDeleteMediaRequest{MediaRelativePaths: []string{"refvault_media/a.png", "refvault_media/a.png"}}); n != 1 {
		t.Errorf("deleted %d, want 1", n)
	}
	assertGone(t, p)
	assertGone(t, GetSidecarPath(p))
	assertContent(t, filepath.Join(mBase, "b.png"), "b")
}

func TestMoveMediaToProjectNeverOverwrites(t *testing.T) {
	src, srcM := newLib(t)
	dst, dstM := newLib(t)
	fsWrite(t, filepath.Join(srcM, "a.png"), "from src")
	fsWrite(t, GetSidecarPath(filepath.Join(srcM, "a.png")), `{"tags":["src"]}`)
	fsWrite(t, filepath.Join(dstM, "in", "a.png"), "existing")
	fsWrite(t, GetSidecarPath(filepath.Join(dstM, "in", "a.png")), `{"tags":["dst"]}`)

	n, moved, err := MoveMediaToProject(models.MoveMediaToProjectRequest{
		SourceRootPath: src, TargetProjectPath: dst,
		MediaRelativePaths: []string{"refvault_media/a.png"}, TargetFolder: "in",
	})
	if err != nil || n != 1 {
		t.Fatalf("n=%d err=%v", n, err)
	}
	assertContent(t, filepath.Join(dstM, "in", "a.png"), "existing")
	assertContent(t, GetSidecarPath(filepath.Join(dstM, "in", "a.png")), `{"tags":["dst"]}`)
	newAbs := filepath.Join(dst, filepath.FromSlash(moved[0]))
	assertContent(t, newAbs, "from src")
	assertContent(t, GetSidecarPath(newAbs), `{"tags":["src"]}`)
	assertGone(t, filepath.Join(srcM, "a.png"))
}

func TestMoveMediaToProjectRejectsSameOrNestedTarget(t *testing.T) {
	src, srcM := newLib(t)
	fsWrite(t, filepath.Join(srcM, "a.png"), "a")
	before := snapshot(t, src)
	for _, tgt := range []string{src, src + "/", src + "/."} {
		if _, _, err := MoveMediaToProject(models.MoveMediaToProjectRequest{
			SourceRootPath: src, TargetProjectPath: tgt, MediaRelativePaths: []string{"refvault_media/a.png"},
		}); err == nil {
			t.Errorf("same project %q accepted", tgt)
		}
	}
	assertSameTree(t, before, snapshot(t, src))
}

// ─── clean orphans ──────────────────────────────────────────────────────────

func TestCleanOrphansNeverRemovesUserData(t *testing.T) {
	root, mBase := newLib(t)
	fsWrite(t, filepath.Join(mBase, "a", "x.png"), "x")
	fsWrite(t, GetSidecarPath(filepath.Join(mBase, "a", "x.png")), "{}")
	fsWrite(t, filepath.Join(mBase, "a", "notes.txt"), "notes")
	fsWrite(t, filepath.Join(mBase, "meta-only", FolderMetaFilename), `{"description":"keep me"}`)
	fsWrite(t, filepath.Join(mBase, ".dotfile.png"), "dot")
	fsWrite(t, filepath.Join(mBase, ".dotfile.png.json"), "{}") // sidecar of a dot-named file
	fsWrite(t, filepath.Join(mBase, "ghost", ".gone.png.json"), "{}")
	if err := os.MkdirAll(filepath.Join(mBase, "empty", "deeper", "deepest"), 0755); err != nil {
		t.Fatal(err)
	}

	if _, _, err := CleanOrphans(root); err != nil {
		t.Fatal(err)
	}

	assertContent(t, filepath.Join(mBase, "a", "x.png"), "x")
	assertContent(t, GetSidecarPath(filepath.Join(mBase, "a", "x.png")), "{}")
	assertContent(t, filepath.Join(mBase, "a", "notes.txt"), "notes")
	assertContent(t, filepath.Join(mBase, "meta-only", FolderMetaFilename), `{"description":"keep me"}`)
	assertContent(t, filepath.Join(mBase, ".dotfile.png"), "dot")
	assertContent(t, filepath.Join(mBase, ".dotfile.png.json"), "{}")
	assertGone(t, filepath.Join(mBase, "ghost"))
	assertGone(t, filepath.Join(mBase, "empty"))
	if info, err := os.Stat(mBase); err != nil || !info.IsDir() {
		t.Error("media root itself was removed")
	}
}

func TestCleanOrphansDoesNotFollowSymlinks(t *testing.T) {
	skipIfNoSymlinks(t)
	root, mBase := newLib(t)
	outside := filepath.Join(filepath.Dir(root), filepath.Base(root)+"-ext")
	fsWrite(t, filepath.Join(outside, ".orphan.png.json"), "{}")
	if err := os.MkdirAll(filepath.Join(outside, "empty"), 0755); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(outside) })
	if err := os.Symlink(outside, filepath.Join(mBase, "ext")); err != nil {
		t.Fatal(err)
	}
	_, _, _ = CleanOrphans(root)
	assertContent(t, filepath.Join(outside, ".orphan.png.json"), "{}")
	if !fsExists(filepath.Join(outside, "empty")) {
		t.Error("CleanOrphans removed a folder outside the library through a symlink")
	}
}

// ─── folder metadata / video folders / boards ───────────────────────────────

func TestWriteFolderMetaStaysInsideMedia(t *testing.T) {
	root, mBase := newLib(t)
	before := snapshot(t, filepath.Dir(root))
	for _, p := range []string{"..", "../..", "a/../..", "../refvault_videos"} {
		if _, err := WriteFolderMeta(root, p, models.FolderMetadata{Description: "x"}); err == nil {
			t.Errorf("WriteFolderMeta(%q) should fail", p)
		}
	}
	assertSameTree(t, before, snapshot(t, filepath.Dir(root)))

	if _, err := WriteFolderMeta(root, "a/b", models.FolderMetadata{Description: "x"}); err != nil {
		t.Fatal(err)
	}
	entries, _ := os.ReadDir(filepath.Join(mBase, "a", "b"))
	if len(entries) != 1 || entries[0].Name() != FolderMetaFilename {
		t.Errorf("unexpected files after WriteFolderMeta: %v", entries)
	}
}

func TestWriteFolderMetaConcurrent(t *testing.T) {
	root, mBase := newLib(t)
	if err := os.MkdirAll(filepath.Join(mBase, "f"), 0755); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	errs := make(chan error, 20)
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			if _, err := WriteFolderMeta(root, "f", models.FolderMetadata{Description: strings.Repeat("d", i)}); err != nil {
				errs <- err
			}
		}(i)
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Errorf("concurrent folder meta write failed: %v", err)
	}
	if _, err := ReadFolderMeta(root, "f"); err != nil {
		t.Errorf("folder meta unreadable after concurrent writes: %v", err)
	}
}

func TestCreateVideoFolderNeverReusesExisting(t *testing.T) {
	root, _ := newLib(t)
	vBase := filepath.Join(root, "refvault_videos")
	fsWrite(t, filepath.Join(vBase, "my-video", "metadata.json"), `{"keep":true}`)
	fsWrite(t, filepath.Join(vBase, "my-video", "main.mp4"), "video")

	seen := map[string]bool{"refvault_videos/my-video": true}
	for i := 0; i < 3; i++ {
		rel, _, err := CreateVideoFolder(root, "My Video", nil)
		if err != nil {
			t.Fatal(err)
		}
		if seen[rel] {
			t.Errorf("CreateVideoFolder reused %s", rel)
		}
		seen[rel] = true
	}
	assertContent(t, filepath.Join(vBase, "my-video", "metadata.json"), `{"keep":true}`)
	assertContent(t, filepath.Join(vBase, "my-video", "main.mp4"), "video")

	for _, title := range []string{"..", "../../escape", "/", "a/b"} {
		rel, abs, err := CreateVideoFolder(root, title, nil)
		if err != nil {
			continue
		}
		if !isContainedStrict(vBase, abs) || strings.Count(rel, "/") != 1 {
			t.Errorf("title %q created %s", title, rel)
		}
	}
}

func TestCanvasBoardDeleteAndSaveStayInBoardsDir(t *testing.T) {
	root, _ := newLib(t)
	fsWrite(t, filepath.Join(root, "library.json"), "{}")
	fsWrite(t, filepath.Join(root, "boards", "real.json"), `{"id":"real"}`)
	before := snapshot(t, root)
	for _, id := range []string{"../library", "..", ".", "", "a/b", `..\library`, "../library.json"} {
		_ = DeleteCanvasBoard(root, id)
		if _, err := SaveCanvasBoard(root, models.CanvasBoard{ID: id}); err == nil && id != "" {
			t.Errorf("SaveCanvasBoard accepted id %q", id)
		}
	}
	after := snapshot(t, root)
	// An empty id gets an auto-generated name; that's a new board, not damage.
	for k := range after {
		if strings.HasPrefix(k, "boards/board_") {
			delete(after, k)
		}
	}
	assertSameTree(t, before, after)
}

// ─── clip resequencing ──────────────────────────────────────────────────────

func TestResequenceSceneClipsKeepsOtherClips(t *testing.T) {
	root, _ := newLib(t)
	videoDir := filepath.Join(root, "refvault_videos", "v")
	clips := filepath.Join(videoDir, "clips")
	fsWrite(t, filepath.Join(videoDir, "main.mp4"), "main")
	fsWrite(t, filepath.Join(clips, "scene_01.mp4"), "one")
	fsWrite(t, filepath.Join(clips, "scene_02.mp4"), "two")
	fsWrite(t, filepath.Join(clips, "scene_03.mp4"), "three")
	fsWrite(t, filepath.Join(clips, "custom.mp4"), "custom")
	if err := WriteJSONFile(filepath.Join(videoDir, "clips.json"), map[string]interface{}{
		"scene_01": "m1", "scene_02": "m2", "scene_03": "m3", "custom": "mc",
	}); err != nil {
		t.Fatal(err)
	}

	if err := ResequenceSceneClips(root, videoDir, "refvault_videos/v", filepath.Join(clips, "scene_02.mp4")); err != nil {
		t.Fatal(err)
	}
	assertContent(t, filepath.Join(clips, "scene_01.mp4"), "one")
	assertContent(t, filepath.Join(clips, "scene_02.mp4"), "three")
	assertGone(t, filepath.Join(clips, "scene_03.mp4"))
	assertContent(t, filepath.Join(clips, "custom.mp4"), "custom")
	assertContent(t, filepath.Join(videoDir, "main.mp4"), "main")

	var meta map[string]interface{}
	if err := ReadJSONFile(filepath.Join(videoDir, "clips.json"), &meta); err != nil {
		t.Fatal(err)
	}
	if meta["scene_01"] != "m1" || meta["scene_02"] != "m3" || meta["custom"] != "mc" || meta["scene_03"] != nil {
		t.Errorf("clips.json not resequenced correctly: %v", meta)
	}
}

// If the clip could not be deleted, later clips must not be renamed over it.
func TestResequenceSceneClipsUndeletableClipIsNotOverwritten(t *testing.T) {
	root, _ := newLib(t)
	videoDir := filepath.Join(root, "refvault_videos", "v")
	clips := filepath.Join(videoDir, "clips")
	// A non-empty directory named like a clip cannot be removed by RobustRemove,
	// standing in for a clip locked by another program on Windows.
	fsWrite(t, filepath.Join(clips, "scene_01.mp4", "locked"), "locked")
	fsWrite(t, filepath.Join(clips, "scene_02.mp4"), "two")

	fsWrite(t, filepath.Join(videoDir, "clips.json"), `{"scene_01":"m1","scene_02":"m2"}`)

	if err := ResequenceSceneClips(root, videoDir, "refvault_videos/v", filepath.Join(clips, "scene_01.mp4")); err == nil {
		t.Error("expected an error when the clip cannot be deleted")
	}
	assertContent(t, filepath.Join(clips, "scene_01.mp4", "locked"), "locked")
	assertContent(t, filepath.Join(clips, "scene_02.mp4"), "two")
	assertContent(t, filepath.Join(videoDir, "clips.json"), `{"scene_01":"m1","scene_02":"m2"}`)
}

func TestResequenceSceneClipsMixedPaddingDoesNotOverwrite(t *testing.T) {
	root, _ := newLib(t)
	videoDir := filepath.Join(root, "refvault_videos", "v")
	clips := filepath.Join(videoDir, "clips")
	fsWrite(t, filepath.Join(clips, "scene_1.mp4"), "one")
	fsWrite(t, filepath.Join(clips, "scene_2.mp4"), "two")
	fsWrite(t, filepath.Join(clips, "scene_3.mp4"), "three")

	_ = ResequenceSceneClips(root, videoDir, "refvault_videos/v", filepath.Join(clips, "scene_1.mp4"))

	found := map[string]bool{}
	entries, _ := os.ReadDir(clips)
	for _, e := range entries {
		found[fsRead(t, filepath.Join(clips, e.Name()))] = true
	}
	for _, c := range []string{"two", "three"} {
		if !found[c] {
			t.Errorf("clip %q lost while resequencing unpadded names", c)
		}
	}
}

func TestRenameSidecarKeepsExistingDestinationSidecar(t *testing.T) {
	dir := tempDir(t)
	src := filepath.Join(dir, "a", "x.png")
	dst := filepath.Join(dir, "b", "x.png")
	fsWrite(t, src, "img")
	fsWrite(t, GetSidecarPath(src), `{"tags":["moving"]}`)
	fsWrite(t, GetSidecarPath(dst), `{"tags":["orphan"]}`)

	_ = RenameSidecar(src, dst)

	assertContent(t, GetSidecarPath(dst), `{"tags":["moving"]}`)
	entries, _ := os.ReadDir(filepath.Join(dir, "b"))
	found := false
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), ".x.png.json.bak-") {
			found = fsRead(t, filepath.Join(dir, "b", e.Name())) == `{"tags":["orphan"]}`
		}
	}
	if !found {
		t.Error("existing sidecar at destination was overwritten instead of kept as a backup")
	}
}

func TestMoveFileUniqueConcurrentSameName(t *testing.T) {
	dir := tempDir(t)
	dest := filepath.Join(dir, "dest")
	if err := os.MkdirAll(dest, 0755); err != nil {
		t.Fatal(err)
	}
	const n = 8
	var wg sync.WaitGroup
	for i := 0; i < n; i++ {
		src := filepath.Join(dir, "src", strings.Repeat("s", i+1), "dup.png")
		fsWrite(t, src, strings.Repeat("x", i+1))
		wg.Add(1)
		go func(src string) {
			defer wg.Done()
			if _, err := MoveFileUnique(src, dest, "dup.png"); err != nil {
				t.Error(err)
			}
		}(src)
	}
	wg.Wait()
	entries, _ := os.ReadDir(dest)
	if len(entries) != n {
		t.Errorf("%d files in destination, want %d (some moves overwrote others)", len(entries), n)
	}
}
