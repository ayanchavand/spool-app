package services

import (
	"testing"

	"reference-vault/server/pkg/models"
)

// Arrows (edges) and checklist items must survive a save/load round trip, including the optional fields.
func TestSaveCanvasBoardKeepsEdges(t *testing.T) {
	root := t.TempDir()
	style := "straight"
	label := "lighting ref"
	board := models.CanvasBoard{
		ID:   "edges_board",
		Name: "Edges",
		Nodes: []models.CanvasNode{
			{ID: "a", Type: "text", Width: 100, Height: 50},
			{ID: "b", Type: "checklist", X: 300, Width: 100, Height: 50, Items: []models.CanvasChecklistItem{
				{ID: "i1", Text: "gesture warmup", Done: true},
				{ID: "i2", Text: "", Done: false},
			}},
		},
		Edges: []models.CanvasEdge{{ID: "e1", From: "a", To: "b", Style: &style, Label: &label}},
	}

	if _, err := SaveCanvasBoard(root, board); err != nil {
		t.Fatalf("save: %v", err)
	}
	loaded, err := LoadCanvasBoard(root, "edges_board")
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	if len(loaded.Edges) != 1 {
		t.Fatalf("expected 1 edge, got %d", len(loaded.Edges))
	}
	e := loaded.Edges[0]
	if e.ID != "e1" || e.From != "a" || e.To != "b" {
		t.Fatalf("edge endpoints not preserved: %+v", e)
	}
	if e.Style == nil || *e.Style != "straight" || e.Label == nil || *e.Label != "lighting ref" {
		t.Fatalf("edge options not preserved: %+v", e)
	}
	items := loaded.Nodes[1].Items
	if len(items) != 2 || items[0].Text != "gesture warmup" || !items[0].Done || items[1].ID != "i2" || items[1].Done {
		t.Fatalf("checklist items not preserved: %+v", items)
	}
	if e.Heads != nil || e.Color != nil {
		t.Fatalf("unset options should stay unset: %+v", e)
	}
}
