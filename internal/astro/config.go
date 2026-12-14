package astro

import (
	"errors"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"gopkg.in/yaml.v3"

	"astroforge/internal/fsutil"
)

// CVal is the UI representation of an editable config value.
type CVal struct {
	Kind    string   `json:"kind"` // object | array | string | number | boolean | null | code
	Str     string   `json:"str,omitempty"`
	Num     float64  `json:"num,omitempty"`
	Bool    bool     `json:"bool,omitempty"`
	Code    string   `json:"code,omitempty"`
	Keys    []string `json:"keys,omitempty"`
	Entries []CVal   `json:"entries,omitempty"` // object values (parallel to Keys) or array items
}

type ConfigExport struct {
	Name  string `json:"name"`
	Value CVal   `json:"value"`
}

type ConfigDoc struct {
	Path    string         `json:"path"`
	Format  string         `json:"format"` // ts | json | yaml
	Exports []ConfigExport `json:"exports"`
	Raw     string         `json:"raw"`
	Hash    string         `json:"hash"`
}

type ConfigFileInfo struct {
	Path    string `json:"path"`
	Name    string `json:"name"`
	Group   string `json:"group"`
	Format  string `json:"format"`
	Exports int    `json:"exports"`
}

var configExts = map[string]string{".ts": "ts", ".js": "ts", ".mjs": "ts", ".json": "json", ".yaml": "yaml", ".yml": "yaml"}

// ListConfigFiles finds data/config modules that can be edited as forms.
func ListConfigFiles(root string, cols []Collection) []ConfigFileInfo {
	var out []ConfigFileInfo
	skip := func(rel string) bool {
		for _, c := range cols {
			if c.Folder != "" && (rel == c.Folder || strings.HasPrefix(rel, c.Folder+"/")) {
				return true
			}
		}
		return false
	}
	add := func(rel, group string) {
		ext := strings.ToLower(filepath.Ext(rel))
		f, ok := configExts[ext]
		if !ok || strings.HasSuffix(rel, ".d.ts") || skip(rel) {
			return
		}
		doc, err := ReadConfig(root, rel)
		if err != nil || len(doc.Exports) == 0 {
			return
		}
		n := 0
		for _, e := range doc.Exports {
			if e.Value.Kind != "code" {
				n++
			}
		}
		if n == 0 {
			return
		}
		out = append(out, ConfigFileInfo{Path: rel, Name: filepath.Base(rel), Group: group, Format: f, Exports: n})
	}
	for _, dir := range []string{"src/data", "src/i18n", "src/config", "src/settings"} {
		filepath.WalkDir(filepath.Join(root, filepath.FromSlash(dir)), func(p string, d os.DirEntry, err error) error {
			if err == nil && !d.IsDir() {
				add(fsutil.Rel(root, p), strings.TrimPrefix(dir, "src/"))
			}
			return nil
		})
	}
	for _, f := range []string{"src/consts.ts", "src/config.ts", "src/site.config.ts", "src/site.ts", "src/constants.ts", "src/settings.ts"} {
		if fsutil.Exists(filepath.Join(root, filepath.FromSlash(f))) {
			add(f, "site")
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Group < out[j].Group })
	return out
}

func ReadConfig(root, rel string) (ConfigDoc, error) {
	full, err := fsutil.SafeJoin(root, rel)
	if err != nil {
		return ConfigDoc{}, err
	}
	data, err := os.ReadFile(full)
	if err != nil {
		return ConfigDoc{}, err
	}
	doc := ConfigDoc{Path: rel, Format: configExts[strings.ToLower(filepath.Ext(rel))], Raw: string(data), Hash: fsutil.Hash(data)}
	switch doc.Format {
	case "json":
		n, _ := ParseValue(doc.Raw, 0, true)
		doc.Exports = []ConfigExport{{"default", nodeToCVal(n)}}
	case "yaml":
		var y yaml.Node
		if err := yaml.Unmarshal(data, &y); err != nil {
			return doc, err
		}
		if len(y.Content) > 0 {
			doc.Exports = []ConfigExport{{"default", yamlToCVal(y.Content[0])}}
		}
	default:
		for _, e := range ParseExports(doc.Raw) {
			doc.Exports = append(doc.Exports, ConfigExport{e.Name, nodeToCVal(e.Node)})
		}
	}
	return doc, nil
}

