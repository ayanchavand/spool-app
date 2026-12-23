package services

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha1"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// GIF delays are in hundredths of a second. ffmpeg's gif demuxer replaces any
// delay below gifMinDelay with gifDefaultDelay; ReadGifTiming applies the same
// rule so its numbers match the converted MP4.
const (
	gifMinDelay     = 2
	gifDefaultDelay = 10
	gifCacheMaxAge  = 30 * 24 * time.Hour
)

// ErrFFmpegUnavailable is returned when a conversion needs ffmpeg and none was found.
var ErrFFmpegUnavailable = errors.New("ffmpeg is required for this but was not found")

// GifTiming summarizes a GIF's frame delays.
type GifTiming struct {
	FrameCount int     `json:"frameCount"`
	DurationS  float64 `json:"durationS"`
	// NativeFps is 100 / the most common delay, clamped to 1–60.
	NativeFps float64 `json:"nativeFps"`
	// Uniform is true when at least 90% of frames share the most common delay,
	// so converting at NativeFps maps each GIF frame to exactly one video frame.
	Uniform bool `json:"uniform"`
	// fpsExpr is NativeFps as ffmpeg's fps filter should get it: an exact
	// fraction when possible, so frames map 1:1 without rounding drift.
	fpsExpr string
}

// ReadGifTiming reads frame delays from the GIF's Graphic Control Extensions
// without decoding any pixels, so memory stays flat for large GIFs. Files
// named .gif that hold another animated format (sites often serve animated
// WebP or MP4 under a .gif URL) are timed with ffprobe instead.
func ReadGifTiming(path string) (GifTiming, error) {
	f, err := os.Open(path)
	if err != nil {
		return GifTiming{}, err
	}
	defer f.Close()
	br := bufio.NewReader(f)
	if magic, _ := br.Peek(3); string(magic) != "GIF" {
		f.Close()
		return probeAnimationTiming(path)
	}
	delays, err := readGifDelays(br)
	if err != nil {
		return GifTiming{}, err
	}
	return gifTimingFromDelays(delays), nil
}

// probeAnimationTiming times a non-GIF animation (animated WebP, APNG, a video
// saved as .gif) through ffprobe.
func probeAnimationTiming(path string) (GifTiming, error) {
	if !IsFFprobeAvailable() {
		return GifTiming{}, errors.New("file is not a GIF, and ffprobe is needed to read its format")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, GetFFprobePath(),
		"-v", "error", "-select_streams", "v:0", "-count_frames",
		"-show_entries", "stream=r_frame_rate,avg_frame_rate,nb_read_frames:format=duration",
		"-of", "json", path).Output()
	if err != nil {
		return GifTiming{}, errors.New("file is not a GIF or an animation ffmpeg can read")
	}
	var probe struct {
		Streams []struct {
			RFrameRate   string `json:"r_frame_rate"`
			AvgFrameRate string `json:"avg_frame_rate"`
			NbReadFrames string `json:"nb_read_frames"`
		} `json:"streams"`
		Format struct {
			Duration string `json:"duration"`
		} `json:"format"`
	}
	if err := json.Unmarshal(out, &probe); err != nil || len(probe.Streams) == 0 {
		return GifTiming{}, errors.New("file is not a GIF or an animation ffmpeg can read")
	}
	st := probe.Streams[0]
	frames, _ := strconv.Atoi(st.NbReadFrames)
	rRate, _ := parseFraction(st.RFrameRate)
	avgRate, _ := parseFraction(st.AvgFrameRate)
	if frames <= 0 || (rRate <= 0 && avgRate <= 0) {
		return GifTiming{}, errors.New("file has no readable animation frames")
	}
	uniform := rRate > 0 && avgRate > 0 && math.Abs(rRate-avgRate) < 0.01
	fps, expr := avgRate, ""
	if uniform || avgRate <= 0 {
		fps, expr = rRate, st.RFrameRate
	}
	duration, _ := strconv.ParseFloat(probe.Format.Duration, 64)
	if duration <= 0 && avgRate > 0 {
		duration = float64(frames) / avgRate
	}
	t := GifTiming{FrameCount: frames, DurationS: duration, NativeFps: math.Min(60, math.Max(1, fps)), Uniform: uniform}
	t.fpsExpr = fmt.Sprintf("%.4f", t.NativeFps)
	if expr != "" && t.NativeFps == fps {
		t.fpsExpr = expr
	}
	return t, nil
}

