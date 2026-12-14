package astro

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"gopkg.in/yaml.v3"

	"astroforge/internal/fsutil"
)

var contentExts = map[string]string{".md": "md", ".mdx": "mdx", ".markdoc": "markdoc", ".mdoc": "markdoc", ".json": "json", ".yaml": "yaml", ".yml": "yaml"}

type EntryRow struct {
	Slug     string            `json:"slug"`
	Title    string            `json:"title"`
	Date     string            `json:"date"`
	Draft    bool              `json:"draft"`
	Path     string            `json:"path"`
	Locales  map[string]string `json:"locales"`
	Modified string            `json:"modified"`
}

type EntryData struct {
	Path         string            `json:"path"`
	Collection   string            `json:"collection"`
	Slug         string            `json:"slug"`
	Locale       string            `json:"locale"`
	Format       string            `json:"format"`
	Fields       map[string]any    `json:"fields"`
	FieldOrder   []string          `json:"fieldOrder"`
	Body         string            `json:"body"`
	HasBody      bool              `json:"hasBody"`
	Raw          string            `json:"raw"`
	Hash         string            `json:"hash"`
	Translations map[string]string `json:"translations"`
}

type parsedEntry struct {
	format   string
	fmNode   *yaml.Node // mapping node (md/yaml)
	fields   map[string]any
	order    []string
	body     string
	hasFM    bool
	crlf     bool
	jsonNode *JSNode
}

func splitFrontmatter(src string) (fm, body string, ok bool) {
	if !strings.HasPrefix(src, "---\n") && !strings.HasPrefix(src, "---\r\n") {
		return "", src, false
	}
	rest := src[strings.Index(src, "\n")+1:]
	pos := 0
	for {
		nl := strings.Index(rest[pos:], "\n")
		line := rest[pos:]
		if nl >= 0 {
			line = rest[pos : pos+nl]
		}
		if strings.TrimRight(line, "\r ") == "---" {
			fm = rest[:pos]
			if nl >= 0 {
				body = rest[pos+nl+1:]
			}
			return fm, body, true
		}
		if nl < 0 {
			return "", src, false
		}
		pos += nl + 1
	}
}

func parseEntry(src, format string) (*parsedEntry, error) {
	p := &parsedEntry{format: format, fields: map[string]any{}, crlf: strings.Contains(src, "\r\n")}
	switch format {
	case "json":
		n, _ := ParseValue(src, 0, true)
		if n.Kind != "object" {
			return p, errors.New("entry is not a JSON object")
		}
		p.jsonNode = n
		var m map[string]any
		if err := json.Unmarshal([]byte(src), &m); err != nil {
			return p, err
		}
		p.fields, p.order = m, n.Keys
	case "yaml":
		var doc yaml.Node
		if err := yaml.Unmarshal([]byte(src), &doc); err != nil {
			return p, err
		}
		p.fmNode = docMapping(&doc)
		p.fields, _ = NodeToAny(p.fmNode).(map[string]any)
		p.order = MappingKeys(p.fmNode)
	default:
		fm, body, ok := splitFrontmatter(src)
		p.body, p.hasFM = body, ok
		if ok {
			var doc yaml.Node
			if err := yaml.Unmarshal([]byte(fm), &doc); err != nil {
				return p, fmt.Errorf("front matter is not valid YAML: %w", err)
			}
			p.fmNode = docMapping(&doc)
			p.fields, _ = NodeToAny(p.fmNode).(map[string]any)
			p.order = MappingKeys(p.fmNode)
		}
	}
	if p.fields == nil {
		p.fields = map[string]any{}
	}
	return p, nil
}

func docMapping(doc *yaml.Node) *yaml.Node {
	if doc.Kind == yaml.DocumentNode && len(doc.Content) > 0 && doc.Content[0].Kind == yaml.MappingNode {
		return doc.Content[0]
	}
	return &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
}

func formatOf(p string) string { return contentExts[strings.ToLower(filepath.Ext(p))] }

