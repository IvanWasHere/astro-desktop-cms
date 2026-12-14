package astro

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

type CollectionSpec struct {
	Name         string  `json:"name"`
	Folder       string  `json:"folder"`
	EntryType    string  `json:"entryType"` // markdown | data
	Translatable bool    `json:"translatable"`
	Fields       []Field `json:"fields"`
}

var identRe = regexp.MustCompile(`^[A-Za-z_$][\w$]*$`)

func zodFor(f Field) string {
	var z string
	switch f.Type {
	case "text", "string":
		z = "z.string()"
	case "number":
		z = "z.number()"
	case "boolean":
		z = "z.boolean()"
	case "date":
		z = "z.coerce.date()"
	case "enum":
		var opts []string
		for _, o := range f.Options {
			opts = append(opts, quoteJS(o, '\''))
		}
		if len(opts) == 0 {
			opts = []string{"'a'"}
		}
		z = "z.enum([" + strings.Join(opts, ", ") + "])"
	case "tags":
		z = "z.array(z.string())"
	case "image":
		z = "image()"
	default:
		z = "z.any()"
	}
	if f.Default != "" {
		switch f.Type {
		case "number", "boolean":
			z += ".default(" + f.Default + ")"
		case "tags":
		default:
			z += ".default(" + quoteJS(f.Default, '\'') + ")"
		}
	} else if f.Optional {
		z += ".optional()"
	}
	return z
}

// CollectionCode renders the defineCollection(...) snippet for a spec.
func CollectionCode(spec CollectionSpec, legacy bool) string {
	usesImage := false
	var lines []string
	for _, f := range spec.Fields {
		if f.Name == "" {
			continue
		}
		if f.Type == "image" {
			usesImage = true
		}
		key := f.Name
		if !identRe.MatchString(key) {
			key = quoteJS(key, '\'')
		}
		lines = append(lines, fmt.Sprintf("    %s: %s,", key, zodFor(f)))
	}
	schemaHead := "z.object({"
	if usesImage {
		schemaHead = "({ image }) => z.object({"
	}
	var b strings.Builder
	fmt.Fprintf(&b, "const %s = defineCollection({\n", spec.Name)
	if legacy {
		t := "content"
		if spec.EntryType == "data" {
			t = "data"
		}
		fmt.Fprintf(&b, "  type: '%s',\n", t)
	} else {
		pattern := "**/*.{md,mdx}"
		if spec.EntryType == "data" {
			pattern = "**/*.{json,yaml,yml}"
		}
		fmt.Fprintf(&b, "  loader: glob({ pattern: '%s', base: './%s' }),\n", pattern, cleanRel(spec.Folder))
	}
	b.WriteString("  schema: " + schemaHead + "\n")
	for _, l := range lines {
		b.WriteString(l + "\n")
	}
	b.WriteString("  }),\n});\n")
	return b.String()
}

// CreateCollection writes the definition into the content config and creates the folder.
func CreateCollection(root string, info ProjectInfo, spec CollectionSpec, write func(string, []byte) error) error {
	if !identRe.MatchString(spec.Name) {
		return errors.New("collection name must be a valid identifier (letters, numbers, _)")
	}
	cfgRel, legacy := info.ContentConfig, info.LegacyContent
	if cfgRel == "" {
		legacy = info.AstroMajor() > 0 && info.AstroMajor() < 5
		cfgRel = "src/content.config.ts"
		if legacy {
			cfgRel = "src/content/config.ts"
		}
	}
	if legacy {
		spec.Folder = "src/content/" + spec.Name
	}
	if spec.Folder == "" {
		spec.Folder = "src/content/" + spec.Name
	}
	for _, c := range LoadCollections(root, info) {
		if c.Name == spec.Name {
			return errors.New("a collection named " + spec.Name + " already exists")
		}
	}
	code := CollectionCode(spec, legacy)
	full := filepath.Join(root, filepath.FromSlash(cfgRel))
	data, err := os.ReadFile(full)
	var src string
	if err != nil {
		src = "import { defineCollection, z } from 'astro:content';\n"
		if !legacy {
			src += "import { glob } from 'astro/loaders';\n"
		}
		src += "\n" + code + "\nexport const collections = { " + spec.Name + " };\n"
	} else {
		src = string(data)
		if !legacy && strings.Contains(code, "glob(") && !regexp.MustCompile(`\bglob\b[^;]*from\s*['"]astro/loaders['"]`).MatchString(src) {
			src = insertImport(src, "import { glob } from 'astro/loaders';")
		}
		if !regexp.MustCompile(`\bdefineCollection\b[^;]*from\s*['"]astro:content['"]`).MatchString(src) {
			src = insertImport(src, "import { defineCollection, z } from 'astro:content';")
		}
		loc := collectionsRe.FindStringIndex(src)
		if loc == nil {
			src = strings.TrimRight(src, "\n") + "\n\n" + code + "\nexport const collections = { " + spec.Name + " };\n"
		} else {
			obj, _ := ParseValue(src, loc[1], true)
			if obj.Kind != "object" {
				return errors.New("could not understand `export const collections` in " + cfgRel)
			}
			closeIdx := obj.End - 1
			inner := src[obj.Start+1 : closeIdx]
			end := trimRightWS(src, obj.Start+1, closeIdx)
			ins := " " + spec.Name
			if strings.Contains(inner, "\n") {
				ins = "\n  " + spec.Name + ","
			}
			if strings.TrimSpace(inner) != "" && src[end-1] != ',' {
				ins = "," + ins
			}
			if !strings.Contains(inner, "\n") {
				ins += " "
				src = src[:end] + ins + src[closeIdx:]
				src = strings.Replace(src, "{  ", "{ ", 1)
			} else {
				src = src[:end] + ins + src[end:]
			}
			// Put the definition right before the collections export.
			at := loc[0]
			src = src[:at] + code + "\n" + src[at:]
		}
	}
	if err := write(full, []byte(src)); err != nil {
		return err
	}
	dir := filepath.Join(root, filepath.FromSlash(spec.Folder))
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	if spec.Translatable && info.DefaultLocale != "" {
		for _, l := range info.Locales {
			os.MkdirAll(filepath.Join(dir, l), 0o755)
		}
	}
	return nil
}

func insertImport(src, line string) string {
	re := regexp.MustCompile(`(?m)^import[^\n]*\n`)
	all := re.FindAllStringIndex(src, -1)
	if len(all) == 0 {
		return line + "\n" + src
	}
	at := all[len(all)-1][1]
	return src[:at] + line + "\n" + src[at:]
}
