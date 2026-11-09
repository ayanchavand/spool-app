package services

import (
	"fmt"
	"image"
	"image/color"
	"image/png"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestTrimLoopToTempFrameAccuracy(t *testing.T) {
	tempDir := t.TempDir()
	mainVideo := filepath.Join(tempDir, "source.mp4")

	// Generate a 2s 30fps test video with keyframes every 30 frames (1s GOP)
	cmd := exec.Command(GetFFmpegPath(), "-nostdin", "-y", "-f", "lavfi", "-i", "testsrc=duration=2:size=320x240:rate=30", "-g", "30", mainVideo)
	if err := cmd.Run(); err != nil {
		t.Skipf("Skipping TestTrimLoopToTemp because ffmpeg test video generation failed: %v", err)
	}

	// Request exactly 15 frames starting at frame 15 (0.5s to 1.0s)
	startSec := 0.500
	endSec := 1.000 // duration 0.5s = exactly 15 frames at 30fps

	tmpPath, err := TrimLoopToTemp(mainVideo, startSec, endSec, 30.0)
	if err != nil {
		t.Fatalf("TrimLoopToTemp failed: %v", err)
	}
	defer os.Remove(tmpPath)

	stat, err := os.Stat(tmpPath)
	if err != nil || stat.Size() == 0 {
		t.Fatalf("Expected non-empty output clip at %s", tmpPath)
	}

	// Verify duration is within 0.05s of 0.5s
	dur, err := GetVideoDuration(tmpPath)
	if err != nil {
		t.Fatalf("GetVideoDuration failed on trimmed temp file: %v", err)
	}
	if dur < 0.45 || dur > 0.55 {
		t.Errorf("Expected duration ~0.50s (15 frames), got %.3fs", dur)
	}
}

func TestTrimLoopToTempTargetFpsResampling(t *testing.T) {
	tempDir := t.TempDir()
	mainVideo := filepath.Join(tempDir, "source30.mp4")

	// Generate a 3s 30fps test video
	cmd := exec.Command(GetFFmpegPath(), "-nostdin", "-y", "-f", "lavfi", "-i", "testsrc=duration=3:size=320x240:rate=30", "-g", "30", mainVideo)
	if err := cmd.Run(); err != nil {
		t.Skipf("Skipping test because ffmpeg video generation failed: %v", err)
	}

	// Request 2.500 seconds (which at 24fps is exactly 60 frames)
	startSec := 0.000
	endSec := 2.500
	targetFps := 24.0

	tmpPath, err := TrimLoopToTemp(mainVideo, startSec, endSec, targetFps)
	if err != nil {
		t.Fatalf("TrimLoopToTemp with targetFps failed: %v", err)
	}
	defer os.Remove(tmpPath)

	// Probe the output video to check framerate and packet count
	probe, err := ProbeVideo(tmpPath)
	if err != nil {
		t.Fatalf("ProbeVideo failed: %v", err)
	}
	if probe.Framerate == nil || *probe.Framerate != "24 fps" {
		t.Errorf("Expected 24 fps, got %v", probe.Framerate)
	}

	// Check duration
	dur, err := GetVideoDuration(tmpPath)
	if err != nil {
		t.Fatalf("GetVideoDuration failed: %v", err)
	}
	if dur < 2.45 || dur > 2.55 {
		t.Errorf("Expected duration ~2.50s (60 frames @ 24fps), got %.3fs", dur)
	}
}

func TestTrimAnnotatedLoopToTemp(t *testing.T) {
	tempDir := t.TempDir()
	mainVideo := filepath.Join(tempDir, "source_annotated.mp4")

	// Generate a 2s 24fps test video
	cmd := exec.Command(GetFFmpegPath(), "-nostdin", "-y", "-f", "lavfi", "-i", "testsrc=duration=2:size=320x240:rate=24", "-g", "24", mainVideo)
	if err := cmd.Run(); err != nil {
		t.Skipf("Skipping test because ffmpeg test video generation failed: %v", err)
	}

	// Create an overlay directory with 12 frames (0.5s at 24fps)
	overlayDir := filepath.Join(tempDir, "overlays")
	if err := os.MkdirAll(overlayDir, 0755); err != nil {
		t.Fatalf("Failed to create overlay dir: %v", err)
	}

	// Generate test overlay PNGs: a red square in the center
	img := image.NewNRGBA(image.Rect(0, 0, 320, 240))
	for y := 100; y < 140; y++ {
		for x := 140; x < 180; x++ {
			img.Set(x, y, color.NRGBA{R: 255, G: 0, B: 0, A: 255})
		}
	}

	for i := 0; i < 12; i++ {
		fPath := filepath.Join(overlayDir, fmt.Sprintf("overlay_%04d.png", i))
		f, err := os.Create(fPath)
		if err != nil {
			t.Fatalf("Failed to create overlay frame: %v", err)
		}
		if err := png.Encode(f, img); err != nil {
			_ = f.Close()
			t.Fatalf("Failed to encode overlay frame: %v", err)
		}
		_ = f.Close()
	}

	// Request 0.5s at 24fps (12 frames) with overlays
	tmpPath, err := TrimAnnotatedLoopToTemp(mainVideo, 0.0, 0.5, 24.0, overlayDir)
	if err != nil {
		t.Fatalf("TrimAnnotatedLoopToTemp failed: %v", err)
	}
	defer os.Remove(tmpPath)

	stat, err := os.Stat(tmpPath)
	if err != nil || stat.Size() == 0 {
		t.Fatalf("Expected non-empty output clip at %s", tmpPath)
	}

	dur, err := GetVideoDuration(tmpPath)
	if err != nil {
		t.Fatalf("GetVideoDuration failed: %v", err)
	}
	if dur < 0.40 || dur > 0.60 {
		t.Errorf("Expected duration ~0.50s, got %.3fs", dur)
	}

	probe, err := ProbeVideo(tmpPath)
	if err != nil {
		t.Fatalf("ProbeVideo failed: %v", err)
	}
	if probe.Framerate == nil || *probe.Framerate != "24 fps" {
		t.Errorf("Expected 24 fps, got %v", probe.Framerate)
	}
}
