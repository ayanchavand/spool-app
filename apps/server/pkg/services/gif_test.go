package services

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestCreateGif(t *testing.T) {
	ffmpeg := GetFFmpegPath()
	if _, err := exec.LookPath(ffmpeg); err != nil {
		t.Skip("ffmpeg not available")
	}
	dir := t.TempDir()
	src := filepath.Join(dir, "main.mp4")
	gen := exec.Command(ffmpeg, "-nostdin", "-y", "-f", "lavfi", "-i", "testsrc=size=640x360:rate=30:duration=6",
		"-pix_fmt", "yuv420p", src)
	if out, err := gen.CombinedOutput(); err != nil {
		t.Fatalf("generate test video: %v\n%s", err, out)
	}

	out := filepath.Join(dir, "out.gif")
	if err := CreateGif(src, 2, 3, 0, 0, out); err != nil {
		t.Fatalf("CreateGif: %v", err)
	}
	data, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(data, []byte("GIF89a")) {
		t.Fatalf("output is not a GIF")
	}
	if _, err := os.Stat(out + ".part.gif"); !os.IsNotExist(err) {
		t.Errorf("temp file left behind")
	}

	// Duration and width are clamped / defaulted by ffprobe-visible output.
	probe, err := exec.Command(GetFFprobePath(), "-v", "error", "-select_streams", "v:0",
		"-show_entries", "stream=width:format=duration", "-of", "default=nw=1", out).Output()
	if err != nil {
		t.Fatalf("ffprobe: %v", err)
	}
	if !bytes.Contains(probe, []byte("width=480")) {
		t.Errorf("expected default width 480, got:\n%s", probe)
	}

	// Starting past the end fails cleanly and leaves nothing behind.
	bad := filepath.Join(dir, "bad.gif")
	if err := CreateGif(src, 100, 3, 0, 0, bad); err == nil {
		t.Errorf("expected error for start past end")
	}
	if _, err := os.Stat(bad); !os.IsNotExist(err) {
		t.Errorf("failed export left a file")
	}
}
