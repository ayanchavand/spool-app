package services

import (
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"reference-vault/server/pkg/models"
)

func mkProject(t *testing.T, dir string) string {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(dir, MediaDirName), 0755); err != nil {
		t.Fatal(err)
	}
	return filepath.ToSlash(dir)
}

func isolateConfig(t *testing.T) {
	t.Helper()
	t.Setenv("REFVAULT_CONFIG_DIR", t.TempDir())
	t.Setenv("DEFAULT_LIBRARY_PATH", "")
	t.Setenv("LIBRARY_PATH", "")
}

func projectPaths(projects []models.ProjectInfo) map[string]bool {
	paths := map[string]bool{}
	for _, p := range projects {
		paths[p.Path] = true
	}
	return paths
}

// The marker on a drive root points at a project; it never makes the drive one.
func TestDriveMarkerDoesNotMakeAProject(t *testing.T) {
	drive := t.TempDir()
	fsWrite(t, filepath.Join(drive, MarkerFileName), "vault_path=Refs\n")
	if IsProjectDir(drive) {
		t.Error("a folder holding only the drive marker counts as a project")
	}
}

func TestDriveRootIsNeverAFlatLibrary(t *testing.T) {
	root := filepath.VolumeName(t.TempDir()) + string(filepath.Separator)
	if _, hasMedia := MediaDirPath(root); hasMedia {
		t.Skip("the system drive root is a project here")
	}
	if isLegacyFlatLibrary(root) {
		t.Errorf("%s would be indexed as a whole", root)
	}
}

func TestFindProjectsSearchesTwoLevels(t *testing.T) {
	root := t.TempDir()
	top := mkProject(t, filepath.Join(root, "top"))
	nested := mkProject(t, filepath.Join(root, "group", "nested"))
	mkProject(t, filepath.Join(root, "top", "inside-a-project"))
	mkProject(t, filepath.Join(root, "a", "b", "too-deep"))
	mkProject(t, filepath.Join(root, ".hidden", "p"))
	mkProject(t, filepath.Join(root, "$RECYCLE.BIN", "p"))

	got := projectPaths(FindProjects(root))
	if len(got) != 2 || !got[top] || !got[nested] {
		t.Errorf("found %v, want only %s and %s", got, top, nested)
	}
}

func TestDriveVaultDetection(t *testing.T) {
	svc := GetDriveService()
	marker := func(drive, target string) {
		fsWrite(t, filepath.Join(drive, MarkerFileName), "vault_path="+target+"\n")
	}

	t.Run("marked project first, its siblings listed", func(t *testing.T) {
		drive := t.TempDir()
		mkProject(t, filepath.Join(drive, "Refs", "p1"))
		p2 := mkProject(t, filepath.Join(drive, "Refs", "p2"))
		mkProject(t, filepath.Join(drive, "Refs", "p3"))
		marker(drive, "Refs/p2")
		vault, projects := svc.FindVaultsOnDriveEx(drive, false)
		if vault == nil || vault.VaultPath != p2 || len(projects) != 3 || projects[0].Path != p2 || len(projectPaths(projects)) != 3 {
			t.Fatalf("vault=%+v projects=%+v", vault, projects)
		}
		if ws := driveWorkspaceRoot(drive, vault.VaultPath, projects); !SamePath(ws, filepath.Join(drive, "Refs")) {
			t.Errorf("workspace %s", ws)
		}

		// Deleting the marked project does not hide the others.
		if err := os.RemoveAll(filepath.FromSlash(p2)); err != nil {
			t.Fatal(err)
		}
		if vault, projects = svc.FindVaultsOnDriveEx(drive, false); vault == nil || len(projects) != 2 {
			t.Errorf("after deleting the marked project: vault=%+v projects=%+v", vault, projects)
		}
	})

	t.Run("marked project deeper than the search", func(t *testing.T) {
		drive := t.TempDir()
		deep := mkProject(t, filepath.Join(drive, "a", "b", "c", "p"))
		marker(drive, "a/b/c/p")
		if vault, projects := svc.FindVaultsOnDriveEx(drive, false); vault == nil || vault.VaultPath != deep || len(projects) != 1 {
			t.Errorf("vault=%+v projects=%+v", vault, projects)
		}
	})

	t.Run("marker naming a folder of projects", func(t *testing.T) {
		drive := t.TempDir()
		p := mkProject(t, filepath.Join(drive, "Refs", "p1"))
		marker(drive, "Refs")
		if vault, projects := svc.FindVaultsOnDriveEx(drive, false); vault == nil || vault.VaultPath != p || len(projects) != 1 {
			t.Errorf("the folder itself was offered as a project: vault=%+v projects=%+v", vault, projects)
		}
	})

	t.Run("marker naming an ordinary folder", func(t *testing.T) {
		drive := t.TempDir()
		fsWrite(t, filepath.Join(drive, "renders", "out.png"), "x")
		marker(drive, "renders")
		if vault, projects := svc.FindVaultsOnDriveEx(drive, false); vault != nil || len(projects) != 0 {
			t.Errorf("ordinary folder reported: vault=%+v projects=%+v", vault, projects)
		}
	})

	t.Run("marker pointing outside the drive", func(t *testing.T) {
		drive := filepath.Join(t.TempDir(), "drive")
		mkProject(t, filepath.Join(filepath.Dir(drive), "elsewhere"))
		marker(drive, "../elsewhere")
		if vault, _ := svc.FindVaultsOnDriveEx(drive, false); vault != nil {
			t.Errorf("followed the marker off the drive: %+v", vault)
		}
	})
}

