import { useEffect, useState } from 'react';
import { Go, astro, humanize, fmtDate, relTime } from '../api';
import { useSite } from '../site';
import { IconPlus, IconRocket, IconEye, IconFiles } from '../icons';
import NewEntryDialog from '../components/NewEntryDialog';

type Recent = astro.EntryRow & { collection: string };

export default function Overview() {
  const ctx = useSite();
  const { detail, dev, siteId, navigate } = ctx;
  const [recent, setRecent] = useState<Recent[]>([]);
  const [media, setMedia] = useState<number | null>(null);
  const [newIn, setNewIn] = useState<string | null>(null);
  const contentCols = detail.collections.filter(c => c.kind !== 'file');

  useEffect(() => {
    Promise.all(contentCols.map(c => Go.ListEntries(siteId, c.name).then(rows => rows.map(r => ({ ...r, collection: c.name } as Recent))).catch(() => [])))
      .then(all => setRecent(all.flat().sort((a, b) => (b.modified || '').localeCompare(a.modified || '')).slice(0, 8)));
    Go.ListMedia(siteId).then(m => setMedia(m.length)).catch(() => setMedia(0));
  }, [ctx.fsTick]);

  const total = detail.collections.reduce((n, c) => n + c.entryCount, 0);
  const drafts = recent.filter(r => r.draft).length;
  const g = detail.git;
  const primary = contentCols[0];

  return (
    <>
      <div className="topbar drag"><h2>Dashboard</h2></div>
      <div className="content">
        <div className="page-head">
          <div className="grow">
            <h1>{detail.site.name}</h1>
            <p>{dev ? <span className="mono small">{detail.site.path}</span> : 'Welcome back. Here is what is happening on your site.'}</p>
          </div>
          {primary && <button className="btn primary" onClick={() => setNewIn(primary.name)}><IconPlus />New {humanize(primary.name).replace(/s$/, '').toLowerCase()}</button>}
          <button className="btn" onClick={() => navigate({ v: 'preview' })}><IconEye />Preview</button>
        </div>
        <div className="overview-grid">
          <div className="card"><div className="v">{total}</div><div className="faint small">Entries in {detail.collections.length} collections</div></div>
          <div className="card"><div className="v">{media ?? '…'}</div><div className="faint small">Media files</div></div>
          <div className="card"><div className="v">{g.isRepo ? g.files.length : '—'}</div><div className="faint small">{g.isRepo ? 'Unpublished changes' : 'Git not set up'}</div></div>
          <div className="card"><div className="v" style={{ fontSize: 17, paddingTop: 6 }}>{relTime(detail.site.lastPublished)}</div><div className="faint small">Last published</div></div>
        </div>
        <div className="two-col">
          <div className="card">
            <div className="row" style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)' }}><h3>Recently edited</h3>{drafts > 0 && <span className="badge warn">{drafts} drafts</span>}</div>
            {recent.length === 0 && <div className="empty small">Nothing here yet.</div>}
            {recent.map(r => (
              <div key={r.path} className="list-row" onClick={() => navigate({ v: 'entry', collection: r.collection, path: r.path })}>
                <IconFiles size={15} />
                <div className="grow"><div className="truncate" style={{ fontWeight: 550 }}>{r.title}</div><div className="faint small">{humanize(r.collection)} · {fmtDate(r.date) || relTime(r.modified)}</div></div>
                {r.draft && <span className="badge warn">Draft</span>}
              </div>
            ))}
          </div>
          <div className="col" style={{ gap: 16 }}>
            {g.isRepo && (
              <div className="card" style={{ padding: 14 }}>
                <div className="row" style={{ marginBottom: 8 }}><h3 className="grow">{dev ? 'Working tree' : 'Ready to publish'}</h3>
                  <button className="btn sm primary" disabled={g.files.length === 0} onClick={() => ctx.publish({})}><IconRocket size={13} />{dev ? 'Commit & push' : 'Publish'}</button></div>
                {g.files.length === 0 ? <div className="faint small">Everything is published.</div> : (
                  <div className="file-list">
                    {g.files.slice(0, 8).map(f => <div key={f.path} className="file-row"><span className={`st-code st-${f.code}`}>{f.code}</span><span className="truncate">{dev ? f.path : f.path.split('/').pop()}</span></div>)}
                    {g.files.length > 8 && <div className="file-row faint">+ {g.files.length - 8} more</div>}
                  </div>
                )}
                {dev && g.lastCommit && <div className="faint small" style={{ marginTop: 8 }}>Last commit: {g.lastCommit} · {relTime(g.lastTime)}</div>}
              </div>
            )}
            <div className="card" style={{ padding: 14 }}>
              <h3 style={{ marginBottom: 8 }}>Collections</h3>
              {detail.collections.map(c => (
                <div key={c.name} className="list-row" style={{ padding: '7px 4px' }} onClick={() => navigate({ v: 'collection', name: c.name })}>
                  <span className="grow">{humanize(c.name)}</span>
                  {dev && <span className="badge">{c.schemaSource}</span>}
                  <span className="faint small">{c.entryCount}</span>
                </div>
              ))}
              {dev && detail.project.astroVersion && <div className="faint small" style={{ marginTop: 8 }}>Astro {detail.project.astroVersion} · {detail.project.packageManager}{detail.project.locales?.length ? ` · locales: ${detail.project.locales.join(', ')}` : ''}</div>}
            </div>
          </div>
        </div>
      </div>
      {newIn && <NewEntryDialog collection={newIn} onClose={() => setNewIn(null)} />}
    </>
  );
}
