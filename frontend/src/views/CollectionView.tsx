import { useEffect, useMemo, useState } from 'react';
import { Go, astro, humanize, fmtDate, errMsg } from '../api';
import { useSite } from '../site';
import { useConfirm, useToast, Segmented } from '../components/ui';
import { IconPlus, IconSearch, IconTrash, IconExternal, IconCode } from '../icons';
import NewEntryDialog from '../components/NewEntryDialog';

export default function CollectionView({ name }: { name: string }) {
  const ctx = useSite();
  const { siteId, dev, navigate } = ctx;
  const col = ctx.collection(name);
  const [rows, setRows] = useState<astro.EntryRow[] | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'drafts' | 'published'>('all');
  const [creating, setCreating] = useState<{ locale?: string } | null>(null);
  const [tab, setTab] = useState<'entries' | 'schema'>('entries');
  const [schemaSrc, setSchemaSrc] = useState('');
  const toast = useToast();
  const confirm = useConfirm();
  const locales = col?.translatable ? ctx.detail.project.locales || [] : [];
  const changed = new Set(ctx.detail.git.files.map(f => f.path));

  const load = () => Go.ListEntries(siteId, name).then(setRows).catch(e => { toast(errMsg(e), 'error'); setRows([]); });
  useEffect(() => { load(); }, [name, ctx.fsTick]);
  useEffect(() => { if (tab === 'schema') Go.GetContentConfigSource(siteId).then(setSchemaSrc); }, [tab]);

  const shown = useMemo(() => (rows || []).filter(r =>
    (filter === 'all' || (filter === 'drafts' ? r.draft : !r.draft)) &&
    (!q || r.title.toLowerCase().includes(q.toLowerCase()) || r.slug.includes(q.toLowerCase()))), [rows, q, filter]);

  if (!col) return <div className="empty">Collection not found.</div>;
  const hasDraft = col.fields.some(f => f.name === 'draft');
  const isFile = col.kind === 'file';

  const translate = async (r: astro.EntryRow, locale: string) => {
    const src = r.locales[ctx.detail.project.defaultLocale] || r.path;
    try {
      const path = await Go.CreateTranslation(siteId, name, src, locale);
      toast(`Created ${locale.toUpperCase()} version`, 'success');
      navigate({ v: 'entry', collection: name, path });
    } catch (e) { toast(errMsg(e), 'error'); }
  };
  const remove = async (r: astro.EntryRow) => {
    if (!(await confirm({ title: `Delete “${r.title}”?`, body: dev ? `This deletes ${r.path} from disk.` : 'This permanently deletes the entry.', confirm: 'Delete', danger: true }))) return;
    try { await Go.DeleteEntry(siteId, r.path); load(); ctx.refresh(); } catch (e) { toast(errMsg(e), 'error'); }
  };
  const toggleDraft = async (r: astro.EntryRow) => {
    try { await Go.SetDraft(siteId, name, r.path, !r.draft); load(); } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <>
      <div className="topbar drag">
        <h2>{humanize(name)}</h2>
        {dev && <span className="code-pill nodrag">{col.folder}</span>}
        {dev && <span className="badge" title="Where the field list came from">schema: {col.schemaSource}</span>}
        <div className="spacer" />
        {dev && <div className="nodrag"><Segmented value={tab} onChange={setTab} options={[{ value: 'entries', label: 'Entries' }, { value: 'schema', label: 'Schema' }]} /></div>}
        {!isFile && <button className="btn primary nodrag" onClick={() => setCreating({})}><IconPlus />New</button>}
      </div>
      <div className="content">
        {tab === 'schema' ? <SchemaTab col={col} source={schemaSrc} /> : (<>
          {isFile && <div className="banner info">This collection is loaded from a single file ({col.folder}). <a onClick={() => Go.OpenInEditor(siteId, col.folder)}>Open the file</a> to edit it.</div>}
          <div className="toolbar">
            <div className="search"><IconSearch size={14} /><input className="input" placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} /></div>
            {hasDraft && <Segmented value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'published', label: 'Published' }, { value: 'drafts', label: 'Drafts' }]} />}
            <div className="spacer" />
            <span className="faint small">{shown.length} of {rows?.length ?? 0}</span>
          </div>
          <div className="card" style={{ overflow: 'hidden' }}>
            {rows === null ? <div className="empty"><span className="spinner" /></div> : rows.length === 0 ? (
              <div className="empty"><h2>No entries yet</h2><p>Create the first one to get started.</p>
                {!isFile && <button className="btn primary" onClick={() => setCreating({})}><IconPlus />New entry</button>}</div>
            ) : (
              <table className="table">
                <thead><tr>
                  <th>Title</th>{dev && <th>Slug</th>}<th style={{ width: 130 }}>Date</th>
                  {hasDraft && <th style={{ width: 100 }}>Status</th>}
                  {locales.map(l => <th key={l} className="lang-cell">{l.toUpperCase()}</th>)}
                  <th style={{ width: 70 }} />
                </tr></thead>
                <tbody>
                  {shown.map(r => (
                    <tr key={r.slug} onClick={() => isFile ? Go.OpenInEditor(siteId, col.folder) : navigate({ v: 'entry', collection: name, path: r.path })}>
                      <td className="title-cell"><div className="row">{r.title}{dev && changed.has(r.path) && <span className="badge warn" title="Uncommitted changes">M</span>}</div></td>
                      {dev && <td className="mono faint">{r.slug}</td>}
                      <td className="muted">{fmtDate(r.date)}</td>
                      {hasDraft && <td><span className={`badge ${r.draft ? 'warn' : 'ok'}`} onClick={e => { e.stopPropagation(); toggleDraft(r); }} title="Click to toggle">{r.draft ? 'Draft' : 'Published'}</span></td>}
                      {locales.map(l => (
                        <td key={l} className="lang-cell" onClick={e => e.stopPropagation()}>
                          {r.locales[l]
                            ? <a className="lang-yes" title={`Open ${l}`} onClick={() => navigate({ v: 'entry', collection: name, path: r.locales[l] })}>✓</a>
                            : <a className="lang-add" title={`Create ${l} translation`} onClick={() => translate(r, l)}>+</a>}
                        </td>
                      ))}
                      <td onClick={e => e.stopPropagation()} style={{ textAlign: 'right' }}>
                        {dev && !isFile && <button className="btn ghost sm icon" title="Open in editor" onClick={() => Go.OpenInEditor(siteId, r.path)}><IconExternal size={14} /></button>}
                        {!isFile && <button className="btn ghost sm icon" title="Delete" onClick={() => remove(r)}><IconTrash size={14} /></button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>)}
      </div>
      {creating && <NewEntryDialog collection={name} locale={creating.locale} onClose={() => setCreating(null)} />}
    </>
  );
}

function SchemaTab({ col, source }: { col: astro.Collection; source: string }) {
  const { siteId, detail } = useSite();
  return (
    <div className="two-col">
      <div className="card" style={{ overflow: 'hidden' }}>
        <table className="table">
          <thead><tr><th>Field</th><th>Type</th><th>Required</th><th>Default</th></tr></thead>
          <tbody>
            {col.fields.map(f => (
              <tr key={f.name} style={{ cursor: 'default' }}>
                <td className="mono">{f.name}</td>
                <td><span className="badge">{f.type}</span>{f.options?.length ? <span className="faint small"> {f.options.join(' | ')}</span> : null}</td>
                <td>{f.optional ? <span className="faint">optional</span> : 'yes'}</td>
                <td className="mono faint">{f.default}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {col.fields.length === 0 && <div className="empty small">No fields detected.</div>}
      </div>
      <div>
        <div className="row" style={{ marginBottom: 8 }}>
          <IconCode size={14} /><span className="mono small grow">{detail.project.contentConfig || 'no content config'}</span>
          {detail.project.contentConfig && <button className="btn sm" onClick={() => Go.OpenInEditor(siteId, detail.project.contentConfig)}><IconExternal size={13} />Edit in file</button>}
        </div>
        <pre className="code" style={{ maxHeight: 520 }}>{col.schemaCode || source || '// No schema in content config'}</pre>
        <p className="faint small">Detection order: Astro's generated <code>.astro/collections/*.schema.json</code> → the <code>z.object()</code> in content config → inferred from existing entries. Run <b>astro sync</b> from Site setup to refresh generated schemas.</p>
      </div>
    </div>
  );
}
