package services_test

import (
	"encoding/json"
	"regexp"
	"strings"
	"testing"

	"reference-vault/server/pkg/models"
	"reference-vault/server/pkg/services"
)

// ── PERF-07: Real Regex Benchmark ────────────────────────────────────────────

var (
	precompiledRe1 = regexp.MustCompile(`[^a-zA-Z0-9-_]`)
	precompiledRe2 = regexp.MustCompile(`-+`)
)

func precompiledSanitizeDirectoryName(title string) string {
	s := precompiledRe1.ReplaceAllString(strings.TrimSpace(strings.ToLower(title)), "-")
	return strings.Trim(precompiledRe2.ReplaceAllString(s, "-"), "-")
}

func BenchmarkReal_SanitizeDirectoryName_Current(b *testing.B) {
	input := "Neon City // Rainy Night - Concept Art (Vol 1)"
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_ = services.SanitizeDirectoryName(input)
	}
}

func BenchmarkReal_SanitizeDirectoryName_Precompiled(b *testing.B) {
	input := "Neon City // Rainy Night - Concept Art (Vol 1)"
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_ = precompiledSanitizeDirectoryName(input)
	}
}

// ── PERF-04: Real ScannedVideo JSON Marshaling Benchmark ─────────────────────

type ScannedVideoRaw struct {
	RelativePath      string           `json:"relativePath"`
	MainVideoPath     string           `json:"mainVideoPath"`
	HasMainVideo      bool             `json:"hasMainVideo"`
	MetadataPath      string           `json:"metadataPath,omitempty"`
	Metadata          json.RawMessage  `json:"metadata,omitempty"`
	ThumbnailPath     string           `json:"thumbnailPath,omitempty"`
	ClipsMetadataPath string           `json:"clipsMetadataPath,omitempty"`
	Clips             []ScannedClipRaw `json:"clips"`
}

type ScannedClipRaw struct {
	MediaPath    string          `json:"mediaPath"`
	MetadataPath string          `json:"metadataPath,omitempty"`
	Metadata     json.RawMessage `json:"metadata,omitempty"`
}

func BenchmarkReal_ScannedVideo_MapSerialization(b *testing.B) {
	metadataBytes := []byte(`{"artist":"ArtStation Pro","tags":["concept","scifi","lighting"],"rating":5,"notes":"Hero keyframe"}`)

	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		var parsedMap map[string]interface{}
		_ = json.Unmarshal(metadataBytes, &parsedMap)

		video := models.ScannedVideo{
			RelativePath:      "refvault_videos/intro_clip",
			MainVideoPath:     "refvault_videos/intro_clip/main.mp4",
			HasMainVideo:      true,
			Metadata:          parsedMap,
			ThumbnailPath:     "refvault_videos/intro_clip/thumbnail.jpg",
			ClipsMetadataPath: "refvault_videos/intro_clip/clips.json",
			Clips: []models.ScannedClip{
				{MediaPath: "refvault_videos/intro_clip/clips/scene_01.mp4", Metadata: parsedMap},
				{MediaPath: "refvault_videos/intro_clip/clips/scene_02.mp4", Metadata: parsedMap},
				{MediaPath: "refvault_videos/intro_clip/clips/scene_03.mp4", Metadata: parsedMap},
			},
		}
		_, _ = json.Marshal(video)
	}
}

func BenchmarkReal_ScannedVideo_RawMessageSerialization(b *testing.B) {
	metadataBytes := []byte(`{"artist":"ArtStation Pro","tags":["concept","scifi","lighting"],"rating":5,"notes":"Hero keyframe"}`)

	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		var rawMeta json.RawMessage
		if json.Valid(metadataBytes) {
			rawMeta = json.RawMessage(metadataBytes)
		} else {
			rawMeta = json.RawMessage("{}")
		}

		video := ScannedVideoRaw{
			RelativePath:      "refvault_videos/intro_clip",
			MainVideoPath:     "refvault_videos/intro_clip/main.mp4",
			HasMainVideo:      true,
			Metadata:          rawMeta,
			ThumbnailPath:     "refvault_videos/intro_clip/thumbnail.jpg",
			ClipsMetadataPath: "refvault_videos/intro_clip/clips.json",
			Clips: []ScannedClipRaw{
				{MediaPath: "refvault_videos/intro_clip/clips/scene_01.mp4", Metadata: rawMeta},
				{MediaPath: "refvault_videos/intro_clip/clips/scene_02.mp4", Metadata: rawMeta},
				{MediaPath: "refvault_videos/intro_clip/clips/scene_03.mp4", Metadata: rawMeta},
			},
		}
		_, _ = json.Marshal(video)
	}
}
