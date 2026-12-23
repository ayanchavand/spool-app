package services

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"reference-vault/server/pkg/models"
)

// numberedVideo makes a video whose every frame carries its own number: the left half's
// brightness is number%16, the right half's is number/16.
func numberedVideo(t *testing.T, rate string, seconds float64) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "numbered.mp4")
	src := fmt.Sprintf("color=black:s=64x32:r=%s:d=%g,format=gray,geq=lum='8+16*if(lt(X,32),mod(N,16),floor(N/16))'", rate, seconds)
	out, err := exec.Command(GetFFmpegPath(), "-nostdin", "-y", "-f", "lavfi", "-i", src,
		"-c:v", "libx264", "-crf", "1", "-g", "30", "-pix_fmt", "yuv420p", path).CombinedOutput()
	if err != nil {
		t.Skipf("ffmpeg could not make a test video: %v\n%s", err, out)
	}
	return path
}

// frameNumbers reads the number carried by every frame of a video.
func frameNumbers(t *testing.T, path string) []int {
	t.Helper()
	raw, err := exec.Command(GetFFmpegPath(), "-nostdin", "-v", "error", "-i", path,
		"-map", "0:v", "-fps_mode", "passthrough", "-pix_fmt", "gray", "-f", "rawvideo", "-").Output()
	if err != nil {
		t.Fatalf("reading frames: %v", err)
	}
	const size = 64 * 32
	var numbers []int
	for off := 0; off+size <= len(raw); off += size {
		row := raw[off+16*64:]
		numbers = append(numbers, int(row[8])/16+16*(int(row[56])/16))
	}
	return numbers
}

// Frame n of the clip must be the picture on screen at time n/fps, as in the analyzer.
func TestTrimLoopMatchesAnalyzerFrames(t *testing.T) {
	cases := []struct {
		sourceRate string
		source     float64
		target     float64
		start, end int // analyzer frames
	}{
		{"30", 30, 24, 0, 100},
		{"30", 30, 24, 50, 90},
		{"30", 30, 24, 7, 8},
		{"24", 24, 24, 13, 60},
		{"24", 24, 12, 5, 40},
		{"60", 60, 24, 11, 80},
		{"24", 24, 60, 31, 200},
		{"30000/1001", 30000.0 / 1001, 24, 40, 90},
		{"24000/1001", 24000.0 / 1001, 23.98, 0, 140}, // as rounded by ProbeVideo
		{"24000/1001", 24000.0 / 1001, 23.976, 60, 140},
	}
	for _, c := range cases {
		t.Run(fmt.Sprintf("%s to %g from %d", c.sourceRate, c.target, c.start), func(t *testing.T) {
			t.Parallel()
			src := numberedVideo(t, c.sourceRate, 6.5)
			out, err := TrimLoopToTemp(src, float64(c.start)/c.target, float64(c.end)/c.target, c.target)
			if err != nil {
				t.Fatal(err)
			}
			defer os.Remove(out)
			got := frameNumbers(t, out)
			if len(got) != c.end-c.start {
				t.Fatalf("got %d frames, want %d", len(got), c.end-c.start)
			}
			exact, _ := ExactFrameRate(c.target)
			for i, n := range got {
				if want := int(math.Floor(float64(c.start+i)/exact*c.source + 0.001)); n != want {
					t.Fatalf("clip frame %d shows source frame %d, want %d", i, n, want)
				}
			}
			timing, err := ProbeVideoTiming(out)
			if err != nil || !timing.Constant || math.Abs(timing.Fps-exact) > 0.001 {
				t.Errorf("clip timing = %+v (%v), want constant %g fps", timing, err, exact)
			}
		})
	}
}

// A range reaching past the last frame still has every frame it promises.
func TestTrimLoopKeepsFrameCountAtEnd(t *testing.T) {
	src := numberedVideo(t, "30", 1)
	out, err := TrimLoopToTemp(src, 0.5, 1.04, 24)
	if err != nil {
		t.Fatal(err)
	}
	defer os.Remove(out)
	if got := frameNumbers(t, out); len(got) != 13 || got[12] != 29 {
		t.Errorf("frames = %v, want 13 ending on 29", got)
	}
}

func TestTrimLoopBakesSketchesOnTheirFrames(t *testing.T) {
	img := image.NewNRGBA(image.Rect(0, 0, 64, 32))
	for y := 0; y < 32; y++ {
		for x := 0; x < 32; x++ {
			img.Set(x, y, color.NRGBA{255, 255, 255, 255})
		}
	}
	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	src := numberedVideo(t, "30", 2) // left half is never white below frame number 15

	for _, hold := range []bool{false, true} {
		out, err := TrimAnnotatedLoopToTemp(src, 0, 0.4, 25, LoopOverlays{Images: map[int][]byte{4: buf.Bytes()}, Hold: hold})
		if err != nil {
			t.Fatal(err)
		}
		defer os.Remove(out)
		var marked string
		for _, n := range frameNumbers(t, out) {
			marked += map[bool]string{true: "X", false: "."}[n%16 >= 14]
		}
		if want := map[bool]string{false: "....X.....", true: "....XXXXXX"}[hold]; marked != want {
			t.Errorf("hold=%v: sketch on %s, want %s", hold, marked, want)
		}
	}
}

func TestBlenderMarkers(t *testing.T) {
	long := strings.Repeat("é", 80)
	got := BlenderMarkers(map[int]models.BlenderFrameMark{
		9:  {Archetype: "key"},
		10: {Archetype: "key", Note: "wind\n up"},
		12: {Note: "only a note"},
		14: {Sketch: true},
		15: {},
		16: {Archetype: "contact", Note: long},
		20: {Archetype: "breakdown"},
	}, 10, 20)
	want := []models.BlenderMarker{{Frame: 0, Name: "Key: wind up"}, {Frame: 2, Name: "only a note"}, {Frame: 4, Name: "Sketch"}}
	if len(got) != 4 {
		t.Fatalf("markers = %+v", got)
	}
	for i, m := range want {
		if got[i] != m {
			t.Errorf("marker %d = %+v, want %+v", i, got[i], m)
		}
	}
	if last := got[3]; last.Frame != 6 || len(last.Name) > maxMarkerName || !strings.HasPrefix(last.Name, "Contact: é") || strings.ContainsRune(last.Name, '�') {
		t.Errorf("long name not cut cleanly: %q", last.Name)
	}
}
