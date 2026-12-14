// Package watch watches a site folder recursively and reports debounced batches of changes.
package watch

import (
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"

	"astroforge/internal/fsutil"
)

type Watcher struct {
	w    *fsnotify.Watcher
	done chan struct{}
}

func New(root string, ignore func(string) bool, onChange func(paths []string)) (*Watcher, error) {
	fw, err := fsnotify.NewWatcher()
	if err != nil {
		return nil, err
	}
	w := &Watcher{w: fw, done: make(chan struct{})}
	addTree := func(dir string) {
		filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
			if err == nil && d.IsDir() {
				if fsutil.SkipDirs[d.Name()] && p != dir {
					return filepath.SkipDir
				}
				fw.Add(p)
			}
			return nil
		})
	}
	fw.Add(root) // root only (astro.config, package.json); deep trees below
	for _, sub := range []string{"src", "public"} {
		addTree(filepath.Join(root, sub))
	}

	go func() {
		var mu sync.Mutex
		pending := map[string]bool{}
		var timer *time.Timer
		flush := func() {
			mu.Lock()
			var paths []string
			for p := range pending {
				paths = append(paths, p)
			}
			pending = map[string]bool{}
			mu.Unlock()
			if len(paths) > 0 {
				onChange(paths)
			}
		}
		for {
			select {
			case <-w.done:
				return
			case ev, ok := <-fw.Events:
				if !ok {
					return
				}
				if ev.Has(fsnotify.Chmod) && !ev.Has(fsnotify.Write) {
					continue
				}
				if ev.Has(fsnotify.Create) {
					if st, err := os.Stat(ev.Name); err == nil && st.IsDir() && !fsutil.SkipDirs[st.Name()] {
						addTree(ev.Name)
					}
				}
				if ignore(ev.Name) {
					continue
				}
				mu.Lock()
				pending[fsutil.Rel(root, ev.Name)] = true
				mu.Unlock()
				if timer != nil {
					timer.Stop()
				}
				timer = time.AfterFunc(250*time.Millisecond, flush)
			case <-fw.Errors:
			}
		}
	}()
	return w, nil
}

func (w *Watcher) Close() {
	close(w.done)
	w.w.Close()
}