func TestDriveWorkspaceRootCoversAllProjects(t *testing.T) {
	drive := t.TempDir()
	a := mkProject(t, filepath.Join(drive, "Refs", "a"))
	mkProject(t, filepath.Join(drive, "b"))
	if ws := driveWorkspaceRoot(drive, a, FindProjects(drive)); !SamePath(ws, drive) {
		t.Errorf("workspace %s hides a project", ws)
	}
	if ws := driveWorkspaceRoot(drive, "", nil); !SamePath(ws, filepath.Join(drive, "ReferenceVault")) {
		t.Errorf("empty drive workspace %s", ws)
	}
}

// The OS listener and the poller both report a change; it is announced once.
func TestDriveEventsAreAnnouncedOnce(t *testing.T) {
	svc := &DriveService{
		subscribers: map[chan models.DriveEvent]struct{}{},
		lastVaults:  map[string]string{},
		scans:       map[string]driveScan{},
	}
	events, stop := svc.SubscribeDriveEvents()
	defer stop()
	count := func() int {
		n := 0
		for len(events) > 0 {
			<-events
			n++
		}
		return n
	}

	// Drives present at startup were not just plugged in.
	svc.pollDrives()
	if n := count(); n != 0 {
		t.Errorf("%d events for drives connected before the app started", n)
	}
	drive := "/mnt/refvault-test-drive"
	if filepath.VolumeName(os.TempDir()) != "" {
		drive = "B:/"
	}
	if PathDriveOnline(drive) {
		t.Skipf("%s exists", drive)
	}
	svc.OnDriveArrival(drive)
	svc.OnDriveArrival(drive)
	if n := count(); n != 1 {
		t.Errorf("one arrival announced %d times", n)
	}
	svc.OnDriveRemoval(drive)
	svc.pollDrives()
	if n := count(); n != 1 {
		t.Errorf("one removal announced %d times", n)
	}

	// Another project on the same drive is not a new detection.
	if !svc.noteVault(drive, &models.DetectedVault{VaultPath: drive + "p1"}) {
		t.Error("first project on a drive not reported")
	}
	if svc.noteVault(drive, &models.DetectedVault{VaultPath: drive + "p2"}) {
		t.Error("switching project reported as a detection")
	}
}

