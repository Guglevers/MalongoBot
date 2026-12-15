package main

import (
	"context"
	"encoding/base64"
	"fmt"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"malongoBot/internal/assets"
	"malongoBot/internal/obs"
	"malongoBot/internal/overlay"
	"malongoBot/internal/store"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Version is replaced at build time by the release workflow (-ldflags "-X main.Version=...").
var Version = "0.1.0-dev"

// AlertRequest is what the frontend asks the alert window to show.
type AlertRequest struct {
	LogoHash  string `json:"logoHash"` // "" = default logo
	Title     string `json:"title"`
	Subtitle  string `json:"subtitle"`
	SoundHash string `json:"soundHash"` // played by the OBS alert page ("" = default chime)
	Tag       string `json:"tag"`       // echoed back in the alarm:fired event
}

// ObsStatus tells the settings screen where the OBS pages are served.
type ObsStatus struct {
	URL   string `json:"url"`
	Error string `json:"error"`
}

// App is bound to the frontend: its exported methods become TypeScript
// functions in frontend/wailsjs/go/main/App.
type App struct {
	ctx   context.Context
	store *store.Store
	obs   *obs.Server

	alarmMu  sync.Mutex
	alarm    *time.Timer
	alarmSeq uint64
}

func NewApp(st *store.Store) *App {
	return &App{store: st, obs: obs.New(st, assets.DefaultLogo)}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	if err := a.obs.Start(a.store.Settings().ObsPort); err != nil {
		runtime.LogErrorf(ctx, "obs server: %v", err)
	}
}

func (a *App) shutdown(ctx context.Context) {
	a.DisarmAlarm()
	overlay.Close()
	a.obs.Stop()
}

// --- settings --------------------------------------------------------------

func (a *App) GetVersion() string { return Version }

func (a *App) GetSettings() store.Settings { return a.store.Settings() }

func (a *App) SaveSettings(s store.Settings) error {
	oldPort := a.store.Settings().ObsPort
	if err := a.store.SaveSettings(s); err != nil {
		return err
	}
	if port := a.store.Settings().ObsPort; port != oldPort {
		_ = a.obs.Start(port) // the error shows up in GetObsStatus
	}
	return nil
}

// --- OBS --------------------------------------------------------------------

func (a *App) GetObsStatus() ObsStatus {
	url, err := a.obs.Status()
	st := ObsStatus{URL: url}
	if err != nil {
		st.Error = err.Error()
	}
	return st
}

// ObsPublish forwards the room state (JSON) to the OBS pages.
func (a *App) ObsPublish(stateJSON string) { a.obs.PublishState(stateJSON) }

// --- files ------------------------------------------------------------------

// SaveTextFile asks where to save and writes content there. Returns false if
// the user cancelled.
func (a *App) SaveTextFile(defaultName, content string) (bool, error) {
	ext := strings.TrimPrefix(filepath.Ext(defaultName), ".")
	path, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		DefaultFilename: defaultName,
		Filters:         []runtime.FileFilter{{DisplayName: strings.ToUpper(ext), Pattern: "*." + ext}},
	})
	if err != nil || path == "" {
		return false, err
	}
	if filepath.Ext(path) == "" {
		path += "." + ext
	}
	return true, os.WriteFile(path, []byte(content), 0o644)
}

// SaveSessionLog keeps the session log of a room in the data folder, so it
// survives a crash. name is a file name without folders.
func (a *App) SaveSessionLog(name, content string) error {
	name = filepath.Base(name)
	if name == "." || name == string(filepath.Separator) {
		return fmt.Errorf("invalid name")
	}
	return os.WriteFile(filepath.Join(a.store.Dir(), "sessions", name), []byte(content), 0o644)
}

// --- media library -----------------------------------------------------------

func (a *App) GetLibrary() store.Library { return a.store.Library() }

// ImportMedia adds a file (sent as base64) to the library. kind is "sound" or "logo".
func (a *App) ImportMedia(kind, name, mimeType, dataB64 string) (store.MediaItem, error) {
	data, err := base64.StdEncoding.DecodeString(dataB64)
	if err != nil {
		return store.MediaItem{}, err
	}
	return a.store.Import(kind, cleanName(name), baseMime(mimeType), data)
}

// fileLabel turns a file name into a library name: no extension.
func fileLabel(path string) string {
	base := filepath.Base(path)
	return strings.TrimSuffix(base, filepath.Ext(base))
}

// PickAndImport opens a file dialog and imports the chosen files.
func (a *App) PickAndImport(kind string) ([]store.MediaItem, error) {
	var filter runtime.FileFilter
	if kind == store.KindLogo {
		filter = runtime.FileFilter{DisplayName: "Imagens (PNG, JPG, GIF, WebP)", Pattern: "*.png;*.jpg;*.jpeg;*.gif;*.webp"}
	} else {
		filter = runtime.FileFilter{DisplayName: "Áudio (MP3, WAV, OGG, M4A, WebM)", Pattern: "*.mp3;*.wav;*.ogg;*.oga;*.opus;*.m4a;*.aac;*.flac;*.webm"}
	}
	paths, err := runtime.OpenMultipleFilesDialog(a.ctx, runtime.OpenDialogOptions{Filters: []runtime.FileFilter{filter}})
	if err != nil {
		return nil, err
	}
	items := []store.MediaItem{}
	var errs []string
	for _, p := range paths {
		data, err := os.ReadFile(p)
		if err == nil {
			var item store.MediaItem
			item, err = a.store.Import(kind, cleanName(fileLabel(p)), mimeByExt(p), data)
			if err == nil {
				items = append(items, item)
			}
		}
		if err != nil {
			errs = append(errs, fmt.Sprintf("%s: %v", filepath.Base(p), err))
		}
	}
	if len(errs) > 0 {
		return items, fmt.Errorf("%s", strings.Join(errs, "; "))
	}
	return items, nil
}

