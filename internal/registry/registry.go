// Package registry is the Site Index: a small JSON file in the OS user-config dir listing
// managed sites. Nothing is ever written inside the site folders themselves.
package registry

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"time"
)

type Site struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	Path          string   `json:"path"`
	Mode          string   `json:"mode"` // "editor" | "developer"
	DeployHook    string   `json:"deployHook"`
	LastPublished string   `json:"lastPublished"`
	MediaRoots    []string `json:"mediaRoots"`
	DevPort       int      `json:"devPort"`
	AddedAt       string   `json:"addedAt"`
}

type Registry struct {
	mu    sync.Mutex
	file  string
	Sites []Site `json:"sites"`
}

func DefaultPath() (string, error) {
	if p := os.Getenv("ASTROFORGE_REGISTRY"); p != "" {
		return p, nil // for tests and side-by-side dev installs
	}
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "AstroForge", "sites.json"), nil
}

func Load(file string) (*Registry, error) {
	r := &Registry{file: file}
	data, err := os.ReadFile(file)
	if errors.Is(err, os.ErrNotExist) {
		return r, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(data, r); err != nil {
		return nil, err
	}
	return r, nil
}

func (r *Registry) save() error {
	if err := os.MkdirAll(filepath.Dir(r.file), 0o755); err != nil {
		return err
	}
	data, _ := json.MarshalIndent(r, "", "  ")
	return os.WriteFile(r.file, data, 0o644)
}

func (r *Registry) List() []Site {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]Site(nil), r.Sites...)
}

func (r *Registry) Get(id string) (Site, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, s := range r.Sites {
		if s.ID == id {
			return s, nil
		}
	}
	return Site{}, errors.New("unknown site")
}

func (r *Registry) Add(s Site) (Site, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, e := range r.Sites {
		if filepath.Clean(e.Path) == filepath.Clean(s.Path) {
			return Site{}, errors.New("this folder is already managed as \"" + e.Name + "\"")
		}
	}
	b := make([]byte, 6)
	rand.Read(b)
	s.ID = hex.EncodeToString(b)
	s.AddedAt = time.Now().Format(time.RFC3339)
	if s.Mode == "" {
		s.Mode = "editor"
	}
	if len(s.MediaRoots) == 0 {
		s.MediaRoots = []string{"src/assets", "public"}
	}
	if s.DevPort == 0 {
		s.DevPort = 4321
	}
	r.Sites = append(r.Sites, s)
	return s, r.save()
}

func (r *Registry) Update(s Site) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i, e := range r.Sites {
		if e.ID == s.ID {
			s.Path, s.AddedAt = e.Path, e.AddedAt
			r.Sites[i] = s
			return r.save()
		}
	}
	return errors.New("unknown site")
}

func (r *Registry) Remove(id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i, e := range r.Sites {
		if e.ID == id {
			r.Sites = append(r.Sites[:i], r.Sites[i+1:]...)
			return r.save()
		}
	}
	return nil
}
