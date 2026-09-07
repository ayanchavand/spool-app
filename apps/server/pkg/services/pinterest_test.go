package services

import (
	"os"
	"testing"

	"reference-vault/server/pkg/models"
)

func TestResolvePinterestURL(t *testing.T) {
	tests := []struct {
		name        string
		input       string
		wantType    string
		wantUser    string
		wantBoard   string
		wantSection string
		wantPinID   string
		wantErr     bool
	}{
		{
			name:      "Standard board URL with trailing slash",
			input:     "https://www.pinterest.com/artstation/concept-art/",
			wantType:  "board",
			wantUser:  "artstation",
			wantBoard: "concept-art",
			wantErr:   false,
		},
		{
			name:      "Standard board URL without trailing slash",
			input:     "https://pinterest.com/artstation/concept-art",
			wantType:  "board",
			wantUser:  "artstation",
			wantBoard: "concept-art",
			wantErr:   false,
		},
		{
			name:        "Board section URL",
			input:       "https://www.pinterest.com/artstation/concept-art/vehicles/",
			wantType:    "section",
			wantUser:    "artstation",
			wantBoard:   "concept-art",
			wantSection: "vehicles",
			wantErr:     false,
		},
		{
			name:      "Single Pin URL",
			input:     "https://www.pinterest.com/pin/123456789012345678/",
			wantType:  "pin",
			wantPinID: "123456789012345678",
			wantErr:   false,
		},
		{
			name:      "Regional in.pinterest.com URL",
			input:     "https://in.pinterest.com/justanotherguyigsrsly/boobas/",
			wantType:  "board",
			wantUser:  "justanotherguyigsrsly",
			wantBoard: "boobas",
			wantErr:   false,
		},
		{
			name:     "User Profile URL",
			input:    "https://www.pinterest.com/artstation/",
			wantType: "user",
			wantUser: "artstation",
			wantErr:  false,
		},
		{
			name:    "Invalid empty URL",
			input:   "",
			wantErr: true,
		},
		{
			name:    "Non-pinterest URL",
			input:   "https://google.com/search?q=reference",
			wantErr: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := ResolvePinterestURL(tt.input)
			if (err != nil) != tt.wantErr {
				t.Fatalf("ResolvePinterestURL(%q) error = %v, wantErr %v", tt.input, err, tt.wantErr)
			}
			if tt.wantErr {
				return
			}
			if got.Type != tt.wantType {
				t.Errorf("got.Type = %v, want %v", got.Type, tt.wantType)
			}
			if tt.wantUser != "" && got.Username != tt.wantUser {
				t.Errorf("got.Username = %v, want %v", got.Username, tt.wantUser)
			}
			if tt.wantBoard != "" && got.BoardSlug != tt.wantBoard {
				t.Errorf("got.BoardSlug = %v, want %v", got.BoardSlug, tt.wantBoard)
			}
			if tt.wantSection != "" && got.SectionSlug != tt.wantSection {
				t.Errorf("got.SectionSlug = %v, want %v", got.SectionSlug, tt.wantSection)
			}
			if tt.wantPinID != "" && got.PinID != tt.wantPinID {
				t.Errorf("got.PinID = %v, want %v", got.PinID, tt.wantPinID)
			}
		})
	}
}

func TestGetOriginalImageURL(t *testing.T) {
	tests := []struct {
		input string
		want  string
	}{
		{
			input: "https://i.pinimg.com/236x/ab/cd/ef/abcdef0123456789.jpg",
			want:  "https://i.pinimg.com/originals/ab/cd/ef/abcdef0123456789.jpg",
		},
		{
			input: "https://i.pinimg.com/564x/11/22/33/1122334455667788.png",
			want:  "https://i.pinimg.com/originals/11/22/33/1122334455667788.png",
		},
		{
			input: "https://i.pinimg.com/736x/99/88/77/9988776655443322.webp",
			want:  "https://i.pinimg.com/originals/99/88/77/9988776655443322.webp",
		},
	}

	for _, tt := range tests {
		got := GetOriginalImageURL(tt.input)
		if got != tt.want {
			t.Errorf("GetOriginalImageURL(%q) = %q, want %q", tt.input, got, tt.want)
		}
	}
}

func TestGenerateMasonryCanvasBoard(t *testing.T) {
	items := []models.PinterestDownloadedItem{
		{RelativePath: "refvault_media/images/board/item1.jpg", Title: "Item 1"},
		{RelativePath: "refvault_media/images/board/item2.jpg", Title: "Item 2"},
		{RelativePath: "refvault_media/images/board/item3.jpg", Title: "Item 3"},
		{RelativePath: "refvault_media/images/board/item4.jpg", Title: "Item 4"},
		{RelativePath: "refvault_media/images/board/item5.jpg", Title: "Item 5"},
	}

	board := GenerateMasonryCanvasBoard("test_board_123", "Test Board", items)

	if board.ID != "test_board_123" {
		t.Errorf("board.ID = %v, want test_board_123", board.ID)
	}
	if board.Name != "Test Board" {
		t.Errorf("board.Name = %v, want Test Board", board.Name)
	}
	if len(board.Nodes) != 5 {
		t.Fatalf("len(board.Nodes) = %d, want 5", len(board.Nodes))
	}

	// Verify node 0 is in column 0 (X = 0) and node 4 is in column 0 (X = 0) below node 0
	if board.Nodes[0].X != 0 {
		t.Errorf("node 0 X = %f, want 0", board.Nodes[0].X)
	}
	if board.Nodes[4].X != 0 {
		t.Errorf("node 4 X = %f, want 0", board.Nodes[4].X)
	}
	if board.Nodes[4].Y <= board.Nodes[0].Y {
		t.Errorf("node 4 Y (%f) should be greater than node 0 Y (%f)", board.Nodes[4].Y, board.Nodes[0].Y)
	}
}

func TestFullImportPipelineLive(t *testing.T) {
	if testing.Short() || os.Getenv("PINTEREST_LIVE_TEST") == "" {
		t.Skip("skipping live network test in offline/default mode (set PINTEREST_LIVE_TEST=1 to run)")
	}
	tmpDir := t.TempDir()

	testURL := "https://in.pinterest.com/justanotherguyigsrsly/boobas/"
	req := models.PinterestImportRequest{
		RootPath: tmpDir,
		URL:      testURL,
		MaxPins:  func(i int) *int { return &i }(3), // download first 3 pins for fast test
	}

	mgr := GetImportManager()
	jobID, err := mgr.StartPinterestImport(tmpDir, req)
	if err != nil {
		t.Fatalf("StartPinterestImport failed: %v", err)
	}

	job, exists := mgr.GetJob(jobID)
	if !exists {
		t.Fatalf("job %s not found", jobID)
	}

	ch := job.Subscribe()
	defer job.Unsubscribe(ch)

	for p := range ch {
		t.Logf("Import progress: status=%s, downloaded=%d/%d, err=%v",
			p.Status, p.DownloadedCount, p.TotalPins, p.Error)
		if p.Status == "completed" {
			if p.DownloadedCount == 0 {
				t.Fatalf("expected downloaded pins > 0")
			}
			t.Logf("Import completed successfully! Downloaded %d pins.", p.DownloadedCount)
			break
		}
		if p.Status == "failed" {
			errMsg := "unknown error"
			if p.Error != nil {
				errMsg = *p.Error
			}
			t.Fatalf("import failed: %s", errMsg)
		}
	}
}