// ListEntries lists the entries of a collection, grouping translations by slug.
func ListEntries(root string, c Collection, info ProjectInfo) ([]EntryRow, error) {
	if c.Kind == "file" {
		return listFileEntries(root, c)
	}
	dir := filepath.Join(root, filepath.FromSlash(c.Folder))
	locales := map[string]bool{}
	if c.Translatable {
		for _, l := range info.Locales {
			locales[l] = true
		}
	}
	rows := map[string]*EntryRow{}
	err := filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			if p != dir && (fsutil.SkipDirs[d.Name()] || strings.HasPrefix(d.Name(), "_")) {
				return filepath.SkipDir
			}
			return nil
		}
		format := formatOf(p)
		if format == "" || strings.HasPrefix(d.Name(), "_") {
			return nil
		}
		rel := fsutil.Rel(dir, p)
		slug := strings.TrimSuffix(rel, path.Ext(rel))
		locale := ""
		if c.Translatable {
			if i := strings.Index(slug, "/"); i > 0 && locales[slug[:i]] {
				locale, slug = slug[:i], slug[i+1:]
			} else {
				locale = info.DefaultLocale
			}
		}
		siteRel := fsutil.Rel(root, p)
		row := rows[slug]
		if row == nil {
			row = &EntryRow{Slug: slug, Locales: map[string]string{}}
			rows[slug] = row
		}
		if locale != "" {
			row.Locales[locale] = siteRel
		}
		// The default-locale version (or the first one seen) supplies the summary.
		if row.Path == "" || locale == info.DefaultLocale {
			data, _ := os.ReadFile(p)
			pe, _ := parseEntry(string(data), format)
			row.Path = siteRel
			row.Title = firstString(pe.fields, "title", "name", "heading", "label")
			row.Date = firstString(pe.fields, "pubDate", "date", "publishDate", "published", "pubdate", "createdAt", "updatedDate")
			row.Draft, _ = pe.fields["draft"].(bool)
			if st, err := d.Info(); err == nil {
				row.Modified = st.ModTime().Format(time.RFC3339)
			}
		}
		return nil
	})
	out := make([]EntryRow, 0, len(rows))
	for _, r := range rows {
		if r.Title == "" {
			r.Title = r.Slug
		}
		out = append(out, *r)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Date != out[j].Date {
			return out[i].Date > out[j].Date
		}
		return out[i].Slug < out[j].Slug
	})
	return out, err
}

func listFileEntries(root string, c Collection) ([]EntryRow, error) {
	full := filepath.Join(root, filepath.FromSlash(c.Folder))
	data, err := os.ReadFile(full)
	if err != nil {
		return nil, err
	}
	var v any
	if strings.HasSuffix(c.Folder, ".json") {
		json.Unmarshal(data, &v)
	} else {
		yaml.Unmarshal(data, &v)
	}
	var out []EntryRow
	add := func(id string, item any) {
		m, _ := item.(map[string]any)
		t := firstString(m, "title", "name", "label")
		if t == "" {
			t = id
		}
		out = append(out, EntryRow{Slug: id, Title: t, Path: c.Folder, Locales: map[string]string{}})
	}
	switch x := v.(type) {
	case []any:
		for i, it := range x {
			id := fmt.Sprint(i)
			if m, ok := it.(map[string]any); ok {
				if s := firstString(m, "id", "slug"); s != "" {
					id = s
				}
			}
			add(id, it)
		}
	case map[string]any:
		for _, k := range sortedKeys(x) {
			add(k, x[k])
		}
	}
	return out, nil
}

func firstString(m map[string]any, keys ...string) string {
	for _, k := range keys {
		if v, ok := m[k]; ok && v != nil {
			return fmt.Sprint(v)
		}
	}
	return ""
}