func readGifDelays(r *bufio.Reader) ([]int, error) {
	var hdr [13]byte
	if _, err := io.ReadFull(r, hdr[:]); err != nil {
		return nil, errors.New("not a GIF file")
	}
	if string(hdr[:3]) != "GIF" {
		return nil, errors.New("not a GIF file")
	}
	if packed := hdr[10]; packed&0x80 != 0 {
		if _, err := r.Discard(3 << ((packed & 0x07) + 1)); err != nil {
			return nil, errors.New("truncated GIF")
		}
	}

	var delays []int
	pending := 0
	for {
		b, err := r.ReadByte()
		if err != nil {
			// A missing trailer is common; keep the frames read so far.
			break
		}
		switch b {
		case 0x21: // extension
			label, err := r.ReadByte()
			if err != nil {
				return finishDelays(delays)
			}
			if label == 0xF9 {
				// Graphic Control Extension: one sub-block of packed, delay(2), transparent index.
				size, err := r.ReadByte()
				if err != nil {
					return finishDelays(delays)
				}
				block := make([]byte, size)
				if _, err := io.ReadFull(r, block); err != nil {
					return finishDelays(delays)
				}
				if len(block) >= 3 {
					pending = int(binary.LittleEndian.Uint16(block[1:3]))
				}
			}
			// Skip the rest (for a GCE, just its terminator).
			if err := skipSubBlocks(r); err != nil {
				return finishDelays(delays)
			}
		case 0x2C: // image descriptor
			var desc [9]byte
			if _, err := io.ReadFull(r, desc[:]); err != nil {
				return finishDelays(delays)
			}
			if packed := desc[8]; packed&0x80 != 0 {
				if _, err := r.Discard(3 << ((packed & 0x07) + 1)); err != nil {
					return finishDelays(delays)
				}
			}
			if _, err := r.ReadByte(); err != nil { // LZW minimum code size
				return finishDelays(delays)
			}
			if err := skipSubBlocks(r); err != nil {
				delays = append(delays, pending)
				return finishDelays(delays)
			}
			delays = append(delays, pending)
			pending = 0
		case 0x3B: // trailer
			return finishDelays(delays)
		default:
			return finishDelays(delays)
		}
	}
	return finishDelays(delays)
}

func finishDelays(delays []int) ([]int, error) {
	if len(delays) == 0 {
		return nil, errors.New("GIF has no frames")
	}
	return delays, nil
}

func skipSubBlocks(r *bufio.Reader) error {
	for {
		n, err := r.ReadByte()
		if err != nil {
			return err
		}
		if n == 0 {
			return nil
		}
		if _, err := r.Discard(int(n)); err != nil {
			return err
		}
	}
}

func gifTimingFromDelays(raw []int) GifTiming {
	counts := map[int]int{}
	total := 0
	for _, d := range raw {
		if d < gifMinDelay {
			d = gifDefaultDelay
		}
		counts[d]++
		total += d
	}
	mode, modeCount := gifDefaultDelay, 0
	for d, c := range counts {
		if c > modeCount || (c == modeCount && d < mode) {
			mode, modeCount = d, c
		}
	}
	fps := 100.0 / float64(mode)
	if fps > 60 {
		fps = 60
	}
	if fps < 1 {
		fps = 1
	}
	expr := fmt.Sprintf("100/%d", mode)
	if fps != 100.0/float64(mode) { // clamped
		expr = fmt.Sprintf("%.4f", fps)
	}
	return GifTiming{
		FrameCount: len(raw),
		DurationS:  float64(total) / 100,
		NativeFps:  fps,
		Uniform:    modeCount*10 >= len(raw)*9,
		fpsExpr:    expr,
	}
}