func TestSetActiveProjectChecksThePath(t *testing.T) {
	isolateConfig(t)
	base := t.TempDir()
	good := mkProject(t, filepath.Join(base, "good"))
	gone := mkProject(t, filepath.Join(base, "gone"))
	for _, p := range []string{gone, good} {
		if err := SetActiveProject(p); err != nil {
			t.Fatal(err)
		}
	}
	plain := filepath.Join(base, "plain")
	_ = os.MkdirAll(plain, 0755)
	for _, bad := range []string{plain, filepath.Join(base, "missing")} {
		if err := SetActiveProject(bad); !errors.Is(err, ErrNotAProject) {
			t.Errorf("SetActiveProject(%s) = %v", bad, err)
		}
	}
	cfg, _ := LoadConfig()
	if cfg.ActiveProject != good || len(cfg.RecentLibraries) != 2 {
		t.Errorf("refused paths changed the config: %+v", cfg)
	}

	// A deleted project leaves the recents at the next switch.
	_ = os.RemoveAll(filepath.FromSlash(gone))
	if err := SetActiveProject(good); err != nil {
		t.Fatal(err)
	}
	if cfg, _ = LoadConfig(); len(cfg.RecentLibraries) != 1 {
		t.Errorf("recents %v", cfg.RecentLibraries)
	}
}

// Whatever project is opened, the projects folder must list it, or the UI
// cannot keep it open.
func TestActiveProjectIsAlwaysListed(t *testing.T) {
	isolateConfig(t)
	base := t.TempDir()
	mkProject(t, filepath.Join(base, "top"))
	for _, rel := range []string{"group/nested", "a/b/c/deep"} {
		p := mkProject(t, filepath.Join(base, rel))
		if err := SetProjectsRoot(base); err != nil {
			t.Fatal(err)
		}
		if err := SetActiveProject(p); err != nil {
			t.Fatal(err)
		}
		root := GetProjectsRoot()
		if got := LastProjectIn(root, FindProjects(root)); got != p {
			t.Errorf("%s: last project in %s is %q", rel, root, got)
		}
	}
}

func TestDamagedConfigKeepsSettings(t *testing.T) {
	isolateConfig(t)
	save := func(theme string) {
		if err := UpdateConfig(func(c *AppConfig) error {
			c.Theme = theme
			c.ProjectsRoot = "/kept"
			return nil
		}); err != nil {
			t.Fatal(err)
		}
	}
	save("dark")
	save("light")
	fsWrite(t, GetConfigFile(), `{"theme":"light","projectsRoot":"/ke`)

	if err := UpdateConfig(func(c *AppConfig) error { c.Port = 4321; return nil }); err != nil {
		t.Fatal(err)
	}
	cfg, _ := LoadConfig()
	if cfg.ProjectsRoot != "/kept" || cfg.Port != 4321 {
		t.Errorf("settings lost: %+v", cfg)
	}
	if _, err := os.Stat(GetConfigFile() + ".corrupt"); err != nil {
		t.Errorf("damaged file not kept: %v", err)
	}
}

func TestConcurrentConfigChangesAreAllKept(t *testing.T) {
	isolateConfig(t)
	base := t.TempDir()
	proj := mkProject(t, filepath.Join(base, "p"))
	for i := 0; i < 30; i++ {
		if err := SaveConfig(defaultConfig()); err != nil {
			t.Fatal(err)
		}
		var wg sync.WaitGroup
		for _, change := range []func() error{
			func() error { return SetProjectsRoot(base) },
			func() error { return SetActiveProject(proj) },
			func() error { return UpdateConfig(func(c *AppConfig) error { c.Theme = "dark"; return nil }) },
		} {
			wg.Add(1)
			go func() {
				defer wg.Done()
				if err := change(); err != nil {
					t.Error(err)
				}
			}()
		}
		wg.Wait()
		cfg, _ := LoadConfig()
		if !SamePath(cfg.ProjectsRoot, base) || cfg.ActiveProject != proj || cfg.Theme != "dark" {
			t.Fatalf("run %d lost a change: %+v", i, cfg)
		}
	}
}
