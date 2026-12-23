package services

import (
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func TestGetProjectFavorites_Empty(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "rv_fav_test_*")
	if err != nil {
		t.Fatalf("Failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	favs, _, err := GetProjectFavorites(tempDir)
	if err != nil {
		t.Fatalf("Unexpected error getting favorites from empty dir: %v", err)
	}
	if len(favs) != 0 {
		t.Fatalf("Expected 0 favorites, got %d", len(favs))
	}
}

func TestSaveAndGetProjectFavorites(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "rv_fav_test_*")
	if err != nil {
		t.Fatalf("Failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	input := []string{
		"refvault_media/images/portrait.jpg",
		"refvault_media\\images\\landscape.png", // Windows path
		"/refvault_media/videos/clip1.mp4",      // Leading slash
		"refvault_media/images/portrait.jpg",    // Duplicate
		"",                                      // Empty
	}

	if err := SaveProjectFavorites(tempDir, input); err != nil {
		t.Fatalf("Failed to save favorites: %v", err)
	}

	favs, updatedAt, err := GetProjectFavorites(tempDir)
	if err != nil {
		t.Fatalf("Failed to get favorites: %v", err)
	}

	if len(favs) != 3 {
		t.Fatalf("Expected 3 deduplicated favorites, got %d: %v", len(favs), favs)
	}

	expected := []string{
		"refvault_media/images/portrait.jpg",
		"refvault_media/images/landscape.png",
		"refvault_media/videos/clip1.mp4",
	}

	for i, exp := range expected {
		if favs[i] != exp {
			t.Errorf("Index %d: expected %q, got %q", i, exp, favs[i])
		}
	}

	if updatedAt == "" {
		t.Error("Expected non-empty updatedAt timestamp")
	}
}

func TestToggleProjectFavorite(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "rv_fav_test_*")
	if err != nil {
		t.Fatalf("Failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	// 1. Toggle ON
	favs, isFav, err := ToggleProjectFavorite(tempDir, "refvault_media/art.jpg", nil)
	if err != nil {
		t.Fatalf("Toggle ON failed: %v", err)
	}
	if !isFav {
		t.Fatalf("Expected isFavorite to be true")
	}
	if len(favs) != 1 || favs[0] != "refvault_media/art.jpg" {
		t.Fatalf("Unexpected favorites after toggle ON: %v", favs)
	}

	// 2. Toggle OFF
	favs, isFav, err = ToggleProjectFavorite(tempDir, "refvault_media/art.jpg", nil)
	if err != nil {
		t.Fatalf("Toggle OFF failed: %v", err)
	}
	if isFav {
		t.Fatalf("Expected isFavorite to be false")
	}
	if len(favs) != 0 {
		t.Fatalf("Unexpected favorites after toggle OFF: %v", favs)
	}

	// 3. Explicit set true
	explicitTrue := true
	favs, isFav, err = ToggleProjectFavorite(tempDir, "refvault_media/nature.png", &explicitTrue)
	if err != nil || !isFav || len(favs) != 1 {
		t.Fatalf("Explicit true failed: favs=%v, isFav=%v, err=%v", favs, isFav, err)
	}

	// 4. Explicit set true again (idempotent)
	favs, isFav, err = ToggleProjectFavorite(tempDir, "refvault_media/nature.png", &explicitTrue)
	if err != nil || !isFav || len(favs) != 1 {
		t.Fatalf("Idempotent explicit true failed: favs=%v, isFav=%v, err=%v", favs, isFav, err)
	}

	// 5. Explicit set false
	explicitFalse := false
	favs, isFav, err = ToggleProjectFavorite(tempDir, "refvault_media/nature.png", &explicitFalse)
	if err != nil || isFav || len(favs) != 0 {
		t.Fatalf("Explicit false failed: favs=%v, isFav=%v, err=%v", favs, isFav, err)
	}
}

func TestSetProjectFavorites(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "rv_fav_test_*")
	if err != nil {
		t.Fatalf("Failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	list := []string{"item1.jpg", "item2.png", "item3.mp4"}
	saved, err := SetProjectFavorites(tempDir, list)
	if err != nil {
		t.Fatalf("SetProjectFavorites failed: %v", err)
	}
	if len(saved) != 3 {
		t.Fatalf("Expected 3 items, got %d", len(saved))
	}
}

func TestFavorites_Concurrency(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "rv_fav_test_*")
	if err != nil {
		t.Fatalf("Failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			path := filepath.Join("item", string(rune('a'+idx))+".jpg")
			_, _, _ = ToggleProjectFavorite(tempDir, path, nil)
			_, _, _ = GetProjectFavorites(tempDir)
		}(i)
	}
	wg.Wait()

	favs, _, err := GetProjectFavorites(tempDir)
	if err != nil {
		t.Fatalf("Failed to get favorites after concurrent operations: %v", err)
	}
	if len(favs) == 0 {
		t.Errorf("Expected some favorites to be saved, got 0")
	}
}

// Favorites must follow files and folders when they move, and disappear when
// they are deleted.
func TestFavoritesFollowMovesAndDeletes(t *testing.T) {
	root := t.TempDir()
	if err := SaveProjectFavorites(root, []string{
		"refvault_media/a.jpg",
		"refvault_media/poses/b.jpg",
		"refvault_media/poses/deep/c.jpg",
		"refvault_media/keep.jpg",
	}); err != nil {
		t.Fatal(err)
	}

	if err := RewriteFavoritePaths(root,
		map[string]string{"refvault_media/a.jpg": "refvault_media/moved/a_1.jpg"},
		map[string]string{"poses": "figures/poses"},
	); err != nil {
		t.Fatal(err)
	}
	if err := RemoveFavoritePaths(root, []string{"keep.jpg"}, []string{"figures/poses/deep"}); err != nil {
		t.Fatal(err)
	}

	got, _, err := GetProjectFavorites(root)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"refvault_media/moved/a_1.jpg", "refvault_media/figures/poses/b.jpg"}
	if len(got) != len(want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("got %v, want %v", got, want)
		}
	}
}
