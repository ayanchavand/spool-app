package services

import (
	"os"
	"testing"
)

// TestMain points the app config at a throwaway directory so tests never write
// into the developer's real config.json (recent libraries, last library root).
func TestMain(m *testing.M) {
	dir, err := os.MkdirTemp("", "rv_test_config_*")
	if err != nil {
		panic(err)
	}
	os.Setenv("REFVAULT_CONFIG_DIR", dir)
	code := m.Run()
	_ = os.RemoveAll(dir)
	os.Exit(code)
}
