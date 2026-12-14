package astro

// A tolerant parser for JavaScript/TypeScript object literals. It understands enough of the
// language to (a) pull zod schemas out of content.config.ts and (b) expose exported config
// values as editable trees while remembering the exact byte span of every value, so a save
// can rewrite only what changed and keep comments and formatting intact.

import (
	"regexp"
	"strconv"
	"strings"
)

type JSNode struct {
	Kind  string // object | array | string | number | boolean | null | code
	Str   string
	Raw   string
	Bool  bool
	Num   float64
	Quote byte
	Keys  []string
	Props []*JSNode
	Items []*JSNode
	Start int
	End   int
}

func isIdentChar(c byte) bool {
	return c == '_' || c == '$' || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')
}

func skipWS(s string, i int) int {
	for i < len(s) {
		c := s[i]
		if c == ' ' || c == '\t' || c == '\n' || c == '\r' {
			i++
			continue
		}
		if c == '/' && i+1 < len(s) {
			if s[i+1] == '/' {
				for i < len(s) && s[i] != '\n' {
					i++
				}
				continue
			}
			if s[i+1] == '*' {
				j := strings.Index(s[i+2:], "*/")
				if j < 0 {
					return len(s)
				}
				i = i + 2 + j + 2
				continue
			}
		}
		break
	}
	return i
}

// skipString expects s[i] to be a quote and returns the index just past the closing quote.
func skipString(s string, i int) int {
	q := s[i]
	i++
	for i < len(s) {
		c := s[i]
		if c == '\\' {
			i += 2
			continue
		}
		if q == '`' && c == '$' && i+1 < len(s) && s[i+1] == '{' {
			j := matchBracket(s, i+1)
			if j < 0 {
				return len(s)
			}
			i = j + 1
			continue
		}
		if c == q {
			return i + 1
		}
		if c == '\n' && q != '`' {
			return i
		}
		i++
	}
	return i
}

// matchBracket expects s[i] to be an opening bracket and returns the index of its closer, or -1.
func matchBracket(s string, i int) int {
	depth := 0
	for i < len(s) {
		c := s[i]
		switch {
		case c == '"' || c == '\'' || c == '`':
			i = skipString(s, i)
			continue
		case c == '/' && i+1 < len(s) && (s[i+1] == '/' || s[i+1] == '*'):
			i = skipWS(s, i)
			continue
		case c == '(' || c == '[' || c == '{':
			depth++
		case c == ')' || c == ']' || c == '}':
			depth--
			if depth == 0 {
				return i
			}
		}
		i++
	}
	return -1
}

var stmtStart = regexp.MustCompile(`^\s*(export|const|let|var|import|function|type|interface|class|async)\b`)

// scanCodeEnd scans an arbitrary expression and stops at a top-level terminator.
// When top is set, a newline followed by a new statement also terminates.
func scanCodeEnd(s string, i int, top bool) int {
	for i < len(s) {
		c := s[i]
		switch {
		case c == '"' || c == '\'' || c == '`':
			i = skipString(s, i)
			continue
		case c == '/' && i+1 < len(s) && (s[i+1] == '/' || s[i+1] == '*'):
			i = skipWS(s, i)
			continue
		case c == '(' || c == '[' || c == '{':
			j := matchBracket(s, i)
			if j < 0 {
				return len(s)
			}
			i = j + 1
			continue
		case c == ',' || c == '}' || c == ']' || c == ')' || c == ';':
			if !top || c == ';' {
				return i
			}
		case c == '\n' && top:
			if stmtStart.MatchString(s[i+1:]) {
				return i
			}
		}
		i++
	}
	return i
}

func trimRightWS(s string, start, end int) int {
	for end > start && strings.ContainsRune(" \t\r\n", rune(s[end-1])) {
		end--
	}
	return end
}

