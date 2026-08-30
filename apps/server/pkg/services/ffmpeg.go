package services

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/draw"
	_ "image/gif"
	"image/jpeg"
	_ "image/png"
	"math"
	"math/rand"
	"os"
	"os/exec"
	"strings"
	"time"
)

type ProbeResult struct {
	Width     *int    `json:"width"`
	Height    *int    `json:"height"`
	Framerate *string `json:"framerate"`
}

type ffprobeStream struct {
	Width      int    `json:"width"`
	Height     int    `json:"height"`
	RFrameRate string `json:"r_frame_rate"`
}

type ffprobeOutput struct {
	Streams []ffprobeStream `json:"streams"`
}

var probeSemaphore = make(chan struct{}, 4)

// ProbeVideo runs ffprobe on the target video file to extract width, height, and framerate.
func ProbeVideo(filePath string) (ProbeResult, error) {
	probeSemaphore <- struct{}{}
	defer func() { <-probeSemaphore }()

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	cmd := exec.CommandContext(
		ctx,
		"ffprobe",
		"-v", "error",
		"-select_streams", "v:0",
		"-show_entries", "stream=width,height,r_frame_rate",
		"-of", "json",
		filePath,
	)

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		if ctx.Err() == context.DeadlineExceeded {
			return ProbeResult{}, fmt.Errorf("ffprobe timed out after 15s")
		}
		return ProbeResult{}, fmt.Errorf("ffprobe failed: %w (stderr: %s)", err, stderr.String())
	}

	var out ffprobeOutput
	if err := json.Unmarshal(stdout.Bytes(), &out); err != nil {
		return ProbeResult{}, fmt.Errorf("failed to parse ffprobe json: %w", err)
	}

	if len(out.Streams) == 0 {
		return ProbeResult{}, nil
	}

	st := out.Streams[0]
	res := ProbeResult{
		Width:  &st.Width,
		Height: &st.Height,
	}
	if st.RFrameRate != "" {
		var num, den float64
		if _, err := fmt.Sscanf(st.RFrameRate, "%f/%f", &num, &den); err == nil && den != 0 {
			fps := num / den
			formatted := fmt.Sprintf("%g fps", float64(int(fps*100+0.5))/100.0)
			res.Framerate = &formatted
		} else {
			res.Framerate = &st.RFrameRate
		}
	}

	return res, nil
}

var thumbSemaphore = make(chan struct{}, 3)

// GetVideoDuration returns the video duration in seconds using ffprobe with a fast 3s timeout.
func GetVideoDuration(filePath string) (float64, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	cmd := exec.CommandContext(
		ctx,
		"ffprobe",
		"-v", "error",
		"-show_entries", "format=duration",
		"-of", "csv=p=0",
		filePath,
	)

	var stdout bytes.Buffer
	cmd.Stdout = &stdout

	if err := cmd.Run(); err != nil {
		return 0, err
	}

	durStr := strings.TrimSpace(stdout.String())
	var dur float64
	if _, err := fmt.Sscanf(durStr, "%f", &dur); err == nil && dur > 0 {
		return dur, nil
	}
	return 0, fmt.Errorf("invalid duration: %s", durStr)
}

// GenerateThumbnail extracts a thumbnail from a video file at a random timestamp (between 10% and 80% of video duration, or 1s-4s fallback), scaled to 480px width.
func GenerateThumbnail(videoPath, outputPath string) error {
	thumbSemaphore <- struct{}{}
	defer func() { <-thumbSemaphore }()

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	rand.Seed(time.Now().UnixNano())

	targetSeek := "00:00:02"
	dur, err := GetVideoDuration(videoPath)
	if err == nil && dur > 2.0 {
		minTime := dur * 0.10
		maxTime := dur * 0.80
		if minTime < 1.0 {
			minTime = 1.0
		}
		if maxTime <= minTime {
			maxTime = dur - 0.5
		}
		randSec := minTime + rand.Float64()*(maxTime-minTime)
		targetSeek = fmt.Sprintf("%.3f", randSec)
	} else if dur > 0.5 {
		randSec := 0.1 + rand.Float64()*(dur-0.2)
		targetSeek = fmt.Sprintf("%.3f", randSec)
	} else {
		randSec := 1.0 + rand.Float64()*3.0
		targetSeek = fmt.Sprintf("%.3f", randSec)
	}

	// Try seeking to the calculated random timestamp
	cmd := exec.CommandContext(
		ctx,
		"ffmpeg",
		"-y",
		"-ss", targetSeek,
		"-i", videoPath,
		"-vf", "scale=480:-1",
		"-vframes", "1",
		outputPath,
	)

	var stderr bytes.Buffer
	cmd.Stderr = &stderr

	if err := cmd.Run(); err == nil {
		return nil
	}

	// Fallback: Seek to 1 second if random seek fails
	cmdFallback := exec.CommandContext(
		ctx,
		"ffmpeg",
		"-y",
		"-ss", "00:00:01",
		"-i", videoPath,
		"-vf", "scale=480:-1",
		"-vframes", "1",
		outputPath,
	)
	var stderrFallback bytes.Buffer
	cmdFallback.Stderr = &stderrFallback

	if err := cmdFallback.Run(); err != nil {
		if ctx.Err() == context.DeadlineExceeded {
			return fmt.Errorf("ffmpeg thumbnail generation timed out after 30s")
		}
		return fmt.Errorf("ffmpeg thumbnail generation failed: %w (stderr: %s)", err, stderrFallback.String())
	}

	return nil
}

