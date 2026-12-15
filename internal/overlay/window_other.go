//go:build !windows

package overlay

import "errors"

// Show is only implemented on Windows.
func Show(a Alert, fallbackLogo []byte) error { return errors.New("overlay: unsupported platform") }

// Close is a no-op outside Windows.
func Close() {}
