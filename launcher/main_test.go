package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
)

// TestStatusFileCreatesItsFolder runs the launcher as a user does: a fresh
// profile and a status path under a folder that does not exist yet.
// TestOpenURLReportsAFailedHandler proves the status report cannot claim the
// browser opened when the handler exits with an error.
func TestOpenURLReportsAFailedHandler(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the Windows launcher uses rundll32")
	}
	folder := t.TempDir()
	handler := filepath.Join(folder, "xdg-open")
	if err := os.WriteFile(handler, []byte("#!/bin/sh\nexit 7\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", folder+string(os.PathListSeparator)+os.Getenv("PATH"))
	if err := openURL("https://example.com"); err == nil {
		t.Fatal("openURL reported success for a handler that exited 7")
	}
}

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
