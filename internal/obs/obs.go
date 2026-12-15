// Package obs serves "Browser Source" pages for OBS on localhost: the room
// timer and the end-of-episode alert, updated live over Server-Sent Events.
package obs

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

//go:embed timer.html
var timerPage []byte

//go:embed alert.html
var alertPage []byte

// MediaSource gives the server access to stored files (logos and sounds).
type MediaSource interface {
	Has(hash string) bool
	Mime(hash string) string
	MediaPath(hash string) string
}

type Server struct {
	media       MediaSource
	defaultLogo []byte

	mu      sync.Mutex
	state   []byte // last "state" event, sent to every new client
	clients map[chan []byte]struct{}
	srv     *http.Server
	addr    string
	err     error
}

func New(media MediaSource, defaultLogo []byte) *Server {
	return &Server{media: media, defaultLogo: defaultLogo, clients: map[chan []byte]struct{}{}}
}

// portTries is how many ports Start tries, from the configured one upwards, so
// a second instance on the same PC (or another program) doesn't leave OBS
// without a server. Status reports the port actually in use.
const portTries = 10

// Start listens on 127.0.0.1:port (only this PC can connect), or on the next
// free port after it. It replaces a server already running.
func (s *Server) Start(port int) error {
	s.Stop()
	var ln net.Listener
	var err error
	for p := port; p < port+portTries && p <= 65535; p++ {
		if ln, err = net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", p)); err == nil {
			break
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err != nil {
		s.err = err
		s.addr = ""
		return err
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/obs/timer", s.page(timerPage))
	mux.HandleFunc("/obs/alert", s.page(alertPage))
	mux.HandleFunc("/obs/events", s.events)
	mux.HandleFunc("/obs/media/", s.mediaFile)
	s.srv = &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	s.addr = ln.Addr().String()
	s.err = nil
	go func() { _ = s.srv.Serve(ln) }()
	return nil
}

func (s *Server) Stop() {
	s.mu.Lock()
	srv := s.srv
	s.srv = nil
	s.mu.Unlock()
	if srv != nil {
		_ = srv.Close()
	}
}

// Status returns the base URL ("" if not running) and the last start error.
func (s *Server) Status() (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.addr == "" {
		return "", s.err
	}
	return "http://" + strings.Replace(s.addr, "127.0.0.1", "localhost", 1), nil
}

// PublishState sends the room state (JSON from the frontend) to every page.
func (s *Server) PublishState(stateJSON string) {
	msg := sse("state", []byte(stateJSON))
	s.mu.Lock()
	s.state = msg
	s.mu.Unlock()
	s.broadcast(msg)
}

// Alert tells the pages that an episode just ended.
func (s *Server) Alert(v any) {
	data, err := json.Marshal(v)
	if err != nil {
		return
	}
	s.broadcast(sse("alert", data))
}

func (s *Server) broadcast(msg []byte) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for c := range s.clients {
		select {
		case c <- msg:
		default: // slow client: drop the message rather than block the app
		}
	}
}

func sse(event string, data []byte) []byte {
	return []byte("event: " + event + "\ndata: " + string(data) + "\n\n")
}

func (s *Server) page(body []byte) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(body)
	}
}

func (s *Server) events(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	c := make(chan []byte, 16)
	s.mu.Lock()
	s.clients[c] = struct{}{}
	initial := s.state
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		delete(s.clients, c)
		s.mu.Unlock()
	}()

	if initial != nil {
		_, _ = w.Write(initial)
	}
	flusher.Flush()
	ping := time.NewTicker(20 * time.Second)
	defer ping.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case msg := <-c:
			if _, err := w.Write(msg); err != nil {
				return
			}
			flusher.Flush()
		case <-ping.C:
			if _, err := w.Write([]byte(": ping\n\n")); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}

func (s *Server) mediaFile(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/obs/media/")
	if id == "default-logo" {
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(s.defaultLogo)
		return
	}
	if !s.media.Has(id) {
		http.NotFound(w, r)
		return
	}
	if m := s.media.Mime(id); m != "" {
		w.Header().Set("Content-Type", m)
	}
	http.ServeFile(w, r, s.media.MediaPath(id))
}
