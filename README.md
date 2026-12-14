# AstroForge

A standalone desktop CMS for Astro sites (macOS / Windows), built with Wails v2 (Go) + React. See `plan.md` for the PRD.

Every edit is a normal file write in the site's own folder — no database, no server. The site registry lives in the OS user-config dir (`~/Library/Application Support/AstroForge/sites.json` on macOS), never inside a site.

## Run

```sh
wails dev            # hot-reload development (also served to a browser at http://localhost:34115)
wails build          # → build/bin/astroforge.app (or .exe on Windows)
go test ./...        # parser / round-trip / sample-site tests
```

Try it against `examples/sample-site` (i18n blog, JSON data collection, `file()` loader, config modules). Run `npm install` there if you want the live preview.

`ASTROFORGE_REGISTRY=/path/to/sites.json` overrides the registry location (handy for testing).

## What's implemented (MVP + Beta scope of the PRD)

| Area | Notes |
| --- | --- |
| Multi-site dashboard | Cards with Astro version, branch, unpublished count, entry/media counts, last published |
| Content collections | Schema from `.astro/collections/*.schema.json` → `z.object()` in content config → inferred from entries. Astro 5 loaders (`glob`, `file`) and Astro 4 `src/content/config.ts` |
| Entry editor | Field per schema type (string, long text, number, boolean, date, enum, tags, image picker, reference, JSON), Markdown editor with toolbar + Write/Split/Preview, draft toggle, ⌘S |
| File-native saves | Front matter is merged node-by-node: untouched keys keep order, quoting and comments, so diffs are minimal |
| Concurrent edits | File watcher reloads clean entries; dirty entries get a banner, and a save over an external change shows a diff to pick the winner |
| Translations | `i18n.locales` from `astro.config`, per-locale columns, one-click "create translation", language switcher in the editor, side-by-side grid for i18n config objects |
| New collection wizard | Field builder + live code preview; inserts `defineCollection(...)` and registers it in `export const collections` |
| Media library | `src/assets` + `public` (configurable), upload via picker or drag-and-drop, filters, **Unused only**, Used in, copy path / URL / import / `<Image>` |
| Pages | Routes in `src/pages` with URL (base-aware), language and type; Edit opens your editor |
| Config files | `src/data`, `src/i18n`, `src/config`, `src/consts.ts`, …: TS/JS exports, JSON and YAML as forms. Saves rewrite only changed spans; code values are read-only |
| Dev server + live preview | Managed `astro dev` child process, logs, install deps, `astro sync`, embedded preview with device widths, docked preview next to the editor |
| Publish | Stage → commit → push → optional deploy hook, with per-step status and plain-language fixes for SSH/HTTPS auth, rejected pushes and missing remotes |
| Modes | Editor mode hides paths, Git and schema details; Developer mode shows raw front matter, file paths, Git status and schema source |

## Architecture

```
main.go / app*.go       Wails-bound API (the only thing the UI talks to)
internal/astro          project detection, JS-literal parser, schema, entries, pages, config forms, wizard
internal/media          media listing, dimensions, usage cross-reference
internal/gitsvc         system git (status/diff/commit/push + auth error help)
internal/proc           astro dev / install / sync supervisor
internal/watch          debounced recursive file watcher
internal/registry       site index JSON
frontend/src            React UI (views/, components/)
```

Site files reach the webview through a Go asset handler at `/sitefile/<siteId>/<path>` (thumbnails, Markdown previews). Markdown preview HTML is sanitised before rendering, because the webview can call the Go bindings.

## Deviations from the PRD / not yet done

- **Git**: uses the system `git` binary for everything instead of go-git with a fallback. This gives the same auth behaviour (SSH agent, credential helpers, GCM) with one code path.
- **1.0 milestone items are not built**: image optimisation on upload, auto-update, notarised/signed installers, onboarding tour.
- Deploy status is not polled (as specified for v1).
- No undo log yet: all writes go through one function (`fsutil.WriteRecorder.Write`), so that is where it would plug in.

## License

[MIT](LICENSE) © 2026 Ivan Marinkovic
