import { defineCollection, z, reference } from 'astro:content';
import { glob, file } from 'astro/loaders';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/blog' }),
  schema: ({ image }) => z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    heroImage: image().optional(),
    category: z.enum(['news', 'guide', 'release']),
    tags: z.array(z.string()).default([]),
    author: reference('team').optional(),
    draft: z.boolean().default(false),
  }),
});

const team = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/team' }),
  schema: z.object({
    name: z.string(),
    role: z.string(),
    bio: z.string().optional(),
    featured: z.boolean().default(false),
  }),
});

const links = defineCollection({
  loader: file('src/data/links.json'),
  schema: z.object({ id: z.string(), label: z.string(), href: z.string().url() }),
});

export const collections = { blog, team, links };
