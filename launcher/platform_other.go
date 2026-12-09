//go:build !windows

package main

import (
	"errors"
	"fmt"
	"os/exec"
)

func message(title, text string) {
	fmt.Printf("%s\n\n%s\n", title, text)
}

func confirm(title, text string) bool {
	fmt.Printf("%s\n\n%s\n", title, text)
	return false
}

func openURL(target string) error {
	return exec.Command("xdg-open", target).Start()
}

func copyText(string) error {
	return errors.New("the clipboard is only wired on Windows")
}
