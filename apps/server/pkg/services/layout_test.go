package services

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
)

func TestLibraryConfigReadsLegacyLocationAndWritesRoot(t *testing.T) {
	root := t.TempDir()
	legacy := filepath.Join(root, "refvault_videos", "library.json")
	fsWrite(t, legacy, `{"fields":[{"name":"legacy","type":"video"}]}`)

	cfg, err := GetLibraryConfig(root)
	if err != nil || len(cfg.Fields) != 1 || cfg.Fields[0].Name != "legacy" {
		t.Fatalf("legacy library.json not read: %+v %v", cfg, err)
	}

	time.Sleep(10 * time.Millisecond)
	if err := SaveLibraryConfig(root, models.LibraryConfig{Fields: []models.LibraryConfigField{{Name: "new", Type: "video"}}}); err != nil {
		t.Fatal(err)
	}
	assertContent(t, legacy, `{"fields":[{"name":"legacy","type":"video"}]}`) // kept as backup
	if _, err := os.Stat(filepath.Join(root, "library.json")); err != nil {
		t.Fatalf("library.json not written at project root: %v", err)
	}
	cfg, _ = GetLibraryConfig(root)
	if len(cfg.Fields) != 1 || cfg.Fields[0].Name != "new" {
		t.Errorf("newer root copy not preferred: %+v", cfg)
	}
}

func TestLibraryConfigNewestCopyWins(t *testing.T) {
	root := t.TempDir()
	rootCfg := filepath.Join(root, "library.json")
	videosCfg := filepath.Join(root, "refVault_Videos", "library.json")
	fsWrite(t, rootCfg, `{"fields":[{"name":"old-root","type":"video"}]}`)
	old := time.Now().Add(-time.Hour)
	_ = os.Chtimes(rootCfg, old, old)
	fsWrite(t, videosCfg, `{"fields":[{"name":"recent","type":"video"}]}`)

	cfg, _ := GetLibraryConfig(root)
	if len(cfg.Fields) != 1 || cfg.Fields[0].Name != "recent" {
		t.Errorf("stale root copy shadowed newer settings: %+v", cfg)
	}
}

func TestIsProjectDirAndInitProject(t *testing.T) {
	base := t.TempDir()
	plain := filepath.Join(base, "plain")
	fsWrite(t, filepath.Join(plain, "notes.txt"), "n")
	if IsProjectDir(plain) {
		t.Error("plain folder treated as project")
	}

	legacy := filepath.Join(base, "legacy")
	if err := os.MkdirAll(filepath.Join(legacy, "refVault_Media"), 0755); err != nil {
		t.Fatal(err)
	}
	if !IsProjectDir(legacy) {
		t.Error("legacy-spelled project not detected")
	}

	// InitProject on a non-empty folder only adds missing folders.
	before := snapshot(t, plain)
	v, m, err := InitProject(plain)
	if err != nil {
		t.Fatal(err)
	}
	after := snapshot(t, plain)
	for _, d := range []string{"refvault_videos/", "refvault_media/", "boards/"} {
		if _, ok := after[d]; !ok {
			t.Errorf("InitProject did not create %s", d)
		}
		delete(after, d)
	}
	assertSameTree(t, before, after)
	if !IsProjectDir(plain) || filepath.Base(v) != "refvault_videos" || filepath.Base(m) != "refvault_media" {
		t.Errorf("unexpected scaffold: %s %s", v, m)
	}

	// Legacy spelling is kept, never duplicated.
	if _, m, err := InitProject(legacy); err != nil || filepath.Base(m) != "refVault_Media" {
		t.Errorf("legacy media folder replaced: %s %v", m, err)
	}
	if _, err := os.Stat(filepath.Join(legacy, "refvault_media")); err == nil && runtimeCaseSensitive(legacy) {
		t.Error("lowercase media folder created next to legacy one")
	}
}

// runtimeCaseSensitive reports whether the filesystem at dir distinguishes case.
func runtimeCaseSensitive(dir string) bool {
	p := filepath.Join(dir, ".CaseProbe")
	_ = os.WriteFile(p, nil, 0644)
	defer os.Remove(p)
	_, err := os.Stat(filepath.Join(dir, ".caseprobe"))
	return err != nil
}

func TestStripMediaPrefix(t *testing.T) {
	for in, want := range map[string]string{
		"":                       "",
		"refvault_media":         "",
		"refvault_media/":        "",
		"refVault_Media/a/b":     "a/b",
		"REFVAULT_MEDIA/a":       "a",
		"/refvault_media/a/":     "a",
		"a/refvault_media/b":     "a/refvault_media/b",
		"refvault_media_extra/a": "refvault_media_extra/a",
	} {
		if got := StripMediaPrefix(in); got != want {
			t.Errorf("StripMediaPrefix(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestScannersDoNotTreatProjectRootAsMedia(t *testing.T) {
	root := t.TempDir()
	t.Cleanup(func() { db.CloseVaultDb(root) })
	// A project with only a videos folder: loose files at the root are not media.
	fsWrite(t, filepath.Join(root, "refvault_videos", "v", "main.mp4"), "v")
	fsWrite(t, filepath.Join(root, "stray.png"), "s")
	if err := SyncMediaCache(root); err != nil {
		t.Fatal(err)
	}
	items, _ := GetCachedMediaItems(root)
	if len(items) != 0 {
		t.Errorf("root files indexed as media in a project without a media folder: %v", items)
	}
	if _, err := os.Stat(filepath.Join(root, "refvault_media")); err == nil {
		t.Error("scan created the media folder")
	}
}
