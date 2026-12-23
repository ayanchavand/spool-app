package services

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"reference-vault/server/pkg/models"
)

func TestExtractDriveRoot(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("Windows drive-letter paths")
	}
	tests := []struct {
		input    string
		expected string
	}{
		{"C:/Users/RefVault", "C:/"},
		{"D:\\Media\\Vault", "D:/"},
		{"E:/", "E:/"},
	}

	for _, tt := range tests {
		got := ExtractDriveRoot(tt.input)
		if got != tt.expected {
			t.Errorf("ExtractDriveRoot(%q) = %q; want %q", tt.input, got, tt.expected)
		}
	}
}

func TestComputeRelativeVaultPath(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("Windows drive-letter paths")
	}
	tests := []struct {
		driveRoot string
		vaultPath string
		expected  string
	}{
		{"E:/", "E:/Reference Library", "Reference Library"},
		{"E:\\", "E:\\MyVault\\SubFolder", "MyVault/SubFolder"},
		{"D:/", "D:/Vault", "Vault"},
	}

	for _, tt := range tests {
		got := ComputeRelativeVaultPath(tt.driveRoot, tt.vaultPath)
		if got != tt.expected {
			t.Errorf("ComputeRelativeVaultPath(%q, %q) = %q; want %q", tt.driveRoot, tt.vaultPath, got, tt.expected)
		}
	}
}

func TestMarkerWriteAndRead(t *testing.T) {
	tempDir := t.TempDir()
	vaultDir := filepath.Join(tempDir, "TestVaultFolder")
	if err := os.MkdirAll(vaultDir, 0755); err != nil {
		t.Fatalf("failed to create vault dir: %v", err)
	}

	svc := GetDriveService()

	// Write marker manually into tempDir acting as drive root
	markerPath := filepath.Join(tempDir, MarkerFileName)
	content := "# Reference Vault Marker\nversion=1\nvault_path=TestVaultFolder\n"
	if err := os.WriteFile(markerPath, []byte(content), 0644); err != nil {
		t.Fatalf("failed to write marker: %v", err)
	}

	// Read marker back (using ReadMarkerEx with false blacklist for TempDir)
	detected, err := svc.ReadMarkerEx(tempDir, false)
	if err != nil {
		t.Fatalf("ReadMarker failed: %v", err)
	}

	if detected.RelativePath != "TestVaultFolder" {
		t.Errorf("expected relative path 'TestVaultFolder', got %q", detected.RelativePath)
	}

	expectedVaultPath := filepath.ToSlash(filepath.Clean(vaultDir))
	if detected.VaultPath != expectedVaultPath {
		t.Errorf("expected vault path %q, got %q", expectedVaultPath, detected.VaultPath)
	}
}

func TestMarkerFallbackFormat(t *testing.T) {
	tempDir := t.TempDir()
	vaultDir := filepath.Join(tempDir, "SimpleVault")
	if err := os.MkdirAll(vaultDir, 0755); err != nil {
		t.Fatalf("failed to create vault dir: %v", err)
	}

	svc := GetDriveService()

	// Fallback file name: refvault.txt (no dot), simple one-line path
	markerPath := filepath.Join(tempDir, FallbackMarker)
	content := "SimpleVault\n"
	if err := os.WriteFile(markerPath, []byte(content), 0644); err != nil {
		t.Fatalf("failed to write fallback marker: %v", err)
	}

	detected, err := svc.ReadMarkerEx(tempDir, false)
	if err != nil {
		t.Fatalf("ReadMarker failed for fallback: %v", err)
	}

	if detected.RelativePath != "SimpleVault" {
		t.Errorf("expected relative path 'SimpleVault', got %q", detected.RelativePath)
	}
}