func (a *App) UpdateMedia(item store.MediaItem) error { return a.store.Update(item) }

// SetPoolAll puts every sound of the library in the room pool (or takes them all out).
func (a *App) SetPoolAll(inPool bool) error { return a.store.SetPool(inPool) }

func (a *App) DeleteMedia(kind, hash string) error { return a.store.Delete(kind, hash) }

func (a *App) HasMedia(hash string) bool { return a.store.Has(hash) }

// StoreMedia saves a file received from another participant.
func (a *App) StoreMedia(hash, mimeType, dataB64 string) error {
	data, err := base64.StdEncoding.DecodeString(dataB64)
	if err != nil {
		return err
	}
	return a.store.StoreReceived(hash, baseMime(mimeType), data)
}

// --- alert and alarm ---------------------------------------------------------------

func (a *App) alert(req AlertRequest) overlay.Alert {
	var logo []byte
	if req.LogoHash != "" {
		logo, _ = a.store.ReadMedia(req.LogoHash) // missing file: falls back to the default logo
	}
	if logo == nil {
		logo = assets.DefaultLogo
	}
	return overlay.Alert{
		Logo:     logo,
		Title:    req.Title,
		Subtitle: req.Subtitle,
		Duration: time.Duration(a.store.Settings().AlertDurationMs) * time.Millisecond,
	}
}

// ShowAlert shows the alert right away (used by the "test alert" buttons),
// on screen and in the OBS alert page.
func (a *App) ShowAlert(req AlertRequest) error {
	a.obs.Alert(req)
	return overlay.Show(a.alert(req), assets.DefaultLogo)
}

// ArmAlarm schedules the end-of-episode alert. The timer runs in Go so it
// fires on time even when the window is minimized and the page is throttled.
// When it fires, the alert is shown and "alarm:fired" is emitted with req.Tag.
// Arming again replaces the previous alarm.
func (a *App) ArmAlarm(delayMs int, req AlertRequest) {
	a.alarmMu.Lock()
	defer a.alarmMu.Unlock()
	if a.alarm != nil {
		a.alarm.Stop()
	}
	a.alarmSeq++
	seq := a.alarmSeq
	a.alarm = time.AfterFunc(time.Duration(max(delayMs, 0))*time.Millisecond, func() {
		a.alarmMu.Lock()
		if seq != a.alarmSeq {
			a.alarmMu.Unlock()
			return
		}
		a.alarm = nil
		a.alarmMu.Unlock()

		runtime.EventsEmit(a.ctx, "alarm:fired", req.Tag)
		a.obs.Alert(req)
		if err := overlay.Show(a.alert(req), assets.DefaultLogo); err != nil {
			runtime.LogErrorf(a.ctx, "alert: %v", err)
		}
	})
}

func (a *App) DisarmAlarm() {
	a.alarmMu.Lock()
	defer a.alarmMu.Unlock()
	if a.alarm != nil {
		a.alarm.Stop()
		a.alarm = nil
	}
	a.alarmSeq++
}

// --- media server ---------------------------------------------------------------

// mediaMiddleware serves /media/<sha256> (library and received files) and
// /media/default-logo to the WebView, so <img> and <audio> can load them directly.
func (a *App) mediaMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id, ok := strings.CutPrefix(r.URL.Path, "/media/")
		if !ok {
			next.ServeHTTP(w, r)
			return
		}
		if id == "default-logo" {
			w.Header().Set("Content-Type", "image/png")
			w.Header().Set("Cache-Control", "max-age=31536000, immutable")
			_, _ = w.Write(assets.DefaultLogo)
			return
		}
		if !store.ValidHash(id) || !a.store.Has(id) {
			http.NotFound(w, r)
			return
		}
		if m := a.store.Mime(id); m != "" {
			w.Header().Set("Content-Type", m)
		}
		// Content never changes for a given hash.
		w.Header().Set("Cache-Control", "max-age=31536000, immutable")
		http.ServeFile(w, r, a.store.MediaPath(id))
	})
}

// --- helpers -----------------------------------------------------------------------

func cleanName(name string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		name = "sem nome"
	}
	if r := []rune(name); len(r) > 60 {
		name = string(r[:60])
	}
	return name
}

func baseMime(m string) string {
	if t, _, err := mime.ParseMediaType(m); err == nil {
		return t
	}
	return m
}

func mimeByExt(path string) string {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".mp3":
		return "audio/mpeg"
	case ".wav":
		return "audio/wav"
	case ".ogg", ".oga", ".opus":
		return "audio/ogg"
	case ".m4a", ".aac":
		return "audio/mp4"
	case ".flac":
		return "audio/flac"
	case ".webm":
		return "audio/webm"
	case ".png":
		return "image/png"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".gif":
		return "image/gif"
	case ".webp":
		return "image/webp"
	}
	return "application/octet-stream"
}
