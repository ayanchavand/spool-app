package routes

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"testing"

	"github.com/go-chi/chi/v5"

	"reference-vault/server/pkg/db"
	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func setupBenchServer(b *testing.B) (*chi.Mux, string) {
	root := b.TempDir()
	b.Cleanup(func() { db.CloseVaultDb(root) })
	r := chi.NewRouter()
	RegisterRoutes(r, root)
	return r, root
}

// Warm image-thumbnail request: what a grid tile costs once the thumbnail has
// been requested before. resp-bytes is what the browser has to download/decode.
func BenchmarkImageThumbnailWarm(b *testing.B) {
	r, root := setupBenchServer(b)
	imgPath := filepath.Join(root, "refvault_media", "big.png")
	if err := os.MkdirAll(filepath.Dir(imgPath), 0755); err != nil {
		b.Fatal(err)
	}
	writeNoisePNG(b, imgPath, 1600, 1200)

	q := url.Values{}
	q.Set("rootPath", root)
	q.Set("mediaPath", "refvault_media/big.png")
	target := "/api/media/thumbnail?" + q.Encode()

	warm := httptest.NewRecorder()
	r.ServeHTTP(warm, httptest.NewRequest("GET", target, nil))
	if warm.Code != http.StatusOK {
		b.Fatalf("warm-up failed: %d", warm.Code)
	}

	var respBytes int
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", target, nil))
		if w.Code != http.StatusOK {
			b.Fatalf("status %d", w.Code)
		}
		respBytes = w.Body.Len()
	}
	b.ReportMetric(float64(respBytes), "resp-bytes")
}

// Saving one clip's metadata in a library of 500 video folders.
func BenchmarkPutClipMetadata500Videos(b *testing.B) {
	r, root := setupBenchServer(b)
	for i := 0; i < 500; i++ {
		dir := filepath.Join(root, "refvault_videos", fmt.Sprintf("video-%03d", i))
		if err := os.MkdirAll(filepath.Join(dir, "clips"), 0755); err != nil {
			b.Fatal(err)
		}
		// No main.mp4 on purpose: keeps ffprobe out of the measurement.
		_ = os.WriteFile(filepath.Join(dir, "metadata.json"), []byte(`{"title":"t","tags":["a","b"]}`), 0644)
		_ = os.WriteFile(filepath.Join(dir, "clips.json"), []byte(`{"scene_01":{"tags":["x"]}}`), 0644)
		_ = os.WriteFile(filepath.Join(dir, "clips", "scene_01.mp4"), []byte("clip"), 0644)
	}
	if err := services.SyncVaultCache(root); err != nil {
		b.Fatal(err)
	}

	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		body, _ := json.Marshal(models.PutClipMetadataRequest{
			RootPath:          root,
			VideoRelativePath: "refvault_videos/video-250",
			ClipMediaPath:     "refvault_videos/video-250/clips/scene_01.mp4",
			Metadata:          map[string]interface{}{"tags": []string{"n", fmt.Sprint(i)}},
		})
		req := httptest.NewRequest("PUT", "/api/clips/metadata", bytes.NewBuffer(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			b.Fatalf("status %d: %s", w.Code, w.Body.String())
		}
	}
}