func TestDriveEventPubSub(t *testing.T) {
	svc := GetDriveService()

	ch, unsubscribe := svc.SubscribeDriveEvents()
	defer unsubscribe()

	testEvent := models.DriveEvent{
		Type:  "drive_connected",
		Drive: "X:/",
	}

	go func() {
		time.Sleep(10 * time.Millisecond)
		svc.BroadcastDriveEvent(testEvent)
	}()

	select {
	case received := <-ch:
		if received.Type != testEvent.Type || received.Drive != testEvent.Drive {
			t.Errorf("unexpected event received: %+v", received)
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatal("timed out waiting for drive event broadcast")
	}
}

func TestBlacklistedCDrive(t *testing.T) {
	cRoots := []string{
		"C:",
		"C:/",
		"C:\\",
		"c:/",
		"c:\\",
		"C:/Users",
		"C:\\Users\\Ayan\\Desktop",
	}

	for _, root := range cRoots {
		if !IsBlacklistedDrive(root) {
			t.Errorf("expected IsBlacklistedDrive(%q) to be true", root)
		}
	}

	nonCRoots := []string{
		"D:/",
		"E:/",
		"F:\\",
		"Z:/Vault",
	}

	for _, root := range nonCRoots {
		if IsBlacklistedDrive(root) {
			t.Errorf("expected IsBlacklistedDrive(%q) to be false", root)
		}
	}

	svc := GetDriveService()

	// Ensure WriteMarker fails immediately on C:
	_, err := svc.WriteMarker("C:/Reference Library")
	if err == nil {
		t.Error("expected WriteMarker on C: to fail, but it succeeded")
	}

	// Ensure ReadMarker fails immediately on C:
	_, err = svc.ReadMarker("C:/")
	if err == nil {
		t.Error("expected ReadMarker on C: to fail, but it succeeded")
	}
}

func TestMarkerDoubleTxtExtension(t *testing.T) {
	tempDir := t.TempDir()
	vaultDir := filepath.Join(tempDir, "NSFW")
	if err := os.MkdirAll(vaultDir, 0755); err != nil {
		t.Fatalf("failed to create vault dir: %v", err)
	}

	svc := GetDriveService()

	// Double extension created by Windows Notepad: .refvault.txt.txt
	markerPath := filepath.Join(tempDir, ".refvault.txt.txt")
	content := "# Reference Vault Marker\nversion=1\nvault_path=NSFW\n"
	if err := os.WriteFile(markerPath, []byte(content), 0644); err != nil {
		t.Fatalf("failed to write double extension marker: %v", err)
	}

	detected, err := svc.ReadMarkerEx(tempDir, false)
	if err != nil {
		t.Fatalf("ReadMarkerEx failed for double extension: %v", err)
	}

	if detected.RelativePath != "NSFW" {
		t.Errorf("expected relative path 'NSFW', got %q", detected.RelativePath)
	}
}

func TestFindVaultsOnDriveExFolderScanning(t *testing.T) {
	tempDir := t.TempDir()
	svc := GetDriveService()

	// 1. Initially empty drive
	vault, projects := svc.FindVaultsOnDriveEx(tempDir, false)
	if vault != nil || len(projects) != 0 {
		t.Errorf("expected no vaults on empty dir, got vault=%+v projects=%+v", vault, projects)
	}

	// 2. Add two subfolders with refvault_videos
	proj1 := filepath.Join(tempDir, "CharacterAnimation")
	proj2 := filepath.Join(tempDir, "EnvironmentRef")
	_ = os.MkdirAll(filepath.Join(proj1, "refvault_videos"), 0755)
	_ = os.MkdirAll(filepath.Join(proj2, "refvault_media"), 0755)

	vault, projects = svc.FindVaultsOnDriveEx(tempDir, false)
	if vault == nil {
		t.Fatal("expected detected vault from subfolders, got nil")
	}
	if len(projects) != 2 {
		t.Fatalf("expected 2 detected projects, got %d", len(projects))
	}

	// Verify project names
	hasProj1 := false
	hasProj2 := false
	for _, p := range projects {
		if p.Name == "CharacterAnimation" {
			hasProj1 = true
		}
		if p.Name == "EnvironmentRef" {
			hasProj2 = true
		}
	}
	if !hasProj1 || !hasProj2 {
		t.Errorf("expected CharacterAnimation and EnvironmentRef in projects, got %+v", projects)
	}
}
