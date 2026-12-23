package services

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	_ "image/gif"
	"image/jpeg"
	_ "image/png"
	"io"
	"math"
	"math/rand"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	// Extra decoders so thumbnails and dimension probes work for these formats
	// instead of falling back to the full-size original.
	_ "golang.org/x/image/bmp"
	_ "golang.org/x/image/tiff"
	_ "golang.org/x/image/webp"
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

var (
	probeSemaphore      = make(chan struct{}, 4)
	thumbSemaphore      = make(chan struct{}, 3)
	imageThumbSemaphore = make(chan struct{}, 4)
)

func parseFraction(s string) (float64, error) {
	parts := strings.Split(s, "/")
	if len(parts) != 2 {
		return 0, fmt.Errorf("invalid fraction")
	}
	n, err1 := strconv.ParseFloat(parts[0], 64)
	d, err2 := strconv.ParseFloat(parts[1], 64)
	if err1 != nil || err2 != nil || d == 0 {
		return 0, fmt.Errorf("invalid numbers")
	}
	return n / d, nil
}

// ProbeVideo runs ffprobe on the target video file to extract width, height, and framerate.
func ProbeVideo(filePath string) (ProbeResult, error) {
	probeSemaphore <- struct{}{}
	defer func() { <-probeSemaphore }()

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	cmd := exec.CommandContext(
		ctx,
		GetFFprobePath(),
		"-v", "error",
		"-select_streams", "v:0",
		"-show_entries", "stream=width,height,r_frame_rate",
		"-of", "json",
		filePath,
	)

	out, err := cmd.Output()
	if err != nil {
		return ProbeResult{}, fmt.Errorf("ffprobe failed: %w", err)
	}

	var parsed ffprobeOutput
	if err := json.Unmarshal(out, &parsed); err != nil {
		return ProbeResult{}, fmt.Errorf("failed parsing ffprobe json: %w", err)
	}

	res := ProbeResult{}
	if len(parsed.Streams) > 0 {
		st := parsed.Streams[0]
		if st.Width > 0 && st.Height > 0 {
			res.Width = &st.Width
			res.Height = &st.Height
		}
		if fps, err := parseFraction(st.RFrameRate); err == nil && fps > 0 {
			formatted := fmt.Sprintf("%g fps", float64(int(fps*100+0.5))/100.0)
			res.Framerate = &formatted
		} else {
			res.Framerate = &st.RFrameRate
		}
	}

	return res, nil
}

