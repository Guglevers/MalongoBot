// Package store keeps the app's local data in %APPDATA%\MalongoBot:
// settings.json, library.json (the user's sounds and logos) and media/<sha256>
// (the files themselves, both the user's own and the ones received from peers).
package store

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const (
	KindSound = "sound"
	KindLogo  = "logo"

	maxSoundBytes = 10 << 20
	maxLogoBytes  = 8 << 20
)

type RecentRoom struct {
	Code       string `json:"code"`
	Name       string `json:"name"`
	LastJoined int64  `json:"lastJoined"` // unix ms
}

type Settings struct {
	Nickname           string       `json:"nickname"`
	Language           string       `json:"language"` // "" = follow the system, "pt" or "en"
	Volume             float64      `json:"volume"`   // 0..1
	AlertDurationMs    int          `json:"alertDurationMs"`
	DefaultDurationMin int          `json:"defaultDurationMin"`
	RecentRooms        []RecentRoom `json:"recentRooms"`
	TurnURL            string       `json:"turnUrl"` // one or more turn:/turns: URLs separated by spaces or commas
	TurnUser           string       `json:"turnUser"`
	TurnPass           string       `json:"turnPass"`
	ObsPort            int          `json:"obsPort"`
	// SkipUpdateCheck turns off the check for a newer release on GitHub at launch
	// (the only connection the app makes outside a room).
	SkipUpdateCheck bool `json:"skipUpdateCheck"`
}

type MediaItem struct {
	Hash       string `json:"hash"`
	Kind       string `json:"kind"`
	Name       string `json:"name"`
	Mime       string `json:"mime"`
	Size       int64  `json:"size"`
	DurationMs int    `json:"durationMs"`
	InPool     bool   `json:"inPool"`
	AddedAt    int64  `json:"addedAt"`
}

type Library struct {
	Sounds []MediaItem `json:"sounds"`
	Logos  []MediaItem `json:"logos"`
}

// libraryFile is what library.json holds: the user's library plus the mime
// type of every file in media/, including files received from peers.
type libraryFile struct {
	Library
	Mimes map[string]string `json:"mimes"`
}

type Store struct {
	dir string

	mu       sync.Mutex
	settings Settings
	lib      libraryFile
}

func defaultSettings() Settings {
	return Settings{
		Volume:             0.8,
		AlertDurationMs:    6000,
		DefaultDurationMin: 20,
		RecentRooms:        []RecentRoom{},
		ObsPort:            7417,
	}
}

// Open loads (or creates) the data folder. A non-empty profile uses a
// separate folder (MalongoBot-<profile>), to run several instances on one PC.
func Open(profile string) (*Store, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return nil, err
	}
	name := "MalongoBot"
	if profile != "" {
		name += "-" + profile
	}
	dir := filepath.Join(base, name)
	for _, d := range []string{dir, filepath.Join(dir, "media"), filepath.Join(dir, "sessions")} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return nil, err
		}
	}
	s := &Store{dir: dir, settings: defaultSettings()}
	if err := readJSON(filepath.Join(dir, "settings.json"), &s.settings); err != nil {
		return nil, err
	}
	if err := readJSON(filepath.Join(dir, "library.json"), &s.lib); err != nil {
		return nil, err
	}
	s.normalize()
	return s, nil
}

func (s *Store) normalize() {
	d := defaultSettings()
	if s.settings.Volume < 0 || s.settings.Volume > 1 {
		s.settings.Volume = d.Volume
	}
	if s.settings.AlertDurationMs < 2000 || s.settings.AlertDurationMs > 30000 {
		s.settings.AlertDurationMs = d.AlertDurationMs
	}
	if s.settings.DefaultDurationMin < 1 || s.settings.DefaultDurationMin > 600 {
		s.settings.DefaultDurationMin = d.DefaultDurationMin
	}
	if s.settings.ObsPort < 1024 || s.settings.ObsPort > 65535 {
		s.settings.ObsPort = d.ObsPort
	}
	if s.settings.RecentRooms == nil {
		s.settings.RecentRooms = []RecentRoom{}
	}
	if s.lib.Sounds == nil {
		s.lib.Sounds = []MediaItem{}
	}
	if s.lib.Logos == nil {
		s.lib.Logos = []MediaItem{}
	}
	if s.lib.Mimes == nil {
		s.lib.Mimes = map[string]string{}
	}
}

func (s *Store) Dir() string { return s.dir }

func (s *Store) Settings() Settings {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.settings
	out.RecentRooms = append([]RecentRoom{}, s.settings.RecentRooms...)
	return out
}

func (s *Store) SaveSettings(next Settings) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.settings = next
	s.normalize()
	return writeJSON(filepath.Join(s.dir, "settings.json"), s.settings)
}

func (s *Store) Library() Library {
	s.mu.Lock()
	defer s.mu.Unlock()
	return Library{
		Sounds: append([]MediaItem{}, s.lib.Sounds...),
		Logos:  append([]MediaItem{}, s.lib.Logos...),
	}
}

