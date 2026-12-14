package astro

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"strings"

	"gopkg.in/yaml.v3"
)

// NodeToAny converts a YAML node to plain values, keeping dates as their literal string.
func NodeToAny(n *yaml.Node) any {
	if n == nil {
		return nil
	}
	switch n.Kind {
	case yaml.DocumentNode:
		if len(n.Content) > 0 {
			return NodeToAny(n.Content[0])
		}
		return nil
	case yaml.AliasNode:
		return NodeToAny(n.Alias)
	case yaml.MappingNode:
		m := map[string]any{}
		for i := 0; i+1 < len(n.Content); i += 2 {
			m[n.Content[i].Value] = NodeToAny(n.Content[i+1])
		}
		return m
	case yaml.SequenceNode:
		out := []any{}
		for _, c := range n.Content {
			out = append(out, NodeToAny(c))
		}
		return out
	}
	switch n.ShortTag() {
	case "!!int":
		if v, err := strconv.ParseInt(n.Value, 0, 64); err == nil {
			return v
		}
	case "!!float":
		if v, err := strconv.ParseFloat(n.Value, 64); err == nil {
			return v
		}
	case "!!bool":
		var b bool
		n.Decode(&b)
		return b
	case "!!null":
		return nil
	}
	return n.Value
}

// MappingKeys returns the keys of a mapping node in source order.
func MappingKeys(n *yaml.Node) []string {
	var out []string
	if n == nil || n.Kind != yaml.MappingNode {
		return out
	}
	for i := 0; i+1 < len(n.Content); i += 2 {
		out = append(out, n.Content[i].Value)
	}
	return out
}

// AnyToNode builds a YAML node for a value coming from the UI; typ is a schema field type hint.
func AnyToNode(v any, typ string, flowSeq bool) *yaml.Node {
	switch x := v.(type) {
	case nil:
		return &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!null", Value: "null"}
	case bool:
		return &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!bool", Value: strconv.FormatBool(x)}
	case float64:
		if x == math.Trunc(x) && math.Abs(x) < 1e15 {
			return &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!int", Value: strconv.FormatInt(int64(x), 10)}
		}
		return &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!float", Value: strconv.FormatFloat(x, 'f', -1, 64)}
	case int64:
		return &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!int", Value: strconv.FormatInt(x, 10)}
	case int:
		return &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!int", Value: strconv.Itoa(x)}
	case string:
		if typ == "date" && x != "" {
			return &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!timestamp", Value: x}
		}
		if typ == "number" {
			if f, err := strconv.ParseFloat(x, 64); err == nil {
				return AnyToNode(f, "", false)
			}
		}
		n := &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: x}
		if strings.Contains(x, "\n") {
			n.Style = yaml.LiteralStyle
		}
		return n
	case []any:
		n := &yaml.Node{Kind: yaml.SequenceNode, Tag: "!!seq"}
		allScalar := true
		for _, it := range x {
			c := AnyToNode(it, "", flowSeq)
			if c.Kind != yaml.ScalarNode {
				allScalar = false
			}
			n.Content = append(n.Content, c)
		}
		if flowSeq && allScalar {
			n.Style = yaml.FlowStyle
		}
		return n
	case map[string]any:
		n := &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
		for _, k := range sortedKeys(x) {
			n.Content = append(n.Content, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: k}, AnyToNode(x[k], "", flowSeq))
		}
		return n
	}
	return &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: fmt.Sprint(v)}
}

func sortedKeys(m map[string]any) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	for i := 1; i < len(keys); i++ {
		for j := i; j > 0 && keys[j] < keys[j-1]; j-- {
			keys[j], keys[j-1] = keys[j-1], keys[j]
		}
	}
	return keys
}

func sameValue(a, b any) bool {
	ja, _ := json.Marshal(normalize(a))
	jb, _ := json.Marshal(normalize(b))
	return bytes.Equal(ja, jb)
}

func normalize(v any) any {
	switch x := v.(type) {
	case int64:
		return float64(x)
	case int:
		return float64(x)
	case []any:
		out := make([]any, len(x))
		for i := range x {
			out[i] = normalize(x[i])
		}
		return out
	case map[string]any:
		out := map[string]any{}
		for k, val := range x {
			out[k] = normalize(val)
		}
		return out
	}
	return v
}

// MergeMapping updates mapping in place: changed values are replaced, new keys appended in
// `order`, keys whose value is nil are removed. Untouched nodes keep their comments and style.
func MergeMapping(mapping *yaml.Node, values map[string]any, order []string, types map[string]string) {
	idx := map[string]int{}
	for i := 0; i+1 < len(mapping.Content); i += 2 {
		idx[mapping.Content[i].Value] = i
	}
	var remove []string
	for _, k := range order {
		v, present := values[k]
		if !present {
			continue
		}
		i, exists := idx[k]
		if v == nil || (isEmptyOptional(v) && !exists) {
			if exists {
				remove = append(remove, k)
			}
			continue
		}
		if exists {
			old := mapping.Content[i+1]
			if sameValue(NodeToAny(old), v) {
				continue
			}
			nn := AnyToNode(v, types[k], old.Kind != yaml.SequenceNode || old.Style == yaml.FlowStyle)
			if old.Kind == yaml.ScalarNode && nn.Kind == yaml.ScalarNode && nn.Style == 0 && old.Style != yaml.LiteralStyle && old.Style != yaml.FoldedStyle {
				nn.Style = old.Style // keep quoting style
				if nn.Tag != "!!str" {
					nn.Style = 0
				}
			}
			nn.LineComment, nn.HeadComment, nn.FootComment = old.LineComment, old.HeadComment, old.FootComment
			mapping.Content[i+1] = nn
		} else {
			mapping.Content = append(mapping.Content, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: k}, AnyToNode(v, types[k], true))
			idx[k] = len(mapping.Content) - 2
		}
	}
	for _, k := range remove {
		for i := 0; i+1 < len(mapping.Content); i += 2 {
			if mapping.Content[i].Value == k {
				mapping.Content = append(mapping.Content[:i], mapping.Content[i+2:]...)
				break
			}
		}
	}
}

func isEmptyOptional(v any) bool {
	switch x := v.(type) {
	case string:
		return x == ""
	case []any:
		return len(x) == 0
	}
	return false
}

func EncodeYAML(n *yaml.Node) (string, error) {
	var buf bytes.Buffer
	enc := yaml.NewEncoder(&buf)
	enc.SetIndent(2)
	if err := enc.Encode(n); err != nil {
		return "", err
	}
	enc.Close()
	return buf.String(), nil
}
