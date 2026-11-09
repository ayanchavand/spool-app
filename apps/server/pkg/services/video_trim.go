package services

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// TrimLoopToTemp trims the video at videoPath from startSec to endSec into a
// temporary file using frame-accurate ultrafast re-encoding (libx264 -preset ultrafast).
// If targetFps > 0, the output video is explicitly resampled to targetFps with constant
// framerate (-r <targetFps> -fps_mode cfr), guaranteeing that the output video frame count
// matches the frame count displayed in the Video Analyzer timeline (e.g. 60f @ 24fps).
// Returns the absolute temp file path. The caller is responsible for cleanup.
func TrimLoopToTemp(videoPath string, startSec, endSec, targetFps float64) (string, error) {
	duration := endSec - startSec
	if duration <= 0 {
		return "", fmt.Errorf("invalid trim range: start=%.6f end=%.6f", startSec, endSec)
	}

	ext := filepath.Ext(videoPath)
	if ext == "" {
		ext = ".mp4"
	}

	// Create a named temp file to hold the trimmed clip
	tmpFile, err := os.CreateTemp("", fmt.Sprintf("spool_loop_*%s", ext))
	if err != nil {
		return "", fmt.Errorf("could not create temp file: %w", err)
	}
	tmpPath := tmpFile.Name()
	_ = tmpFile.Close() // Close file handle so FFmpeg can write to it

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	// Frame-accurate ultrafast transcode:
	// - -ss before -i: fast demuxer seek to nearest keyframe
	// - decoder decodes and discards frames until exact startSec
	// - -t duration: encodes for exactly duration seconds
	// - -r <targetFps> -fps_mode cfr: enforce constant framerate matching timeline
	// - -preset ultrafast -crf 17: encodes in ~30-50ms with visually lossless quality
	// - -avoid_negative_ts make_zero -movflags +faststart: clean timestamps and fast container parsing
	args := []string{
		"-nostdin",
		"-y",
		"-ss", fmt.Sprintf("%.6f", startSec),
		"-i", videoPath,
		"-t", fmt.Sprintf("%.6f", duration),
	}

	if targetFps > 0 {
		args = append(args, "-r", fmt.Sprintf("%.4f", targetFps))
	}

	args = append(args,
		"-c:v", "libx264",
		"-preset", "ultrafast",
		"-crf", "17",
		"-fps_mode", "cfr",
		"-c:a", "aac",
		"-avoid_negative_ts", "make_zero",
		"-movflags", "+faststart",
		tmpPath,
	)

	cmd := exec.CommandContext(ctx, GetFFmpegPath(), args...)
	cmd.Stdin = strings.NewReader("")
	var stderr bytes.Buffer
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		_ = os.Remove(tmpPath)
		if ctx.Err() == context.DeadlineExceeded {
			return "", fmt.Errorf("ffmpeg loop trim timed out after 60s")
		}
		return "", fmt.Errorf("ffmpeg loop trim failed: %w (stderr: %s)", err, stderr.String())
	}

	return tmpPath, nil
}

// TrimAnnotatedLoopToTemp trims the video from startSec to endSec, overlays an image
// sequence located at overlayDir (with pattern overlay_%04d.png at targetFps), and re-encodes
// into a temporary MP4 with constant framerate (CFR).
func TrimAnnotatedLoopToTemp(videoPath string, startSec, endSec, targetFps float64, overlayDir string) (string, error) {
	duration := endSec - startSec
	if duration <= 0 {
		return "", fmt.Errorf("invalid trim range: start=%.6f end=%.6f", startSec, endSec)
	}
	if targetFps <= 0 {
		targetFps = 24.0
	}

	ext := filepath.Ext(videoPath)
	if ext == "" {
		ext = ".mp4"
	}

	tmpFile, err := os.CreateTemp("", fmt.Sprintf("spool_annotated_loop_*%s", ext))
	if err != nil {
		return "", fmt.Errorf("could not create temp file: %w", err)
	}
	tmpPath := tmpFile.Name()
	_ = tmpFile.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()

	overlayPattern := filepath.Join(overlayDir, "overlay_%04d.png")

	args := []string{
		"-nostdin",
		"-y",
		"-ss", fmt.Sprintf("%.6f", startSec),
		"-i", videoPath,
		"-framerate", fmt.Sprintf("%.4f", targetFps),
		"-i", overlayPattern,
		"-filter_complex", "[0:v][1:v]overlay=0:0:shortest=1[v]",
		"-map", "[v]",
		"-map", "0:a?",
		"-t", fmt.Sprintf("%.6f", duration),
		"-r", fmt.Sprintf("%.4f", targetFps),
		"-c:v", "libx264",
		"-preset", "ultrafast",
		"-crf", "17",
		"-pix_fmt", "yuv420p",
		"-fps_mode", "cfr",
		"-c:a", "aac",
		"-avoid_negative_ts", "make_zero",
		"-movflags", "+faststart",
		tmpPath,
	}

	cmd := exec.CommandContext(ctx, GetFFmpegPath(), args...)
	cmd.Stdin = strings.NewReader("")
	var stderr bytes.Buffer
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		_ = os.Remove(tmpPath)
		if ctx.Err() == context.DeadlineExceeded {
			return "", fmt.Errorf("ffmpeg annotated loop trim timed out after 90s")
		}
		return "", fmt.Errorf("ffmpeg annotated loop trim failed: %w (stderr: %s)", err, stderr.String())
	}

	return tmpPath, nil
}
