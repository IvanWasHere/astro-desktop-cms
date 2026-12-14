package main

import (
	"encoding/base64"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"astroforge/internal/fsutil"
	"astroforge/internal/media"
)

func (a *App) ListMedia(id string) ([]media.File, error) {
	c, err := a.load(id)
	if err != nil {
		return nil, err
	}
	out, err := media.List(c.root, c.site.MediaRoots, c.info.Base)
	if out == nil {
		out = []media.File{}
	}
	return out, err
}

// ListMediaFolders returns every folder under the media roots, for the upload target picker.
func (a *App) ListMediaFolders(id string) ([]string, error) {
	c, err := a.load(id)
	if err != nil {
		return nil, err
	}
	out := []string{}
	for _, r := range c.site.MediaRoots {
		dir := filepath.Join(c.root, filepath.FromSlash(r))
		os.MkdirAll(dir, 0o755)
		filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
			if err == nil && d.IsDir() {
				if fsutil.SkipDirs[d.Name()] {
					return filepath.SkipDir
				}
				out = append(out, fsutil.Rel(c.root, p))
			}
			return nil
		})
	}
	return out, nil
}

func (a *App) mediaTarget(c siteCtx, folder string) (string, error) {
	ok := false
	for _, r := range c.site.MediaRoots {
		if folder == r || strings.HasPrefix(folder, r+"/") {
			ok = true
		}
	}
	if !ok {
		return "", errors.New("uploads must go inside a media folder")
	}
	return fsutil.SafeJoin(c.root, folder)
}

// UploadMedia stores a file dropped onto the window (sent as base64).
func (a *App) UploadMedia(id, folder, name, b64 string) (string, error) {
	c, err := a.load(id)
	if err != nil {
		return "", err
	}
	dir, err := a.mediaTarget(c, folder)
	if err != nil {
		return "", err
	}
	if i := strings.Index(b64, ","); i >= 0 && strings.HasPrefix(b64, "data:") {
		b64 = b64[i+1:]
	}
	data, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return "", err
	}
	full := media.UniquePath(dir, name)
	if err := a.write(full, data); err != nil {
		return "", err
	}
	return fsutil.Rel(c.root, full), nil
}

// ImportMedia opens the native file picker and copies the chosen files into folder.
func (a *App) ImportMedia(id, folder string) ([]string, error) {
	c, err := a.load(id)
	if err != nil {
		return nil, err
	}
	dir, err := a.mediaTarget(c, folder)
	if err != nil {
		return nil, err
	}
	files, err := runtime.OpenMultipleFilesDialog(a.ctx, runtime.OpenDialogOptions{Title: "Add media"})
	if err != nil {
		return nil, err
	}
	var out []string
	for _, f := range files {
		full := media.UniquePath(dir, filepath.Base(f))
		if err := copyFile(f, full); err != nil {
			return out, err
		}
		out = append(out, fsutil.Rel(c.root, full))
	}
	return out, nil
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	os.MkdirAll(filepath.Dir(dst), 0o755)
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}

func (a *App) DeleteMedia(id, rel string) error {
	c, err := a.load(id)
	if err != nil {
		return err
	}
	if _, err := a.mediaTarget(c, filepath.ToSlash(filepath.Dir(rel))); err != nil {
		return err
	}
	full, err := fsutil.SafeJoin(c.root, rel)
	if err != nil {
		return err
	}
	return os.Remove(full)
}
