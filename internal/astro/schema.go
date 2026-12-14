package astro

import (
	"bytes"
	"encoding/json"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// Field is one schema field. Type is one of:
// string, text, number, boolean, date, enum, tags, image, reference, json
type Field struct {
	Name     string   `json:"name"`
	Type     string   `json:"type"`
	Optional bool     `json:"optional"`
	Default  string   `json:"default"`
	Options  []string `json:"options"`
	Code     string   `json:"code"`
}

type Collection struct {
	Name         string  `json:"name"`
	Folder       string  `json:"folder"`
	Kind         string  `json:"kind"` // content | data | file
	Pattern      string  `json:"pattern"`
	Fields       []Field `json:"fields"`
	SchemaSource string  `json:"schemaSource"` // json-schema | config | inferred | none
	SchemaCode   string  `json:"schemaCode"`
	Translatable bool    `json:"translatable"`
	EntryCount   int     `json:"entryCount"`
}

var (
	defineRe      = regexp.MustCompile(`([A-Za-z_$][\w$]*)\s*[:=]\s*defineCollection\s*\(`)
	collectionsRe = regexp.MustCompile(`export\s+const\s+collections\s*(?::[^=]+)?=\s*`)
	globBaseRe    = regexp.MustCompile(`base\s*:\s*['"]([^'"]+)['"]`)
	globPatRe     = regexp.MustCompile(`pattern\s*:\s*(['"][^'"]+['"]|\[[^\]]*\])`)
	fileLoaderRe  = regexp.MustCompile(`\bfile\s*\(\s*['"]([^'"]+)['"]`)
	zodObjectRe   = regexp.MustCompile(`z\s*\.\s*object\s*\(`)
	defaultRe     = regexp.MustCompile(`\.default\(\s*([^)]*?)\s*\)`)
	maxRe         = regexp.MustCompile(`\.max\(\s*(\d+)`)
)

var longTextNames = map[string]bool{"description": true, "excerpt": true, "summary": true, "abstract": true, "bio": true, "intro": true, "body": true, "content": true, "lead": true, "subtitle": false}

// ParseContentConfig extracts collection definitions from content.config.ts source.
func ParseContentConfig(src string, legacy bool) []Collection {
	defs := map[string]Collection{}
	var order []string
	for _, m := range defineRe.FindAllStringSubmatchIndex(src, -1) {
		varName := src[m[2]:m[3]]
		open := m[1] - 1
		close := matchBracket(src, open)
		if close < 0 {
			continue
		}
		arg, _ := ParseValue(src, open+1, false)
		c := Collection{Name: varName, Kind: "content"}
		if arg.Kind == "object" {
			if t := arg.Prop("type"); t != nil && t.Kind == "string" && t.Str == "data" {
				c.Kind = "data"
			}
			if l := arg.Prop("loader"); l != nil {
				lc := l.Text(src)
				if strings.Contains(lc, "glob(") {
					if bm := globBaseRe.FindStringSubmatch(lc); bm != nil {
						c.Folder = cleanRel(bm[1])
					}
					if pm := globPatRe.FindStringSubmatch(lc); pm != nil {
						c.Pattern = strings.Trim(pm[1], `'"`)
						if !strings.Contains(c.Pattern, "md") && !strings.Contains(c.Pattern, "*.*") {
							c.Kind = "data"
						}
					}
				} else if fm := fileLoaderRe.FindStringSubmatch(lc); fm != nil {
					c.Kind = "file"
					c.Folder = cleanRel(fm[1])
				} else {
					c.Kind = "file"
					c.Folder = ""
				}
			}
			if sch := arg.Prop("schema"); sch != nil {
				code := sch.Text(src)
				if sch.Kind == "code" && regexp.MustCompile(`^[A-Za-z_$][\w$]*$`).MatchString(code) {
					// schema: mySchema -> find its definition
					if dm := regexp.MustCompile(`(?:const|let)\s+` + regexp.QuoteMeta(code) + `\s*=\s*`).FindStringIndex(src); dm != nil {
						n, _ := ParseValue(src, dm[1], true)
						code = n.Text(src)
					}
				}
				c.SchemaCode = code
				c.Fields = fieldsFromZod(code)
				if len(c.Fields) > 0 {
					c.SchemaSource = "config"
				}
			}
		}
		if legacy && c.Folder == "" {
			c.Folder = "src/content/" + varName
		}
		defs[varName] = c
		order = append(order, varName)
	}

	// Map export names to definitions: export const collections = { blog, docs: docsCollection }
	var out []Collection
	if loc := collectionsRe.FindStringIndex(src); loc != nil {
		obj, _ := ParseValue(src, loc[1], true)
		if obj.Kind == "object" {
			for i, key := range obj.Keys {
				ref := strings.TrimSpace(obj.Props[i].Text(src))
				c, ok := defs[ref]
				if !ok {
					c, ok = defs[key]
				}
				if !ok {
					continue
				}
				c.Name = key
				if legacy && c.Folder == "src/content/"+ref {
					c.Folder = "src/content/" + key
				}
				out = append(out, c)
			}
		}
	}
	if len(out) == 0 {
		for _, n := range order {
			out = append(out, defs[n])
		}
	}
	return out
}

func cleanRel(p string) string {
	p = strings.TrimPrefix(filepath.ToSlash(p), "./")
	p = path.Clean(p)
	return strings.TrimPrefix(p, "/")
}

func fieldsFromZod(code string) []Field {
	loc := zodObjectRe.FindStringIndex(code)
	if loc == nil {
		return nil
	}
	obj, _ := ParseValue(code, loc[1], false)
	if obj.Kind != "object" {
		return nil
	}
	var out []Field
	for i, key := range obj.Keys {
		if strings.HasPrefix(key, "...") {
			continue
		}
		expr := strings.TrimSpace(obj.Props[i].Text(code))
		out = append(out, ClassifyZod(key, expr))
	}
	return out
}

// ClassifyZod maps a zod expression to a form field type.
func ClassifyZod(name, expr string) Field {
	f := Field{Name: name, Code: expr, Type: "json"}
	compact := strings.Join(strings.Fields(expr), "")
	f.Optional = strings.Contains(compact, ".optional()") || strings.Contains(compact, ".nullable()") || strings.Contains(compact, ".default(") || strings.Contains(compact, ".nullish()")
	if m := defaultRe.FindStringSubmatch(expr); m != nil {
		f.Default = strings.Trim(m[1], `'"`)
	}
	switch {
	case strings.HasPrefix(compact, "image()"):
		f.Type = "image"
	case strings.HasPrefix(compact, "reference("):
		f.Type = "reference"
	case strings.HasPrefix(compact, "z.enum("):
		f.Type = "enum"
		if i := strings.Index(expr, "["); i >= 0 {
			arr, _ := ParseValue(expr, i, false)
			f.Options = ArrayStrings(arr)
		}
	case strings.HasPrefix(compact, "z.array("):
		inner := compact[len("z.array("):]
		if strings.HasPrefix(inner, "z.string()") || strings.HasPrefix(inner, "reference(") || strings.HasPrefix(inner, "z.enum(") {
			f.Type = "tags"
		}
	case strings.HasPrefix(compact, "z.coerce.date()"), strings.HasPrefix(compact, "z.date()"), strings.HasPrefix(compact, "z.string().datetime("), strings.HasPrefix(compact, "z.string().date("):
		f.Type = "date"
	case strings.HasPrefix(compact, "z.number()"), strings.HasPrefix(compact, "z.coerce.number()"):
		f.Type = "number"
	case strings.HasPrefix(compact, "z.boolean()"), strings.HasPrefix(compact, "z.coerce.boolean()"):
		f.Type = "boolean"
	case strings.HasPrefix(compact, "z.string()"), strings.HasPrefix(compact, "z.literal(\""), strings.HasPrefix(compact, "z.literal('"), strings.HasPrefix(compact, "z.string().url()"):
		f.Type = "string"
		if longTextNames[strings.ToLower(name)] {
			f.Type = "text"
		}
		if m := maxRe.FindStringSubmatch(compact); m != nil {
			if n, _ := strconv.Atoi(m[1]); n > 200 {
				f.Type = "text"
			}
		}
	}
	return f
}

// FieldsFromJSONSchema reads Astro's generated .astro/collections/<name>.schema.json.
func FieldsFromJSONSchema(data []byte, name string) []Field {
	var root map[string]json.RawMessage
	if json.Unmarshal(data, &root) != nil {
		return nil
	}
	def := root
	if ref, ok := root["$ref"]; ok {
		var r string
		json.Unmarshal(ref, &r)
		var defs map[string]json.RawMessage
		json.Unmarshal(root["definitions"], &defs)
		key := strings.TrimPrefix(r, "#/definitions/")
		if raw, ok := defs[key]; ok {
			def = nil
			json.Unmarshal(raw, &def)
		}
	}
	propsRaw, ok := def["properties"]
	if !ok {
		return nil
	}
	var required []string
	json.Unmarshal(def["required"], &required)
	req := map[string]bool{}
	for _, r := range required {
		req[r] = true
	}
	var props map[string]json.RawMessage
	json.Unmarshal(propsRaw, &props)
	var out []Field
	for _, key := range orderedKeys(propsRaw) {
		if key == "$schema" {
			continue
		}
		f := Field{Name: key, Optional: !req[key], Type: "json"}
		var p map[string]any
		json.Unmarshal(props[key], &p)
		f.Type, f.Options = jsonSchemaType(p)
		if f.Type == "string" && longTextNames[strings.ToLower(key)] {
			f.Type = "text"
		}
		if d, ok := p["default"]; ok {
			b, _ := json.Marshal(d)
			f.Default = strings.Trim(string(b), `"`)
		}
		out = append(out, f)
	}
	return out
}

func jsonSchemaType(p map[string]any) (string, []string) {
	if e, ok := p["enum"].([]any); ok {
		var opts []string
		for _, v := range e {
			if s, ok := v.(string); ok {
				opts = append(opts, s)
			}
		}
		return "enum", opts
	}
	for _, k := range []string{"anyOf", "oneOf"} {
		if alts, ok := p[k].([]any); ok {
			for _, a := range alts {
				if m, ok := a.(map[string]any); ok {
					if f, _ := m["format"].(string); f == "date-time" || f == "date" || f == "unix-time" {
						return "date", nil
					}
				}
			}
			if len(alts) > 0 {
				if m, ok := alts[0].(map[string]any); ok {
					return jsonSchemaType(m)
				}
			}
		}
	}
	t, _ := p["type"].(string)
	format, _ := p["format"].(string)
	switch t {
	case "string":
		if format == "date-time" || format == "date" {
			return "date", nil
		}
		return "string", nil
	case "number", "integer":
		return "number", nil
	case "boolean":
		return "boolean", nil
	case "array":
		if items, ok := p["items"].(map[string]any); ok {
			if it, _ := items["type"].(string); it == "string" {
				return "tags", nil
			}
		}
	}
	return "json", nil
}

func orderedKeys(raw json.RawMessage) []string {
	dec := json.NewDecoder(bytes.NewReader(raw))
	var keys []string
	tok, err := dec.Token()
	if err != nil || tok != json.Delim('{') {
		return nil
	}
	for dec.More() {
		t, err := dec.Token()
		if err != nil {
			break
		}
		if k, ok := t.(string); ok {
			keys = append(keys, k)
		}
		var skip json.RawMessage
		if dec.Decode(&skip) != nil {
			break
		}
	}
	return keys
}

// LoadCollections discovers collections, preferring Astro's generated JSON schema, then the
// zod source in content.config, then inference from existing entries.
func LoadCollections(root string, info ProjectInfo) []Collection {
	var cols []Collection
	if info.ContentConfig != "" {
		src, _ := os.ReadFile(filepath.Join(root, info.ContentConfig))
		cols = ParseContentConfig(string(src), info.LegacyContent)
	}
	if len(cols) == 0 && info.LegacyContent {
		// Astro 4 without explicit definitions: every folder in src/content is a collection.
		entries, _ := os.ReadDir(filepath.Join(root, "src", "content"))
		for _, e := range entries {
			if e.IsDir() {
				cols = append(cols, Collection{Name: e.Name(), Folder: "src/content/" + e.Name(), Kind: "content"})
			}
		}
	}
	for i := range cols {
		c := &cols[i]
		if data, err := os.ReadFile(filepath.Join(root, ".astro", "collections", c.Name+".schema.json")); err == nil {
			if fs := FieldsFromJSONSchema(data, c.Name); len(fs) > 0 {
				// Enrich with richer hints the source schema gives (image(), long text, references).
				hints := map[string]Field{}
				for _, f := range c.Fields {
					hints[f.Name] = f
				}
				for j := range fs {
					if h, ok := hints[fs[j].Name]; ok {
						if h.Type == "image" || h.Type == "text" || h.Type == "reference" {
							fs[j].Type = h.Type
						}
						fs[j].Code = h.Code
					}
				}
				c.Fields = fs
				c.SchemaSource = "json-schema"
			}
		}
		if c.Kind != "file" {
			c.Translatable = isTranslatable(root, c.Folder, info.Locales)
		}
		if len(c.Fields) == 0 && c.Kind != "file" {
			c.Fields = inferFields(root, *c)
			if len(c.Fields) > 0 {
				c.SchemaSource = "inferred"
			} else {
				c.SchemaSource = "none"
			}
		}
	}
	sort.SliceStable(cols, func(i, j int) bool { return cols[i].Kind == "content" && cols[j].Kind != "content" })
	return cols
}

func isTranslatable(root, folder string, locales []string) bool {
	if len(locales) == 0 || folder == "" {
		return false
	}
	set := map[string]bool{}
	for _, l := range locales {
		set[l] = true
	}
	entries, _ := os.ReadDir(filepath.Join(root, filepath.FromSlash(folder)))
	for _, e := range entries {
		if e.IsDir() && set[e.Name()] {
			return true
		}
	}
	return false
}
