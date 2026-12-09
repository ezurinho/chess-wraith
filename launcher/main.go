// Command launcher writes the packaged userscript to a stable per-user folder
// and opens it in the default browser next to the game. It is a launcher, not
// a wrapper: the userscript bytes travel inside the executable, the file is
// updated on every run, and the browser's Tampermonkey prompt is what installs
// or updates it.
package main

import (
	_ "embed"
	"encoding/json"
	"flag"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	product    = "Chess Wraith"
	scriptName = "chess-wraith.user.js"
	targetURL  = "https://www.chess.com/play/computer"
	mode       = "browser"
)

// buildVersion is replaced by the release build with -X main.buildVersion=.
var buildVersion = "dev"

//go:embed assets/userscript.js
var payload []byte

type status struct {
	Product   string `json:"product"`
	Version   string `json:"version"`
	Script    string `json:"script"`
	Target    string `json:"target"`
	Changed   bool   `json:"changed"`
	Clipboard bool   `json:"clipboard"`
	Opened    bool   `json:"opened"`
	Error     string `json:"error,omitempty"`
}

func main() {
	noOpen := flag.Bool("no-open", false, "write the userscript but do not show a dialog or open a browser")
	statusFile := flag.String("status-file", "", "write a JSON status report to this path")
	flag.Parse()

	report := status{
		Product: product,
		Version: buildVersion,
		Script:  scriptName,
		Target:  targetURL,
	}
	path, changed, err := install()
	if err != nil {
		report.Error = err.Error()
		finish(report, *statusFile)
		return
	}
	report.Changed = changed
	report.Script = path

	if mode == "discord" && !*noOpen {
		report.Clipboard = copyText(string(payload)) == nil
	}
	if !*noOpen {
		message(product, instructions(path))
		if confirm(product, "Open the install page now?\n\nCancel keeps the script installed and opens nothing.") {
			if mode == "discord" {
				report.Opened = openURL("discord://") == nil
			} else {
				report.Opened = openURL(fileURL(path)) == nil
				time.Sleep(1500 * time.Millisecond)
				if openURL(targetURL) == nil {
					report.Opened = true
				}
			}
		}
	}
	finish(report, *statusFile)
}

func install() (string, bool, error) {
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		var err error
		base, err = os.UserConfigDir()
		if err != nil {
			return "", false, fmt.Errorf("no per-user data folder: %w", err)
		}
	}
	dir := filepath.Join(base, product)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", false, err
	}
	path := filepath.Join(dir, scriptName)
	changed, err := writeIfChanged(path, payload)
	return path, changed, err
}

func writeIfChanged(path string, data []byte) (bool, error) {
	old, err := os.ReadFile(path)
	if err == nil && string(old) == string(data) {
		return false, nil
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return false, err
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		return false, err
	}
	return true, nil
}

func instructions(path string) string {
	if mode == "discord" {
		return fmt.Sprintf("%s launcher\n\nThe script was copied to the clipboard.\n\nClick OK to open Discord, then press Ctrl+Shift+I, open Console, paste and press Enter.\n\nScript: %s", product, path)
	}
	return fmt.Sprintf("%s launcher\n\nThe current userscript was written to:\n%s\n\nClick OK to open the install page, then the game.", product, path)
}

func finish(report status, statusFile string) {
	if statusFile != "" {
		data, _ := json.MarshalIndent(report, "", "  ")
		if err := os.MkdirAll(filepath.Dir(statusFile), 0o755); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		if err := os.WriteFile(statusFile, data, 0o644); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
	}
	if report.Error != "" {
		fmt.Fprintln(os.Stderr, report.Error)
		os.Exit(1)
	}
}

func fileURL(path string) string {
	abs, err := filepath.Abs(path)
	if err != nil {
		abs = path
	}
	slashed := filepath.ToSlash(abs)
	if !strings.HasPrefix(slashed, "/") {
		slashed = "/" + slashed
	}
	return (&url.URL{Scheme: "file", Path: slashed}).String()
}
