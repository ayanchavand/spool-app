package services

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"reference-vault/server/pkg/models"
)

// ImportMediaFromURL downloads or decodes a web image/media item and saves it to the library.
func ImportMediaFromURL(ctx context.Context, rootPath string, req models.ImportMediaFromUrlRequest) (*models.ImportMediaFromUrlResponse, error) {
	rawURL := strings.TrimSpace(req.URL)
	if rawURL == "" {
		return nil, errors.New("URL cannot be empty")
	}

	var (
		tempFilePath  string
		dataURIBuffer []byte
		isDataURI     bool
		mimeType      string
		finalExt      string
		origName      string
	)

	// Case 1: Data URI (e.g. data:image/png;base64,...)
	if strings.HasPrefix(strings.ToLower(rawURL), "data:") {
		data, mime, ext, err := parseDataURI(rawURL)
		if err != nil {
			return nil, fmt.Errorf("failed to parse data URI: %w", err)
		}
		dataURIBuffer = data
		mimeType = mime
		finalExt = ext
		origName = fmt.Sprintf("web_clip_%s", RandomShortUUID())
		isDataURI = true
	} else {
		// Case 2: Web URL (HTTP / HTTPS)
		if !strings.HasPrefix(rawURL, "http://") && !strings.HasPrefix(rawURL, "https://") {
			rawURL = "https://" + rawURL
		}

		tmpPath, mime, ext, detectedName, err := downloadWebMedia(ctx, rawURL)
		if err != nil {
			return nil, err
		}
		tempFilePath = tmpPath
		mimeType = mime
		finalExt = ext
		origName = detectedName
	}

	if tempFilePath != "" {
		defer func() {
			if tempFilePath != "" {
				_ = os.Remove(tempFilePath)
			}
		}()
	}

	// Classify media type
	mediaType := "image"
	extLower := strings.ToLower(finalExt)
	if extLower == ".gif" {
		mediaType = "gif"
	} else if extLower == ".mp4" || extLower == ".webm" || extLower == ".mov" || extLower == ".mkv" || extLower == ".avi" || extLower == ".m4v" {
		mediaType = "video"
	}

	// Determine Library refvault_media path
	mBase := GetMediaBaseDir(rootPath)

	// targetFolder is client input: it may name any subfolder of the media
	// directory (or the directory itself) but nothing outside it.
	targetDir := mBase
	if req.TargetFolder != nil {
		resolved, err := ResolveMediaTargetDir(mBase, *req.TargetFolder)
		if err != nil {
			return nil, err
		}
		targetDir = resolved
	}
	if err := os.MkdirAll(targetDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create target folder: %w", err)
	}

	// Determine File Name
	var baseFileName string
	if req.FileName != nil && strings.TrimSpace(*req.FileName) != "" {
		custom := strings.TrimSpace(*req.FileName)
		customExt := filepath.Ext(custom)
		if customExt != "" {
			baseFileName = sanitizeMediaFilename(strings.TrimSuffix(custom, customExt)) + finalExt
		} else {
			baseFileName = sanitizeMediaFilename(custom) + finalExt
		}
	} else if origName != "" {
		origExt := filepath.Ext(origName)
		if origExt != "" {
			baseFileName = sanitizeMediaFilename(strings.TrimSuffix(origName, origExt)) + finalExt
		} else {
			baseFileName = sanitizeMediaFilename(origName) + finalExt
		}
	}

	if baseFileName == "" || baseFileName == finalExt || baseFileName == "."+finalExt {
		baseFileName = fmt.Sprintf("web_%s_%s%s", time.Now().Format("20060102_150405"), RandomShortUUID(), finalExt)
	}

	if isDataURI && len(dataURIBuffer) == 0 {
		return nil, errors.New("data URI payload is empty")
	}

	// Claim a unique file name exclusively, so a concurrent import of the same
	// name can never overwrite this file (or an existing one).
	destPath, err := ReserveUniquePath(targetDir, baseFileName)
	if err != nil {
		return nil, fmt.Errorf("failed to reserve media file name: %w", err)
	}

	// Write or Move file to disk
	if isDataURI {
		if err := WriteFileAtomic(destPath, dataURIBuffer, 0644); err != nil {
			_ = os.Remove(destPath)
			return nil, fmt.Errorf("failed to write media file: %w", err)
		}
	} else {
		if err := os.Rename(tempFilePath, destPath); err != nil {
			// Cross-device fallback
			if err := CopyFile(tempFilePath, destPath); err != nil {
				_ = os.Remove(destPath)
				return nil, fmt.Errorf("failed to move media file: %w", err)
			}
			_ = os.Remove(tempFilePath)
		}
		tempFilePath = "" // successfully transferred
	}

	// Extract Dimensions directly from the saved file
	width, height, aspect := extractImageDimensionsFromFile(destPath, finalExt)

	// Create Sidecar Metadata
	tags := []string{"web-import"}
	for _, t := range req.Tags {
		ct := strings.TrimSpace(t)
		if ct != "" && !containsString(tags, ct) {
			tags = append(tags, ct)
		}
	}

	sidecarData := SidecarMetadata{
		Tags:      tags,
		UpdatedAt: time.Now().UnixMilli(),
		CustomData: map[string]interface{}{
			"source_url":     req.URL,
			"mime_type":      mimeType,
			"imported_at_ms": time.Now().UnixMilli(),
		},
	}
	if width > 0 && height > 0 {
		sidecarData.CustomData["width"] = width
		sidecarData.CustomData["height"] = height
	}

	sidecarPath := GetSidecarPath(destPath)
	if sData, sErr := json.MarshalIndent(sidecarData, "", "  "); sErr == nil {
		_ = os.WriteFile(sidecarPath, sData, 0644)
	}

	// Sync Media Cache in SQLite
	_ = SyncMediaCache(rootPath)

	// Compute relative path
	relPath, err := filepath.Rel(rootPath, destPath)
	if err != nil {
		relPath = destPath
	}
	relSlash := filepath.ToSlash(relPath)

	return &models.ImportMediaFromUrlResponse{
		Success:      true,
		RelativePath: relSlash,
		FileName:     baseFileName,
		MediaType:    mediaType,
		Width:        width,
		Height:       height,
		AspectRatio:  aspect,
		SourceURL:    req.URL,
	}, nil
}

