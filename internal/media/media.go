// Package media lists, inspects and imports media files and finds where they are used.
package media

import (
	"bytes"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	_ "golang.org/x/image/webp"

	"astroforge/internal/fsutil"
)

type File struct {
	Path     string   `json:"path"`
	Name     string   `json:"name"`
	Folder   string   `json:"folder"`
	Root     string   `json:"root"`
	Kind     string   `json:"kind"` // image | video | audio | font | document | other
	Size     int64    `json:"size"`
	Width    int      `json:"width"`
	Height   int      `json:"height"`
	Modified string   `json:"modified"`
	URL      string   `json:"url"`
	UsedIn   []string `json:"usedIn"`
}

var kinds = map[string]string{
	".png": "image", ".jpg": "image", ".jpeg": "image", ".gif": "image", ".webp": "image", ".avif": "image", ".svg": "image", ".ico": "image",
	".mp4": "video", ".webm": "video", ".mov": "video",
	".mp3": "audio", ".wav": "audio", ".ogg": "audio",
	".woff": "font", ".woff2": "font", ".ttf": "font", ".otf": "font",
	".pdf": "document", ".zip": "document", ".txt": "document",
}

var sourceExts = map[string]bool{".md": true, ".mdx": true, ".mdoc": true, ".markdoc": true, ".astro": true, ".ts": true, ".tsx": true, ".js": true, ".jsx": true, ".mjs": true, ".json": true, ".yaml": true, ".yml": true, ".css": true, ".scss": true, ".html": true, ".vue": true, ".svelte": true}

func List(root string, roots []string, base string) ([]File, error) {
	var out []File
	for _, r := range roots {
		dir := filepath.Join(root, filepath.FromSlash(r))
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
			if strings.HasPrefix(d.Name(), ".") {
				return nil
			}
			ext := strings.ToLower(filepath.Ext(p))
			kind := kinds[ext]
			if kind == "" {
				if r != "public" {
					return nil // only obvious media from src folders
				}
				kind = "other"
			}
			rel := fsutil.Rel(root, p)
			st, _ := d.Info()
			f := File{Path: rel, Name: d.Name(), Folder: path.Dir(rel), Root: r, Kind: kind, Size: st.Size(), Modified: st.ModTime().Format(time.RFC3339)}
			if r == "public" {
				f.URL = strings.TrimRight(base, "/") + "/" + fsutil.Rel(dir, p)
			}
			if kind == "image" {
				f.Width, f.Height = dimensions(p, ext)
			}
			out = append(out, f)
			return nil
		})
	}
	findUsage(root, out)
	sort.Slice(out, func(i, j int) bool { return out[i].Modified > out[j].Modified })
	return out, nil
}

var (
	svgW  = regexp.MustCompile(`<svg[^>]*\swidth="([\d.]+)`)
	svgH  = regexp.MustCompile(`<svg[^>]*\sheight="([\d.]+)`)
	svgVB = regexp.MustCompile(`viewBox="[\d.\-]+[ ,]+[\d.\-]+[ ,]+([\d.]+)[ ,]+([\d.]+)"`)
)

func dimensions(p, ext string) (int, int) {
	if ext == ".svg" {
		data, _ := os.ReadFile(p)
		if len(data) > 4096 {
			data = data[:4096]
		}
		w, h := 0.0, 0.0
		if m := svgW.FindSubmatch(data); m != nil {
			w, _ = strconv.ParseFloat(string(m[1]), 64)
		}
		if m := svgH.FindSubmatch(data); m != nil {
			h, _ = strconv.ParseFloat(string(m[1]), 64)
		}
		if (w == 0 || h == 0) && svgVB.Match(data) {
			m := svgVB.FindSubmatch(data)
			w, _ = strconv.ParseFloat(string(m[1]), 64)
			h, _ = strconv.ParseFloat(string(m[2]), 64)
		}
		return int(w), int(h)
	}
	fh, err := os.Open(p)
	if err != nil {
		return 0, 0
	}
	defer fh.Close()
	cfg, _, err := image.DecodeConfig(fh)
	if err != nil {
		return 0, 0
	}
	return cfg.Width, cfg.Height
}

// findUsage cross-references every source file for each media file name.
func findUsage(root string, files []File) {
	type src struct {
		rel  string
		data []byte
	}
	var corpus []src
	scan := func(dir string) {
		filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if d.IsDir() {
				if fsutil.SkipDirs[d.Name()] || d.Name() == "public" && p != dir {
					return filepath.SkipDir
				}
				return nil
			}
			if sourceExts[strings.ToLower(filepath.Ext(p))] {
				if st, _ := d.Info(); st != nil && st.Size() < 2<<20 {
					data, _ := os.ReadFile(p)
					corpus = append(corpus, src{fsutil.Rel(root, p), data})
				}
			}
			return nil
		})
	}
	scan(filepath.Join(root, "src"))
	entries, _ := os.ReadDir(root)
	for _, e := range entries {
		if !e.IsDir() && sourceExts[strings.ToLower(filepath.Ext(e.Name()))] && e.Name() != "package.json" && !strings.HasSuffix(e.Name(), "lock.json") {
			data, _ := os.ReadFile(filepath.Join(root, e.Name()))
			corpus = append(corpus, src{e.Name(), data})
		}
	}
	for i := range files {
		needle := []byte(files[i].Name)
		files[i].UsedIn = []string{}
		for _, c := range corpus {
			if bytes.Contains(c.data, needle) {
				files[i].UsedIn = append(files[i].UsedIn, c.rel)
			}
		}
	}
}

// UniquePath returns a path in dir for name that does not overwrite an existing file.
func UniquePath(dir, name string) string {
	name = sanitize(name)
	ext := filepath.Ext(name)
	stem := strings.TrimSuffix(name, ext)
	p := filepath.Join(dir, name)
	for i := 1; fsutil.Exists(p); i++ {
		p = filepath.Join(dir, fmt.Sprintf("%s-%d%s", stem, i, ext))
	}
	return p
}

var unsafeChars = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

func sanitize(name string) string {
	name = strings.ToLower(strings.TrimSpace(filepath.Base(name)))
	name = unsafeChars.ReplaceAllString(name, "-")
	name = strings.Trim(name, "-")
	if name == "" || name == "." {
		name = "file"
	}
	return name
}
