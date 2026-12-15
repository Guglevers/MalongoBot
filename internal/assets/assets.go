// Package assets holds files embedded in the Go binary.
package assets

import _ "embed"

// DefaultLogo is the default room logo (the Malongo cat), 512x512 PNG.
//
//go:embed malongo.png
var DefaultLogo []byte