func ReadEntry(root, rel string, c Collection, info ProjectInfo) (EntryData, error) {
	full, err := fsutil.SafeJoin(root, rel)
	if err != nil {
		return EntryData{}, err
	}
	data, err := os.ReadFile(full)
	if err != nil {
		return EntryData{}, err
	}
	format := formatOf(full)
	pe, perr := parseEntry(string(data), format)
	e := EntryData{
		Path: rel, Collection: c.Name, Format: format, Fields: pe.fields, FieldOrder: pe.order,
		Body: pe.body, HasBody: format != "json" && format != "yaml", Raw: string(data), Hash: fsutil.Hash(data),
	}
	inner := strings.TrimPrefix(rel, c.Folder+"/")
	e.Slug = strings.TrimSuffix(inner, path.Ext(inner))
	if c.Translatable {
		if i := strings.Index(e.Slug, "/"); i > 0 && contains(info.Locales, e.Slug[:i]) {
			e.Locale, e.Slug = e.Slug[:i], e.Slug[i+1:]
		} else {
			e.Locale = info.DefaultLocale
		}
		e.Translations = map[string]string{}
		for _, l := range info.Locales {
			for _, cand := range translationCandidates(root, c, info, e.Slug, l) {
				if fsutil.Exists(filepath.Join(root, filepath.FromSlash(cand))) {
					e.Translations[l] = cand
					break
				}
			}
		}
	}
	return e, perr
}

