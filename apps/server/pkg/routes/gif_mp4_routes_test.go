package routes

import (
	"encoding/json"
	"image"
	"image/color"
	"image/gif"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

func writeRouteGif(t *testing.T, path string) {
	t.Helper()
	pal := color.Palette{color.Black, color.White}
	g := &gif.GIF{}
	for i := 0; i < 4; i++ {
		img := image.NewPaletted(image.Rect(0, 0, 8, 8), pal)
		img.SetColorIndex(i, i, 1)
		g.Image = append(g.Image, img)
		g.Delay = append(g.Delay, 5)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := gif.EncodeAll(f, g); err != nil {
		t.Fatal(err)
	}
}

func TestGifToMP4Route(t *testing.T) {
	r, root := newRouteLib(t)

	// Escaping the root and non-GIF files are refused before any conversion.
	for _, c := range []struct {
		mediaPath string
		code      int
	}{
		{"../outside.gif", http.StatusBadRequest},
		{"refvault_media/top.png", http.StatusBadRequest},
		{"refvault_media/missing.gif", http.StatusNotFound},
		{"", http.StatusBadRequest},
	} {
		w := postJSON(t, r, "/api/media/gif-mp4", models.GifToMP4Request{RootPath: root, MediaPath: c.mediaPath})
		if w.Code != c.code {
			t.Errorf("%q: got %d, want %d: %s", c.mediaPath, w.Code, c.code, w.Body.String())
		}
	}

	if !services.IsFFmpegAvailable() {
		t.Skip("ffmpeg not available")
	}
	writeRouteGif(t, filepath.Join(root, "refvault_media", "loop.gif"))
	w := postJSON(t, r, "/api/media/gif-mp4", models.GifToMP4Request{RootPath: root, MediaPath: "refvault_media/loop.gif"})
	if w.Code != http.StatusOK {
		t.Fatalf("got %d: %s", w.Code, w.Body.String())
	}
	var resp models.GifToMP4Response
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(resp.MediaPath, ".vault/gif-mp4/") || resp.Fps != 20 || resp.FrameCount != 4 || !resp.Uniform {
		t.Fatalf("unexpected response %+v", resp)
	}
	if fi, err := os.Stat(filepath.Join(root, filepath.FromSlash(resp.MediaPath))); err != nil || fi.Size() == 0 {
		t.Fatalf("mp4 missing: %v", err)
	}
}
