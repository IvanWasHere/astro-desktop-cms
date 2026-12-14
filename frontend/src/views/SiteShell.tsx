import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Go, EventsOn, main, proc, errMsg, humanize, Mode } from '../api';
import { SiteContext, Route, PublishRequest, SiteCtx } from '../site';
import { useConfirm, useToast, Segmented } from '../components/ui';
import {
  IconBack, IconHome, IconFiles, IconImage, IconLayout, IconSliders, IconEye, IconGear, IconPlus,
  IconRocket, IconPlay, IconStop, IconBranch, IconTerminal, IconDatabase,
} from '../icons';
import Overview from './Overview';
import CollectionView from './CollectionView';
import EntryEditor from './EntryEditor';
import MediaLibrary from './MediaLibrary';
import PagesView from './PagesView';
import ConfigView from './ConfigView';
import PreviewView from './PreviewView';
import SiteSettings from './SiteSettings';
import CollectionWizard from './CollectionWizard';
import DevLog from './DevLog';
import PublishSheet from '../components/PublishSheet';

export default function SiteShell({ siteId, onExit, openPublish, onPublishOpened }: {
  siteId: string; onExit: () => void; openPublish: boolean; onPublishOpened: () => void;
}) {
  const [detail, setDetail] = useState<main.SiteDetail | null>(null);
  const [error, setError] = useState('');
  const [route, setRoute] = useState<Route>({ v: 'overview' });
  const [fsTick, setFsTick] = useState(0);
  const [lastChanged, setLastChanged] = useState<string[]>([]);
  const [devInfo, setDevInfo] = useState<proc.Info>({ siteId, status: 'stopped', port: 0, url: '', error: '', task: '' } as proc.Info);
  const [logs, setLogs] = useState<string[]>([]);
  const [publishReq, setPublishReq] = useState<PublishRequest | null>(null);
  const dirty = useRef(false);
  const toast = useToast();
  const confirm = useConfirm();

  const refresh = useCallback(async () => {
    try {
      const d = await Go.GetSiteDetail(siteId);
      setDetail(d);
    } catch (e) { setError(errMsg(e)); }
  }, [siteId]);

  useEffect(() => {
    Go.OpenSite(siteId).then(d => {
      setDetail(d);
      setDevInfo(d.dev);
      if (openPublish) { setPublishReq({}); onPublishOpened(); }
    }).catch(e => setError(errMsg(e)));
    Go.DevServerLogs(siteId).then(setLogs);
  }, [siteId]);

  // Live updates from the backend.
  useEffect(() => {
    let timer: number | undefined;
    const offFs = EventsOn('fs:changed', (ev: { siteId: string; paths: string[] }) => {
      if (ev.siteId !== siteId) return;
      setLastChanged(ev.paths);
      setFsTick(t => t + 1);
      clearTimeout(timer);
      timer = window.setTimeout(refresh, 400);
    });
    const offStatus = EventsOn('dev:status', (info: proc.Info) => {
      if (info.siteId !== siteId) return;
      setDevInfo(info);
      if (info.task === 'install-done') { toast('Dependencies installed', 'success'); refresh(); }
    });
    const offLog = EventsOn('dev:log', (ev: { siteId: string; line: string }) => {
      if (ev.siteId === siteId) setLogs(l => (l.length > 800 ? [...l.slice(-700), ev.line] : [...l, ev.line]));
    });
    return () => { offFs(); offStatus(); offLog(); clearTimeout(timer); };
  }, [siteId, refresh]);

  // Warn before leaving an editor with unsaved changes.
  const navigate = useCallback(async (r: Route) => {
    if (dirty.current) {
      const ok = await confirm({ title: 'Discard unsaved changes?', body: 'You have edits that have not been saved to disk.', confirm: 'Discard', danger: true, cancel: 'Keep editing' });
      if (!ok) return;
      dirty.current = false;
    }
    setRoute(r);
  }, [confirm]);

  const startDev = useCallback(async () => {
    try { await Go.StartDevServer(siteId); } catch (e) { toast(errMsg(e), 'error'); }
  }, [siteId]);

  const ctx: SiteCtx | null = useMemo(() => detail && ({
    siteId, detail, mode: (detail.site.mode as Mode) || 'editor', dev: detail.site.mode === 'developer',
    route, navigate, refresh, fsTick, lastChanged,
    setDirty: (d: boolean) => { dirty.current = d; },
    publish: (r: PublishRequest) => setPublishReq(r),
    devInfo, logs, startDev,
    collection: (n: string) => detail.collections.find(c => c.name === n),
  }), [detail, route, fsTick, lastChanged, devInfo, logs, navigate, refresh, startDev]);

  if (error) return (
    <div className="dash"><div className="dash-head drag"><button className="btn nodrag" onClick={onExit}><IconBack />All sites</button></div>
      <div className="empty"><h2>Couldn't open this site</h2><p>{error}</p></div></div>
  );
  if (!ctx || !detail) return <div className="empty" style={{ paddingTop: 200 }}><span className="spinner" /></div>;

  const dev = ctx.dev;
  const setMode = async (m: Mode) => {
    await Go.UpdateSite({ ...detail.site, mode: m } as any);
    refresh();
  };
  const changes = detail.git.files.length;
  const is = (v: Route['v'], extra?: (r: any) => boolean) => route.v === v && (!extra || extra(route));
  const contentCols = detail.collections;

  return (
    <SiteContext.Provider value={ctx}>
      <div className="shell">
        <aside className="sidebar">
          <div className="sidebar-top drag">
            <button className="btn ghost sm nodrag" onClick={() => navigate({ v: 'overview' }).then(() => !dirty.current && onExit())}><IconBack size={14} />All sites</button>
          </div>
          <div className="sidebar-scroll">
            <div className="site-switch">
              <div className="name truncate">{detail.site.name}</div>
              <div style={{ marginTop: 8 }}>
                <Segmented<Mode> value={ctx.mode} onChange={setMode} options={[{ value: 'editor', label: 'Editor' }, { value: 'developer', label: 'Developer' }]} />
              </div>
            </div>
            <div className={`nav-item ${is('overview') ? 'active' : ''}`} onClick={() => navigate({ v: 'overview' })}><IconHome />Dashboard</div>
            <div className="nav-group">
              <div className="section-title">Content
                {dev && <button className="btn ghost sm icon" style={{ marginLeft: 'auto', height: 20, width: 20 }} title="New collection" onClick={() => navigate({ v: 'new-collection' })}><IconPlus size={13} /></button>}
              </div>
              {contentCols.length === 0 && <div className="faint small" style={{ padding: '2px 8px' }}>No collections found</div>}
              {contentCols.map(c => (
                <div key={c.name} className={`nav-item ${route.v === 'collection' && route.name === c.name || route.v === 'entry' && route.collection === c.name ? 'active' : ''}`}
                  onClick={() => navigate({ v: 'collection', name: c.name })}>
                  {c.kind === 'content' ? <IconFiles /> : <IconDatabase />}<span className="truncate">{humanize(c.name)}</span><span className="count">{c.entryCount}</span>
                </div>
              ))}
            </div>
            <div className="nav-group">
              <div className="section-title">Site</div>
              <div className={`nav-item ${is('media') ? 'active' : ''}`} onClick={() => navigate({ v: 'media' })}><IconImage />Media</div>
              <div className={`nav-item ${is('pages') ? 'active' : ''}`} onClick={() => navigate({ v: 'pages' })}><IconLayout />Pages</div>
              <div className={`nav-item ${is('config') ? 'active' : ''}`} onClick={() => navigate({ v: 'config' })}><IconSliders />{dev ? 'Config files' : 'Settings'}</div>
              <div className={`nav-item ${is('preview') ? 'active' : ''}`} onClick={() => navigate({ v: 'preview' })}><IconEye />Preview</div>
              {dev && <div className={`nav-item ${is('devlog') ? 'active' : ''}`} onClick={() => navigate({ v: 'devlog' })}><IconTerminal />Dev server</div>}
              <div className={`nav-item ${is('settings') ? 'active' : ''}`} onClick={() => navigate({ v: 'settings' })}><IconGear />Site setup</div>
            </div>
          </div>
          <div className="sidebar-bottom">
            <DevWidget />
            {detail.git.isRepo ? (
              <>
                {dev && <div className="row small muted"><IconBranch size={13} /><span className="truncate">{detail.git.branch}</span><span className="spacer" />{changes > 0 && <span className="badge warn">{changes} changed</span>}</div>}
                <button className="btn primary" style={{ justifyContent: 'center' }} disabled={changes === 0} onClick={() => setPublishReq({})}>
                  <IconRocket size={15} />{dev ? 'Commit & push' : 'Publish to live'}{changes > 0 && !dev && <span className="badge" style={{ background: 'rgba(255,255,255,.22)', color: '#fff' }}>{changes}</span>}
                </button>
              </>
            ) : (
              <div className="faint small">{dev ? 'Not a Git repository — publishing is disabled.' : 'Publishing needs Git. Ask your developer to connect this site.'}</div>
            )}
          </div>
        </aside>
        <main className="main">
          {route.v === 'overview' && <Overview />}
          {route.v === 'collection' && <CollectionView key={route.name} name={route.name} />}
          {route.v === 'entry' && <EntryEditor key={route.path} collection={route.collection} path={route.path} />}
          {route.v === 'media' && <MediaLibrary />}
          {route.v === 'pages' && <PagesView />}
          {route.v === 'config' && <ConfigView initial={route.path} />}
          {route.v === 'preview' && <PreviewView initialPath={route.path} />}
          {route.v === 'settings' && <SiteSettings onRemoved={onExit} />}
          {route.v === 'new-collection' && <CollectionWizard />}
          {route.v === 'devlog' && <DevLog />}
        </main>
      </div>
      {publishReq && <PublishSheet req={publishReq} onClose={() => { setPublishReq(null); refresh(); }} />}
    </SiteContext.Provider>
  );
}