// CaptureFrame extracts a frame from a video/media file at a specific timestamp using optimized two-stage seeking.
func CaptureFrame(videoPath string, timestamp float64, outputPath string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	var args []string
	args = append(args, "-y")
	if timestamp > 10 {
		fastSeekInt := int(math.Floor(timestamp - 10))
		slowSeekVal := timestamp - float64(fastSeekInt)
		fastSeek := fmt.Sprintf("%d", fastSeekInt)
		slowSeek := fmt.Sprintf("%.3f", slowSeekVal)
		args = append(args, "-ss", fastSeek, "-i", videoPath, "-ss", slowSeek)
	} else {
		args = append(args, "-i", videoPath, "-ss", fmt.Sprintf("%.3f", timestamp))
	}
	args = append(args, "-vframes", "1", "-q:v", "2", outputPath)

	cmd := exec.CommandContext(ctx, "ffmpeg", args...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		if ctx.Err() == context.DeadlineExceeded {
			return fmt.Errorf("ffmpeg frame capture timed out after 30s")
		}
		return fmt.Errorf("ffmpeg frame capture failed: %w (stderr: %s)", err, stderr.String())
	}

	return nil
}

// ChopVideoSegment slices a segment from a main video file into a clip file with frame-accurate precision.
func ChopVideoSegment(mainVideoPath string, start, end float64, outputPath string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
	defer cancel()

	duration := end - start
	if duration <= 0 {
		duration = 0.001
	}

	// Frame-accurate extraction with ultrafast high-quality encoding (exact to the millisecond/frame)
	args := []string{
		"-y",
		"-ss", fmt.Sprintf("%.3f", start),
		"-i", mainVideoPath,
		"-t", fmt.Sprintf("%.3f", duration),
		"-c:v", "libx264",
		"-preset", "ultrafast",
		"-crf", "18",
		"-c:a", "aac",
		"-avoid_negative_ts", "make_zero",
		"-movflags", "+faststart",
		outputPath,
	}

	cmd := exec.CommandContext(ctx, "ffmpeg", args...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		if ctx.Err() == context.DeadlineExceeded {
			return fmt.Errorf("ffmpeg clip chopping timed out after 120s")
		}
		return fmt.Errorf("ffmpeg clip chopping failed: %w (stderr: %s)", err, stderr.String())
	}

	return nil
}

// GenerateImageThumbnail resizes an image to at most maxWidth pixels wide (preserving
// aspect ratio) and writes the result as a JPEG to outputPath.
// Uses pure Go standard library — no ffmpeg required.
// Supports JPEG, PNG, and GIF. Returns an error for unsupported formats (webp, avif, etc.)
// so the caller can gracefully fall back to serving the original file.
func GenerateImageThumbnail(imagePath, outputPath string, maxWidth int) error {
	f, err := os.Open(imagePath)
	if err != nil {
		return fmt.Errorf("open image: %w", err)
	}
	defer f.Close()

	src, _, err := image.Decode(f)
	if err != nil {
		return fmt.Errorf("decode image: %w", err)
	}

	srcBounds := src.Bounds()
	srcW := srcBounds.Dx()
	srcH := srcBounds.Dy()

	// If image is already small enough, just copy to output as JPEG
	dstW := srcW
	dstH := srcH
	if srcW > maxWidth {
		dstW = maxWidth
		dstH = int(math.Round(float64(srcH) * float64(maxWidth) / float64(srcW)))
	}
	if dstW <= 0 {
		dstW = 1
	}
	if dstH <= 0 {
		dstH = 1
	}

	// Nearest-neighbour downsample into an RGBA canvas (fast, no deps)
	dst := image.NewRGBA(image.Rect(0, 0, dstW, dstH))
	draw.Draw(dst, dst.Bounds(), &image.Uniform{}, image.Point{}, draw.Src)

	xScale := float64(srcW) / float64(dstW)
	yScale := float64(srcH) / float64(dstH)
	for y := 0; y < dstH; y++ {
		for x := 0; x < dstW; x++ {
			srcX := int(math.Floor(float64(x)*xScale + 0.5))
			srcY := int(math.Floor(float64(y)*yScale + 0.5))
			if srcX >= srcW {
				srcX = srcW - 1
			}
			if srcY >= srcH {
				srcY = srcH - 1
			}
			dst.Set(x, y, src.At(srcBounds.Min.X+srcX, srcBounds.Min.Y+srcY))
		}
	}

	// Ensure output directory exists
	if err := os.MkdirAll(strings.TrimSuffix(outputPath, "/"+lastPathSegment(outputPath)), 0755); err != nil {
		return fmt.Errorf("mkdir for thumb: %w", err)
	}

	out, err := os.Create(outputPath)
	if err != nil {
		return fmt.Errorf("create thumb file: %w", err)
	}
	defer out.Close()

	return jpeg.Encode(out, dst, &jpeg.Options{Quality: 80})
}

func lastPathSegment(p string) string {
	parts := strings.Split(p, "/")
	if len(parts) == 0 {
		return p
	}
	return parts[len(parts)-1]
}
