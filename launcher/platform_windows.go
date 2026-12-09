//go:build windows

package main

import (
	"errors"
	"os/exec"
	"syscall"
	"unsafe"
)

var (
	user32           = syscall.NewLazyDLL("user32.dll")
	kernel32         = syscall.NewLazyDLL("kernel32.dll")
	messageBoxW      = user32.NewProc("MessageBoxW")
	openClipboard    = user32.NewProc("OpenClipboard")
	emptyClipboard   = user32.NewProc("EmptyClipboard")
	setClipboardData = user32.NewProc("SetClipboardData")
	closeClipboard   = user32.NewProc("CloseClipboard")
	globalAlloc      = kernel32.NewProc("GlobalAlloc")
	globalLock       = kernel32.NewProc("GlobalLock")
	globalUnlock     = kernel32.NewProc("GlobalUnlock")
	globalFree       = kernel32.NewProc("GlobalFree")
)

const (
	cfUnicodeText = 13
	gmemMoveable  = 0x0002
	mbOK          = 0x00000000
	mbIconInfo    = 0x00000040
	mbOkCancel    = 0x00000001
	mbIconQuestion = 0x00000020
	idOk          = 1
)

func message(title, text string) {
	body, _ := syscall.UTF16PtrFromString(text)
	caption, _ := syscall.UTF16PtrFromString(title)
	messageBoxW.Call(0, uintptr(unsafe.Pointer(body)),
		uintptr(unsafe.Pointer(caption)), mbOK|mbIconInfo)
}

func confirm(title, text string) bool {
	body, _ := syscall.UTF16PtrFromString(text)
	caption, _ := syscall.UTF16PtrFromString(title)
	result, _, _ := messageBoxW.Call(0, uintptr(unsafe.Pointer(body)),
		uintptr(unsafe.Pointer(caption)), mbOkCancel|mbIconQuestion)
	return result == idOk
}

func openURL(target string) error {
	// ShellExecute is reached through the URL protocol handler, so https and
	// the file:// install page use the user's default browser.
	cmd := exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", target)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Start()
}

func copyText(text string) error {
	utf16, err := syscall.UTF16FromString(text)
	if err != nil {
		return err
	}
	if opened, _, _ := openClipboard.Call(0); opened == 0 {
		return errors.New("the clipboard is busy")
	}
	defer closeClipboard.Call()
	emptyClipboard.Call()

	size := uintptr(len(utf16) * 2)
	handle, _, _ := globalAlloc.Call(gmemMoveable, size)
	if handle == 0 {
		return errors.New("clipboard allocation failed")
	}
	ptr, _, _ := globalLock.Call(handle)
	if ptr == 0 {
		globalFree.Call(handle)
		return errors.New("clipboard lock failed")
	}
	copy(unsafe.Slice((*uint16)(unsafe.Pointer(ptr)), len(utf16)), utf16)
	globalUnlock.Call(handle)
	if stored, _, _ := setClipboardData.Call(cfUnicodeText, handle); stored == 0 {
		globalFree.Call(handle)
		return errors.New("the clipboard rejected the text")
	}
	return nil
}
