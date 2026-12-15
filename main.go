package main

import (
	"embed"
	"os"
	"path/filepath"
	"strings"

	"malongoBot/internal/store"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/dist
var frontendAssets embed.FS

func main() {
	// MALONGOBOT_PROFILE=<name> keeps data in a separate folder, so two
	// instances can run side by side on one PC while developing.
	profile := os.Getenv("MALONGOBOT_PROFILE")
	st, err := store.Open(profile)
	if err != nil {
		println("Error:", err.Error())
		os.Exit(1)
	}
	app := NewApp(st)

	// The app spends most of its life minimized behind a game: keep Chromium
	// from throttling timers and connections in the background, and let the
	// alert sound play without a fresh click. Arguments already in the
	// variable (e.g. --remote-debugging-port while testing) are kept.
	args := []string{
		os.Getenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"),
		"--disable-background-timer-throttling",
		"--disable-renderer-backgrounding",
		"--disable-backgrounding-occluded-windows",
		"--autoplay-policy=no-user-gesture-required",
	}
	os.Setenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", strings.TrimSpace(strings.Join(args, " ")))

	title := "MalongoBot"
	if profile != "" {
		title += " (" + profile + ")"
	}

	err = wails.Run(&options.App{
		Title:     title,
		Width:     400,
		Height:    660,
		MinWidth:  360,
		MinHeight: 560,
		AssetServer: &assetserver.Options{
			Assets:     frontendAssets,
			Middleware: app.mediaMiddleware,
		},
		// Same color as --background in .dark (index.css), avoids a white flash on load
		BackgroundColour: &options.RGBA{R: 10, G: 10, B: 10, A: 255},
		Windows: &windows.Options{
			Theme:               windows.Dark,
			WebviewUserDataPath: filepath.Join(st.Dir(), "webview"),
		},
		OnStartup:  app.startup,
		OnShutdown: app.shutdown,
		Bind: []interface{}{
			app,
		},
	})

	if err != nil {
		println("Error:", err.Error())
	}
}