func nodeToCVal(n *JSNode) CVal {
	switch n.Kind {
	case "object":
		v := CVal{Kind: "object", Keys: append([]string{}, n.Keys...)}
		for _, p := range n.Props {
			v.Entries = append(v.Entries, nodeToCVal(p))
		}
		return v
	case "array":
		v := CVal{Kind: "array"}
		for _, it := range n.Items {
			v.Entries = append(v.Entries, nodeToCVal(it))
		}
		return v
	case "string":
		return CVal{Kind: "string", Str: n.Str}
	case "number":
		return CVal{Kind: "number", Num: n.Num}
	case "boolean":
		return CVal{Kind: "boolean", Bool: n.Bool}
	case "null":
		return CVal{Kind: "null"}
	}
	return CVal{Kind: "code", Code: n.Raw}
}

func yamlToCVal(n *yaml.Node) CVal {
	switch n.Kind {
	case yaml.MappingNode:
		v := CVal{Kind: "object"}
		for i := 0; i+1 < len(n.Content); i += 2 {
			v.Keys = append(v.Keys, n.Content[i].Value)
			v.Entries = append(v.Entries, yamlToCVal(n.Content[i+1]))
		}
		return v
	case yaml.SequenceNode:
		v := CVal{Kind: "array"}
		for _, c := range n.Content {
			v.Entries = append(v.Entries, yamlToCVal(c))
		}
		return v
	case yaml.AliasNode:
		return CVal{Kind: "code", Code: "*" + n.Value}
	}
	switch n.ShortTag() {
	case "!!int", "!!float":
		f, _ := strconv.ParseFloat(n.Value, 64)
		return CVal{Kind: "number", Num: f}
	case "!!bool":
		var b bool
		n.Decode(&b)
		return CVal{Kind: "boolean", Bool: b}
	case "!!null":
		return CVal{Kind: "null"}
	}
	return CVal{Kind: "string", Str: n.Value}
}

type edit struct {
	start, end int
	text       string
}

type jsStyle struct {
	unit  string
	json  bool
	quote byte
}

// SaveConfig rewrites only the values that changed.
func SaveConfig(root, rel, baseHash string, exports []ConfigExport, write func(string, []byte) error) (string, error) {
	full, err := fsutil.SafeJoin(root, rel)
	if err != nil {
		return "", err
	}
	data, err := os.ReadFile(full)
	if err != nil {
		return "", err
	}
	if baseHash != "" && fsutil.Hash(data) != baseHash {
		return "", errors.New("conflict: the file changed on disk since it was opened")
	}
	src := string(data)
	format := configExts[strings.ToLower(filepath.Ext(rel))]
	newByName := map[string]CVal{}
	for _, e := range exports {
		newByName[e.Name] = e.Value
	}
	var out string
	switch format {
	case "yaml":
		var y yaml.Node
		if err := yaml.Unmarshal(data, &y); err != nil {
			return "", err
		}
		if v, ok := newByName["default"]; ok && len(y.Content) > 0 {
			y.Content[0] = applyYAML(y.Content[0], v)
		}
		out, err = EncodeYAML(&y)
		if err != nil {
			return "", err
		}
	default:
		st := jsStyle{unit: detectIndent(src), json: format == "json", quote: '\''}
		if format == "json" {
			st.quote = '"'
		} else if strings.Count(src, "\"") > strings.Count(src, "'") {
			st.quote = '"'
		}
		var edits []edit
		if format == "json" {
			n, _ := ParseValue(src, 0, true)
			if v, ok := newByName["default"]; ok {
				diffJS(src, n, v, st, &edits)
			}
		} else {
			for _, e := range ParseExports(src) {
				if v, ok := newByName[e.Name]; ok {
					diffJS(src, e.Node, v, st, &edits)
				}
			}
		}
		sort.Slice(edits, func(i, j int) bool { return edits[i].start > edits[j].start })
		out = src
		for _, e := range edits {
			out = out[:e.start] + e.text + out[e.end:]
		}
	}
	if out == src {
		return fsutil.Hash(data), nil
	}
	if err := write(full, []byte(out)); err != nil {
		return "", err
	}
	return fsutil.Hash([]byte(out)), nil
}

