package main

import (
	"errors"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"

	"astroforge/internal/astro"
	"astroforge/internal/fsutil"
)

type EntrySave struct {
	Collection string         `json:"collection"`
	Path       string         `json:"path"`
	Fields     map[string]any `json:"fields"`
	FieldOrder []string       `json:"fieldOrder"`
	Body       string         `json:"body"`
	BaseHash   string         `json:"baseHash"`
	Force      bool           `json:"force"`
}

type SaveResult struct {
	OK       bool   `json:"ok"`
	Conflict bool   `json:"conflict"`
	DiskRaw  string `json:"diskRaw"`
	NewRaw   string `json:"newRaw"`
	Hash     string `json:"hash"`
}

func (a *App) ListCollections(id string) ([]astro.Collection, error) {
	c, err := a.load(id)
	if err != nil {
		return nil, err
	}
	return a.siteDetail(c).Collections, nil
}

func (a *App) ListEntries(id, collection string) ([]astro.EntryRow, error) {
	c, err := a.load(id)
	if err != nil {
		return nil, err
	}
	col, err := c.collection(collection)
	if err != nil {
		return nil, err
	}
	rows, err := astro.ListEntries(c.root, col, c.info)
	if rows == nil {
		rows = []astro.EntryRow{}
	}
	return rows, err
}

func (a *App) GetEntry(id, collection, rel string) (astro.EntryData, error) {
	c, err := a.load(id)
	if err != nil {
		return astro.EntryData{}, err
	}
	col, err := c.collection(collection)
	if err != nil {
		return astro.EntryData{}, err
	}
	return astro.ReadEntry(c.root, rel, col, c.info)
}

func fieldTypes(col astro.Collection) map[string]string {
	t := map[string]string{}
	for _, f := range col.Fields {
		t[f.Name] = f.Type
	}
	return t
}

func (a *App) renderEntry(c siteCtx, req EntrySave) (string, []byte, error) {
	col, err := c.collection(req.Collection)
	if err != nil {
		return "", nil, err
	}
	full, err := fsutil.SafeJoin(c.root, req.Path)
	if err != nil {
		return "", nil, err
	}
	disk, _ := os.ReadFile(full)
	format := astroFormat(req.Path)
	out, err := astro.RenderEntry(string(disk), format, req.Fields, req.FieldOrder, req.Body, fieldTypes(col))
	return out, disk, err
}

func astroFormat(p string) string {
	switch strings.ToLower(filepath.Ext(p)) {
	case ".json":
		return "json"
	case ".yaml", ".yml":
		return "yaml"
	case ".mdx":
		return "mdx"
	}
	return "md"
}

// PreviewEntry returns the file content a save would produce (Developer mode raw preview).
func (a *App) PreviewEntry(id string, req EntrySave) (string, error) {
	c, err := a.load(id)
	if err != nil {
		return "", err
	}
	out, _, err := a.renderEntry(c, req)
	return out, err
}

// SaveEntry writes an entry. If the file changed on disk since it was opened and Force is not
// set, nothing is written and both versions are returned so the user can choose.
func (a *App) SaveEntry(id string, req EntrySave) (SaveResult, error) {
	c, err := a.load(id)
	if err != nil {
		return SaveResult{}, err
	}
	out, disk, err := a.renderEntry(c, req)
	if err != nil {
		return SaveResult{}, err
	}
	if !req.Force && req.BaseHash != "" && disk != nil && fsutil.Hash(disk) != req.BaseHash {
		return SaveResult{Conflict: true, DiskRaw: string(disk), NewRaw: out}, nil
	}
	full, _ := fsutil.SafeJoin(c.root, req.Path)
	if err := a.write(full, []byte(out)); err != nil {
		return SaveResult{}, err
	}
	return SaveResult{OK: true, Hash: fsutil.Hash([]byte(out)), NewRaw: out}, nil
}

// SetDraft flips the draft: line of an entry.
func (a *App) SetDraft(id, collection, rel string, draft bool) error {
	c, err := a.load(id)
	if err != nil {
		return err
	}
	col, err := c.collection(collection)
	if err != nil {
		return err
	}
	e, err := astro.ReadEntry(c.root, rel, col, c.info)
	if err != nil {
		return err
	}
	e.Fields["draft"] = draft
	order := append(e.FieldOrder, "draft")
	out, err := astro.RenderEntry(e.Raw, e.Format, e.Fields, order, e.Body, fieldTypes(col))
	if err != nil {
		return err
	}
	full, _ := fsutil.SafeJoin(c.root, rel)
	return a.write(full, []byte(out))
}

var slugRe = regexp.MustCompile(`[^a-z0-9]+`)

func Slugify(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	repl := strings.NewReplacer("ä", "a", "ö", "o", "ü", "u", "ß", "ss", "é", "e", "è", "e", "ê", "e", "á", "a", "à", "a", "ñ", "n", "ç", "c", "č", "c", "ć", "c", "š", "s", "ž", "z", "đ", "d", "ø", "o", "å", "a")
	s = slugRe.ReplaceAllString(repl.Replace(s), "-")
	return strings.Trim(s, "-")
}

