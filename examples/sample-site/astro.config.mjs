// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://journal.example.com',
  i18n: {
    locales: ['en', 'fr'],
    defaultLocale: 'en',
  },
});
