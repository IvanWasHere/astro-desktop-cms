# AstroForge website

The marketing site for AstroForge, built with Astro 5. It's a single static page (`src/pages/index.astro`) with no client framework. The only scripts are a screenshot lightbox and a reveal-on-scroll effect.

```sh
npm install
npm run dev       # http://localhost:4321
npm run build     # → dist/  (static, deploy anywhere)
```

## Editing the content

The copy lives in content collections and data files, not in the page, so you can edit the site with AstroForge itself. Add this `website/` folder as a site in the app.

| What | Where |
| --- | --- |
| Name, tagline, hero text, GitHub link | `src/data/site.json` (shows under **Settings** in AstroForge) |
| Feature sections and cards | `src/content/features/*.md`. Set `spotlight: true` to give a feature its own section with a screenshot; the others go in the card grid. `order` sets the position. |
| FAQ | `src/data/faq.json` |
| Roadmap | `src/data/roadmap.json` (`status`: `done`, `next` or `later`) |
| Screenshots | `src/assets/screenshots/` (copied from `docs/screenshots/`; Astro converts them to responsive WebP at build time) |

Once the repository is public, set `githubUrl` in `src/data/site.json` to show the GitHub buttons. Set `site` in `astro.config.mjs` to the real domain so canonical and Open Graph URLs are correct.
