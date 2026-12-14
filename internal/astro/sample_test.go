package astro

import (
	"encoding/json"
	"testing"
)

// Exercises the full read path against examples/sample-site.
func TestSampleSite(t *testing.T) {
	root := "../../examples/sample-site"
	info, err := Detect(root)
	if err != nil {
		t.Fatal(err)
	}
	if info.DefaultLocale != "en" || len(info.Locales) != 2 || info.ContentConfig != "src/content.config.ts" {
		t.Fatalf("info: %+v", info)
	}
	cols := LoadCollections(root, info)
	names := []string{}
	for _, c := range cols {
		names = append(names, c.Name+":"+c.Kind)
	}
	t.Log(names)
	blog := cols[0]
	if blog.Name != "blog" || !blog.Translatable {
		t.Fatalf("blog: %+v", blog)
	}
	rows, _ := ListEntries(root, blog, info)
	b, _ := json.MarshalIndent(rows, "", " ")
	t.Log(string(b))
	if len(rows) != 3 || rows[0].Slug != "v2-roadmap" || !rows[0].Draft {
		t.Fatalf("rows: %s", b)
	}
	for _, r := range rows {
		if r.Slug == "hello-world" && (r.Locales["fr"] == "" || r.Path != "src/content/blog/en/hello-world.md") {
			t.Fatalf("translations: %+v", r)
		}
	}
	e, err := ReadEntry(root, "src/content/blog/fr/hello-world.md", blog, info)
	if err != nil || e.Locale != "fr" || e.Slug != "hello-world" || e.Translations["en"] == "" {
		t.Fatalf("entry: %+v %v", e, err)
	}
	pages := ListPages(root, info)
	pb, _ := json.MarshalIndent(pages, "", " ")
	t.Log(string(pb))
	cfgs := ListConfigFiles(root, cols)
	cb, _ := json.Marshal(cfgs)
	t.Log(string(cb))
	if len(cfgs) != 3 {
		t.Fatalf("config files: %s", cb)
	}
}