func (s *Store) list(kind string) (*[]MediaItem, error) {
	switch kind {
	case KindSound:
		return &s.lib.Sounds, nil
	case KindLogo:
		return &s.lib.Logos, nil
	}
	return nil, fmt.Errorf("unknown media kind %q", kind)
}

// Import adds a file to the user's library. Importing the same content twice
// returns the existing entry.
func (s *Store) Import(kind, name, mime string, data []byte) (MediaItem, error) {
	if err := checkMedia(kind, mime, len(data)); err != nil {
		return MediaItem{}, err
	}
	hash := HashOf(data)

	s.mu.Lock()
	defer s.mu.Unlock()
	list, err := s.list(kind)
	if err != nil {
		return MediaItem{}, err
	}
	for _, it := range *list {
		if it.Hash == hash {
			return it, nil
		}
	}
	if err := s.writeMediaLocked(hash, mime, data); err != nil {
		return MediaItem{}, err
	}
	item := MediaItem{
		Hash:    hash,
		Kind:    kind,
		Name:    name,
		Mime:    mime,
		Size:    int64(len(data)),
		InPool:  kind == KindSound,
		AddedAt: time.Now().UnixMilli(),
	}
	*list = append(*list, item)
	return item, s.saveLibraryLocked()
}

// Update changes the editable fields (name, inPool, durationMs) of a library item.
func (s *Store) Update(item MediaItem) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	list, err := s.list(item.Kind)
	if err != nil {
		return err
	}
	for i := range *list {
		if (*list)[i].Hash == item.Hash {
			(*list)[i].Name = item.Name
			(*list)[i].InPool = item.InPool
			if item.DurationMs > 0 {
				(*list)[i].DurationMs = item.DurationMs
			}
			return s.saveLibraryLocked()
		}
	}
	return fmt.Errorf("item not found")
}

// SetPool marks every sound as in or out of the room pool.
func (s *Store) SetPool(inPool bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.lib.Sounds {
		s.lib.Sounds[i].InPool = inPool
	}
	return s.saveLibraryLocked()
}

// Delete removes an item from the library. The file stays in media/ so a room
// that is still using it keeps working; it is only a cache entry from now on.
func (s *Store) Delete(kind, hash string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	list, err := s.list(kind)
	if err != nil {
		return err
	}
	out := (*list)[:0]
	for _, it := range *list {
		if it.Hash != hash {
			out = append(out, it)
		}
	}
	*list = out
	return s.saveLibraryLocked()
}

// StoreReceived saves a file received from a peer, after checking that its
// content matches the hash it was announced with.
func (s *Store) StoreReceived(hash, mime string, data []byte) error {
	if HashOf(data) != hash {
		return fmt.Errorf("hash mismatch")
	}
	if len(data) > maxSoundBytes {
		return fmt.Errorf("file too large")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.writeMediaLocked(hash, mime, data); err != nil {
		return err
	}
	return s.saveLibraryLocked()
}

func (s *Store) Has(hash string) bool {
	if !ValidHash(hash) {
		return false
	}
	_, err := os.Stat(s.MediaPath(hash))
	return err == nil
}

func (s *Store) Mime(hash string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.lib.Mimes[hash]
}

func (s *Store) MediaPath(hash string) string {
	return filepath.Join(s.dir, "media", hash)
}

func (s *Store) ReadMedia(hash string) ([]byte, error) {
	if !ValidHash(hash) {
		return nil, fmt.Errorf("invalid hash")
	}
	return os.ReadFile(s.MediaPath(hash))
}

func (s *Store) writeMediaLocked(hash, mime string, data []byte) error {
	p := s.MediaPath(hash)
	if _, err := os.Stat(p); errors.Is(err, os.ErrNotExist) {
		if err := writeFileAtomic(p, data); err != nil {
			return err
		}
	}
	s.lib.Mimes[hash] = mime
	return nil
}

func (s *Store) saveLibraryLocked() error {
	return writeJSON(filepath.Join(s.dir, "library.json"), s.lib)
}

func checkMedia(kind, mime string, size int) error {
	if size == 0 {
		return fmt.Errorf("empty file")
	}
	switch kind {
	case KindSound:
		if size > maxSoundBytes {
			return fmt.Errorf("sound larger than %d MB", maxSoundBytes>>20)
		}
	case KindLogo:
		if size > maxLogoBytes {
			return fmt.Errorf("image larger than %d MB", maxLogoBytes>>20)
		}
		switch mime {
		case "image/png", "image/jpeg", "image/gif", "image/webp":
		default:
			return fmt.Errorf("unsupported image type %q", mime)
		}
	default:
		return fmt.Errorf("unknown media kind %q", kind)
	}
	return nil
}

func HashOf(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func ValidHash(h string) bool {
	if len(h) != 64 {
		return false
	}
	_, err := hex.DecodeString(h)
	return err == nil
}

func readJSON(path string, v any) error {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if err := json.Unmarshal(data, v); err != nil {
		// A corrupt file should not keep the app from starting: keep a copy and use defaults.
		_ = os.Rename(path, path+".corrupt")
	}
	return nil
}

func writeJSON(path string, v any) error {
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	return writeFileAtomic(path, data)
}

func writeFileAtomic(path string, data []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