var gifConvertLocks sync.Map // cache path -> *sync.Mutex

// GifCacheDir holds converted GIFs. It lives in the library (not the OS temp
// folder) because Blender may load a queued send long after it was made.
func GifCacheDir(canonicalRoot string) string {
	return filepath.Join(canonicalRoot, ".vault", "gif-mp4")
}

// GifToMP4 converts a GIF to a constant-frame-rate MP4 that keeps the GIF's
// real timing. fps <= 0 uses the GIF's native rate (1:1 frames when its delays
// are uniform). Results are cached by source path, size, mtime and fps.
// It returns the MP4's path relative to canonicalRoot (slash-separated).
func GifToMP4(ctx context.Context, canonicalRoot, gifPath string, fps float64) (string, GifTiming, float64, error) {
	timing, err := ReadGifTiming(gifPath)
	if err != nil {
		return "", GifTiming{}, 0, err
	}
	info, err := os.Stat(gifPath)
	if err != nil {
		return "", timing, 0, err
	}
	if !IsFFmpegAvailable() {
		return "", timing, 0, ErrFFmpegUnavailable
	}

	fpsExpr, outFps := timing.fpsExpr, timing.NativeFps
	if fps > 0 {
		if fps > 120 {
			fps = 120
		}
		fpsExpr = fmt.Sprintf("%.4f", fps)
		outFps = fps
	}

	rel, _ := filepath.Rel(canonicalRoot, gifPath)
	sum := sha1.Sum([]byte(fmt.Sprintf("%s|%d|%d", filepath.ToSlash(rel), info.Size(), info.ModTime().UnixNano())))
	name := fmt.Sprintf("%s_%s.mp4", hex.EncodeToString(sum[:10]), strings.ReplaceAll(fmt.Sprintf("%.3f", outFps), ".", "p"))
	dir := GifCacheDir(canonicalRoot)
	outPath := filepath.Join(dir, name)
	relOut := filepath.ToSlash(filepath.Join(".vault", "gif-mp4", name))

	lk, _ := gifConvertLocks.LoadOrStore(outPath, &sync.Mutex{})
	mu := lk.(*sync.Mutex)
	mu.Lock()
	defer mu.Unlock()

	if fi, err := os.Stat(outPath); err == nil && fi.Size() > 0 {
		now := time.Now()
		_ = os.Chtimes(outPath, now, now)
		return relOut, timing, outFps, nil
	}
	if err := os.MkdirAll(dir, 0755); err != nil {
		return "", timing, 0, err
	}

	tmp := outPath + ".tmp.mp4"
	cctx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(cctx, GetFFmpegPath(),
		"-nostdin", "-y", "-loglevel", "error",
		"-i", gifPath,
		"-vf", "fps="+fpsExpr+",scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p",
		"-c:v", "libx264", "-preset", "veryfast", "-crf", "16",
		// Every frame a keyframe: exact frame stepping and loop trims.
		"-g", "1",
		"-an", "-movflags", "+faststart",
		tmp,
	)
	cmd.Stdin = strings.NewReader("")
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		_ = os.Remove(tmp)
		return "", timing, 0, fmt.Errorf("ffmpeg GIF conversion failed: %v %s", err, lastLines(stderr.String(), 5))
	}
	if err := os.Rename(tmp, outPath); err != nil {
		_ = os.Remove(tmp)
		return "", timing, 0, err
	}
	go pruneGifCache(dir, outPath)
	return relOut, timing, outFps, nil
}

// pruneGifCache deletes converted GIFs not used for gifCacheMaxAge.
func pruneGifCache(dir, keep string) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	cutoff := time.Now().Add(-gifCacheMaxAge)
	for _, e := range entries {
		p := filepath.Join(dir, e.Name())
		if e.IsDir() || p == keep {
			continue
		}
		if fi, err := e.Info(); err == nil && fi.ModTime().Before(cutoff) {
			_ = os.Remove(p)
		}
	}
}