func diffJS(src string, orig *JSNode, nv CVal, st jsStyle, edits *[]edit) {
	if orig.Kind == "code" || nv.Kind == "code" {
		return // code values are read-only
	}
	replace := func() {
		*edits = append(*edits, edit{orig.Start, orig.End, serializeJS(nv, lineIndent(src, orig.Start), st, orig.Quote)})
	}
	if orig.Kind != nv.Kind {
		replace()
		return
	}
	switch orig.Kind {
	case "string":
		if orig.Str != nv.Str {
			replace()
		}
	case "number":
		if orig.Num != nv.Num {
			replace()
		}
	case "boolean":
		if orig.Bool != nv.Bool {
			replace()
		}
	case "object":
		if strings.Join(orig.Keys, "\x00") != strings.Join(nv.Keys, "\x00") || len(nv.Entries) != len(orig.Props) {
			replace()
			return
		}
		for i := range orig.Props {
			diffJS(src, orig.Props[i], nv.Entries[i], st, edits)
		}
	case "array":
		if len(orig.Items) != len(nv.Entries) {
			*edits = append(*edits, edit{orig.Start, orig.End, rebuildArray(src, orig, nv, st)})
			return
		}
		for i := range orig.Items {
			diffJS(src, orig.Items[i], nv.Entries[i], st, edits)
		}
	}
}

// rebuildArray re-emits an array whose length changed, reusing the source text of items that
// are unchanged so their formatting and inner comments survive add/remove/reorder.
func rebuildArray(src string, orig *JSNode, nv CVal, st jsStyle) string {
	indent := lineIndent(src, orig.Start)
	used := make([]bool, len(orig.Items))
	multiline := strings.Contains(orig.Text(src), "\n")
	var parts []string
	for _, item := range nv.Entries {
		text := ""
		for j, o := range orig.Items {
			if !used[j] && reflect.DeepEqual(nodeToCVal(o), item) {
				used[j], text = true, o.Text(src)
				break
			}
		}
		if text == "" {
			text = serializeJS(item, indent+st.unit, st, st.quote)
		}
		if strings.Contains(text, "\n") {
			multiline = true
		}
		parts = append(parts, text)
	}
	if len(parts) == 0 {
		return "[]"
	}
	if !multiline {
		return "[" + strings.Join(parts, ", ") + "]"
	}
	tail := ",\n"
	if st.json {
		tail = "\n"
	}
	return "[\n" + indent + st.unit + strings.Join(parts, ",\n"+indent+st.unit) + tail + indent + "]"
}

func lineIndent(src string, pos int) string {
	ls := strings.LastIndex(src[:pos], "\n") + 1
	e := ls
	for e < len(src) && (src[e] == ' ' || src[e] == '\t') {
		e++
	}
	return src[ls:e]
}

var indentRe = regexp.MustCompile(`(?m)^([ \t]+)\S`)

func detectIndent(src string) string {
	best := ""
	for _, m := range indentRe.FindAllStringSubmatch(src, 50) {
		if best == "" || len(m[1]) < len(best) {
			best = m[1]
		}
	}
	if best == "" {
		return "  "
	}
	return best
}

func formatNum(f float64) string {
	if f == math.Trunc(f) && math.Abs(f) < 1e15 {
		return strconv.FormatInt(int64(f), 10)
	}
	return strconv.FormatFloat(f, 'f', -1, 64)
}

