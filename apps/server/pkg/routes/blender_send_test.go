package routes

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func TestSendAnalyzedVideoToBlender(t *testing.T) {
	r, root := setupTestServer(t)
	dir := filepath.Join(root, "refvault_videos", "run-cycle")
	if err := os.MkdirAll(dir, 0755); err != nil {
		t.Fatal(err)
	}
	video := filepath.Join(dir, "main.mp4")
	if out, err := exec.Command(services.GetFFmpegPath(), "-nostdin", "-y", "-f", "lavfi", "-i",
		"testsrc=duration=2:size=64x48:rate=30", "-pix_fmt", "yuv420p", video).CombinedOutput(); err != nil {
		t.Skipf("ffmpeg could not make a test video: %v\n%s", err, out)
	}
	send := func(extra map[string]any) (int, models.BlenderItem) {
		t.Helper()
		body := map[string]any{"rootPath": root, "mediaPath": "refvault_videos/run-cycle/main.mp4"}
		for k, v := range extra {
			body[k] = v
		}
		raw, _ := json.Marshal(body)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/blender/trim-loop-send", bytes.NewReader(raw)))
		var res models.BlenderSendResponse
		_ = json.Unmarshal(w.Body.Bytes(), &res)
		return w.Code, res.Item
	}
	marks := map[string]any{
		"6":  map[string]any{"archetype": "contact"},
		"30": map[string]any{"archetype": "key", "note": "apex"},
	}

	code, whole := send(map[string]any{"fps": 24, "marks": marks})
	if code != http.StatusOK || whole.Fps != 24 || whole.FrameCount != 48 || !whole.Analyzed || whole.Title != "run-cycle" {
		t.Fatalf("whole video: %d %+v", code, whole)
	}
	if len(whole.Markers) != 2 || whole.Markers[1] != (models.BlenderMarker{Frame: 30, Name: "Key: apex"}) {
		t.Errorf("markers = %+v", whole.Markers)
	}
	timing, err := services.ProbeVideoTiming(filepath.FromSlash(whole.MediaPath))
	if err != nil || timing.Fps != 24 {
		t.Errorf("sent clip runs at %+v (%v), want 24 fps", timing, err)
	}
	if _, again := send(map[string]any{"fps": 24, "marks": marks}); again.MediaPath != whole.MediaPath {
		t.Errorf("same send rendered a second file: %s", again.MediaPath)
	}

	_, loop := send(map[string]any{"fps": 24, "marks": marks, "startTime": 1.0, "endTime": 1.5})
	if loop.FrameCount != 12 || len(loop.Markers) != 1 || loop.Markers[0].Frame != 6 {
		t.Errorf("loop = %+v", loop)
	}

	// Already at the target framerate: the original file is used, markers still travel.
	_, native := send(map[string]any{"fps": 30, "marks": marks})
	if native.MediaPath != filepath.ToSlash(video) || native.Fps != 30 || len(native.Markers) != 2 {
		t.Errorf("native = %+v", native)
	}

	// The poll the add-on reads carries it all.
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/blender/poll?since=0", nil))
	if !bytes.Contains(w.Body.Bytes(), []byte(`"markers":[{"frame":6,"name":"Contact"}`)) || !bytes.Contains(w.Body.Bytes(), []byte(`"fps":24`)) {
		t.Errorf("poll is missing the analysis: %s", w.Body.String())
	}

	if code, _ := send(map[string]any{"mediaPath": "../outside.mp4"}); code != http.StatusBadRequest {
		t.Errorf("path outside the library: %d", code)
	}
}
