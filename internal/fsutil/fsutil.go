// Package fsutil holds path-safety and OS helpers shared by every service.
package fsutil

import (
	"crypto/sha1"
	"encoding/hex"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

// SkipDirs are never walked or watched.
var SkipDirs = map[string]bool{
	"node_modules": true, ".git": true, "dist": true, ".astro": true,
	".vercel": true, ".netlify": true, ".turbo": true, ".cache": true, ".DS_Store": true,
}

// SafeJoin joins a forward-slash relative path onto root and refuses to escape it.
func SafeJoin(root, rel string) (string, error) {
	rel = strings.TrimPrefix(filepath.ToSlash(rel), "/")
	full := filepath.Join(root, filepath.FromSlash(rel))
	r, err := filepath.Rel(root, full)
	if err != nil || r == ".." || strings.HasPrefix(r, ".."+string(filepath.Separator)) {
		return "", errors.New("path escapes the site folder: " + rel)
	}
	return full, nil
}

// Rel returns the forward-slash path of full relative to root.
func Rel(root, full string) string {
	r, err := filepath.Rel(root, full)
	if err != nil {
		return filepath.ToSlash(full)
	}
	return filepath.ToSlash(r)
}

func Exists(p string) bool { _, err := os.Stat(p); return err == nil }

func Hash(b []byte) string { h := sha1.Sum(b); return hex.EncodeToString(h[:]) }

// WriteRecorder remembers the app's own writes so the file watcher can ignore their echo.
type WriteRecorder struct {
	mu     sync.Mutex
	writes map[string]recorded
}

type recorded struct {
	hash string
	at   time.Time
}

func NewWriteRecorder() *WriteRecorder { return &WriteRecorder{writes: map[string]recorded{}} }

// Write is the single choke point for every file write the app performs.
func (w *WriteRecorder) Write(full string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
		return err
	}
	w.mu.Lock()
	w.writes[filepath.Clean(full)] = recorded{Hash(data), time.Now()}
	w.mu.Unlock()
	// Write in place (not tmp+rename): replacing the inode would blind kqueue-based watchers,
	// both ours and the user's editor, to the next external change.
	return os.WriteFile(full, data, 0o644)
}

// IsOwnEcho reports whether a change event for full was caused by our own recent write.
func (w *WriteRecorder) IsOwnEcho(full string) bool {
	full = filepath.Clean(full)
	if strings.HasSuffix(full, ".astroforge-tmp") {
		return true
	}
	w.mu.Lock()
	rec, ok := w.writes[full]
	w.mu.Unlock()
	if !ok || time.Since(rec.at) > 3*time.Second {
		return false
	}
	data, err := os.ReadFile(full)
	if err != nil {
		return false
	}
	return Hash(data) == rec.hash
}

// OpenExternal opens a file or URL with the OS default handler.
func OpenExternal(target string) error {
	switch runtime.GOOS {
	case "darwin":
		return exec.Command("open", target).Start()
	case "windows":
		return exec.Command("cmd", "/c", "start", "", target).Start()
	default:
		return exec.Command("xdg-open", target).Start()
	}
}

// OpenInEditor opens a source file in the user's editor; falls back to a text editor on macOS
// when no app is registered for the extension (common for .astro).
func OpenInEditor(file string) error {
	switch runtime.GOOS {
	case "darwin":
		if err := exec.Command("open", file).Run(); err != nil {
			return exec.Command("open", "-t", file).Start()
		}
		return nil
	case "windows":
		return exec.Command("cmd", "/c", "start", "", file).Start()
	default:
		return exec.Command("xdg-open", file).Start()
	}
}

// Reveal shows the file in Finder / Explorer.
func Reveal(file string) error {
	switch runtime.GOOS {
	case "darwin":
		return exec.Command("open", "-R", file).Start()
	case "windows":
		return exec.Command("explorer", "/select,", file).Start()
	default:
		return exec.Command("xdg-open", filepath.Dir(file)).Start()
	}
}

// FixPath imports the login shell PATH on macOS, because GUI apps launched from Finder get a
// minimal PATH that lacks Homebrew / nvm / volta, so `git`, `node` and `npm` would not resolve.
func FixPath() {
	if runtime.GOOS != "darwin" {
		return
	}
	shell := os.Getenv("SHELL")
	if shell == "" {
		shell = "/bin/zsh"
	}
	cmd := exec.Command(shell, "-l", "-i", "-c", `printf "__AFPATH__%s__AFEND__" "$PATH"`)
	done := make(chan []byte, 1)
	go func() { out, _ := cmd.Output(); done <- out }()
	select {
	case out := <-done:
		s := string(out)
		if i := strings.Index(s, "__AFPATH__"); i >= 0 {
			s = s[i+10:]
			if j := strings.Index(s, "__AFEND__"); j >= 0 && s[:j] != "" {
				os.Setenv("PATH", s[:j]+string(os.PathListSeparator)+os.Getenv("PATH"))
			}
		}
	case <-time.After(4 * time.Second):
		if cmd.Process != nil {
			cmd.Process.Kill()
		}
	}
	for _, p := range []string{"/opt/homebrew/bin", "/usr/local/bin"} {
		if !strings.Contains(os.Getenv("PATH"), p) {
			os.Setenv("PATH", os.Getenv("PATH")+string(os.PathListSeparator)+p)
		}
	}
}
