package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

// TestStatusFileCreatesItsFolder runs the launcher as a user does: a fresh
// profile and a status path under a folder that does not exist yet.
func TestStatusFileCreatesItsFolder(t *testing.T) {
	if os.Getenv("CW_LAUNCHER_HELPER") == "1" {
		os.Args = []string{"launcher", "--no-open", "--status-file",
			os.Getenv("CW_STATUS_FILE")}
		main()
		return
	}
	local := t.TempDir()
	status := filepath.Join(local, "logs", "status.json")
	cmd := exec.Command(os.Args[0], "-test.run=^TestStatusFileCreatesItsFolder$")
	cmd.Env = append(os.Environ(),
		"CW_LAUNCHER_HELPER=1",
		"CW_STATUS_FILE="+status,
		"LOCALAPPDATA="+local,
	)
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("launcher failed with a new status folder: %v\n%s", err, output)
	}
	if _, err := os.Stat(status); err != nil {
		t.Fatalf("launcher did not write the status file: %v", err)
	}
}