// GetVideoDuration returns the video duration in seconds using ffprobe with a fast 3s timeout.
func GetVideoDuration(filePath string) (float64, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	cmd := exec.CommandContext(
		ctx,
		GetFFprobePath(),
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
		GetFFmpegPath(),
		"-nostdin",
		"-y",
		"-ss", targetSeek,
		"-i", videoPath,
		"-vf", "scale=480:-1",
		"-vframes", "1",
		outputPath,
	)
	cmd.Stdin = strings.NewReader("")

	var stderr bytes.Buffer
	cmd.Stderr = &stderr

	if err := cmd.Run(); err == nil {
		return nil
	}

	// Fallback: Seek to 1 second if random seek fails
	cmdFallback := exec.CommandContext(
		ctx,
		GetFFmpegPath(),
		"-nostdin",
		"-y",
		"-ss", "00:00:01",
		"-i", videoPath,
		"-vf", "scale=480:-1",
		"-vframes", "1",
		outputPath,
	)
	cmdFallback.Stdin = strings.NewReader("")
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

// copyFileSequentially streams data with a 1MB buffer to prevent mechanical disk seek stalls.
func copyFileSequentially(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	if err := os.MkdirAll(filepath.Dir(dst), 0755); err != nil {
		return err
	}

	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer out.Close()

	buf := make([]byte, 1024*1024)
	if _, err := io.CopyBuffer(out, in, buf); err != nil {
		return err
	}

	return out.Sync()
}

// CaptureFrame extracts a frame from a video/media file at a specific timestamp using optimized two-stage seeking.
// GIF export limits: keep files small enough to browse and fast enough to encode.
const (
	GifMinDuration     = 0.5
	GifMaxDuration     = 15.0
	GifDefaultDuration = 3.0
	GifDefaultWidth    = 480
	GifMaxWidth        = 1280
	GifDefaultFps      = 15
	GifMaxFps          = 30
)

// CreateGif encodes duration seconds of videoPath starting at start into an animated GIF,
// using a per-clip palette for good colour. It writes to a temp file next to outputPath
// and renames on success, so a failed or partial encode never shows up in the library.
func CreateGif(videoPath string, start, duration float64, width, fps int, outputPath string) error {
	if start < 0 {
		start = 0
	}
	if duration < GifMinDuration {
		duration = GifMinDuration
	} else if duration > GifMaxDuration {
		duration = GifMaxDuration
	}
	if width <= 0 {
		width = GifDefaultWidth
	} else if width > GifMaxWidth {
		width = GifMaxWidth
	}
	if fps <= 0 {
		fps = GifDefaultFps
	} else if fps > GifMaxFps {
		fps = GifMaxFps
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	tmpPath := outputPath + ".part.gif"
	filter := fmt.Sprintf(
		"fps=%d,scale='min(%d,iw)':-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle",
		fps, width,
	)
	args := []string{
		"-nostdin", "-y",
		"-ss", fmt.Sprintf("%.3f", start),
		"-t", fmt.Sprintf("%.3f", duration),
		"-i", videoPath,
		"-an",
		"-filter_complex", filter,
		"-loop", "0",
		"-f", "gif",
		tmpPath,
	}

	cmd := exec.CommandContext(ctx, GetFFmpegPath(), args...)
	cmd.Stdin = strings.NewReader("")
	var stderr bytes.Buffer
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		_ = os.Remove(tmpPath)
		if ctx.Err() == context.DeadlineExceeded {
			return fmt.Errorf("ffmpeg GIF export timed out after 2m")
		}
		return fmt.Errorf("ffmpeg GIF export failed: %w (stderr: %s)", err, lastLines(stderr.String(), 6))
	}
	if info, err := os.Stat(tmpPath); err != nil || info.Size() == 0 {
		_ = os.Remove(tmpPath)
		return fmt.Errorf("ffmpeg produced no GIF (is the start time past the end of the video?)")
	}
	if err := os.Rename(tmpPath, outputPath); err != nil {
		_ = os.Remove(tmpPath)
		return fmt.Errorf("failed to save GIF: %w", err)
	}
	return nil
}

func lastLines(s string, n int) string {
	lines := strings.Split(strings.TrimRight(s, "\n"), "\n")
	if len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return strings.Join(lines, "\n")
}

func CaptureFrame(videoPath string, timestamp float64, outputPath string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	var args []string
	args = append(args, "-nostdin", "-y")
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

	cmd := exec.CommandContext(ctx, GetFFmpegPath(), args...)
	cmd.Stdin = strings.NewReader("")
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

// ChopVideoSegment slices a segment from a main video file into a clip file.
// Attempts ultrafast stream-copy first, with local temp-file staging fallback to prevent mechanical HDD head thrashing.
func ChopVideoSegment(mainVideoPath string, start, end float64, outputPath string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
	defer cancel()

	duration := end - start
	if duration <= 0 {
		duration = 0.001
	}

	_ = os.MkdirAll(filepath.Dir(outputPath), 0755)

	// 1. Attempt ultrafast lossless stream copy (-c copy)
	copyArgs := []string{
		"-nostdin",
		"-y",
		"-ss", fmt.Sprintf("%.3f", start),
		"-i", mainVideoPath,
		"-t", fmt.Sprintf("%.3f", duration),
		"-c", "copy",
		"-avoid_negative_ts", "make_zero",
		outputPath,
	}

	cmdCopy := exec.CommandContext(ctx, GetFFmpegPath(), copyArgs...)
	cmdCopy.Stdin = strings.NewReader("")
	var stderrCopy bytes.Buffer
	cmdCopy.Stderr = &stderrCopy

	if err := cmdCopy.Run(); err == nil {
		if fi, errStat := os.Stat(outputPath); errStat == nil && fi.Size() > 1024 {
			return nil
		}
	}

	// 2. Fallback: Transcode via local OS temp file to avoid external HDD head thrashing
	tempFile, err := os.CreateTemp("", "rv-clip-*.mp4")
	var stagedOutput string
	if err == nil {
		stagedOutput = tempFile.Name()
		_ = tempFile.Close()
		defer os.Remove(stagedOutput)
	} else {
		stagedOutput = outputPath
	}

	transcodeArgs := []string{
		"-nostdin",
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
		stagedOutput,
	}

	cmdTranscode := exec.CommandContext(ctx, GetFFmpegPath(), transcodeArgs...)
	cmdTranscode.Stdin = strings.NewReader("")
	var stderr bytes.Buffer
	cmdTranscode.Stderr = &stderr

	if err := cmdTranscode.Run(); err != nil {
		if ctx.Err() == context.DeadlineExceeded {
			return fmt.Errorf("ffmpeg clip chopping timed out after 120s")
		}
		return fmt.Errorf("ffmpeg clip chopping failed: %w (stderr: %s)", err, stderr.String())
	}

	// If encoded to local temp file, copy sequentially to target outputPath
	if stagedOutput != outputPath {
		if err := copyFileSequentially(stagedOutput, outputPath); err != nil {
			return fmt.Errorf("failed copying clip to target drive: %w", err)
		}
	}

	return nil
}

// GenerateImageThumbnailFFmpeg renders a JPEG thumbnail at most maxWidth wide
// with ffmpeg. Used for image formats Go cannot decode (avif, exr, hdr, tga...).
func GenerateImageThumbnailFFmpeg(imagePath, outputPath string, maxWidth int) error {
	thumbSemaphore <- struct{}{}
	defer func() { <-thumbSemaphore }()

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	if err := os.MkdirAll(filepath.Dir(outputPath), 0755); err != nil {
		return err
	}
	cmd := exec.CommandContext(
		ctx,
		GetFFmpegPath(),
		"-nostdin",
		"-y",
		"-i", imagePath,
		"-vf", fmt.Sprintf("scale='min(%d,iw)':-2", maxWidth),
		"-frames:v", "1",
		"-q:v", "4",
		outputPath,
	)
	cmd.Stdin = strings.NewReader("")
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		_ = os.Remove(outputPath)
		return fmt.Errorf("ffmpeg image thumbnail: %w: %s", err, strings.TrimSpace(stderr.String()))
	}
	if fi, err := os.Stat(outputPath); err != nil || fi.Size() == 0 {
		_ = os.Remove(outputPath)
		return fmt.Errorf("ffmpeg produced no thumbnail")
	}
	return nil
}

// GenerateImageThumbnail resizes an image to at most maxWidth pixels wide (preserving
// aspect ratio) and writes the result as a JPEG to outputPath.
// Uses pure Go standard library — no ffmpeg required.
// Supports JPEG, PNG, and GIF. Returns an error for unsupported formats (webp, avif, etc.)
// so the caller can gracefully fall back to serving the original file.
func GenerateImageThumbnail(imagePath, outputPath string, maxWidth int) error {
	imageThumbSemaphore <- struct{}{}
	defer func() { <-imageThumbSemaphore }()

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

	// Fast path for *image.RGBA or *image.NRGBA to avoid interface calls on every pixel
	switch s := src.(type) {
	case *image.RGBA:
		xScale := float64(srcW) / float64(dstW)
		yScale := float64(srcH) / float64(dstH)
		for y := 0; y < dstH; y++ {
			srcY := int(math.Floor(float64(y)*yScale + 0.5))
			if srcY >= srcH {
				srcY = srcH - 1
			}
			dstRow := dst.Pix[y*dst.Stride : (y+1)*dst.Stride]
			srcRow := s.Pix[srcY*s.Stride:]
			for x := 0; x < dstW; x++ {
				srcX := int(math.Floor(float64(x)*xScale + 0.5))
				if srcX >= srcW {
					srcX = srcW - 1
				}
				dOff := x * 4
				sOff := srcX * 4
				dstRow[dOff] = srcRow[sOff]
				dstRow[dOff+1] = srcRow[sOff+1]
				dstRow[dOff+2] = srcRow[sOff+2]
				dstRow[dOff+3] = srcRow[sOff+3]
			}
		}
	case *image.NRGBA:
		xScale := float64(srcW) / float64(dstW)
		yScale := float64(srcH) / float64(dstH)
		for y := 0; y < dstH; y++ {
			srcY := int(math.Floor(float64(y)*yScale + 0.5))
			if srcY >= srcH {
				srcY = srcH - 1
			}
			dstRow := dst.Pix[y*dst.Stride : (y+1)*dst.Stride]
			srcRow := s.Pix[srcY*s.Stride:]
			for x := 0; x < dstW; x++ {
				srcX := int(math.Floor(float64(x)*xScale + 0.5))
				if srcX >= srcW {
					srcX = srcW - 1
				}
				dOff := x * 4
				sOff := srcX * 4
				dstRow[dOff] = srcRow[sOff]
				dstRow[dOff+1] = srcRow[sOff+1]
				dstRow[dOff+2] = srcRow[sOff+2]
				dstRow[dOff+3] = srcRow[sOff+3]
			}
		}
	default:
		xScale := float64(srcW) / float64(dstW)
		yScale := float64(srcH) / float64(dstH)
		for y := 0; y < dstH; y++ {
			srcY := int(math.Floor(float64(y)*yScale + 0.5))
			if srcY >= srcH {
				srcY = srcH - 1
			}
			for x := 0; x < dstW; x++ {
				srcX := int(math.Floor(float64(x)*xScale + 0.5))
				if srcX >= srcW {
					srcX = srcW - 1
				}
				dst.Set(x, y, src.At(srcBounds.Min.X+srcX, srcBounds.Min.Y+srcY))
			}
		}
	}

	// Ensure output directory exists
	// filepath.Dir, not a split on "/": outputPath uses the OS separator, and
	// on Windows a "/" split returned the whole path, so the thumbnail's own
	// path was created as a directory and the file could never be written.
	dir := filepath.Dir(outputPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return fmt.Errorf("mkdir for thumb: %w", err)
	}

	// Encode to a temp file and rename, so a concurrent request can never be
	// served a half-written JPEG (which would then be cached as immutable).
	tmp, err := os.CreateTemp(dir, ".thumb-*.tmp")
	if err != nil {
		return fmt.Errorf("create thumb file: %w", err)
	}
	tmpPath := tmp.Name()
	if err := jpeg.Encode(tmp, dst, &jpeg.Options{Quality: 75}); err != nil {
		tmp.Close()
		_ = os.Remove(tmpPath)
		return fmt.Errorf("encode thumb: %w", err)
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return fmt.Errorf("write thumb file: %w", err)
	}
	if err := os.Rename(tmpPath, outputPath); err != nil {
		_ = os.Remove(tmpPath)
		return fmt.Errorf("finalize thumb file: %w", err)
	}
	return nil
}
