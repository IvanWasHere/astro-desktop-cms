package main

import (
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"astroforge/internal/astro"
	"astroforge/internal/fsutil"
	"astroforge/internal/gitsvc"
	"astroforge/internal/proc"
	"astroforge/internal/registry"
)

type SiteCard struct {
	Site         registry.Site `json:"site"`
	Exists       bool          `json:"exists"`
	AstroVersion string        `json:"astroVersion"`
	IsRepo       bool          `json:"isRepo"`
	Branch       string        `json:"branch"`
	ChangedFiles int           `json:"changedFiles"`
	EntryCount   int           `json:"entryCount"`
	MediaCount   int           `json:"mediaCount"`
	DevStatus    string        `json:"devStatus"`
	Error        string        `json:"error"`
}

type FolderInspection struct {
	Path          string `json:"path"`
	IsAstro       bool   `json:"isAstro"`
	Name          string `json:"name"`
	HasGit        bool   `json:"hasGit"`
	SuggestedMode string `json:"suggestedMode"`
	AstroVersion  string `json:"astroVersion"`
	Collections   int    `json:"collections"`
	Error         string `json:"error"`
}

type SiteDetail struct {
	Site        registry.Site      `json:"site"`
	Project     astro.ProjectInfo  `json:"project"`
	Git         gitsvc.Status      `json:"git"`
	Collections []astro.Collection `json:"collections"`
	Dev         proc.Info          `json:"dev"`
}

func (a *App) ListSites() []SiteCard {
	var out []SiteCard
	for _, s := range a.reg.List() {
		c := SiteCard{Site: s, DevStatus: a.procs.Info(s.ID).Status}
		info, err := astro.Detect(s.Path)
		if err != nil {
			c.Error = "Folder not found or not an Astro project"
			out = append(out, c)
			continue
		}
		c.Exists = true
		c.AstroVersion = info.AstroVersion
		g := gitsvc.GetStatus(s.Path)
		c.IsRepo, c.Branch, c.ChangedFiles = g.IsRepo, g.Branch, len(g.Files)
		for _, col := range astro.LoadCollections(s.Path, info) {
			if col.Kind != "file" {
				c.EntryCount += countFiles(filepath.Join(s.Path, filepath.FromSlash(col.Folder)), func(n string) bool {
					switch strings.ToLower(filepath.Ext(n)) {
					case ".md", ".mdx", ".mdoc", ".markdoc", ".json", ".yaml", ".yml":
						return true
					}
					return false
				})
			}
		}
		for _, r := range s.MediaRoots {
			c.MediaCount += countFiles(filepath.Join(s.Path, filepath.FromSlash(r)), func(n string) bool { return !strings.HasPrefix(n, ".") })
		}
		out = append(out, c)
	}
	if out == nil {
		out = []SiteCard{}
	}
	return out
}

func countFiles(dir string, keep func(string) bool) int {
	n := 0
	filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			if fsutil.SkipDirs[d.Name()] {
				return filepath.SkipDir
			}
			return nil
		}
		if keep(d.Name()) {
			n++
		}
		return nil
	})
	return n
}

// PickFolder opens the native folder picker.
func (a *App) PickFolder() (string, error) {
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{Title: "Choose your Astro site folder", CanCreateDirectories: false})
}

func (a *App) InspectFolder(path string) FolderInspection {
	r := FolderInspection{Path: path}
	info, err := astro.Detect(path)
	if err != nil {
		r.Error = "This folder doesn't contain an astro.config file. Pick the folder at the root of your Astro project."
		return r
	}
	r.IsAstro = true
	r.Name = info.Name
	if r.Name == "" {
		r.Name = filepath.Base(path)
	}
	r.Name = prettyName(r.Name)
	r.HasGit = info.HasGit
	r.AstroVersion = info.AstroVersion
	r.Collections = len(astro.LoadCollections(path, info))
	r.SuggestedMode = "editor"
	if info.HasGit {
		r.SuggestedMode = "developer"
	}
	return r
}

func prettyName(s string) string {
	s = strings.TrimPrefix(s, "@")
	if i := strings.LastIndex(s, "/"); i >= 0 {
		s = s[i+1:]
	}
	words := strings.FieldsFunc(s, func(r rune) bool { return r == '-' || r == '_' || r == ' ' })
	for i, w := range words {
		if w != "" {
			words[i] = strings.ToUpper(w[:1]) + w[1:]
		}
	}
	return strings.Join(words, " ")
}

func (a *App) AddSite(path, name, mode string) (registry.Site, error) {
	if _, err := astro.Detect(path); err != nil {
		return registry.Site{}, err
	}
	return a.reg.Add(registry.Site{Name: name, Path: path, Mode: mode})
}

func (a *App) UpdateSite(s registry.Site) error { return a.reg.Update(s) }

func (a *App) RemoveSite(id string) error {
	a.procs.Stop(id)
	return a.reg.Remove(id)
}

// OpenSite loads everything needed to show a site and starts watching its folder.
func (a *App) OpenSite(id string) (SiteDetail, error) {
	c, err := a.load(id)
	if err != nil {
		return SiteDetail{}, err
	}
	a.watchSite(id, c.root)
	return a.siteDetail(c), nil
}

func (a *App) GetSiteDetail(id string) (SiteDetail, error) {
	c, err := a.load(id)
	if err != nil {
		return SiteDetail{}, err
	}
	return a.siteDetail(c), nil
}

func (a *App) siteDetail(c siteCtx) SiteDetail {
	cols := astro.LoadCollections(c.root, c.info)
	for i := range cols {
		if rows, err := astro.ListEntries(c.root, cols[i], c.info); err == nil {
			cols[i].EntryCount = len(rows)
		}
	}
	if cols == nil {
		cols = []astro.Collection{}
	}
	return SiteDetail{Site: c.site, Project: c.info, Git: gitsvc.GetStatus(c.root), Collections: cols, Dev: a.procs.Info(c.site.ID)}
}

func (a *App) OpenInEditor(id, rel string) error {
	c, err := a.load(id)
	if err != nil {
		return err
	}
	full, err := fsutil.SafeJoin(c.root, rel)
	if err != nil {
		return err
	}
	return fsutil.OpenInEditor(full)
}

func (a *App) RevealInFolder(id, rel string) error {
	c, err := a.load(id)
	if err != nil {
		return err
	}
	full, err := fsutil.SafeJoin(c.root, rel)
	if err != nil {
		return err
	}
	return fsutil.Reveal(full)
}

func (a *App) OpenURL(url string) { runtime.BrowserOpenURL(a.ctx, url) }

func (a *App) ReadSiteFile(id, rel string) (string, error) {
	c, err := a.load(id)
	if err != nil {
		return "", err
	}
	full, err := fsutil.SafeJoin(c.root, rel)
	if err != nil {
		return "", err
	}
	b, err := os.ReadFile(full)
	return string(b), err
}
