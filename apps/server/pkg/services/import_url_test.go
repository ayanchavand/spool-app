package services

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"reference-vault/server/pkg/models"
)

func TestImportMediaFromURL_DataURI(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "rv_import_url_test_*")
	if err != nil {
		t.Fatalf("Failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	// Create 100x50 PNG in memory
	img := image.NewRGBA(image.Rect(0, 0, 100, 50))
	for x := 0; x < 100; x++ {
		for y := 0; y < 50; y++ {
			img.Set(x, y, color.RGBA{R: 255, G: 100, B: 50, A: 255})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatalf("Failed to encode png: %v", err)
	}

	b64 := base64.StdEncoding.EncodeToString(buf.Bytes())
	dataURI := fmt.Sprintf("data:image/png;base64,%s", b64)

	customName := "custom_clip_art"
	tagList := []string{"concept-art", "test-tag"}

	res, err := ImportMediaFromURL(context.Background(), tempDir, models.ImportMediaFromUrlRequest{
		RootPath: tempDir,
		URL:      dataURI,
		FileName: &customName,
		Tags:     tagList,
	})

	if err != nil {
		t.Fatalf("ImportMediaFromURL failed: %v", err)
	}

	if !res.Success {
		t.Fatalf("Expected success=true, got false")
	}

	if res.Width != 100 || res.Height != 50 {
		t.Errorf("Expected dimensions 100x50, got %dx%d", res.Width, res.Height)
	}

	if res.AspectRatio < 1.9 || res.AspectRatio > 2.1 {
		t.Errorf("Expected aspectRatio ~2.0, got %f", res.AspectRatio)
	}

	// Verify file on disk
	fullPath := filepath.Join(tempDir, filepath.FromSlash(res.RelativePath))
	if _, err := os.Stat(fullPath); os.IsNotExist(err) {
		t.Fatalf("Expected saved file at %s, but file does not exist", fullPath)
	}

	// Verify sidecar file
	sidecarPath := GetSidecarPath(fullPath)
	if _, err := os.Stat(sidecarPath); os.IsNotExist(err) {
		t.Fatalf("Expected sidecar file at %s, but does not exist", sidecarPath)
	}
}

func TestImportMediaFromURL_HTTPServer(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "rv_http_import_test_*")
	if err != nil {
		t.Fatalf("Failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	// Create mock image
	img := image.NewRGBA(image.Rect(0, 0, 200, 150))
	var imgBuf bytes.Buffer
	_ = png.Encode(&imgBuf, img)
	imgBytes := imgBuf.Bytes()

	// Mock HTTP Server
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/test-image.png" {
			w.Header().Set("Content-Type", "image/png")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(imgBytes)
			return
		}
		if r.URL.Path == "/page-with-og" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.WriteHeader(http.StatusOK)
			fmt.Fprintf(w, `<!DOCTYPE html><html><head><meta property="og:image" content="/test-image.png" /></head><body><h1>Hello</h1></body></html>`)
			return
		}
		http.NotFound(w, r)
	}))
	defer server.Close()

	// Test 1: Direct image download
	directURL := server.URL + "/test-image.png"
	resDirect, err := ImportMediaFromURL(context.Background(), tempDir, models.ImportMediaFromUrlRequest{
		RootPath: tempDir,
		URL:      directURL,
	})
	if err != nil {
		t.Fatalf("Direct image download failed: %v", err)
	}
	if resDirect.Width != 200 || resDirect.Height != 150 {
		t.Errorf("Expected 200x150, got %dx%d", resDirect.Width, resDirect.Height)
	}

	// Test 2: Webpage og:image extraction
	pageURL := server.URL + "/page-with-og"
	targetFolder := "web_references"
	resPage, err := ImportMediaFromURL(context.Background(), tempDir, models.ImportMediaFromUrlRequest{
		RootPath:     tempDir,
		URL:          pageURL,
		TargetFolder: &targetFolder,
	})
	if err != nil {
		t.Fatalf("HTML og:image download failed: %v", err)
	}
	if resPage.Width != 200 || resPage.Height != 150 {
		t.Errorf("Expected 200x150 from og:image, got %dx%d", resPage.Width, resPage.Height)
	}
}

// Sites serve WebP (and PNG, MP4…) under ".gif" URLs. The saved file must take
// its extension from the bytes, or a WebP ends up named .gif.
func TestImportMediaFromURL_ExtensionFromContent(t *testing.T) {
	tempDir := t.TempDir()
	webp := []byte("RIFF\x24\x00\x00\x00WEBPVP8 \x18\x00\x00\x00" + strings.Repeat("\x00", 24))
	var pngBuf bytes.Buffer
	_ = png.Encode(&pngBuf, image.NewRGBA(image.Rect(0, 0, 4, 3)))

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/clip-0205.gif":
			w.Header().Set("Content-Type", "image/gif") // wrong on purpose, like some CDNs
			_, _ = w.Write(webp)
		case "/still.gif":
			_, _ = w.Write(pngBuf.Bytes())
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	for _, c := range []struct{ path, wantExt, wantType string }{
		{"/clip-0205.gif", ".webp", "image"},
		{"/still.gif", ".png", "image"},
	} {
		res, err := ImportMediaFromURL(context.Background(), tempDir, models.ImportMediaFromUrlRequest{
			RootPath: tempDir,
			URL:      server.URL + c.path,
		})
		if err != nil {
			t.Fatalf("%s: %v", c.path, err)
		}
		if filepath.Ext(res.FileName) != c.wantExt || res.MediaType != c.wantType {
			t.Errorf("%s: saved as %q (%s), want %s", c.path, res.FileName, res.MediaType, c.wantExt)
		}
	}
}
