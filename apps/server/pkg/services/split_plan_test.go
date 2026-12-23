package services

import "testing"

// Deleting a clip from a second cutting batch must remove the segment that
// produced it (matched by "clip"), not segments[deletedIndex-1], and later
// segments must follow the resequenced file names.
func TestRemoveSplitPlanSegmentForClip(t *testing.T) {
	segs := []interface{}{
		map[string]interface{}{"start": 0.0, "end": 1.0, "clip": "scene_01"},
		map[string]interface{}{"start": 5.0, "end": 6.0, "clip": "scene_02"},
		map[string]interface{}{"start": 9.0, "end": 10.0, "clip": "scene_03"},
	}
	out, ok := removeSplitPlanSegmentForClip(segs, 2)
	if !ok {
		t.Fatal("expected clip-tagged plan to be handled")
	}
	if len(out) != 2 {
		t.Fatalf("expected 2 segments, got %d", len(out))
	}
	first := out[0].(map[string]interface{})
	second := out[1].(map[string]interface{})
	if first["clip"] != "scene_01" || first["start"] != 0.0 {
		t.Errorf("first segment changed: %v", first)
	}
	if second["clip"] != "scene_02" || second["start"] != 9.0 {
		t.Errorf("later segment not renumbered: %v", second)
	}

	legacy := []interface{}{map[string]interface{}{"start": 0.0, "end": 1.0}}
	if _, ok := removeSplitPlanSegmentForClip(legacy, 1); ok {
		t.Error("legacy plan without clip fields must fall back to index removal")
	}
}
