package services

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"io"
	"math"
	"os"
	"os/exec"
	"strconv"
	"time"
)

// frameLookback shifts source timestamps back a hair before resampling, so container
// rounding (or a framerate given as 23.976) can't push a frame into the next slot.
const frameLookback = 0.001

// ExactFrameRate returns the framerate as a number and as an ffmpeg expression.
// Rounded NTSC rates (23.98, 29.97, ...) become their exact 1000/1001 fraction;
// used as written they drift away from the video's real frames.
func ExactFrameRate(fps float64) (float64, string) {
	for _, base := range []float64{24, 30, 48, 60, 120} {
		if ntsc := base * 1000 / 1001; math.Abs(fps-ntsc) < 0.006 {
			return ntsc, fmt.Sprintf("%d/1001", int(base)*1000)
		}
	}
	return fps, strconv.FormatFloat(fps, 'f', -1, 64)
}

// VideoTiming is what matters for frame-accurate work on a video.
type VideoTiming struct {
	Fps      float64
	Constant bool // every frame has the same duration and the first one starts at 0
	Duration float64
}

// ProbeVideoTiming reads the exact framerate and duration of a video.
func ProbeVideoTiming(filePath string) (VideoTiming, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, GetFFprobePath(),
		"-v", "error",
		"-select_streams", "v:0",
		"-show_entries", "stream=r_frame_rate,avg_frame_rate,start_time,duration:format=start_time,duration",
		"-of", "json",
		filePath,
	).Output()
	if err != nil {
		return VideoTiming{}, fmt.Errorf("ffprobe failed: %w", err)
	}
	var parsed struct {
		Streams []struct {
			RFrameRate   string `json:"r_frame_rate"`
			AvgFrameRate string `json:"avg_frame_rate"`
			StartTime    string `json:"start_time"`
			Duration     string `json:"duration"`
		} `json:"streams"`
		Format struct {
			StartTime string `json:"start_time"`
			Duration  string `json:"duration"`
		} `json:"format"`
	}
	if err := json.Unmarshal(out, &parsed); err != nil {
		return VideoTiming{}, fmt.Errorf("failed parsing ffprobe json: %w", err)
	}
	if len(parsed.Streams) == 0 {
		return VideoTiming{}, fmt.Errorf("no video stream in %s", filePath)
	}
	st := parsed.Streams[0]
	num := func(s string) float64 { v, _ := strconv.ParseFloat(s, 64); return v }
	timing := VideoTiming{Duration: num(st.Duration)}
	if timing.Duration <= 0 {
		timing.Duration = num(parsed.Format.Duration)
	}
	r, _ := parseFraction(st.RFrameRate)
	avg, _ := parseFraction(st.AvgFrameRate)
	timing.Fps = avg
	if avg <= 0 {
		timing.Fps = r
	}
	offset := num(st.StartTime) - num(parsed.Format.StartTime)
	timing.Constant = r > 0 && math.Abs(r-avg)/r < 0.0005 && math.Abs(offset) < 0.5/r
	return timing, nil
}

// LoopOverlays are transparent PNGs drawn over a clip, keyed by clip frame (0-based).
type LoopOverlays struct {
	Images map[int][]byte
	// Hold keeps a drawing on screen until the next one.
	Hold bool
}

// TrimLoopToTemp cuts startSec..endSec out of a video into a temporary MP4 that runs at
// exactly targetFps. Output frame n is the picture on screen at startSec + n/targetFps,
// which is what the Video Analyzer shows for that frame number, and the clip always has
// round(endSec*fps) - round(startSec*fps) frames. The caller removes the file.
func TrimLoopToTemp(videoPath string, startSec, endSec, targetFps float64) (string, error) {
	return TrimAnnotatedLoopToTemp(videoPath, startSec, endSec, targetFps, LoopOverlays{})
}

// LoopFrameRange converts a time range to analyzer frame numbers, end exclusive.
func LoopFrameRange(startSec, endSec, fps float64) (start, end int) {
	start = int(math.Round(startSec * fps))
	end = int(math.Round(endSec * fps))
	if end <= start {
		end = start + 1
	}
	return start, end
}

