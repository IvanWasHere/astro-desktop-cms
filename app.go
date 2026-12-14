package main

import (
	"context"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"astroforge/internal/astro"
	"astroforge/internal/fsutil"
	"astroforge/internal/proc"
	"astroforge/internal/registry"
	"astroforge/internal/watch"
)

// App is the IPC surface: every method here becomes a typed binding in the frontend.
// The frontend never touches the filesystem or Git directly.
type App struct {
	ctx     context.Context
	reg     *registry.Registry
	writes  *fsutil.WriteRecorder
	procs   *proc.Manager
	watchMu sync.Mutex
	watcher *watch.Watcher
	watchID string
}

// NewApp loads everything bound methods depend on up front, so the frontend can call in as
// soon as the webview loads, even before OnStartup finishes.
func NewApp() *App {
	a := &App{writes: fsutil.NewWriteRecorder()}
	p, err := registry.DefaultPath()
	if err == nil {
		a.reg, err = registry.Load(p)
	}
	if err != nil || a.reg == nil {
		a.reg, _ = registry.Load(filepath.Join(os.TempDir(), "astroforge-sites.json"))
	}
	a.procs = proc.NewManager(func(ev string, data any) {
		if a.ctx != nil {
			runtime.EventsEmit(a.ctx, ev, data)
		}
	})
	return a
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	raiseFileLimit()
	go fsutil.FixPath() // login-shell PATH for git/node; can take a few seconds
}

func (a *App) shutdown(ctx context.Context) {
	if a.procs != nil {
		a.procs.StopAll()
	}
	a.watchMu.Lock()
	if a.watcher != nil {
		a.watcher.Close()
	}
	a.watchMu.Unlock()
}

// siteCtx bundles everything a request about one site needs.
type siteCtx struct {
	site registry.Site
	root string
	info astro.ProjectInfo
}

func (a *App) load(id string) (siteCtx, error) {
	s, err := a.reg.Get(id)
	if err != nil {
		return siteCtx{}, err
	}
	info, err := astro.Detect(s.Path)
	if err != nil {
		return siteCtx{}, errors.New("the site folder is missing or is no longer an Astro project: " + s.Path)
	}
	return siteCtx{s, s.Path, info}, nil
}

func (c siteCtx) collection(name string) (astro.Collection, error) {
	for _, col := range astro.LoadCollections(c.root, c.info) {
		if col.Name == name {
			return col, nil
		}
	}
	return astro.Collection{}, errors.New("unknown collection: " + name)
}

// write is the single write path for the app: it records the write (so the watcher ignores
// the echo) and notifies the UI.
func (a *App) write(full string, data []byte) error {
	return a.writes.Write(full, data)
}

// watchSite switches the file watcher to the site currently open in the UI.
func (a *App) watchSite(id, root string) {
	a.watchMu.Lock()
	defer a.watchMu.Unlock()
	if a.watchID == id && a.watcher != nil {
		return
	}
	if a.watcher != nil {
		a.watcher.Close()
		a.watcher = nil
	}
	w, err := watch.New(root, a.writes.IsOwnEcho, func(paths []string) {
		runtime.EventsEmit(a.ctx, "fs:changed", map[string]any{"siteId": id, "paths": paths})
	})
	if err == nil {
		a.watcher, a.watchID = w, id
	}
}

// fileHandler serves site files to the webview at /sitefile/<siteId>/<path> for thumbnails
// and markdown previews.
func (a *App) fileHandler(w http.ResponseWriter, r *http.Request) {
	const prefix = "/sitefile/"
	if !strings.HasPrefix(r.URL.Path, prefix) {
		http.NotFound(w, r)
		return
	}
	rest := strings.TrimPrefix(r.URL.Path, prefix)
	id, rel, ok := strings.Cut(rest, "/")
	if !ok {
		http.NotFound(w, r)
		return
	}
	s, err := a.reg.Get(id)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	full, err := fsutil.SafeJoin(s.Path, rel)
	if err != nil {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFile(w, r, full)
}
