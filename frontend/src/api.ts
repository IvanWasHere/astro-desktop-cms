import * as Go from '../wailsjs/go/main/App';
import { EventsOn, ClipboardSetText } from '../wailsjs/runtime/runtime';
import type { astro, main, media, gitsvc, proc, registry } from '../wailsjs/go/models';

export { Go, EventsOn };
export type { astro, main, media, gitsvc, proc, registry };

export type Mode = 'editor' | 'developer';

/** URL that serves a file from the site folder to the webview (thumbnails, previews). */
export function fileUrl(siteId: string, rel: string) {
  return `/sitefile/${siteId}/${rel.split('/').map(encodeURIComponent).join('/')}`;
}

export async function copy(text: string) {
  try {
    await ClipboardSetText(text);
  } catch {
    await navigator.clipboard?.writeText(text);
  }
}

export function errMsg(e: unknown): string {
  if (typeof e === 'string') return e;
  if (e instanceof Error) return e.message;
  return String(e);
}

export function humanize(s: string) {
  if (!s) return s;
  if (s === 'default') return 'Settings';
  const spaced = s
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2');
  if (spaced === spaced.toUpperCase()) return spaced.charAt(0) + spaced.slice(1).toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function relTime(iso?: string) {
  if (!iso) return 'never';
  const d = new Date(iso).getTime();
  if (isNaN(d)) return iso;
  const s = (Date.now() - d) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
}

export function fmtDate(v?: string) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return v;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function fmtSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Resolve an entry-relative or public path to a site-relative path. */
export function resolveAssetPath(entryPath: string, value: string): string | null {
  if (!value || /^https?:/.test(value)) return null;
  if (value.startsWith('/')) return 'public' + value;
  if (value.startsWith('~/') || value.startsWith('@/')) return 'src/' + value.slice(2);
  const parts = entryPath.split('/');
  parts.pop();
  for (const seg of value.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.' && seg !== '') parts.push(seg);
  }
  return parts.join('/');
}

/** Path from an entry file to an asset, as Astro's image() expects. */
export function relativeFrom(entryPath: string, target: string) {
  const from = entryPath.split('/');
  from.pop();
  const to = target.split('/');
  let i = 0;
  while (i < from.length && i < to.length && from[i] === to[i]) i++;
  const up = from.length - i;
  const rel = [...Array(up).fill('..'), ...to.slice(i)].join('/');
  return up === 0 ? './' + rel : rel;
}

export const isMac = navigator.platform.toLowerCase().includes('mac');
export const modKey = isMac ? '⌘' : 'Ctrl+';