func parseDataURI(dataURI string) (data []byte, mimeType string, ext string, err error) {
	parts := strings.SplitN(dataURI, ",", 2)
	if len(parts) != 2 {
		return nil, "", "", errors.New("malformed data URI")
	}

	meta := parts[0]
	payload := parts[1]

	mimeType = "image/png"
	isBase64 := strings.Contains(meta, ";base64")

	if colonIdx := strings.Index(meta, ":"); colonIdx != -1 {
		semicolonIdx := strings.Index(meta, ";")
		if semicolonIdx != -1 && semicolonIdx > colonIdx {
			mimeType = meta[colonIdx+1 : semicolonIdx]
		} else if semicolonIdx == -1 {
			mimeType = meta[colonIdx+1:]
		}
	}

	ext = mimeToExtension(mimeType)

	if isBase64 {
		decoded, decErr := base64.StdEncoding.DecodeString(payload)
		if decErr != nil {
			// Try RawStdEncoding or URL encoding as fallback
			decoded, decErr = base64.RawStdEncoding.DecodeString(payload)
			if decErr != nil {
				return nil, "", "", fmt.Errorf("failed to decode base64 data: %w", decErr)
			}
		}
		data = decoded
	} else {
		// URL-encoded data (e.g. svg)
		unescaped, uErr := url.QueryUnescape(payload)
		if uErr != nil {
			data = []byte(payload)
		} else {
			data = []byte(unescaped)
		}
	}

	return data, mimeType, ext, nil
}