function DevWidget() {
  const { siteId, devInfo, startDev, detail, dev, navigate } = useSite2();
  const st = devInfo.status;
  const needsInstall = !detail.project.hasNodeModules;
  const installing = devInfo.task === 'install' && (st === 'starting' || st === 'running');
  if (needsInstall || installing) {
    return (
      <div className="card" style={{ padding: 10, boxShadow: 'none' }}>
        <div className="small" style={{ marginBottom: 6 }}>{installing ? 'Installing dependencies…' : 'Dependencies not installed'}</div>
        <button className="btn sm" disabled={installing} onClick={() => Go.InstallDependencies(siteId).catch(() => {})}>
          {installing ? <span className="spinner" /> : null}Install ({detail.project.packageManager})
        </button>
        {dev && installing && <a className="small" style={{ marginLeft: 8 }} onClick={() => navigate({ v: 'devlog' })}>Logs</a>}
      </div>
    );
  }
  const label = st === 'running' ? `Running · :${devInfo.port}` : st === 'starting' ? 'Starting…' : st === 'error' ? 'Stopped with an error' : 'Preview server off';
  return (
    <div className="row small">
      <span className={`dot ${st === 'running' ? 'ok' : st === 'starting' ? 'warn pulse' : st === 'error' ? 'danger' : ''}`} />
      <span className="grow truncate" title={devInfo.error}>{label}</span>
      {st === 'running' || st === 'starting'
        ? <button className="btn sm icon" title="Stop dev server" onClick={() => Go.StopDevServer(siteId)}><IconStop size={13} /></button>
        : <button className="btn sm icon" title="Start dev server" onClick={startDev}><IconPlay size={13} /></button>}
    </div>
  );
}

import { useSite as useSite2 } from '../site';
