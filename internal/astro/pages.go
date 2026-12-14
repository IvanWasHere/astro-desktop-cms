package astro

import (
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	"astroforge/internal/fsutil"
)

type Page struct {
	Title  string `json:"title"`
	File   string `json:"file"`
	URL    string `json:"url"`
	Locale string `json:"locale"`
	Type   string `json:"type"` // Page | Dynamic | Endpoint
}

var (
	titleTagRe  = regexp.MustCompile(`(?is)<title>\s*([^<{]+?)\s*</title>`)
	titlePropRe = regexp.MustCompile(`\btitle\s*=\s*(?:"([^"]+)"|'([^']+)'|\{\s*["'\x60]([^"'\x60]+)["'\x60]\s*\})`)
	fmTitleRe   = regexp.MustCompile(`(?m)^title:\s*["']?(.+?)["']?\s*$`)
)

var pageExts = map[string]bool{".astro": true, ".md": true, ".mdx": true, ".html": true, ".ts": true, ".js": true, ".mjs": true}

func ListPages(root string, info ProjectInfo) []Page {
	dir := filepath.Join(root, "src", "pages")
	locales := map[string]bool{}
	for _, l := range info.Locales {
		locales[l] = true
	}
	base := strings.TrimRight(info.Base, "/")
	var out []Page
	filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		name := d.Name()
		if d.IsDir() {
			if strings.HasPrefix(name, "_") && p != dir {
				return filepath.SkipDir
			}
			return nil
		}
		ext := strings.ToLower(filepath.Ext(name))
		if !pageExts[ext] || strings.HasPrefix(name, "_") || strings.HasSuffix(name, ".d.ts") {
			return nil
		}
		rel := fsutil.Rel(dir, p)
		route := strings.TrimSuffix(rel, path.Ext(rel))
		pg := Page{File: "src/pages/" + rel, Type: "Page"}
		if ext == ".ts" || ext == ".js" || ext == ".mjs" {
			pg.Type = "Endpoint"
		}
		if strings.Contains(route, "[") {
			if pg.Type != "Endpoint" {
				pg.Type = "Dynamic"
			}
		}
		if route == "index" {
			route = ""
		} else {
			route = strings.TrimSuffix(route, "/index")
		}
		if first := strings.SplitN(route, "/", 2)[0]; locales[first] {
			pg.Locale = first
		} else if len(locales) > 0 {
			pg.Locale = info.DefaultLocale
		}
		pg.URL = base + "/" + route
		if pg.URL == "" {
			pg.URL = "/"
		}
		if pg.Type == "Page" && ext != ".ts" && ext != ".js" && route != "" && !strings.Contains(path.Base(route), ".") {
			pg.URL += "/"
		}
		data, _ := os.ReadFile(p)
		s := string(data)
		if m := titleTagRe.FindStringSubmatch(s); m != nil {
			pg.Title = strings.TrimSpace(m[1])
		} else if m := titlePropRe.FindStringSubmatch(s); m != nil {
			pg.Title = m[1] + m[2] + m[3]
		} else if (ext == ".md" || ext == ".mdx") && fmTitleRe.MatchString(s) {
			pg.Title = fmTitleRe.FindStringSubmatch(s)[1]
		}
		if pg.Title == "" {
			base := path.Base(strings.TrimSuffix(rel, path.Ext(rel)))
			if strings.HasPrefix(base, "[") {
				parent := path.Base(path.Dir(rel))
				if parent == "." {
					parent = "Site"
				}
				pg.Title = humanize(parent) + " · " + base
			} else {
				pg.Title = humanize(base)
			}
		}
		out = append(out, pg)
		return nil
	})
	sort.Slice(out, func(i, j int) bool { return out[i].URL < out[j].URL })
	return out
}

func humanize(s string) string {
	if s == "index" {
		return "Home"
	}
	s = strings.NewReplacer("-", " ", "_", " ").Replace(s)
	if s == "" {
		return s
	}
	return strings.ToUpper(s[:1]) + s[1:]
}
