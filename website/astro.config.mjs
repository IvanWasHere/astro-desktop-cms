// @ts-check
import { defineConfig } from 'astro/config';

// The GitHub Pages workflow sets SITE_URL and BASE_PATH (e.g. https://you.github.io and /astroforge).
// Locally, or on a custom domain at the root, the defaults apply. Replace the default domain once there is one.
export default defineConfig({
  site: process.env.SITE_URL || 'https://astroforge.example.com',
  base: process.env.BASE_PATH || '/',
});