func translationCandidates(root string, c Collection, info ProjectInfo, slug, locale string) []string {
	var out []string
	for _, ext := range []string{".md", ".mdx", ".mdoc", ".markdoc", ".json", ".yaml", ".yml"} {
		out = append(out, c.Folder+"/"+locale+"/"+slug+ext)
		if locale == info.DefaultLocale {
			out = append(out, c.Folder+"/"+slug+ext)
		}
	}
	return out
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

// RenderEntry produces the new file content for an edited entry, preserving untouched parts.
func RenderEntry(origRaw, format string, fields map[string]any, order []string, body string, types map[string]string) (string, error) {
	pe, err := parseEntry(origRaw, format)
	if err != nil && origRaw != "" {
		return "", err
	}
	// Keys in UI order: existing order first, then any new ones.
	seen := map[string]bool{}
	var keys []string
	for _, k := range append(append([]string{}, pe.order...), order...) {
		if !seen[k] {
			seen[k] = true
			keys = append(keys, k)
		}
	}
	for _, k := range sortedKeys(fields) {
		if !seen[k] {
			keys = append(keys, k)
		}
	}
	switch format {
	case "json":
		return renderJSON(fields, keys), nil
	case "yaml":
		m := pe.fmNode
		if m == nil {
			m = &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
		}
		MergeMapping(m, fields, keys, types)
		return EncodeYAML(m)
	}
	m := pe.fmNode
	if m == nil {
		m = &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
	}
	MergeMapping(m, fields, keys, types)
	fm := ""
	if len(m.Content) > 0 {
		fm, err = EncodeYAML(m)
		if err != nil {
			return "", err
		}
	}
	out := "---\n" + fm + "---\n" + body
	if pe.crlf {
		out = strings.ReplaceAll(strings.ReplaceAll(out, "\r\n", "\n"), "\n", "\r\n")
	}
	return out, nil
}

func renderJSON(fields map[string]any, keys []string) string {
	var b strings.Builder
	b.WriteString("{\n")
	first := true
	for _, k := range keys {
		v, ok := fields[k]
		if !ok || v == nil {
			continue
		}
		if !first {
			b.WriteString(",\n")
		}
		first = false
		kb, _ := json.Marshal(k)
		vb, _ := json.MarshalIndent(v, "  ", "  ")
		b.WriteString("  " + string(kb) + ": " + string(vb))
	}
	b.WriteString("\n}\n")
	return b.String()
}

// DefaultFields builds initial values for a new entry from the schema.
func DefaultFields(fields []Field, title string) (map[string]any, []string) {
	vals := map[string]any{}
	var order []string
	for _, f := range fields {
		var v any
		switch {
		case f.Name == "title" || f.Name == "name":
			v = title
		case f.Name == "draft" && f.Type == "boolean":
			v = true
		case f.Default != "" && f.Type != "json":
			v = f.Default
			if f.Type == "boolean" {
				v = f.Default == "true"
			}
		case f.Optional:
			continue
		case f.Type == "date":
			v = time.Now().Format("2006-01-02")
		case f.Type == "boolean":
			v = false
		case f.Type == "number":
			v = float64(0)
		case f.Type == "tags":
			v = []any{}
		case f.Type == "enum" && len(f.Options) > 0:
			v = f.Options[0]
		case f.Type == "json":
			continue
		default:
			v = ""
		}
		vals[f.Name] = v
		order = append(order, f.Name)
	}
	return vals, order
}

// EntryPath decides where a new entry lives.
func EntryPath(root string, c Collection, info ProjectInfo, slug, locale, ext string) string {
	if c.Translatable && locale != "" {
		// Follow the existing convention for the default locale (subfolder vs collection root).
		if locale == info.DefaultLocale && !fsutil.Exists(filepath.Join(root, filepath.FromSlash(c.Folder), locale)) {
			return c.Folder + "/" + slug + ext
		}
		return c.Folder + "/" + locale + "/" + slug + ext
	}
	return c.Folder + "/" + slug + ext
}

// PreferredExt picks the extension most used by existing entries.
func PreferredExt(root string, c Collection) string {
	counts := map[string]int{}
	filepath.WalkDir(filepath.Join(root, filepath.FromSlash(c.Folder)), func(p string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() && formatOf(p) != "" {
			counts[strings.ToLower(filepath.Ext(p))]++
		}
		return nil
	})
	best, n := "", 0
	for e, c := range counts {
		if c > n {
			best, n = e, c
		}
	}
	if best != "" {
		return best
	}
	if c.Kind == "data" {
		return ".json"
	}
	return ".md"
}

// inferFields guesses a schema from existing entries when no schema is declared.
func inferFields(root string, c Collection) []Field {
	type stat struct {
		f     Field
		count int
	}
	stats := map[string]*stat{}
	var order []string
	total := 0
	filepath.WalkDir(filepath.Join(root, filepath.FromSlash(c.Folder)), func(p string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() || total >= 50 {
			return nil
		}
		format := formatOf(p)
		if format == "" {
			return nil
		}
		data, _ := os.ReadFile(p)
		pe, err := parseEntry(string(data), format)
		if err != nil {
			return nil
		}
		total++
		for _, k := range pe.order {
			s := stats[k]
			if s == nil {
				s = &stat{f: Field{Name: k, Type: inferType(k, pe.fields[k], pe.fmNode)}}
				stats[k] = s
				order = append(order, k)
			}
			s.count++
		}
		return nil
	})
	var out []Field
	for _, k := range order {
		s := stats[k]
		s.f.Optional = s.count < total
		out = append(out, s.f)
	}
	return out
}

var imageExts = map[string]bool{".png": true, ".jpg": true, ".jpeg": true, ".gif": true, ".webp": true, ".avif": true, ".svg": true}

func inferType(key string, v any, mapping *yaml.Node) string {
	if mapping != nil {
		for i := 0; i+1 < len(mapping.Content); i += 2 {
			if mapping.Content[i].Value == key && mapping.Content[i+1].ShortTag() == "!!timestamp" {
				return "date"
			}
		}
	}
	switch x := v.(type) {
	case bool:
		return "boolean"
	case int64, float64:
		return "number"
	case []any:
		for _, it := range x {
			if _, ok := it.(string); !ok {
				return "json"
			}
		}
		return "tags"
	case string:
		if imageExts[strings.ToLower(path.Ext(x))] {
			return "image"
		}
		if len(x) > 120 || longTextNames[strings.ToLower(key)] {
			return "text"
		}
		return "string"
	}
	return "json"
}