func serializeJS(v CVal, indent string, st jsStyle, q byte) string {
	if q == 0 || st.json {
		q = st.quote
	}
	switch v.Kind {
	case "string":
		if st.json {
			return quoteJS(v.Str, '"')
		}
		return quoteJS(v.Str, q)
	case "number":
		return formatNum(v.Num)
	case "boolean":
		return strconv.FormatBool(v.Bool)
	case "null":
		return "null"
	case "code":
		return v.Code
	case "array":
		if len(v.Entries) == 0 {
			return "[]"
		}
		simple, total := true, 0
		var parts []string
		for _, e := range v.Entries {
			if e.Kind == "object" || e.Kind == "array" {
				simple = false
			}
			p := serializeJS(e, indent+st.unit, st, q)
			total += len(p)
			parts = append(parts, p)
		}
		if simple && total < 60 {
			return "[" + strings.Join(parts, ", ") + "]"
		}
		sep := ",\n" + indent + st.unit
		tail := ",\n"
		if st.json {
			tail = "\n"
		}
		return "[\n" + indent + st.unit + strings.Join(parts, sep) + tail + indent + "]"
	case "object":
		if len(v.Keys) == 0 {
			return "{}"
		}
		var parts []string
		for i, k := range v.Keys {
			if i >= len(v.Entries) {
				break
			}
			val := v.Entries[i]
			if strings.HasPrefix(k, "...") || (val.Kind == "code" && val.Code == k) {
				parts = append(parts, k) // spread or shorthand
				continue
			}
			key := k
			if st.json || !identRe.MatchString(k) {
				if !strings.HasPrefix(k, "[") || st.json {
					key = quoteJS(k, map[bool]byte{true: '"', false: q}[st.json])
				}
			}
			parts = append(parts, key+": "+serializeJS(val, indent+st.unit, st, q))
		}
		if inline := "{ " + strings.Join(parts, ", ") + " }"; len(inline) < 60 && !strings.Contains(inline, "\n") && !st.json {
			return inline
		}
		tail := ",\n"
		if st.json {
			tail = "\n"
		}
		return "{\n" + indent + st.unit + strings.Join(parts, ",\n"+indent+st.unit) + tail + indent + "}"
	}
	return "null"
}

func cvalToYAML(v CVal) *yaml.Node {
	switch v.Kind {
	case "object":
		n := &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
		for i, k := range v.Keys {
			if i < len(v.Entries) {
				n.Content = append(n.Content, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: k}, cvalToYAML(v.Entries[i]))
			}
		}
		return n
	case "array":
		n := &yaml.Node{Kind: yaml.SequenceNode, Tag: "!!seq"}
		for _, e := range v.Entries {
			n.Content = append(n.Content, cvalToYAML(e))
		}
		return n
	case "number":
		return AnyToNode(v.Num, "", false)
	case "boolean":
		return AnyToNode(v.Bool, "", false)
	case "null":
		return AnyToNode(nil, "", false)
	}
	return AnyToNode(v.Str, "", false)
}

// applyYAML updates n toward v, reusing original nodes (and their comments) wherever the
// structure is unchanged.
func applyYAML(n *yaml.Node, v CVal) *yaml.Node {
	if v.Kind == "code" {
		return n
	}
	cur := yamlToCVal(n)
	if cur.Kind != v.Kind {
		return keepComments(n, cvalToYAML(v))
	}
	switch v.Kind {
	case "object":
		if strings.Join(cur.Keys, "\x00") != strings.Join(v.Keys, "\x00") {
			return keepComments(n, cvalToYAML(v))
		}
		for i := 0; i+1 < len(n.Content); i += 2 {
			n.Content[i+1] = applyYAML(n.Content[i+1], v.Entries[i/2])
		}
		return n
	case "array":
		if len(n.Content) != len(v.Entries) {
			nn := cvalToYAML(v)
			nn.Style = n.Style
			return keepComments(n, nn)
		}
		for i := range n.Content {
			n.Content[i] = applyYAML(n.Content[i], v.Entries[i])
		}
		return n
	}
	if sameScalar(cur, v) {
		return n
	}
	nn := cvalToYAML(v)
	if nn.Tag == "!!str" {
		nn.Style = n.Style
	}
	return keepComments(n, nn)
}

func sameScalar(a, b CVal) bool {
	return a.Str == b.Str && a.Num == b.Num && a.Bool == b.Bool
}

func keepComments(old, nn *yaml.Node) *yaml.Node {
	nn.HeadComment, nn.LineComment, nn.FootComment = old.HeadComment, old.LineComment, old.FootComment
	return nn
}
