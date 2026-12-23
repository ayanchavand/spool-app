//go:build !windows

package services

import (
	"bufio"
	"reflect"
	"strings"
	"testing"
)

func TestParseExternalMounts(t *testing.T) {
	mountinfo := strings.Join([]string{
		`26 1 259:2 / / rw,relatime shared:1 - ext4 /dev/nvme0n1p2 rw`,
		`30 26 259:1 / /boot rw,relatime shared:5 - vfat /dev/nvme0n1p1 rw`,
		`90 26 8:1 / /run/media/alice/Backup\040Disk\0402 rw,nosuid,nodev shared:50 - ntfs3 /dev/sda1 rw`,
		`91 26 253:0 / /run/media/alice/Projects rw,nosuid,nodev shared:51 - ntfs3 /dev/mapper/bitlk-test rw`,
		`92 26 8:17 / /media/bob/USB rw shared:52 - exfat /dev/sdb1 rw`,
		`93 26 0:50 / /mnt/nas rw - nfs4 nas:/share rw`,
		`94 26 0:51 / /mnt/tmp rw - tmpfs tmpfs rw`,
		`95 26 0:52 / /run/user/1000 rw - tmpfs tmpfs rw`,
		`96 26 8:1 / /run/media/alice/Projects rw - ntfs3 /dev/mapper/bitlk-test rw`,
	}, "\n")

	got := parseExternalMounts(bufio.NewScanner(strings.NewReader(mountinfo)))
	want := []string{
		"/run/media/alice/Backup Disk 2",
		"/run/media/alice/Projects",
		"/media/bob/USB",
		"/mnt/nas",
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("parseExternalMounts() = %q; want %q", got, want)
	}
}

func TestUnescapeMountField(t *testing.T) {
	tests := map[string]string{
		`/run/media/u/My\040Drive`: "/run/media/u/My Drive",
		`/mnt/a\134b`:              `/mnt/a\b`,
		`/mnt/plain`:               "/mnt/plain",
		`/mnt/trail\04`:            `/mnt/trail\04`,
	}
	for in, want := range tests {
		if got := unescapeMountField(in); got != want {
			t.Errorf("unescapeMountField(%q) = %q; want %q", in, got, want)
		}
	}
}

func TestMountRootForUnmountedPath(t *testing.T) {
	user := currentUsername()
	tests := []struct {
		input    string
		expected string
	}{
		{"/run/media/someone/NotMountedXYZ/Vault/Sub", "/run/media/someone/NotMountedXYZ"},
		{"/media/" + user + "/NotMountedXYZ/Vault", "/media/" + user + "/NotMountedXYZ"},
		{"/media/NotMountedXYZ/Vault", "/media/NotMountedXYZ"},
		{"/mnt/NotMountedXYZ/Vault", "/mnt/NotMountedXYZ"},
		{"/Volumes/NotMountedXYZ/Vault", "/Volumes/NotMountedXYZ"},
		{"/home/someone/Vault", "/"},
	}
	for _, tt := range tests {
		if got := ExtractDriveRoot(tt.input); got != tt.expected {
			t.Errorf("ExtractDriveRoot(%q) = %q; want %q", tt.input, got, tt.expected)
		}
		rel := ComputeRelativeVaultPath(ExtractDriveRoot(tt.input), tt.input)
		if strings.HasPrefix(rel, "/") && tt.expected != "/" {
			t.Errorf("relative path for %q should not be absolute, got %q", tt.input, rel)
		}
	}
}

func TestIsDriveRemovableOrExternalUnix(t *testing.T) {
	for root, want := range map[string]bool{
		"/run/media/u/Drive": true,
		"/media/u/Drive":     true,
		"/mnt/nas":           true,
		"/Volumes/Drive":     true,
		"/":                  false,
		"/home/u":            false,
	} {
		if got := isDriveRemovableOrExternal(root); got != want {
			t.Errorf("isDriveRemovableOrExternal(%q) = %v; want %v", root, got, want)
		}
	}
}
