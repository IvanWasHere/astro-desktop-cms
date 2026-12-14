import { useEffect, useMemo, useState } from 'react';
import { Go, astro, errMsg } from '../api';
import { useSite, previewBase } from '../site';
import { useToast } from '../components/ui';
import { IconSearch, IconExternal, IconEye } from '../icons';

export default function PagesView() {
  const ctx = useSite();
  const { siteId, dev } = ctx;
  const [pages, setPages] = useState<astro.Page[] | null>(null);
  const [q, setQ] = useState('');
  const toast = useToast();
  useEffect(() => { Go.ListPages(siteId).then(setPages).catch(e => toast(errMsg(e), 'error')); }, [ctx.fsTick]);
  const shown = useMemo(() => (pages || []).filter(p => !q || (p.title + p.url + p.file).toLowerCase().includes(q.toLowerCase())), [pages, q]);
  const locales = (ctx.detail.project.locales || []).length > 0;
  const devUrl = previewBase(ctx);
  const siteUrl = ctx.detail.project.siteUrl;

  const view = (p: astro.Page) => {
    if (devUrl) ctx.navigate({ v: 'preview', path: p.url });
    else if (siteUrl) Go.OpenURL(siteUrl.replace(/\/$/, '') + p.url);
    else ctx.navigate({ v: 'preview', path: p.url });
  };
  const badge = (t: string) => <span className={`badge ${t === 'Page' ? '' : t === 'Dynamic' ? 'accent' : 'warn'}`}>{t}</span>;

  return (
    <>
      <div className="topbar drag"><h2>Pages</h2><span className="faint small">{pages?.length ?? 0} routes</span></div>
      <div className="content">
        <div className="toolbar">
          <div className="search"><IconSearch size={14} /><input className="input" placeholder="Search pages…" value={q} onChange={e => setQ(e.target.value)} /></div>
          <div className="spacer" />
          <span className="faint small">Pages are Astro components — Edit opens them in your code editor.</span>
        </div>
        <div className="card" style={{ overflow: 'hidden' }}>
          {pages === null ? <div className="empty"><span className="spinner" /></div> : (
            <table className="table">
              <thead><tr><th>Title</th><th>URL</th>{dev && <th>File</th>}{locales && <th>Language</th>}<th>Type</th><th style={{ width: 150 }} /></tr></thead>
              <tbody>
                {shown.map(p => (
                  <tr key={p.file} onClick={() => p.type !== 'Endpoint' && !p.url.includes('[') && view(p)}>
                    <td className="title-cell">{p.title}</td>
                    <td className="mono small">{p.url}</td>
                    {dev && <td className="mono faint small">{p.file}</td>}
                    {locales && <td>{p.locale && <span className="badge">{p.locale.toUpperCase()}</span>}</td>}
                    <td>{badge(p.type)}</td>
                    <td onClick={e => e.stopPropagation()} style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="btn ghost sm" onClick={() => Go.OpenInEditor(siteId, p.file).catch(e => toast(errMsg(e), 'error'))}><IconExternal size={13} />Edit</button>
                      {p.type !== 'Endpoint' && !p.url.includes('[') && <button className="btn ghost sm" onClick={() => view(p)}><IconEye size={13} />View</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {pages?.length === 0 && <div className="empty">No pages in src/pages.</div>}
        </div>
      </div>
    </>
  );
}