// TrimAnnotatedLoopToTemp is TrimLoopToTemp with drawings baked into the frames.
func TrimAnnotatedLoopToTemp(videoPath string, startSec, endSec, targetFps float64, overlays LoopOverlays) (string, error) {
	if endSec <= startSec || startSec < 0 {
		return "", fmt.Errorf("invalid trim range: start=%.6f end=%.6f", startSec, endSec)
	}
	if targetFps <= 0 {
		targetFps = 24
	}
	startFrame, endFrame := LoopFrameRange(startSec, endSec, targetFps)
	frames := endFrame - startFrame
	fps, rate := ExactFrameRate(targetFps)

	tmpFile, err := os.CreateTemp("", "spool_loop_*.mp4")
	if err != nil {
		return "", fmt.Errorf("could not create temp file: %w", err)
	}
	tmpPath := tmpFile.Name()
	_ = tmpFile.Close() // Close file handle so FFmpeg can write to it

	// Start decoding about a second early, a whole number of frames before the range, so
	// the frame already on screen at the start is known even when it began before it.
	lead := int(math.Ceil(fps))
	if lead > startFrame {
		lead = startFrame
	}
	seek := float64(startFrame-lead) / fps

	args := []string{
		"-y",
		"-ss", fmt.Sprintf("%.6f", seek), "-i", videoPath,
		"-ss", fmt.Sprintf("%.6f", float64(startFrame)/fps),
		"-t", fmt.Sprintf("%.6f", float64(frames)/fps),
		"-i", videoPath, // second input: only its audio is used
	}
	// tpad keeps the last picture going, so a range ending past it still gets all its frames.
	filter := fmt.Sprintf(
		"[0:v:0]tpad=stop=-1:stop_mode=clone,setpts=PTS-%g/TB,fps=fps=%s:round=up:start_time=0,"+
			"trim=start_frame=%d:end_frame=%d,setpts=PTS-STARTPTS",
		frameLookback, rate, lead, lead+frames)
	if len(overlays.Images) > 0 {
		args = append(args, "-f", "image2pipe", "-framerate", rate, "-c:v", "png", "-i", "pipe:0")
		filter += "[base];[base][2:v]overlay=0:0:eof_action=pass"
	} else {
		args = append(args, "-nostdin")
	}
	filter += ",scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p[v]"
	args = append(args,
		"-filter_complex", filter,
		"-map", "[v]", "-map", "1:a:0?",
		"-frames:v", strconv.Itoa(frames),
		"-r", rate, "-fps_mode", "cfr",
		"-c:v", "libx264", "-preset", "ultrafast", "-crf", "17",
		"-c:a", "aac",
		"-movflags", "+faststart",
		tmpPath,
	)

	// Whole videos can be long; allow time in proportion to the clip.
	timeout := 90*time.Second + time.Duration(6*float64(frames)/fps*float64(time.Second))
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, GetFFmpegPath(), args...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if len(overlays.Images) > 0 {
		cmd.Stdin = overlays.stream(frames)
	}
	if err := cmd.Run(); err != nil {
		_ = os.Remove(tmpPath)
		if ctx.Err() == context.DeadlineExceeded {
			return "", fmt.Errorf("ffmpeg loop trim timed out after %s", timeout.Round(time.Second))
		}
		return "", fmt.Errorf("ffmpeg loop trim failed: %w (stderr: %s)", err, stderr.String())
	}
	return tmpPath, nil
}

// stream returns one PNG per clip frame without writing any of them to disk. It ends
// after the last drawing when nothing is held.
func (o LoopOverlays) stream(frames int) io.Reader {
	last := -1
	size := image.Rect(0, 0, 2, 2)
	for i, data := range o.Images {
		if i < 0 || i >= frames {
			continue
		}
		if cfg, err := png.DecodeConfig(bytes.NewReader(data)); err == nil {
			size = image.Rect(0, 0, cfg.Width, cfg.Height)
		}
		if i > last {
			last = i
		}
	}
	if o.Hold && last >= 0 {
		last = frames - 1
	}
	var blank bytes.Buffer
	_ = png.Encode(&blank, image.NewNRGBA(size))

	current := blank.Bytes()
	readers := make([]io.Reader, 0, last+1)
	for i := 0; i <= last; i++ {
		if data, ok := o.Images[i]; ok {
			current = data
		} else if !o.Hold {
			current = blank.Bytes()
		}
		readers = append(readers, bytes.NewReader(current))
	}
	if len(readers) == 0 {
		return bytes.NewReader(blank.Bytes())
	}
	return io.MultiReader(readers...)
}