// downloadWebMedia fetches rawURL into a temp file.
func downloadWebMedia(ctx context.Context, rawURL string) (tempFilePath string, mimeType string, ext string, name string, err error) {
	client := &http.Client{
		Timeout: 35 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 12 {
				return errors.New("too many redirects")
			}
			req.Header.Set("User-Agent", defaultUserAgent)
			req.Header.Set("Accept", "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8")
			return nil
		},
	}

	parsedURL, pErr := url.Parse(rawURL)
	if pErr != nil {
		return "", "", "", "", fmt.Errorf("invalid URL format: %w", pErr)
	}

	// Check if it's Pinterest and needs resolution
	hostLower := strings.ToLower(parsedURL.Host)
	targetURL := rawURL

	if strings.Contains(hostLower, "pinterest.") || strings.Contains(hostLower, "pin.it") {
		if pt, ptErr := ResolvePinterestURL(rawURL); ptErr == nil {
			if pt.ImageURL != "" {
				targetURL = pt.ImageURL
			}
		}
	}

	req, rErr := http.NewRequestWithContext(ctx, "GET", targetURL, nil)
	if rErr != nil {
		return "", "", "", "", fmt.Errorf("failed to create request: %w", rErr)
	}

	req.Header.Set("User-Agent", defaultUserAgent)
	req.Header.Set("Accept", "image/avif,image/webp,image/apng,image/svg+xml,image/*,text/html,*/*;q=0.8")
	req.Header.Set("Accept-Language", "en-US,en;q=0.9")
	if parsedURL.Scheme != "" && parsedURL.Host != "" {
		req.Header.Set("Referer", fmt.Sprintf("%s://%s/", parsedURL.Scheme, parsedURL.Host))
	}

	resp, respErr := client.Do(req)
	if respErr != nil {
		return "", "", "", "", fmt.Errorf("failed to fetch URL: %w", respErr)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", "", "", "", fmt.Errorf("server responded with status %d %s", resp.StatusCode, resp.Status)
	}

	respContentType := resp.Header.Get("Content-Type")

	// If HTML response, extract OpenGraph/Twitter or main image tag
	if strings.Contains(respContentType, "text/html") {
		htmlBody, readErr := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024))
		if readErr != nil {
			return "", "", "", "", fmt.Errorf("failed to read webpage HTML: %w", readErr)
		}

		imgURL := extractImageFromHTML(string(htmlBody), targetURL)
		if imgURL == "" {
			return "", "", "", "", errors.New("no image found on the target webpage")
		}

		// Re-fetch the extracted image
		return downloadWebMedia(ctx, imgURL)
	}

	// Stream media bytes directly to a temporary file (bounds RAM consumption to 32KB buffer)
	tmpFile, err := os.CreateTemp("", "refvault_dl_*")
	if err != nil {
		return "", "", "", "", fmt.Errorf("failed to create temp file for download: %w", err)
	}

	bufWriter := bufio.NewWriterSize(tmpFile, 64*1024)
	written, copyErr := io.Copy(bufWriter, io.LimitReader(resp.Body, 500*1024*1024))
	if copyErr != nil {
		tmpFile.Close()
		_ = os.Remove(tmpFile.Name())
		return "", "", "", "", fmt.Errorf("failed to write media stream: %w", copyErr)
	}
	if flushErr := bufWriter.Flush(); flushErr != nil {
		tmpFile.Close()
		_ = os.Remove(tmpFile.Name())
		return "", "", "", "", fmt.Errorf("failed to flush media stream: %w", flushErr)
	}
	if written == 0 {
		tmpFile.Close()
		_ = os.Remove(tmpFile.Name())
		return "", "", "", "", errors.New("downloaded media data is empty")
	}

	detectedMime := respContentType
	if semicolon := strings.Index(detectedMime, ";"); semicolon != -1 {
		detectedMime = strings.TrimSpace(detectedMime[:semicolon])
	}
	// The bytes decide the type when they are recognizable: sites often serve
	// WebP or MP4 under a ".gif" URL, and the file must not be saved as a GIF.
	sniffedMime := ""
	var sniffBuf [512]byte
	if _, seekErr := tmpFile.Seek(0, io.SeekStart); seekErr == nil {
		n, _ := tmpFile.Read(sniffBuf[:])
		sniffedMime = http.DetectContentType(sniffBuf[:n])
		if semicolon := strings.Index(sniffedMime, ";"); semicolon != -1 {
			sniffedMime = strings.TrimSpace(sniffedMime[:semicolon])
		}
	}
	_ = tmpFile.Close()
	contentKnown := isKnownMediaMime(sniffedMime)
	if contentKnown || detectedMime == "" || detectedMime == "application/octet-stream" {
		detectedMime = sniffedMime
	}

	finalExtension := mimeToExtension(detectedMime)

	// Determine original file name from URL path or Content-Disposition
	extractedName := ""
	if cd := resp.Header.Get("Content-Disposition"); cd != "" {
		if re := regexp.MustCompile(`filename[*]?=['"]?(?:UTF-\d['"]*)?([^'";\r\n]+)`); re.MatchString(cd) {
			matches := re.FindStringSubmatch(cd)
			if len(matches) > 1 {
				extractedName = strings.TrimSpace(matches[1])
			}
		}
	}

	if extractedName == "" {
		cleanPath := strings.Trim(parsedURL.Path, "/")
		if cleanPath != "" {
			base := filepath.Base(cleanPath)
			if base != "" && base != "." && base != "/" {
				extractedName = base
			}
		}
	}

	if extractedName != "" {
		// Clean query params from filename if attached
		if qIdx := strings.Index(extractedName, "?"); qIdx != -1 {
			extractedName = extractedName[:qIdx]
		}
		if extInName := filepath.Ext(extractedName); extInName != "" {
			if isValidMediaExtension(extInName) && !contentKnown {
				finalExtension = extInName
			}
		}
	}

	return tmpFile.Name(), detectedMime, finalExtension, extractedName, nil
}

