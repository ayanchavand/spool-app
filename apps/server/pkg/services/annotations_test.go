package services

import (
	"os"
	"path/filepath"
	"testing"

	"reference-vault/server/pkg/models"
)

func TestVideoAnnotationsPersistence(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "rv_annotations_test_*")
	if err != nil {
		t.Fatalf("Failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	mediaRelPath := "refvault_media/animation_study.mp4"

	// 1. Initial get should return empty initialized data with no errors
	initial, err := GetVideoAnnotations(tempDir, mediaRelPath)
	if err != nil {
		t.Fatalf("Expected nil error for non-existent annotations, got: %v", err)
	}
	if initial == nil || len(initial.Frames) != 0 {
		t.Fatalf("Expected empty frames map, got %v", initial)
	}

	// 2. Save frame annotations
	fps := 24.0
	dur := 10.5
	dataToSave := &models.VideoAnnotationsData{
		MediaPath: mediaRelPath,
		Framerate: &fps,
		Duration:  &dur,
		Frames: map[string]models.VideoFrameAnnotation{
			"12": {
				FrameIndex: 12,
				Time:       0.5,
				Note:       "Anticipation pose, squash",
				Strokes: []models.VideoDrawingStroke{
					{
						ID:    "stroke-1",
						Tool:  "pen",
						Color: "#ef4444",
						Size:  4.0,
						Points: []models.VideoDrawingPoint{
							{NX: 0.2, NY: 0.3, Pressure: 0.8},
							{NX: 0.25, NY: 0.35, Pressure: 0.9},
						},
					},
				},
			},
		},
	}

	if err := SaveVideoAnnotations(tempDir, mediaRelPath, dataToSave); err != nil {
		t.Fatalf("SaveVideoAnnotations failed: %v", err)
	}

	// 3. Verify file was created on disk in .vault/annotations/
	annotationsDir := filepath.Join(tempDir, ".vault", "annotations")
	entries, err := os.ReadDir(annotationsDir)
	if err != nil || len(entries) == 0 {
		t.Fatalf("Expected annotation file in %s, got err: %v, count: %d", annotationsDir, err, len(entries))
	}

	// 4. Retrieve saved annotations and assert data integrity
	loaded, err := GetVideoAnnotations(tempDir, mediaRelPath)
	if err != nil {
		t.Fatalf("GetVideoAnnotations failed: %v", err)
	}
	if loaded == nil {
		t.Fatalf("Expected loaded annotations, got nil")
	}
	if len(loaded.Frames) != 1 {
		t.Fatalf("Expected 1 frame annotation, got %d", len(loaded.Frames))
	}
	frame12, exists := loaded.Frames["12"]
	if !exists {
		t.Fatalf("Expected frame 12 annotation, but not found")
	}
	if frame12.Note != "Anticipation pose, squash" {
		t.Errorf("Expected note 'Anticipation pose, squash', got '%s'", frame12.Note)
	}
	if len(frame12.Strokes) != 1 || frame12.Strokes[0].Color != "#ef4444" {
		t.Errorf("Strokes mismatch: %+v", frame12.Strokes)
	}

	// 5. Test path normalization (Windows backslash vs Unix slash)
	loadedWithBackslash, err := GetVideoAnnotations(tempDir, "refvault_media\\animation_study.mp4")
	if err != nil {
		t.Fatalf("GetVideoAnnotations with backslash failed: %v", err)
	}
	if len(loadedWithBackslash.Frames) != 1 {
		t.Fatalf("Expected normalized path to match existing annotation file")
	}
}
