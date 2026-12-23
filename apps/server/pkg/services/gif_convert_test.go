package services

import (
	"context"
	"image"
	"image/color"
	"image/gif"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// writeTestGif writes a small animated GIF with the given per-frame delays (cs).
func writeTestGif(t *testing.T, path string, delays []int) {
	t.Helper()
	pal := color.Palette{color.Black, color.White, color.RGBA{255, 0, 0, 255}}
	g := &gif.GIF{}
	for i, d := range delays {
		img := image.NewPaletted(image.Rect(0, 0, 31, 17), pal) // odd size: exercises the even-size scale
		img.SetColorIndex(i%31, 0, uint8(1+i%2))
		g.Image = append(g.Image, img)
		g.Delay = append(g.Delay, d)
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

func repeat(d, n int) []int {
	out := make([]int, n)
	for i := range out {
		out[i] = d
	}
	return out
}

func TestReadGifTiming(t *testing.T) {
	dir := t.TempDir()
	cases := []struct {
		name      string
		delays    []int
		frames    int
		duration  float64
		nativeFps float64
		uniform   bool
	}{
		{"uniform 4cs", repeat(4, 10), 10, 0.4, 25, true},
		{"zero delay uses ffmpeg default", repeat(0, 5), 5, 0.5, 10, true},
		{"1cs is below the minimum too", repeat(1, 4), 4, 0.4, 10, true},
		{"mixed", []int{4, 4, 4, 4, 4, 10, 10, 10, 10, 10}, 10, 0.7, 25, false},
		{"mostly uniform", append(repeat(3, 19), 50), 20, 1.07, 100.0 / 3, true},
	}
	for _, c := range cases {
		p := filepath.Join(dir, c.name+".gif")
		writeTestGif(t, p, c.delays)
		got, err := ReadGifTiming(p)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		if got.FrameCount != c.frames || math.Abs(got.DurationS-c.duration) > 1e-9 ||
			math.Abs(got.NativeFps-c.nativeFps) > 1e-9 || got.Uniform != c.uniform {
			t.Errorf("%s: got %+v", c.name, got)
		}
	}

	bad := filepath.Join(dir, "bad.gif")
	if err := os.WriteFile(bad, []byte("not a gif at all"), 0644); err != nil {
		t.Fatal(err)
	}
	if _, err := ReadGifTiming(bad); err == nil {
		t.Fatal("expected an error for a non-GIF file")
	}
}

func TestGifToMP4(t *testing.T) {
	if !IsFFmpegAvailable() || !IsFFprobeAvailable() {
		t.Skip("ffmpeg/ffprobe not available")
	}
	root := t.TempDir()
	gifPath := filepath.Join(root, "refvault_media", "a.gif")
	writeTestGif(t, gifPath, repeat(4, 12)) // 25 fps, 0.48 s

	rel, timing, fps, err := GifToMP4(context.Background(), root, gifPath, 0)
	if err != nil {
		t.Fatal(err)
	}
	if fps != 25 || timing.FrameCount != 12 {
		t.Fatalf("fps=%v timing=%+v", fps, timing)
	}
	out := filepath.Join(root, filepath.FromSlash(rel))
	probe, err := ProbeVideo(out)
	if err != nil || probe.Framerate == nil {
		t.Fatalf("probe: %+v %v", probe, err)
	}
	// ProbeVideo reports e.g. "25 fps".
	if r, _ := strconv.ParseFloat(strings.Fields(*probe.Framerate)[0], 64); math.Abs(r-25) > 0.01 {
		t.Fatalf("framerate %q", *probe.Framerate)
	}
	if probe.Width == nil || *probe.Width%2 != 0 || *probe.Height%2 != 0 {
		t.Fatalf("dimensions must be even: %+v", probe)
	}
	if n := countFrames(t, out); n != 12 {
		t.Fatalf("frame count %d, want 12 (1:1 with the GIF)", n)
	}

	// Second call is a cache hit: same path, file not rewritten.
	before, _ := os.Stat(out)
	rel2, _, _, err := GifToMP4(context.Background(), root, gifPath, 0)
	if err != nil || rel2 != rel {
		t.Fatalf("cache: %q %v", rel2, err)
	}
	after, _ := os.Stat(out)
	if !os.SameFile(before, after) {
		t.Fatal("cache hit rewrote the file")
	}

	// A custom fps resamples but keeps real duration.
	rel3, _, fps3, err := GifToMP4(context.Background(), root, gifPath, 50)
	if err != nil || rel3 == rel || fps3 != 50 {
		t.Fatalf("custom fps: %q %v %v", rel3, fps3, err)
	}
	if n := countFrames(t, filepath.Join(root, filepath.FromSlash(rel3))); n < 23 || n > 25 {
		t.Fatalf("50 fps frame count %d, want ~24", n)
	}
}

func countFrames(t *testing.T, path string) int {
	t.Helper()
	out, err := runFFprobeCountFrames(path)
	if err != nil {
		t.Fatal(err)
	}
	n, err := strconv.Atoi(out)
	if err != nil {
		t.Fatalf("frame count %q: %v", out, err)
	}
	return n
}

// A ".gif" that is really another animation (here an MP4, as sites serve
// under .gif URLs) is timed with ffprobe and still converts.
func TestGifToMP4NonGifContent(t *testing.T) {
	if !IsFFmpegAvailable() || !IsFFprobeAvailable() {
		t.Skip("ffmpeg/ffprobe not available")
	}
	root := t.TempDir()
	src := filepath.Join(root, "src.gif")
	writeTestGif(t, src, repeat(8, 10)) // 12.5 fps
	fake := filepath.Join(root, "refvault_media", "fake.gif")
	if err := os.MkdirAll(filepath.Dir(fake), 0755); err != nil {
		t.Fatal(err)
	}
	out, err := exec.Command(GetFFmpegPath(), "-v", "error", "-y", "-i", src,
		"-vf", "fps=25/2,scale=32:18,format=yuv420p", "-c:v", "libx264", "-f", "mp4", fake).CombinedOutput()
	if err != nil {
		t.Fatalf("make fixture: %v %s", err, out)
	}

	timing, err := ReadGifTiming(fake)
	if err != nil {
		t.Fatal(err)
	}
	if timing.FrameCount != 10 || math.Abs(timing.NativeFps-12.5) > 0.01 || !timing.Uniform {
		t.Fatalf("timing %+v", timing)
	}
	rel, _, fps, err := GifToMP4(context.Background(), root, fake, 0)
	if err != nil || math.Abs(fps-12.5) > 0.01 {
		t.Fatalf("convert: %q %v %v", rel, fps, err)
	}
	if n := countFrames(t, filepath.Join(root, filepath.FromSlash(rel))); n != 10 {
		t.Fatalf("frame count %d, want 10", n)
	}
}