func extractImageFromHTML(htmlContent, baseURL string) string {
	// 1. og:image
	ogRegex := regexp.MustCompile(`(?i)<meta\s+[^>]*property=["']og:image(?::secure_url)?["'][^>]*content=["']([^"']+)["']|<meta\s+[^>]*content=["']([^"']+)["'][^>]*property=["']og:image(?::secure_url)?["']`)
	if matches := ogRegex.FindStringSubmatch(htmlContent); len(matches) > 0 {
		for i := 1; i < len(matches); i++ {
			if matches[i] != "" {
				return resolveRelativeURL(baseURL, matches[i])
			}
		}
	}

	// 2. twitter:image
	twRegex := regexp.MustCompile(`(?i)<meta\s+[^>]*name=["']twitter:image["'][^>]*content=["']([^"']+)["']|<meta\s+[^>]*content=["']([^"']+)["'][^>]*name=["']twitter:image["']`)
	if matches := twRegex.FindStringSubmatch(htmlContent); len(matches) > 0 {
		for i := 1; i < len(matches); i++ {
			if matches[i] != "" {
				return resolveRelativeURL(baseURL, matches[i])
			}
		}
	}

	// 3. link rel="image_src"
	linkRegex := regexp.MustCompile(`(?i)<link\s+[^>]*rel=["']image_src["'][^>]*href=["']([^"']+)["']|<link\s+[^>]*href=["']([^"']+)["'][^>]*rel=["']image_src["']`)
	if matches := linkRegex.FindStringSubmatch(htmlContent); len(matches) > 0 {
		for i := 1; i < len(matches); i++ {
			if matches[i] != "" {
				return resolveRelativeURL(baseURL, matches[i])
			}
		}
	}

	// 4. img src
	imgRegex := regexp.MustCompile(`(?i)<img\s+[^>]*src=["']([^"']+)["']`)
	if allImgs := imgRegex.FindAllStringSubmatch(htmlContent, 10); len(allImgs) > 0 {
		for _, m := range allImgs {
			if len(m) > 1 && m[1] != "" {
				src := m[1]
				// Avoid 1x1 tracking pixels or empty icons
				if !strings.Contains(src, "1x1") && !strings.Contains(src, "spacer") && !strings.HasPrefix(src, "data:") {
					return resolveRelativeURL(baseURL, src)
				}
			}
		}
	}

	return ""
}

func resolveRelativeURL(baseRaw, refRaw string) string {
	refRaw = strings.TrimSpace(refRaw)
	if strings.HasPrefix(refRaw, "http://") || strings.HasPrefix(refRaw, "https://") {
		return refRaw
	}
	if strings.HasPrefix(refRaw, "//") {
		return "https:" + refRaw
	}

	base, err := url.Parse(baseRaw)
	if err != nil {
		return refRaw
	}
	ref, err := url.Parse(refRaw)
	if err != nil {
		return refRaw
	}
	return base.ResolveReference(ref).String()
}

func mimeToExtension(mime string) string {
	m := strings.ToLower(strings.TrimSpace(mime))
	switch m {
	case "image/jpeg", "image/jpg":
		return ".jpg"
	case "image/png":
		return ".png"
	case "image/gif":
		return ".gif"
	case "image/webp":
		return ".webp"
	case "image/avif":
		return ".avif"
	case "image/svg+xml", "image/svg":
		return ".svg"
	case "image/bmp":
		return ".bmp"
	case "image/tiff", "image/tif":
		return ".tif"
	case "video/mp4":
		return ".mp4"
	case "video/webm":
		return ".webm"
	case "video/quicktime":
		return ".mov"
	default:
		return ".jpg"
	}
}

// isKnownMediaMime reports whether mime has its own entry in mimeToExtension
// (rather than falling back to the default).
func isKnownMediaMime(mime string) bool {
	switch strings.ToLower(strings.TrimSpace(mime)) {
	case "image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp", "image/avif",
		"image/bmp", "image/tiff", "image/tif", "video/mp4", "video/webm", "video/quicktime":
		return true
	}
	return false
}

func isValidMediaExtension(ext string) bool {
	e := strings.ToLower(ext)
	return e == ".jpg" || e == ".jpeg" || e == ".png" || e == ".gif" || e == ".webp" ||
		e == ".avif" || e == ".svg" || e == ".bmp" || e == ".tif" || e == ".tiff" ||
		e == ".mp4" || e == ".webm" || e == ".mov" || e == ".mkv" || e == ".avi"
}