func unquoteJS(raw string) string {
	if len(raw) < 2 {
		return raw
	}
	body := raw[1 : len(raw)-1]
	if !strings.Contains(body, "\\") {
		return body
	}
	var b strings.Builder
	for i := 0; i < len(body); i++ {
		c := body[i]
		if c != '\\' || i+1 >= len(body) {
			b.WriteByte(c)
			continue
		}
		i++
		switch body[i] {
		case 'n':
			b.WriteByte('\n')
		case 't':
			b.WriteByte('\t')
		case 'r':
			b.WriteByte('\r')
		case 'u':
			if i+4 < len(body) {
				if v, err := strconv.ParseUint(body[i+1:i+5], 16, 32); err == nil {
					b.WriteRune(rune(v))
					i += 4
					continue
				}
			}
			b.WriteByte('u')
		case '\n':
		default:
			b.WriteByte(body[i])
		}
	}
	return b.String()
}

func quoteJS(s string, q byte) string {
	if q == 0 {
		q = '\''
	}
	var b strings.Builder
	b.WriteByte(q)
	for _, r := range s {
		switch {
		case r == '\\':
			b.WriteString(`\\`)
		case r == rune(q):
			b.WriteByte('\\')
			b.WriteRune(r)
		case r == '\n' && q != '`':
			b.WriteString(`\n`)
		case r == '\r' && q != '`':
			b.WriteString(`\r`)
		case r == '\t' && q != '`':
			b.WriteString(`\t`)
		case r == '$' && q == '`':
			b.WriteString(`\$`)
		default:
			b.WriteRune(r)
		}
	}
	b.WriteByte(q)
	return b.String()
}

func startsWord(s string, i int, w string) bool {
	return strings.HasPrefix(s[i:], w) && (i+len(w) >= len(s) || !isIdentChar(s[i+len(w)]))
}

// ParseValue parses the expression starting at i. Anything that is not a plain literal
// becomes a "code" node holding its source text.
func ParseValue(s string, i int, top bool) (*JSNode, int) {
	i = skipWS(s, i)
	start := i
	if i >= len(s) {
		return &JSNode{Kind: "code", Start: i, End: i}, i
	}
	var n *JSNode
	end := i
	c := s[i]
	switch {
	case c == '{':
		n, end = parseObject(s, i)
	case c == '[':
		n, end = parseArray(s, i)
	case c == '"' || c == '\'' || c == '`':
		e := skipString(s, i)
		raw := s[i:e]
		if !(c == '`' && strings.Contains(raw, "${")) {
			n, end = &JSNode{Kind: "string", Str: unquoteJS(raw), Quote: c}, e
		}
	case c == '-' || c == '.' || (c >= '0' && c <= '9'):
		e := i + 1
		for e < len(s) && (isIdentChar(s[e]) || s[e] == '.') {
			e++
		}
		raw := s[i:e]
		if f, err := strconv.ParseFloat(strings.ReplaceAll(raw, "_", ""), 64); err == nil {
			n, end = &JSNode{Kind: "number", Num: f, Raw: raw}, e
		}
	case isIdentChar(c):
		switch {
		case startsWord(s, i, "true"):
			n, end = &JSNode{Kind: "boolean", Bool: true}, i+4
		case startsWord(s, i, "false"):
			n, end = &JSNode{Kind: "boolean", Bool: false}, i+5
		case startsWord(s, i, "null"):
			n, end = &JSNode{Kind: "null"}, i+4
		}
	}
	if n != nil {
		j := skipWS(s, end)
		ok := j >= len(s) || strings.IndexByte(",}]);", s[j]) >= 0
		if top && !ok && (startsWord(s, j, "as") || startsWord(s, j, "satisfies") || stmtStart.MatchString(s[end:])) {
			ok = true
		}
		if ok {
			n.Start, n.End = start, end
			return n, end
		}
	}
	e := scanCodeEnd(s, i, top)
	e = trimRightWS(s, start, e)
	if e <= start && e < len(s) {
		e = start + 1
	}
	return &JSNode{Kind: "code", Raw: s[start:e], Start: start, End: e}, e
}

