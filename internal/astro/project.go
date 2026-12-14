package astro

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"astroforge/internal/fsutil"
)

type ProjectInfo struct {
	Name           string   `json:"name"`
	AstroVersion   string   `json:"astroVersion"`
	ConfigFile     string   `json:"configFile"`
	ContentConfig  string   `json:"contentConfig"`
	LegacyContent  bool     `json:"legacyContent"`
	Base           string   `json:"base"`
	SiteURL        string   `json:"siteUrl"`
	Locales        []string `json:"locales"`
	DefaultLocale  string   `json:"defaultLocale"`
	PackageManager string   `json:"packageManager"`
	HasNodeModules bool     `json:"hasNodeModules"`
	HasGit         bool     `json:"hasGit"`
}

var configNames = []string{"astro.config.mjs", "astro.config.ts", "astro.config.js", "astro.config.mts", "astro.config.cjs"}

func FindAstroConfig(root string) string {
	for _, n := range configNames {
		if fsutil.Exists(filepath.Join(root, n)) {
			return n
		}
	}
	return ""
}

func FindContentConfig(root string) (rel string, legacy bool) {
	for _, ext := range []string{"ts", "mts", "js", "mjs"} {
		if p := "src/content.config." + ext; fsutil.Exists(filepath.Join(root, p)) {
			return p, false
		}
	}
	for _, ext := range []string{"ts", "mts", "js", "mjs"} {
		if p := "src/content/config." + ext; fsutil.Exists(filepath.Join(root, p)) {
			return p, true
		}
	}
	return "", false
}

var (
	baseRe    = regexp.MustCompile(`\bbase\s*:\s*['"]([^'"]*)['"]`)
	siteRe    = regexp.MustCompile(`\bsite\s*:\s*['"]([^'"]*)['"]`)
	defLocRe  = regexp.MustCompile(`defaultLocale\s*:\s*['"]([^'"]+)['"]`)
	i18nRe    = regexp.MustCompile(`\bi18n\s*:\s*\{`)
	localesRe = regexp.MustCompile(`\blocales\s*:\s*\[`)
)

func Detect(root string) (ProjectInfo, error) {
	info := ProjectInfo{}
	info.ConfigFile = FindAstroConfig(root)
	if info.ConfigFile == "" {
		return info, errors.New("no astro.config.* found in this folder")
	}
	info.ContentConfig, info.LegacyContent = FindContentConfig(root)
	info.HasNodeModules = fsutil.Exists(filepath.Join(root, "node_modules"))
	info.HasGit = fsutil.Exists(filepath.Join(root, ".git"))
	info.PackageManager = detectPM(root)

	var pkg struct {
		Name            string            `json:"name"`
		Dependencies    map[string]string `json:"dependencies"`
		DevDependencies map[string]string `json:"devDependencies"`
	}
	if data, err := os.ReadFile(filepath.Join(root, "package.json")); err == nil {
		json.Unmarshal(data, &pkg)
	}
	info.Name = pkg.Name
	if data, err := os.ReadFile(filepath.Join(root, "node_modules", "astro", "package.json")); err == nil {
		var p struct{ Version string }
		json.Unmarshal(data, &p)
		info.AstroVersion = p.Version
	}
	if info.AstroVersion == "" {
		v := pkg.Dependencies["astro"]
		if v == "" {
			v = pkg.DevDependencies["astro"]
		}
		info.AstroVersion = strings.TrimLeft(v, "^~>=")
	}

	src, _ := os.ReadFile(filepath.Join(root, info.ConfigFile))
	s := string(src)
	if m := baseRe.FindStringSubmatch(s); m != nil {
		info.Base = m[1]
	}
	if m := siteRe.FindStringSubmatch(s); m != nil {
		info.SiteURL = m[1]
	}
	if loc := i18nRe.FindStringIndex(s); loc != nil {
		open := loc[1] - 1
		if close := matchBracket(s, open); close > 0 {
			block := s[open : close+1]
			if m := defLocRe.FindStringSubmatch(block); m != nil {
				info.DefaultLocale = m[1]
			}
			if l := localesRe.FindStringIndex(block); l != nil {
				arr, _ := ParseValue(block, l[1]-1, false)
				if arr.Kind == "array" {
					for _, it := range arr.Items {
						switch it.Kind {
						case "string":
							info.Locales = append(info.Locales, it.Str)
						case "object":
							if p := it.Prop("path"); p != nil && p.Kind == "string" {
								info.Locales = append(info.Locales, p.Str)
							}
						}
					}
				}
			}
		}
	}
	if info.DefaultLocale == "" && len(info.Locales) > 0 {
		info.DefaultLocale = info.Locales[0]
	}
	return info, nil
}

func detectPM(root string) string {
	switch {
	case fsutil.Exists(filepath.Join(root, "pnpm-lock.yaml")):
		return "pnpm"
	case fsutil.Exists(filepath.Join(root, "yarn.lock")):
		return "yarn"
	case fsutil.Exists(filepath.Join(root, "bun.lockb")), fsutil.Exists(filepath.Join(root, "bun.lock")):
		return "bun"
	}
	return "npm"
}

// AstroMajor returns the major version number, or 0 if unknown.
func (p ProjectInfo) AstroMajor() int {
	v := p.AstroVersion
	n := 0
	for i := 0; i < len(v) && v[i] >= '0' && v[i] <= '9'; i++ {
		n = n*10 + int(v[i]-'0')
	}
	return n
}
