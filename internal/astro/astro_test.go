package astro

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const contentCfg = `import { defineCollection, z, reference } from 'astro:content';
import { glob, file } from 'astro/loaders';

// Blog posts
const blog = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/blog' }),
  schema: ({ image }) => z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    heroImage: image().optional(),
    tags: z.array(z.string()).default([]),
    category: z.enum(['news', 'guide', "release"]),
    draft: z.boolean().default(false),
    readingTime: z.number().optional(),
    author: reference('authors'),
    seo: z.object({ noindex: z.boolean() }).optional(),
  }),
});

const authors = defineCollection({
  loader: file('src/data/authors.json'),
  schema: z.object({ name: z.string() }),
});

export const collections = { blog, authors };
`

func TestParseContentConfig(t *testing.T) {
	cols := ParseContentConfig(contentCfg, false)
	if len(cols) != 2 {
		t.Fatalf("want 2 collections, got %d: %+v", len(cols), cols)
	}
	b := cols[0]
	if b.Name != "blog" || b.Folder != "src/content/blog" || b.Kind != "content" {
		t.Fatalf("bad blog: %+v", b)
	}
	want := map[string]string{"title": "string", "description": "text", "pubDate": "date", "updatedDate": "date", "heroImage": "image", "tags": "tags", "category": "enum", "draft": "boolean", "readingTime": "number", "author": "reference", "seo": "json"}
	if len(b.Fields) != len(want) {
		t.Fatalf("fields: %+v", b.Fields)
	}
	for _, f := range b.Fields {
		if want[f.Name] != f.Type {
			t.Errorf("%s: want %s got %s", f.Name, want[f.Name], f.Type)
		}
	}
	if b.Fields[6].Options[2] != "release" || !b.Fields[3].Optional || b.Fields[0].Optional {
		t.Errorf("enum/optional wrong: %+v", b.Fields)
	}
	if cols[1].Kind != "file" || cols[1].Folder != "src/data/authors.json" {
		t.Errorf("authors: %+v", cols[1])
	}
}

const tsConfig = `// Site settings
export const SITE = {
  title: 'My Site', // shown in header
  description: "A \"quoted\" desc",
  postsPerPage: 10,
  showAuthor: true,
  env: import.meta.env.PUBLIC_X,
  nav: [
    { label: 'Home', href: '/' },
    { label: 'Blog', href: '/blog' },
  ],
} as const;

export const SOCIALS = ['github', 'x'];
export default { a: 1 };
`

func TestConfigRoundTrip(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "src", "consts.ts")
	os.MkdirAll(filepath.Dir(p), 0o755)
	os.WriteFile(p, []byte(tsConfig), 0o644)
	doc, err := ReadConfig(dir, "src/consts.ts")
	if err != nil {
		t.Fatal(err)
	}
	if len(doc.Exports) != 3 {
		t.Fatalf("exports: %+v", doc.Exports)
	}
	site := doc.Exports[0].Value
	if site.Kind != "object" || site.Entries[1].Str != `A "quoted" desc` || site.Entries[4].Kind != "code" {
		t.Fatalf("site: %+v", site)
	}
	// change title, add a nav item
	site.Entries[0].Str = "New Title"
	nav := &site.Entries[5]
	nav.Entries = append(nav.Entries, nav.Entries[1])
	doc.Exports[0].Value = site
	write := func(f string, b []byte) error { return os.WriteFile(f, b, 0o644) }
	if _, err := SaveConfig(dir, "src/consts.ts", doc.Hash, doc.Exports, write); err != nil {
		t.Fatal(err)
	}
	out, _ := os.ReadFile(p)
	s := string(out)
	if !strings.Contains(s, "title: 'New Title', // shown in header") || !strings.Contains(s, "as const;") || !strings.Contains(s, "// Site settings") {
		t.Fatalf("lost formatting:\n%s", s)
	}
	if strings.Count(s, "label: 'Blog'") != 2 {
		t.Fatalf("nav not added:\n%s", s)
	}
	t.Log("\n" + s)
}

func TestFrontmatterRoundTrip(t *testing.T) {
	src := "---\ntitle: Hello # greeting\npubDate: 2024-01-02\ntags: [a, b]\ndraft: true\n---\n\n# Body\n"
	out, err := RenderEntry(src, "md", map[string]any{"title": "Hello", "draft": false, "tags": []any{"a", "b", "c"}, "pubDate": "2024-01-02", "newField": "x"}, []string{"title", "pubDate", "tags", "draft", "newField"}, "\n# Body\n", map[string]string{"pubDate": "date"})
	if err != nil {
		t.Fatal(err)
	}
	want := "---\ntitle: Hello # greeting\npubDate: 2024-01-02\ntags: [a, b, c]\ndraft: false\nnewField: x\n---\n\n# Body\n"
	if out != want {
		t.Fatalf("got:\n%s\nwant:\n%s", out, want)
	}
	long := strings.Repeat("word ", 40)
	out, _ = RenderEntry(src, "md", map[string]any{"title": long}, nil, "", nil)
	if strings.Count(out, "\n") != 6 {
		t.Fatalf("long line wrapped:\n%s", out)
	}
}

func TestWizardInsert(t *testing.T) {
	dir := t.TempDir()
	os.MkdirAll(filepath.Join(dir, "src"), 0o755)
	os.WriteFile(filepath.Join(dir, "src/content.config.ts"), []byte(contentCfg), 0o644)
	info := ProjectInfo{ContentConfig: "src/content.config.ts", AstroVersion: "5.1.0"}
	spec := CollectionSpec{Name: "docs", Folder: "src/content/docs", EntryType: "markdown", Fields: []Field{{Name: "title", Type: "string"}, {Name: "cover", Type: "image", Optional: true}}}
	write := func(f string, b []byte) error { return os.WriteFile(f, b, 0o644) }
	if err := CreateCollection(dir, info, spec, write); err != nil {
		t.Fatal(err)
	}
	out, _ := os.ReadFile(filepath.Join(dir, "src/content.config.ts"))
	cols := ParseContentConfig(string(out), false)
	if len(cols) != 3 || cols[2].Name != "docs" || cols[2].Fields[1].Type != "image" {
		t.Fatalf("got %+v\n%s", cols, out)
	}
	if !strings.Contains(string(out), "export const collections = { blog, authors, docs };") {
		t.Fatalf("collections export:\n%s", out)
	}
}
