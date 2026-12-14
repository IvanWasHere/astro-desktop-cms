# PRD: AstroForge — Standalone Desktop CMS for Astro Sites

| Field | Value |
| --- | --- |
| Document | Product Requirements Document (Lean) |
| Status | Draft for review |
| Date | 2026-11-25 |
| Owner | Product |
| Audience | PMs & stakeholders |
| Target platforms | macOS, Windows |

## 1. Problem & Opportunity

Astro is a fast-growing static site framework, but editing an Astro site today means choosing between two unsatisfying options:

1. **Edit files by hand** in a code editor — writing YAML front matter, TypeScript schemas, and Markdown. Powerful, but hostile to non-developers and slow even for developers.
2. **Bolt on a headless CMS** (Sanity, Contentful, Storyblok) — adds a database, a server, a monthly bill, and a permanent dependency on a third party.

The VS Code extension [vscode-astro-cms-dashboard](https://github.com/IvanWasHere/vscode-astro-cms-dashboard) proved a third path: a WordPress-style admin dashboard that reads and writes the project's own files — no database, no server, no lock-in. But it is locked inside VS Code, only manages one site at a time, has no publish workflow, and is invisible to anyone who doesn't open a code editor.

**AstroForge** is a standalone desktop application that takes this proven concept and ships it as an independent, cross-platform product. It manages unlimited Astro sites, gives non-technical editors a real CMS experience, and adds one-click publish to Git + deploy hooks — closing the loop from "draft a post" to "live on the internet" without leaving the app.

## 2. Goals & Non-Goals

### Goals

- **Standalone**: runs as a native macOS / Windows app; no VS Code, no terminal, no Node toolchain knowledge required to use it.
- **Unlimited sites**: manage any number of Astro projects from one app, each independent.
- **File-native**: every edit is a normal file write. No database, no proprietary store, no lock-in. `git diff` always tells the truth.
- **Two audiences, one app**: a simple "Editor" mode for content writers and a "Developer" mode for power users — switchable per site.
- **Publish in one click**: commit, push, and optionally trigger a deploy webhook (Vercel / Netlify / Cloudflare Pages).
- **Parity with the reference extension** for core CMS features: content collections, media, pages, config files, translations, dev server control.

### Non-Goals (for v1)

- Not a code editor or IDE. The app edits content and config; `.astro` page components are edited in the user's editor of choice.
- Not a hosting provider. We push to Git; deploy is the platform's job.
- Not a headless CMS. There is no API server, no multi-user backend, no role-based access control beyond the local OS user.
- No Linux build in v1 (deferred to post-1.0).
- No AI-assisted writing in v1.

## 3. Target Users & Modes

The app supports two personas via a per-site mode toggle.

### Persona A — Content Editor (Marketing / Writer / Site Owner)

Wants to publish posts, update the team page, swap a hero image, and see the change live — without touching Markdown, Git, or a terminal. The **Editor mode** hides file paths, slugs, Git status, and schema jargon. It surfaces a WordPress-like dashboard: "Posts", "Media", "Pages", "Settings". Publish is a single button labelled **Publish to live**.

### Persona B — Developer (Astro / JS dev)

Owns the site's code. Wants a fast way to manage content collections, draft schema changes, run the dev server, and push to Git. The **Developer mode** shows file paths, raw front matter preview, Git status per file, branch name, the `content.config.ts` schema source, and a "New collection" wizard. Publish is **Commit & push** with a commit-message field and an optional deploy-hook checkbox.

Both modes operate on the same files; the difference is what the UI exposes.

## 4. Core Features

### 4.1 Multi-site Dashboard (new, beyond the reference)

The landing screen lists every managed Astro site as a card showing: site name, Astro version, last published timestamp, Git branch, dirty/clean status, and entry/media counts. Add a site by selecting a local folder containing `astro.config.*`. The app stores site metadata (display name, folder path, preferred mode, deploy hook URL) in a local config file under the OS user data directory — never inside the site folder.

### 4.2 Content Collections (parity with reference)

- Auto-discover collections from `src/content.config.ts`.
- List entries with title, slug, date, draft badge, and per-language columns (✓ exists / + missing) for translatable collections.
- Schema-driven entry editor: markdown body (Write / Preview toggle, toolbar with heading / bold / italic / link / lists / quote / add-media) plus one form input per schema field.
- Supported field types: `z.string`, long-string → textarea, `z.number`, `z.boolean`, `z.date`, `z.enum`, `z.array(z.string)` → tags, `image()` → image picker, fallback → raw JSON.
- Draft / publish toggle that flips the `draft:` frontmatter line.
- **New collection wizard**: name, folder, entry type (Markdown vs data-only), translatable flag, field builder, live code preview, writes `defineCollection(...)` into `content.config.ts` and creates the folder.
- Schema detection order: Astro's generated `.astro/collections/*.schema.json` → parse the `z.object({...})` in content config → infer from existing entries.
- File watching: refresh on disk changes from any source; while editing an entry, only refresh the menu so unsaved work survives.

### 4.3 Translations (parity)

Recognises `i18n.locales` in `astro.config`. Per-locale columns, one-click "create translation" copies the source entry into the right language folder with the same slug, and the editor links between language versions. Config files show translation pairs side by side.

### 4.4 Media Library (parity + optimization)

- Grid of every file in `src/assets` and `public` (configurable).
- Upload via button or drag-and-drop; pick target folder.
- Filter by name, type, or **Unused only** (cross-references all source files).
- Per-file details: folder, size, dimensions, modified date, **Used in** (click to open the referencing file).
- Copy path, copy URL, copy `import` statement, copy `<Image>` tag.
- **New for standalone**: on upload, optionally run an image-optimization pass (sharp / native binary) to generate WebP + AVIF variants and insert the correct `<picture>` markup. Off by default; opt-in per site.

### 4.5 Pages (parity)

Lists every route in `src/pages` with title, file, URL (including base path), language, and type (Page / Dynamic / Endpoint). Edit opens the `.astro` file in the OS default editor; View opens the route in the embedded preview (see 4.7) or system browser.

### 4.6 Config Files (parity)

Auto-discovers `src/data/*.ts`, `src/i18n/*.ts`, `src/data/*.json`, `*.yaml` and exposes them as forms — like a WordPress Customizer. Each exported value becomes a section; text/number/boolean become inputs; lists support add/duplicate/reorder/remove; code values (imports, `import.meta.env`, function calls) render read-only with an **Edit in file** link. Saving rewrites only changed values and preserves comments and formatting.

### 4.7 Live Preview (new)

An embedded preview pane renders the running Astro dev server (`http://localhost:4321` by default) with hot-reload via Astro's HMR websocket. The app starts / stops `astro dev` as a managed child process and surfaces its status in the sidebar. "View on site" links inside the entry editor deep-link into the preview pane so editors see their draft post rendered live without switching windows.

### 4.8 Publish Workflow (new — the headline feature)

A single **Publish** action (per site, or per entry with "publish this post now") that runs:

1. **Stage** — optionally review a diff of pending file changes.
2. **Commit** — writes a commit on the current branch. Commit message is auto-generated ("content: update <entry>", "content: publish <entry>", "media: add <file>") and editable.
3. **Push** — `git push origin <branch>`. Requires a configured remote; if Git auth fails, the app explains how to fix it (SSH key, credential helper, or PAT) rather than silently failing.
4. **Deploy hook** — optional `POST` to a user-configured deploy webhook (Vercel / Netlify / Cloudflare Pages build hook URL). Fire-and-forget; the app shows "deploy triggered" but does not poll build status in v1.

Every step is surfaced as a single progress sheet with a clear success / failure state. If any step fails, the app stops and tells the user exactly which step and why — no partial silent pushes.

The publish workflow is the primary value the standalone app adds over the reference extension, which only writes files and leaves Git to the user.

## 5. Architecture

```
┌─────────────────────────────────────────────────────────┐
│                   React UI (frontend)                    │
│  Vite-bundled, served in a Wails webview                 │
│  Components, forms, markdown editor, preview iframe      │
└────────────────────────┬────────────────────────────────┘
                         │ Wails IPC (typed, bidirectional)
┌────────────────────────▼────────────────────────────────┐
│                   Go backend (Wails)                     │
│  ┌──────────┐ ┌──────────┐ ┌────────┐ ┌──────────────┐  │
│  │ FileSystem│ │  Git     │ │ Process│ │  Site Index  │  │
│  │ Service   │ │  Service │ │ Mgr    │ │  (multi-site)│  │
│  │ (read/    │ │(go-git / │ │(astro  │ │  (local JSON │  │
│  │  write /  │ │ shell out│ │ dev,   │ │  registry)   │  │
│  │  watch)   │ │  to git) │ │ sharp) │ │              │  │
│  └──────────┘ └──────────┘ └────────┘ └──────────────┘  │
└─────────────────────────────────────────────────────────┘
                         │
          Native OS: file dialogs, menubar, tray, auto-update
```

- **Frontend**: React + TypeScript, bundled by Vite, loaded into the Wails webview. No network dependency at runtime; all data comes over IPC.
- **Backend**: Go via Wails v2. Modules:
  - **FileSystem Service** — read/write/watch the site folder. Uses OS-native file watchers (FSEvents on macOS, ReadDirectoryChangesW on Windows). All writes go through one function so the app can record an undo log and emit "file changed" events to the UI.
  - **Git Service** — preferred path is `go-git` for status / diff / commit / push without shelling out, falling back to the system `git` binary for auth edge cases (SSH agent, credential helper). Never stores credentials itself; relies on the OS Git credential store.
  - **Process Manager** — spawns and supervises `astro dev` (and `astro sync`) as child processes, captures stdout/stderr, and reports status + port.
  - **Site Index** — a small JSON file in the OS user-data dir listing managed sites, their folder, mode, deploy hook URL, and last-published timestamp.
- **IPC**: Wails-generated typed bindings; the frontend never touches the filesystem or Git directly.
- **Auto-update**: Wails' built-in updater checks a hosted `latest.json` on launch; signed updates on macOS (notarized), standard installer updates on Windows.

## 6. UX — Key Flows

1. **First run**: empty dashboard → "Add your first Astro site" → folder picker → app detects `astro.config.*`, runs a quick schema scan, suggests Editor or Developer mode based on whether Git is initialised.
2. **Add site**: dashboard "+" → folder picker → name (auto from `package.json`) → mode → done. Site appears as a card.
3. **Edit a post**: open site → Content → collection → entry → edit fields/markdown → ⌘S saves to disk → preview pane hot-reloads.
4. **Publish a post**: in the entry editor, **Publish to live** → review diff → commit message → push → optional deploy hook → success toast.
5. **Publish whole site**: dashboard card → **Publish** → same flow but stages all pending changes.

## 7. Milestones

| Phase | Scope | Target |
| --- | --- | --- |
| **MVP** | Single-site open + content collections editor + media library + dev server control + file save. No Git, no publish, no preview iframe. Validates the file-native editing loop. | Internal alpha, ~6 weeks |
| **Beta** | Multi-site dashboard + translations + config-file forms + embedded live preview + publish workflow (commit / push / deploy hook) + Editor/Developer mode toggle. Feature-complete vs. reference extension plus the new headline features. | Closed beta, ~10 weeks |
| **1.0** | Image optimization on upload + auto-update + notarized macOS build + signed Windows installer + in-app help / onboarding tour. Public release. | ~14 weeks total |

Post-1.0 candidates: Linux build, deploy-status polling, multi-user via shared Git remote, AI writing assistant.

## 8. Success Metrics

| Metric | Target (90 days post-1.0) | Why |
| --- | --- | --- |
| Active installs | 2,000+ | Validates standalone demand beyond the VS Code extension's niche |
| Sites managed per user (median) | ≥ 2 | Confirms multi-site is a real need, not a nice-to-have |
| Publish success rate | ≥ 95% | The publish workflow is the headline feature; failures kill trust |
| Editor-mode adoption | ≥ 40% of sessions in Editor mode | Proves the app reaches non-developers, not just devs |
| Net Promoter Score | ≥ 40 | Product-market fit signal for a dev-adjacent tool |

## 9. Risks & Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| **Git auth fragmentation** (SSH keys, PATs, credential managers, GCM) across macOS/Windows | Publish workflow fails for users with non-default auth | Ship `go-git` for plumbing but fall back to system `git` for auth; surface a clear "fix your Git auth" guide; never store credentials. |
| **Astro version drift** — schema format, content collections API, config shape change across Astro versions | App breaks on newer/older Astro sites | Pin supported Astro version range (≥ 4.x); read from generated `.astro/collections/*.schema.json` first (Astro's contract) before parsing source; warn on unsupported versions. |
| **Cross-platform path handling** — Windows backslashes, case sensitivity, symlinks | Files written to wrong place or watch misses changes | All paths normalised to forward-slash internally via Go's `filepath`; case-insensitive watch on macOS/Windows; explicit symlink resolution. |
| **Wails webview differences** — WKWebView on macOS vs WebView2 on Windows render/CSS quirks | UI looks broken on one platform | Use only evergreen CSS; test both webviews on every Beta build; avoid platform-specific web APIs. |
| **File-watch performance on huge sites** — thousands of files in `src/content` or `public` | UI freezes or high CPU | Debounce watch events; index file metadata; lazy-load collection lists. |
| **Concurrent edits** — user edits a file in their IDE while the app has unsaved form changes | Data loss / clobbering | Track "dirty in app" vs "changed on disk" per entry; on conflict, show a diff and ask which version wins. |

## 10. Open Questions

1. **Monetization** — free open-source (community play) vs. paid proprietary vs. open-core with paid deploy/telemetry features? Decision needed before Beta.
2. **Telemetry / analytics** — opt-in usage stats to inform roadmap, or none at all? Privacy stance affects enterprise adoption.
3. **Deploy-status polling** — v1 fires the webhook and stops. Should we poll Vercel/Netlify/Cloudflare build status for a "deploy succeeded" confirmation? Adds value, adds scope.
4. **Image optimization** — bundled `sharp` native binary or a WASM alternative? Affects installer size (~40 MB vs ~5 MB).
5. **Auto-update channel** — self-hosted `latest.json` on our domain, or GitHub Releases as the update source?
6. **Editor mode scope creep** — where exactly is the line between "Editor mode" (hides complexity) and "patronising"? Needs usability testing with real writers before Beta.
7. **Multi-user collaboration** — out of scope for v1, but if two people edit the same site on different machines via a shared Git remote, do we need a "pull before edit" guard? Defer to post-1.0 but flag now.
