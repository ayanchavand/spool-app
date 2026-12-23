//go:build windows

package routes

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

// TestVirtualDrives plugs, unplugs and re-letters throwaway drives made with
// subst. They briefly show up in Explorer and in a running app, so it only runs
// on request: REFVAULT_DRIVE_TESTS=1 go test ./pkg/routes -run TestVirtualDrives
func TestVirtualDrives(t *testing.T) {
	if os.Getenv("REFVAULT_DRIVE_TESTS") == "" {
		t.Skip("set REFVAULT_DRIVE_TESTS=1 to run")
	}
	home := t.TempDir()
	t.Setenv("USERPROFILE", home)
	t.Setenv("DEFAULT_LIBRARY_PATH", "")
	t.Setenv("LIBRARY_PATH", "")
	t.Setenv("REFVAULT_CONFIG_DIR", t.TempDir())

	project := func(dir string) string {
		t.Helper()
		if err := os.MkdirAll(filepath.Join(dir, "refvault_media"), 0755); err != nil {
			t.Fatal(err)
		}
		return filepath.ToSlash(dir)
	}
	local := filepath.ToSlash(filepath.Join(home, "Pictures", "ReferenceVault"))
	localProject := project(local + "/local")

	var free []string
	for _, l := range []string{"X", "Y", "W", "V", "U", "T"} {
		if _, err := os.Stat(l + ":/"); err != nil {
			free = append(free, l+":")
		}
	}
	if len(free) < 3 {
		t.Skip("not enough free drive letters")
	}
	plug := func(letter, dir string) string {
		t.Helper()
		if out, err := exec.Command("subst", letter, dir).CombinedOutput(); err != nil {
			t.Fatalf("subst: %v %s", err, out)
		}
		return letter + "/"
	}
	unplug := func(letter string) { _ = exec.Command("subst", letter, "/D").Run() }
	t.Cleanup(func() {
		for _, l := range free[:3] {
			unplug(l)
		}
	})

	r := chi.NewRouter()
	registerConfigRoutes(r)
	registerProjectsRoutes(r)
	list := func() (res models.GetProjectsResponse) {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", "/projects/", nil))
		_ = json.Unmarshal(w.Body.Bytes(), &res)
		return res
	}
	open := func(cfg map[string]string) int {
		return postJSON(t, r, "/system/config", cfg).Code
	}
	svc := services.GetDriveService()

	disk := t.TempDir()
	d := plug(free[0], disk)
	p1, p2 := project(d+"Refs/p1"), project(d+"Refs/p2")

	// The whole drive is not a project, and can hold new ones.
	if open(map[string]string{"activeProject": p1}) != http.StatusOK {
		t.Fatal("could not open a project on the drive")
	}
	if services.IsProjectDir(d) {
		t.Error("the marker turned the drive into a project")
	}
	if open(map[string]string{"projectsRoot": d}) != http.StatusOK || len(list().Projects) != 2 {
		t.Errorf("drive root lists %+v", list().Projects)
	}
	w := postJSON(t, r, "/projects/create", models.CreateProjectRequest{Name: "at-root", LibraryRoot: d})
	if w.Code != http.StatusOK {
		t.Errorf("create at the drive root: %d %s", w.Code, w.Body.String())
	}
	if open(map[string]string{"activeProject": d + "nope"}) != http.StatusBadRequest {
		t.Error("missing project accepted")
	}

	// Unplugged: a local stand-in, saved settings untouched. Back: same place.
	if open(map[string]string{"projectsRoot": d + "Refs"}) != http.StatusOK || open(map[string]string{"activeProject": p2}) != http.StatusOK {
		t.Fatal("setup")
	}
	unplug(free[0])
	if res := list(); !res.Offline || len(res.Projects) != 1 || res.Projects[0].Path != localProject {
		t.Errorf("unplugged: %+v", res)
	}
	if open(map[string]string{"activeProject": p2}) != http.StatusBadRequest {
		t.Error("project on an unplugged drive accepted")
	}
	plug(free[0], disk)
	if res := list(); res.Offline || res.LibraryRoot != d+"Refs" || res.LastProject != p2 {
		t.Errorf("replugged: %+v", res)
	}

	// Another drive with the same folders must not be mistaken for it.
	unplug(free[0])
	twin := t.TempDir()
	project(twin + "/Refs/p2")
	if err := os.WriteFile(filepath.Join(twin, services.MarkerFileName), []byte("vault_path=Refs/p2\ndrive_id=someoneelse\n"), 0644); err != nil {
		t.Fatal(err)
	}
	plug(free[1], twin)
	if res := list(); !res.Offline {
		t.Errorf("followed a different drive: %+v", res)
	}

	// The same drive under a new letter is followed, with every saved path.
	e := plug(free[2], disk)
	if res := list(); res.Offline || res.LibraryRoot != e+"Refs" || res.LastProject != e+"Refs/p2" {
		t.Errorf("new letter: %+v", res)
	}
	unplug(free[1])

	// A drive without projects shows none, not another drive's.
	empty := plug(free[1], t.TempDir())
	if open(map[string]string{"projectsRoot": empty + "ReferenceVault"}) != http.StatusOK {
		t.Error("empty drive refused")
	}
	if res := list(); res.Offline || res.LibraryRoot != empty+"ReferenceVault" || len(res.Projects) != 0 {
		t.Errorf("empty drive: %+v", res)
	}
	unplug(free[1])
	unplug(free[2])

	// One event per plug and unplug, with the listener and the poller running.
	services.StartNativeDriveListener()
	svc.StartDrivePolling()
	defer svc.StopDrivePolling()
	time.Sleep(5500 * time.Millisecond)
	events, stop := svc.SubscribeDriveEvents()
	defer stop()
	collect := func(drive string) (types []string) {
		timeout := time.After(5500 * time.Millisecond) // longer than one poll
		for {
			select {
			case ev := <-events:
				if ev.Drive == drive {
					types = append(types, ev.Type)
				}
			case <-timeout:
				return types
			}
		}
	}
	plug(free[0], disk)
	if got := collect(d); len(got) != 1 || got[0] != "drive_connected" {
		t.Errorf("plugging in: %v", got)
	}
	if open(map[string]string{"activeProject": p1}) != http.StatusOK {
		t.Error("could not switch project")
	}
	if got := collect(d); len(got) != 0 {
		t.Errorf("switching project: %v", got)
	}
	unplug(free[0])
	if got := collect(d); len(got) != 1 || got[0] != "drive_disconnected" {
		t.Errorf("unplugging: %v", got)
	}
}
