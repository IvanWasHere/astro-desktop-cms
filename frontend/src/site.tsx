import { createContext, useContext } from 'react';
import type { main, proc, astro, Mode } from './api';

export type Route =
  | { v: 'overview' }
  | { v: 'collection'; name: string }
  | { v: 'entry'; collection: string; path: string }
  | { v: 'media' }
  | { v: 'pages' }
  | { v: 'config'; path?: string }
  | { v: 'preview'; path?: string }
  | { v: 'settings' }
  | { v: 'new-collection' }
  | { v: 'devlog' };

export type PublishRequest = { paths?: string[]; action?: 'publish' | 'update'; title?: string; onDone?: () => void };

export type SiteCtx = {
  siteId: string;
  detail: main.SiteDetail;
  mode: Mode;
  dev: boolean; // developer mode shortcut
  route: Route;
  navigate: (r: Route) => Promise<void>;
  refresh: () => Promise<void>;
  fsTick: number;
  lastChanged: string[];
  setDirty: (d: boolean) => void;
  publish: (r: PublishRequest) => void;
  devInfo: proc.Info;
  logs: string[];
  startDev: () => Promise<void>;
  collection: (name: string) => astro.Collection | undefined;
};

export const SiteContext = createContext<SiteCtx>(null as unknown as SiteCtx);
export const useSite = () => useContext(SiteContext);

export function previewBase(ctx: SiteCtx) {
  return ctx.devInfo.status === 'running' && ctx.devInfo.url ? ctx.devInfo.url : '';
}