func extractImageDimensionsFromFile(filePath, ext string) (width int, height int, aspectRatio float64) {
	file, err := os.Open(filePath)
	if err == nil {
		cfg, _, err := image.DecodeConfig(file)
		file.Close()
		if err == nil && cfg.Width > 0 && cfg.Height > 0 {
			aspect := float64(cfg.Width) / float64(cfg.Height)
			return cfg.Width, cfg.Height, aspect
		}
	}

	// Fallback for WebP or SVG: read up to first 4KB header
	headerBuf := make([]byte, 4096)
	if f, err := os.Open(filePath); err == nil {
		n, _ := io.ReadFull(f, headerBuf)
		f.Close()
		headerBuf = headerBuf[:n]

		if strings.EqualFold(ext, ".webp") && len(headerBuf) >= 30 {
			w, h := parseWebPDimensions(headerBuf)
			if w > 0 && h > 0 {
				return w, h, float64(w) / float64(h)
			}
		}

		if strings.EqualFold(ext, ".svg") {
			w, h := parseSVGDimensions(string(headerBuf))
			if w > 0 && h > 0 {
				return w, h, float64(w) / float64(h)
			}
		}
	}

	return 0, 0, 1.0
}

func extractImageDimensions(data []byte, ext string) (width int, height int, aspectRatio float64) {
	// Attempt standard Go image decoder
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err == nil && cfg.Width > 0 && cfg.Height > 0 {
		aspect := float64(cfg.Width) / float64(cfg.Height)
		return cfg.Width, cfg.Height, aspect
	}

	// Fallback for WebP header parsing
	if strings.EqualFold(ext, ".webp") && len(data) >= 30 {
		w, h := parseWebPDimensions(data)
		if w > 0 && h > 0 {
			return w, h, float64(w) / float64(h)
		}
	}

	// Fallback for SVG parsing
	if strings.EqualFold(ext, ".svg") {
		w, h := parseSVGDimensions(string(data))
		if w > 0 && h > 0 {
			return w, h, float64(w) / float64(h)
		}
	}

	return 0, 0, 1.0
}

func parseWebPDimensions(data []byte) (int, int) {
	if len(data) < 30 || string(data[0:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
		return 0, 0
	}

	chunkHeader := string(data[12:16])
	switch chunkHeader {
	case "VP8 ": // Lossy VP8
		if len(data) >= 30 && data[20] == 0x9d && data[21] == 0x01 && data[22] == 0x2a {
			width := int(binary.LittleEndian.Uint16(data[26:28]) & 0x3fff)
			height := int(binary.LittleEndian.Uint16(data[28:30]) & 0x3fff)
			return width, height
		}
	case "VP8L": // Lossless VP8L
		if len(data) >= 25 && data[20] == 0x2f {
			b1 := uint32(data[21])
			b2 := uint32(data[22])
			b3 := uint32(data[23])
			b4 := uint32(data[24])
			width := int(1 + (b1 | ((b2 & 0x3f) << 8)))
			height := int(1 + ((b2 >> 6) | (b3 << 2) | ((b4 & 0x0f) << 10)))
			return width, height
		}
	case "VP8X": // Extended VP8X
		if len(data) >= 30 {
			width := int(uint32(data[24])|uint32(data[25])<<8|uint32(data[26])<<16) + 1
			height := int(uint32(data[27])|uint32(data[28])<<8|uint32(data[29])<<16) + 1
			return width, height
		}
	}
	return 0, 0
}

func parseSVGDimensions(svg string) (int, int) {
	// Check viewBox="min-x min-y width height"
	vbRe := regexp.MustCompile(`(?i)viewBox=["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)`)
	if m := vbRe.FindStringSubmatch(svg); len(m) == 3 {
		w, _ := strconv.ParseFloat(m[1], 64)
		h, _ := strconv.ParseFloat(m[2], 64)
		if w > 0 && h > 0 {
			return int(w), int(h)
		}
	}

	// Check width and height attributes
	wRe := regexp.MustCompile(`(?i)<svg[^>]*\bwidth=["']([\d.]+)(?:px)?["']`)
	hRe := regexp.MustCompile(`(?i)<svg[^>]*\bheight=["']([\d.]+)(?:px)?["']`)
	wm := wRe.FindStringSubmatch(svg)
	hm := hRe.FindStringSubmatch(svg)
	if len(wm) > 1 && len(hm) > 1 {
		w, _ := strconv.ParseFloat(wm[1], 64)
		h, _ := strconv.ParseFloat(hm[1], 64)
		if w > 0 && h > 0 {
			return int(w), int(h)
		}
	}

	return 0, 0
}
