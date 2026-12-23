package services

import (
	"os/exec"
	"strings"
)

// runFFprobeCountFrames returns the decoded frame count of the first video stream.
func runFFprobeCountFrames(path string) (string, error) {
	out, err := exec.Command(GetFFprobePath(), "-v", "error", "-select_streams", "v:0",
		"-count_frames", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", path).Output()
	return strings.TrimSpace(string(out)), err
}
