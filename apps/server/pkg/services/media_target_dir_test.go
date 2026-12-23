package services

import (
	"path/filepath"
	"testing"
)

func TestResolveMediaTargetDir(t *testing.T) {
	mBase := filepath.Join(t.TempDir(), "refvault_media")

	ok := []struct {
		in   string
		want string
	}{
		{"", mBase},
		{"   ", mBase},
		{"/", mBase},
		{"refvault_media", mBase},
		{"refvault_media/", mBase},
		{"concept/weapons", filepath.Join(mBase, "concept", "weapons")},
		{"Concept Art", filepath.Join(mBase, "Concept Art")},
		{"refvault_media/Concept Art/batch_01", filepath.Join(mBase, "Concept Art", "batch_01")},
		{"refVault_Media/props", filepath.Join(mBase, "props")},
		{`props\batch1`, filepath.Join(mBase, "props", "batch1")},
		{"a//./b/", filepath.Join(mBase, "a", "b")},
		{"bad:name", filepath.Join(mBase, "bad_name")},
	}
	for _, c := range ok {
		got, err := ResolveMediaTargetDir(mBase, c.in)
		if err != nil {
			t.Errorf("%q: unexpected error %v", c.in, err)
			continue
		}
		if got != c.want {
			t.Errorf("%q: got %q, want %q", c.in, got, c.want)
		}
	}

	for _, in := range []string{"..", "../refvault_videos/x", "a/../../b", `a\..\..\b`} {
		if got, err := ResolveMediaTargetDir(mBase, in); err == nil {
			t.Errorf("%q: expected rejection, got %q", in, got)
		}
	}
}