func (a *App) CreateEntry(id, collection, title, slug, locale string) (string, error) {
	c, err := a.load(id)
	if err != nil {
		return "", err
	}
	col, err := c.collection(collection)
	if err != nil {
		return "", err
	}
	if col.Kind == "file" {
		return "", errors.New("entries of this collection live in a single file; edit that file directly")
	}
	if slug == "" {
		slug = Slugify(title)
	}
	slug = strings.Trim(path.Clean("/"+slug), "/")
	if slug == "" || slug == "." {
		return "", errors.New("please give the entry a title")
	}
	ext := astro.PreferredExt(c.root, col)
	rel := astro.EntryPath(c.root, col, c.info, slug, locale, ext)
	full, err := fsutil.SafeJoin(c.root, rel)
	if err != nil {
		return "", err
	}
	if fsutil.Exists(full) {
		return "", errors.New("an entry with this slug already exists")
	}
	vals, order := astro.DefaultFields(col.Fields, title)
	if len(col.Fields) == 0 {
		vals, order = map[string]any{"title": title}, []string{"title"}
	}
	body := ""
	if ext == ".md" || ext == ".mdx" || ext == ".mdoc" || ext == ".markdoc" {
		body = "\nStart writing here.\n"
	}
	out, err := astro.RenderEntry("", astroFormat(rel), vals, order, body, fieldTypes(col))
	if err != nil {
		return "", err
	}
	return rel, a.write(full, []byte(out))
}

func (a *App) DeleteEntry(id, rel string) error {
	c, err := a.load(id)
	if err != nil {
		return err
	}
	full, err := fsutil.SafeJoin(c.root, rel)
	if err != nil {
		return err
	}
	return os.Remove(full)
}

// CreateTranslation copies an entry into another locale's folder with the same slug.
func (a *App) CreateTranslation(id, collection, sourceRel, locale string) (string, error) {
	c, err := a.load(id)
	if err != nil {
		return "", err
	}
	col, err := c.collection(collection)
	if err != nil {
		return "", err
	}
	e, err := astro.ReadEntry(c.root, sourceRel, col, c.info)
	if err != nil {
		return "", err
	}
	rel := astro.EntryPath(c.root, col, c.info, e.Slug, locale, path.Ext(sourceRel))
	full, err := fsutil.SafeJoin(c.root, rel)
	if err != nil {
		return "", err
	}
	if fsutil.Exists(full) {
		return rel, nil
	}
	raw := e.Raw
	for _, k := range []string{"lang", "locale", "language"} {
		if v, ok := e.Fields[k].(string); ok && v == e.Locale {
			e.Fields[k] = locale
			if out, err := astro.RenderEntry(e.Raw, e.Format, e.Fields, e.FieldOrder, e.Body, fieldTypes(col)); err == nil {
				raw = out
			}
		}
	}
	return rel, a.write(full, []byte(raw))
}

func (a *App) GetContentConfigSource(id string) (string, error) {
	c, err := a.load(id)
	if err != nil {
		return "", err
	}
	if c.info.ContentConfig == "" {
		return "", nil
	}
	b, err := os.ReadFile(filepath.Join(c.root, filepath.FromSlash(c.info.ContentConfig)))
	return string(b), err
}

func (a *App) PreviewCollectionCode(id string, spec astro.CollectionSpec) string {
	legacy := false
	if c, err := a.load(id); err == nil {
		legacy = c.info.LegacyContent || (c.info.ContentConfig == "" && c.info.AstroMajor() > 0 && c.info.AstroMajor() < 5)
	}
	if spec.Name == "" {
		spec.Name = "myCollection"
	}
	if legacy {
		spec.Folder = "src/content/" + spec.Name
	}
	return astro.CollectionCode(spec, legacy)
}

func (a *App) CreateCollection(id string, spec astro.CollectionSpec) error {
	c, err := a.load(id)
	if err != nil {
		return err
	}
	return astro.CreateCollection(c.root, c.info, spec, a.write)
}

func (a *App) ListPages(id string) ([]astro.Page, error) {
	c, err := a.load(id)
	if err != nil {
		return nil, err
	}
	p := astro.ListPages(c.root, c.info)
	if p == nil {
		p = []astro.Page{}
	}
	return p, nil
}

func (a *App) ListConfigFiles(id string) ([]astro.ConfigFileInfo, error) {
	c, err := a.load(id)
	if err != nil {
		return nil, err
	}
	out := astro.ListConfigFiles(c.root, astro.LoadCollections(c.root, c.info))
	if out == nil {
		out = []astro.ConfigFileInfo{}
	}
	return out, nil
}

func (a *App) GetConfigFile(id, rel string) (astro.ConfigDoc, error) {
	c, err := a.load(id)
	if err != nil {
		return astro.ConfigDoc{}, err
	}
	return astro.ReadConfig(c.root, rel)
}

func (a *App) SaveConfigFile(id, rel, baseHash string, exports []astro.ConfigExport) (string, error) {
	c, err := a.load(id)
	if err != nil {
		return "", err
	}
	return astro.SaveConfig(c.root, rel, baseHash, exports, a.write)
}