func parseObject(s string, i int) (*JSNode, int) {
	closeIdx := matchBracket(s, i)
	if closeIdx < 0 {
		return nil, i
	}
	n := &JSNode{Kind: "object"}
	j := i + 1
	for {
		j = skipWS(s, j)
		if j >= closeIdx {
			break
		}
		if s[j] == ',' {
			j++
			continue
		}
		ks := j
		var key string
		switch {
		case strings.HasPrefix(s[j:], "..."):
			e := trimRightWS(s, j, scanCodeEnd(s, j, false))
			n.Keys = append(n.Keys, s[j:e])
			n.Props = append(n.Props, &JSNode{Kind: "code", Raw: s[j:e], Start: j, End: e})
			if e <= j {
				e = j + 1
			}
			j = e
			continue
		case s[j] == '"' || s[j] == '\'':
			e := skipString(s, j)
			key, j = unquoteJS(s[j:e]), e
		case s[j] == '[':
			e := matchBracket(s, j)
			if e < 0 {
				return nil, i
			}
			key, j = s[j:e+1], e+1
		default:
			e := j
			for e < closeIdx && isIdentChar(s[e]) {
				e++
			}
			if e == j {
				return nil, i
			}
			key, j = s[j:e], e
		}
		j = skipWS(s, j)
		switch {
		case j < closeIdx && s[j] == ':':
			v, e := ParseValue(s, j+1, false)
			n.Keys = append(n.Keys, key)
			n.Props = append(n.Props, v)
			j = e
		case j >= closeIdx || s[j] == ',':
			n.Keys = append(n.Keys, key)
			n.Props = append(n.Props, &JSNode{Kind: "code", Raw: key, Start: ks, End: ks + len(key)})
		default: // method, getter, etc.
			e := trimRightWS(s, j, scanCodeEnd(s, j, false))
			n.Keys = append(n.Keys, key)
			n.Props = append(n.Props, &JSNode{Kind: "code", Raw: s[ks:e], Start: ks, End: e})
			j = e
		}
		j = skipWS(s, j)
		if j < closeIdx && s[j] != ',' {
			e := scanCodeEnd(s, j, false)
			if e <= j {
				e = j + 1
			}
			j = e
		}
	}
	n.Start, n.End = i, closeIdx+1
	return n, closeIdx + 1
}

func parseArray(s string, i int) (*JSNode, int) {
	closeIdx := matchBracket(s, i)
	if closeIdx < 0 {
		return nil, i
	}
	n := &JSNode{Kind: "array"}
	j := i + 1
	for {
		j = skipWS(s, j)
		if j >= closeIdx {
			break
		}
		if s[j] == ',' {
			j++
			continue
		}
		v, e := ParseValue(s, j, false)
		n.Items = append(n.Items, v)
		if e <= j {
			e = j + 1
		}
		j = skipWS(s, e)
		if j < closeIdx && s[j] != ',' {
			e := scanCodeEnd(s, j, false)
			if e <= j {
				e = j + 1
			}
			j = e
		}
	}
	n.Start, n.End = i, closeIdx+1
	return n, closeIdx + 1
}

// Prop returns an object property by key.
func (n *JSNode) Prop(key string) *JSNode {
	if n == nil {
		return nil
	}
	for i, k := range n.Keys {
		if k == key {
			return n.Props[i]
		}
	}
	return nil
}

// Text returns the source text a node spans.
func (n *JSNode) Text(s string) string {
	if n == nil || n.Start >= n.End || n.End > len(s) {
		return ""
	}
	return s[n.Start:n.End]
}

type ModuleExport struct {
	Name string
	Node *JSNode
}

var exportRe = regexp.MustCompile(`(?m)^[ \t]*export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*|^[ \t]*export\s+default\s+`)

// ParseExports finds every `export const NAME = <expr>` and `export default <expr>`.
func ParseExports(s string) []ModuleExport {
	var out []ModuleExport
	for _, m := range exportRe.FindAllStringSubmatchIndex(s, -1) {
		name := "default"
		if m[2] >= 0 {
			name = s[m[2]:m[3]]
		}
		node, _ := ParseValue(s, m[1], true)
		out = append(out, ModuleExport{name, node})
	}
	return out
}

// ArrayStrings returns the string literal items of an array node.
func ArrayStrings(n *JSNode) []string {
	var out []string
	if n == nil || n.Kind != "array" {
		return out
	}
	for _, it := range n.Items {
		if it.Kind == "string" {
			out = append(out, it.Str)
		}
	}
	return out
}
