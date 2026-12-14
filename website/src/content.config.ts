import { defineCollection, z } from 'astro:content';
import { glob, file } from 'astro/loaders';

// Everything a writer might change lives in collections, so the site can be edited with AstroForge itself.

const icons = ['form', 'image', 'rocket', 'eye', 'toggle', 'diff', 'sync', 'globe', 'sliders', 'wand', 'layout', 'grid', 'layers'] as const;

const features = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/features' }),
  schema: ({ image }) => z.object({
    title: z.string(),
    summary: z.string(),
    icon: z.enum(icons),
    order: z.number(),
    // Spotlight features get their own section with a screenshot; the rest go in the grid.
    spotlight: z.boolean().default(false),
    eyebrow: z.string().optional(),
    screenshot: image().optional(),
    screenshotAlt: z.string().optional(),
  }),
});

const faq = defineCollection({
  loader: file('src/data/faq.json'),
  schema: z.object({ id: z.string(), question: z.string(), answer: z.string(), order: z.number() }),
});

const roadmap = defineCollection({
  loader: file('src/data/roadmap.json'),
  schema: z.object({ id: z.string(), title: z.string(), detail: z.string(), status: z.enum(['done', 'next', 'later']) }),
});

export const collections = { features, faq, roadmap };
