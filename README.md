# AstroForge

**A desktop CMS for [Astro](https://astro.build) sites.** Open a site folder, then edit its blog posts, data, images and settings in forms instead of code. When you're done, publish with one button.

AstroForge runs on macOS, Windows and Linux. It is built with [Wails v2](https://wails.io) (Go) and React.

![AstroForge site dashboard](docs/screenshots/03-site-overview.png)

### Why AstroForge?

- **No database, no server, no lock-in.** Every edit is an ordinary file write in your site's own folder. Your Markdown, JSON and YAML stay the source of truth, and you can keep using your code editor alongside the app.
- **Minimal diffs.** Front matter is merged key by key, so untouched keys keep their order, quoting and comments. A one-word edit shows up in Git as a one-word change.
- **It reads your schema.** Fields come from your Astro content collections (`z.object()`, `reference()`, `image()`, enums and so on), so the editor shows the right input for each field.
- **Made for two kinds of user.** *Editor mode* hides files, Git and schemas from writers. *Developer mode* shows all of them.

---

## Contents

1. [Installation](#installation)
2. [Quick start](#quick-start)
3. [User guide](#user-guide)
   - [Adding a site](#1-adding-a-site)
   - [The site dashboard](#2-the-site-dashboard)
   - [Content collections](#3-content-collections)
   - [Editing an entry](#4-editing-an-entry)
   - [Translations](#5-translations)
   - [Media library](#6-media-library)
   - [Pages](#7-pages)
   - [Settings and config files](#8-settings-and-config-files)
   - [Live preview](#9-live-preview)
   - [Publishing](#10-publishing)
   - [Editor mode vs Developer mode](#11-editor-mode-vs-developer-mode)
   - [Creating a new collection](#12-creating-a-new-collection-developer-mode)
   - [Dev server and logs](#13-dev-server-and-logs-developer-mode)
   - [Site setup](#14-site-setup)
4. [What AstroForge supports](#what-astroforge-supports)
5. [Development](#development)
6. [Architecture](#architecture)
7. [Known limitations](#known-limitations)
8. [License](#license)

---

## Installation

### Requirements

| Tool | Why |
| --- | --- |
| **Git** | Publishing (stage, commit, push). AstroForge uses your system `git`, so your existing SSH keys and credential helpers just work. |
| **Node.js + npm / pnpm / yarn** | Only needed for the live preview (`astro dev`). Editing works without it. |

### Download

Every [GitHub release](../../releases) has ready-made builds:

| Platform | File | Notes |
| --- | --- | --- |
| macOS (Apple Silicon and Intel) | `AstroForge-<version>-macos-universal.zip` | Unzip and drag **astroforge.app** to Applications. |
| Windows (x64) | `AstroForge-<version>-windows-x64-setup.exe` | Installer. A `-portable.zip` with just the `.exe` is also attached. |
| Linux (x64) | `AstroForge-<version>-linux-x64.tar.gz` | A single binary. It needs GTK 3 and WebKitGTK 4.1 (`sudo apt install libgtk-3-0 libwebkit2gtk-4.1-0` on Ubuntu 24.04 / Debian 12). |

> The builds are not signed or notarised yet. On macOS, right-click the app and choose **Open** the first time. If macOS says the app is damaged, run `xattr -dr com.apple.quarantine /Applications/astroforge.app`. On Windows, choose **More info → Run anyway** in the SmartScreen prompt.

### Build from source

You need [Go](https://go.dev) 1.26+, Node.js 20+ and the [Wails CLI](https://wails.io/docs/gettingstarted/installation):

```sh
go install github.com/wailsapp/wails/v2/cmd/wails@latest
git clone <this repo> astroforge && cd astroforge
wails build
```

The app is written to `build/bin/`: `astroforge.app` on macOS, `astroforge.exe` on Windows, `astroforge` on Linux. On Linux, install the GTK and WebKitGTK development packages first (`libgtk-3-dev libwebkit2gtk-4.1-dev`) and build with `wails build -tags webkit2_41`.

---

## Quick start

1. Launch AstroForge and click **Add a site**.
2. Choose the folder of an Astro project. The folder that holds `astro.config.*` is the one you want.
3. Open the site. Your collections appear in the sidebar.
4. Click an entry, edit it, and press **⌘S** (or **Ctrl+S** on Windows) to save.
5. Click **Publish to live** to commit and push your changes.

Want to try it without touching a real site? Add the bundled demo at [`examples/sample-site`](examples/sample-site). It's a two-language blog with a JSON data collection, a `file()` loader and config modules. Run `npm install` in that folder if you also want the live preview.

---

## User guide

### 1. Adding a site

The start screen lists every site you manage. Each card shows the Astro version, the current Git branch, how many changes haven't been published yet, the entry and media counts, and when you last published.

![All sites](docs/screenshots/01-dashboard.png)

Click **Add site** (or the dashed **Add a site** card) and pick the project folder. AstroForge detects the Astro version, content config, i18n settings and package manager on its own.

![Add a site dialog](docs/screenshots/02-add-site.png)

AstroForge never writes anything into your site to track it. The list of sites lives in your user config folder:

- macOS: `~/Library/Application Support/AstroForge/sites.json`
- Windows: `%AppData%\AstroForge\sites.json`

Removing a site from AstroForge only takes it off that list. Your files are not touched.

### 2. The site dashboard

Opening a site takes you to its dashboard:

- **Stats**: the number of entries and collections, media files, unpublished changes, and when you last published.
- **Recently edited**: jump straight back into what you were working on. Drafts are labelled.
- **Ready to publish**: every changed file, with a **Publish** button.
- **Collections**: shortcuts to each content type.

![Site dashboard](docs/screenshots/03-site-overview.png)

The **sidebar** is how you get around:

| Section | What's in it |
| --- | --- |
| **Content** | One item per content collection, with an entry count |
| **Media** | Images and files in `src/assets` and `public` |
| **Pages** | Every route in `src/pages` |
| **Settings** | Site-wide data and config files, shown as forms |
| **Preview** | The running site, embedded in the app |
| **Site setup** | Name, mode, deploy hook and other options |

At the bottom of the sidebar you'll find the preview-server switch and the **Publish to live** button. The number on the button is how many files are waiting to be published.

### 3. Content collections

Click a collection to see its entries. You can:

- **Search** by title.
- **Filter** by *All*, *Published* or *Drafts*.
- **Toggle draft status** by clicking the *Draft* or *Published* badge.
- **Manage translations**: on multilingual sites there's a column per locale. A ✓ opens that translation, and **+** creates it.
- **Create** a new entry with **New**, or delete one with the trash icon.

![Blog collection](docs/screenshots/04-collection.png)

Data collections (JSON or YAML, with no Markdown body) work the same way:

![Team data collection](docs/screenshots/07-data-collection.png)

Collections loaded from a single file with Astro's `file()` loader (like **Links** in the demo) are listed read-only, with a link that opens the file in your editor.

### 4. Editing an entry

The editor has two parts:

- **Left:** the title and the Markdown body, with a toolbar for headings, bold, italic, links, code, lists, quotes and inserting media.
- **Right:** the **Details** panel, with one input per schema field.

![Entry editor](docs/screenshots/05-entry-editor.png)

Each schema type gets a matching input:

| Schema | Input |
| --- | --- |
| `z.string()` | Text field. Long strings such as `description` get a text area. |
| `z.number()` | Number field |
| `z.boolean()` | Switch |
| `z.date()` / `z.coerce.date()` | Date picker |
| `z.enum([...])` | Dropdown |
| `z.array(z.string())` | Tag input |
| `image()` | Image picker from the media library |
| `reference('…')` | Text field for the referenced entry's id |
| anything else | JSON editor |

Fields marked with a red `*` are required.

Use **Write / Split / Preview** to switch between the raw Markdown, a side-by-side view and the rendered result:

![Split Markdown view](docs/screenshots/06-markdown-split.png)

Buttons in the top bar:

- **EN / + FR**: switch language, or create a missing translation.
- **Draft**: keep the entry off the live site.
- **View on site**: dock a live preview next to the editor.
- **Save (⌘S)**: write the file to disk.
- **Publish to live**: save, then go straight to publishing. If the entry is a draft, AstroForge asks whether to turn the draft flag off first.

**If the file changes outside the app** (in your code editor, or after a `git pull`), AstroForge reloads it automatically when you have no unsaved edits. If you *do* have unsaved edits, a banner warns you. When you save, it shows a diff so you can pick which version to keep.

### 5. Translations

If `astro.config` declares `i18n.locales`, AstroForge picks them up and:

- adds a column for each locale in collection lists,
- adds a language switcher to the editor,
- creates a translation with one click by copying the entry into the right locale folder for you to translate,
- shows translation objects in config files (for example `src/i18n/ui.ts`) as a side-by-side grid.

### 6. Media library

The **Media** view shows every file in your media folders (`src/assets` and `public` by default).

![Media library](docs/screenshots/08-media.png)

- **Upload** with the button, or drop files anywhere on the page. Choose the target folder with **Upload to**.
- **Filter** by type (Images, Video, Docs, Other) or by name.
- **Unused only** shows files nothing in your site refers to. They're good candidates for clean-up.
- Click a file to see where it's **used**. You can also copy its path, its public URL, an `import` statement or a ready-made `<Image>` tag.

### 7. Pages

**Pages** lists every route in `src/pages`, with its URL (taking your `base` setting into account), language and type: *Page*, *Dynamic* (such as `[...slug]`) or *Endpoint* (such as `rss.xml.js`).

![Pages](docs/screenshots/09-pages.png)

Pages are Astro components, so **Edit** opens the file in your default code editor. **View** opens the route in the live preview.

### 8. Settings and config files

Many sites keep their global settings in small data or config files. AstroForge finds them in `src/data`, `src/i18n`, `src/config`, `src/consts.ts` and similar places, and shows them as forms:

![Settings forms](docs/screenshots/10-settings.png)

- Works with **TS/JS exports** (`export const SITE = {...}`), **JSON** and **YAML**.
- Saving rewrites **only the values you changed**. Formatting and comments stay as they were.
- Values that are code (function calls, imports, expressions) are shown read-only, so the form can't break them.

In Editor mode this section is called **Settings**. In Developer mode it's **Config files**.

### 9. Live preview

Click ▶ at the bottom of the sidebar to start the site's own `astro dev` server. The **Preview** view then shows the running site inside the app.

![Live preview](docs/screenshots/15-preview.png)

- Type a path in the address bar to go to any page.
- Use the device buttons to check phone and tablet widths, or open the page in your browser.
- Saved edits show up straight away through Astro's hot reload.

If the site's dependencies aren't installed yet, the sidebar shows an **Install** button instead. It uses whichever package manager the project uses: npm, pnpm, yarn or bun.

### 10. Publishing

**Publish to live** sends your changes to your Git remote. If your host builds the site on push (Netlify, Vercel, Cloudflare Pages and so on), this deploys it.

![Publish dialog](docs/screenshots/12-publish.png)

1. Choose which changed files to include. All of them are selected by default.
2. Describe the change. A message is filled in for you.
3. Optionally tick **Trigger deploy hook** (see [Site setup](#14-site-setup)).
4. Click **Publish now**.

AstroForge then runs **stage → commit → push → deploy hook** and shows the status of each step. If something fails, it tells you what went wrong in plain language and how to fix it. Common cases are SSH or HTTPS sign-in problems, a push rejected because the remote has newer commits, or no remote set up yet.

**Review changes** shows the exact diff before you publish.

### 11. Editor mode vs Developer mode

Use the **Editor | Developer** switch at the top of the sidebar. AstroForge remembers the choice for each site.

| | Editor mode | Developer mode |
| --- | --- | --- |
| File paths | hidden | shown |
| Git branch, working tree, last commit | hidden | shown |
| Schema source per collection | hidden | shown |
| Raw front matter | hidden | shown |
| New-collection wizard, Dev server log | hidden | shown |
| Publish button | **Publish to live** | **Commit & push** |

Developer mode on the dashboard:

![Developer mode](docs/screenshots/13-developer-mode.png)

Hand the app to a writer in Editor mode and they only see their content.

### 12. Creating a new collection (Developer mode)

Click **+** next to *Content* in the sidebar to open the wizard:

![New collection wizard](docs/screenshots/14-new-collection.png)

1. Give the collection a name and folder.
2. Choose **Markdown** (fields plus a body) or **Data only** (`.json` / `.yaml`).
3. Optionally make it **Translatable**, which adds one subfolder per locale.
4. Build the fields: add, rename, set the type, mark them optional, reorder.

The code preview on the right shows exactly what will be added. **Create collection** inserts the `defineCollection(...)` into your content config, adds it to `export const collections`, and adds any missing imports.

### 13. Dev server and logs (Developer mode)

The **Dev server** view streams the output of `astro dev`. It also has buttons for **astro sync** (to regenerate types after schema changes) and **Stop**.

![Dev server log](docs/screenshots/16-dev-server.png)

### 14. Site setup

![Site setup](docs/screenshots/11-site-setup.png)

| Setting | What it does |
| --- | --- |
| **Display name** | The name shown on the start screen and in the sidebar |
| **Folder** | Where the site lives. **Show** opens it in Finder or Explorer. |
| **Mode** | The default mode for this site: Editor or Developer |
| **Deploy hook URL** | Optional build-hook URL from Netlify, Vercel or Cloudflare Pages. AstroForge calls it after a successful push. |
| **Media folders** | Comma-separated folders, relative to the site, that the media library scans. The default is `src/assets, public`. |
| **Dev server port** | The port for `astro dev`. The default is 4321. |
| **Remove site** | Stop managing the site in AstroForge. Your files are not touched. |

---

## What AstroForge supports

| Area | Details |
| --- | --- |
| Astro versions | Astro 5 content layer (`src/content.config.ts`, with `glob()` and `file()` loaders) and Astro 4 (`src/content/config.ts`) |
| Where schemas come from | `.astro/collections/*.schema.json` first, then `z.object()` in the content config, then a schema inferred from existing entries |
| Content formats | `.md`, `.mdx`, `.json`, `.yaml` / `.yml` |
| i18n | `i18n.locales` and `defaultLocale` from `astro.config` |
| Config forms | TS/JS exports, JSON, YAML |
| Git | Whatever your system `git` supports: SSH agent, credential helpers, Git Credential Manager |
| Platforms | macOS (universal), Windows x64, Linux x64 |

---

## Development

```sh
wails dev            # hot-reload development (also served to a browser at http://localhost:34115)
wails build          # → build/bin/astroforge.app (or .exe on Windows)
go test ./...        # parser / round-trip / sample-site tests
```

Set `ASTROFORGE_REGISTRY=/path/to/sites.json` to use a different site list. This is useful for testing, or for running a dev build next to your normal install without the two mixing.

The full product spec is in [`plan.md`](plan.md).

### Releasing

Two GitHub Actions workflows live in `.github/workflows/`:

| Workflow | Runs when | What it does |
| --- | --- | --- |
| `release.yml` | A GitHub release is **published** | Builds macOS (universal), Windows (installer + portable zip) and Linux (tar.gz) in parallel, stamps the release version into the app, and attaches the files to the release. Run it by hand from the Actions tab to get test builds as workflow artifacts without creating a release. |
| `pages.yml` | A push to `main` that changes `website/` (or a manual run) | Builds the website and deploys it to GitHub Pages. The base path for `https://<user>.github.io/<repo>/` is set automatically. |

To ship a version, create a release with a tag such as `v0.2.0` (**Releases → Draft a new release**, or `gh release create v0.2.0 --generate-notes`). The files appear on the release after about 5–10 minutes. Versions need the form `x.y.z`; a suffix like `v0.2.0-beta.1` is fine, but the app reports `0.2.0`.

**One-time GitHub Pages setup:** in the repository go to **Settings → Pages** and set **Source** to **GitHub Actions**.

The project website lives in [`website/`](website). It's an Astro site you can edit with AstroForge itself; see [its README](website/README.md).

## Architecture

```
main.go / app*.go       Wails-bound API (the only thing the UI talks to)
internal/astro          project detection, JS-literal parser, schema, entries, pages, config forms, wizard
internal/media          media listing, dimensions, usage cross-reference
internal/gitsvc         system git (status/diff/commit/push + auth error help)
internal/proc           astro dev / install / sync supervisor
internal/watch          debounced recursive file watcher
internal/registry       site index JSON
internal/fsutil         file writes, reveal / open-in-editor helpers
frontend/src            React UI (views/, components/)
website/                marketing site (Astro)
```

Site files reach the webview through a Go asset handler at `/sitefile/<siteId>/<path>` (thumbnails, Markdown previews). Markdown preview HTML is sanitised before rendering, because the webview can call the Go bindings.

## Known limitations

- Not built yet (planned for 1.0): image optimisation on upload, auto-update, signed and notarised installers, an onboarding tour.
- After a deploy hook fires, AstroForge doesn't check whether the deploy succeeded.
- There's no undo history yet. All writes go through one function (`fsutil.WriteRecorder.Write`), so that's where it would plug in.
- Git runs through the system `git` binary rather than go-git. That keeps authentication behaving exactly as it does in your terminal.

## License

[MIT](LICENSE) © 2026 Ivan Marinkovic
