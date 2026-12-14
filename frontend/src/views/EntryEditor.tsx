import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Go, astro, main, humanize, errMsg, modKey } from '../api';
import { useSite, previewBase } from '../site';
import { Modal, Segmented, useConfirm, useToast, DiffView, lineDiff, useDebounced, Toggle } from '../components/ui';
import FieldInput from '../components/FieldInput';
import MarkdownEditor from '../components/MarkdownEditor';
import PreviewPane from '../components/PreviewPane';
import { IconBack, IconRocket, IconEye, IconExternal, IconAlert, IconGlobe, IconPlus, IconSidebar } from '../icons';

type Snapshot = { fields: Record<string, any>; body: string };

const TITLE_KEYS = ['title', 'name', 'heading'];

function inferField(name: string, v: any): astro.Field {
  const type = typeof v === 'boolean' ? 'boolean' : typeof v === 'number' ? 'number'
    : Array.isArray(v) && v.every(x => typeof x === 'string') ? 'tags'
    : typeof v === 'string' ? (/^\d{4}-\d{2}-\d{2}/.test(v) ? 'date' : v.length > 120 ? 'text' : 'string') : 'json';
  return { name, type, optional: true, default: '', options: [], code: '' } as astro.Field;
}

export default function EntryEditor({ collection, path }: { collection: string; path: string }) {
  const ctx = useSite();
  const { siteId, dev, navigate } = ctx;
  const col = ctx.collection(collection);
  const [entry, setEntry] = useState<astro.EntryData | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [fields, setFields] = useState<Record<string, any>>({});
  const [body, setBody] = useState('');
  const [saved, setSaved] = useState<Snapshot>({ fields: {}, body: '' });
  const [hash, setHash] = useState('');
  const [saving, setSaving] = useState(false);
  const [diskChanged, setDiskChanged] = useState(false);
  const [conflict, setConflict] = useState<main.SaveResult | null>(null);
  const [tab, setTab] = useState<'edit' | 'raw'>('edit');
  const [raw, setRaw] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [routePattern, setRoutePattern] = useState<string | null>(null);
  const toast = useToast();
  const confirm = useConfirm();

  const load = useCallback(async () => {
    try {
      const e = await Go.GetEntry(siteId, collection, path);
      setEntry(e);
      const f = { ...(e.fields || {}) };
      setFields(f);
      setBody(e.body);
      setSaved({ fields: f, body: e.body });
      setHash(e.hash);
      setDiskChanged(false);
    } catch (e) { setLoadErr(errMsg(e)); }
  }, [siteId, collection, path]);
  useEffect(() => { load(); }, [load]);

  const dirty = useMemo(() => JSON.stringify(fields) !== JSON.stringify(saved.fields) || body !== saved.body, [fields, body, saved]);
  useEffect(() => { ctx.setDirty(dirty); return () => ctx.setDirty(false); }, [dirty]);

  // Changes on disk from any source: reload silently if we have no local edits, otherwise warn.
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    if (!ctx.lastChanged.includes(path) || !entry) return;
    Go.ReadSiteFile(siteId, path).then(async disk => {
      const { Hash } = await hashOf(disk);
      if (Hash === hash) return;
      if (dirtyRef.current) setDiskChanged(true);
      else load();
    }).catch(() => setDiskChanged(true));
  }, [ctx.fsTick]);

  const schemaFields = col?.fields || [];
  const titleKey = TITLE_KEYS.find(k => schemaFields.some(f => f.name === k) || k in fields);
  const order = useMemo(() => {
    const names = schemaFields.map(f => f.name);
    for (const k of entry?.fieldOrder || []) if (!names.includes(k)) names.push(k);
    return names;
  }, [schemaFields, entry]);
  const extras = (entry?.fieldOrder || []).filter(k => !schemaFields.some(f => f.name === k)).map(k => inferField(k, fields[k]));
  const sideFields = [...schemaFields, ...extras].filter(f => f.name !== titleKey && f.name !== 'draft');

  const req = (force = false): main.EntrySave => ({ collection, path, fields, fieldOrder: order, body, baseHash: hash, force } as any);

  const save = useCallback(async (force = false): Promise<boolean> => {
    setSaving(true);
    try {
      const r = await Go.SaveEntry(siteId, req(force));
      if (r.conflict) { setConflict(r); return false; }
      setSaved({ fields, body });
      setHash(r.hash);
      setDiskChanged(false);
      setConflict(null);
      return true;
    } catch (e) { toast(errMsg(e), 'error'); return false; }
    finally { setSaving(false); }
  }, [fields, body, hash, order]);

  // ⌘S / Ctrl+S
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); saveRef.current().then(ok => ok && toast('Saved', 'success')); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  // Developer mode: live raw file preview.
  const debounced = useDebounced(JSON.stringify([fields, body]), 250);
  useEffect(() => { if (tab === 'raw') Go.PreviewEntry(siteId, req()).then(setRaw).catch(e => setRaw(errMsg(e))); }, [tab, debounced]);

  // Work out the URL of this entry on the site from the dynamic routes in src/pages.
  useEffect(() => {
    Go.ListPages(siteId).then(pages => {
      const dyn = pages.filter(p => p.type === 'Dynamic' && !p.url.includes('[page]'));
      const hit = dyn.find(p => p.url.split('/').includes(collection)) || dyn.find(p => p.url.includes(collection.replace(/s$/, '')));
      setRoutePattern(hit ? hit.url : `${ctx.detail.project.base?.replace(/\/$/, '') || ''}/${collection}/[slug]/`);
    }).catch(() => {});
  }, [siteId, collection]);
  const entryUrl = useMemo(() => {
    if (!entry || !routePattern) return '/';
    const p = ctx.detail.project;
    let url = routePattern.replace(/\[\.\.\.[^\]]+\]|\[[^\]]*(slug|id)[^\]]*\]/i, entry.slug);
    url = url.replace(/\[(lang|locale)\]/, entry.locale || p.defaultLocale);
    if (entry.locale && entry.locale !== p.defaultLocale && !url.includes(`/${entry.locale}/`)) url = `/${entry.locale}${url}`;
    return url.replace(/\[[^\]]+\]/g, entry.slug);
  }, [entry, routePattern]);

  const isDraft = fields.draft === true;
  const hasDraft = schemaFields.some(f => f.name === 'draft') || 'draft' in fields;

  const publishNow = async () => {
    let f = fields;
    if (hasDraft && isDraft) {
      if (!(await confirm({ title: 'Publish this draft?', body: 'The draft flag will be turned off so the entry appears on the live site.', confirm: 'Publish' }))) return;
      f = { ...fields, draft: false };
      setFields(f);
    }
    // Save with the possibly-updated draft flag.
    setSaving(true);
    try {
      const r = await Go.SaveEntry(siteId, { ...req(), fields: f } as any);
      if (r.conflict) { setConflict(r); return; }
      setSaved({ fields: f, body });
      setHash(r.hash);
    } catch (e) { toast(errMsg(e), 'error'); return; } finally { setSaving(false); }
    // Include changed media that this entry references.
    const st = await Go.GitStatus(siteId);
    const rawNow = JSON.stringify(f) + body;
    const media = st.files.filter(x => (x.path.startsWith('public/') || x.path.startsWith('src/assets/')) && rawNow.includes(x.path.split('/').pop()!)).map(x => x.path);
    ctx.publish({ paths: [path, ...media], action: isDraft ? 'publish' : 'update', title: String(fields[titleKey || ''] || entry?.slug) });
  };

  if (loadErr) return <div className="empty"><h2>Couldn't open this entry</h2><p>{loadErr}</p><button className="btn" onClick={() => navigate({ v: 'collection', name: collection })}>Back</button></div>;
  if (!entry) return <div className="empty"><span className="spinner" /></div>;

  const locales = col?.translatable ? ctx.detail.project.locales || [] : [];
  const set = (k: string, v: any) => setFields(prev => {
    const n = { ...prev };
    if (v === null) delete n[k]; else n[k] = v;
    return n;
  });
  const devUrl = previewBase(ctx);

  return (
    <>
      <div className="topbar drag">
        <button className="btn ghost sm nodrag" onClick={() => navigate({ v: 'collection', name: collection })}><IconBack size={14} />{humanize(collection)}</button>
        {dev && <span className="code-pill nodrag" title={path}>{path}</span>}
        <span className="faint small">{saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'}</span>
        <div className="spacer" />
        {locales.length > 0 && (
          <div className="row nodrag" style={{ gap: 4 }}>
            <IconGlobe size={14} />
            {locales.map(l => entry.translations?.[l]
              ? <button key={l} className={`btn sm ${l === entry.locale ? 'primary' : ''}`} onClick={() => l !== entry.locale && navigate({ v: 'entry', collection, path: entry.translations[l] })}>{l.toUpperCase()}</button>
              : <button key={l} className="btn sm ghost" title={`Create ${l} translation`} onClick={async () => {
                  try { const p = await Go.CreateTranslation(siteId, collection, path, l); navigate({ v: 'entry', collection, path: p }); } catch (e) { toast(errMsg(e), 'error'); }
                }}><IconPlus size={12} />{l.toUpperCase()}</button>)}
          </div>
        )}
        {dev && <div className="nodrag"><Segmented value={tab} onChange={setTab} options={[{ value: 'edit', label: 'Edit' }, { value: 'raw', label: 'Raw file' }]} /></div>}
        {hasDraft && <div className="row nodrag small"><span className="muted">Draft</span><Toggle on={isDraft} onChange={v => set('draft', v)} /></div>}
        <button className={`btn nodrag ${showPreview ? 'primary' : ''}`} title="Live preview" onClick={() => setShowPreview(s => !s)}><IconEye size={14} />{showPreview ? 'Hide preview' : 'View on site'}</button>
        <button className="btn nodrag" disabled={!dirty || saving} onClick={() => save().then(ok => ok && toast('Saved', 'success'))}>Save<span className="kbd">{modKey}S</span></button>
        {ctx.detail.git.isRepo && <button className="btn primary nodrag" onClick={publishNow}><IconRocket size={14} />{dev ? 'Commit & push' : 'Publish to live'}</button>}
      </div>
      <div className="editor-wrap">
        <div className="editor-main">
          <div className="editor-inner">
            {diskChanged && (
              <div className="banner warn"><IconAlert size={16} /><span className="grow">This file was changed outside AstroForge while you were editing.</span>
                <button className="btn sm" onClick={load}>Load disk version</button>
                <button className="btn sm" onClick={() => setDiskChanged(false)}>Keep mine</button>
              </div>
            )}
            {tab === 'raw' ? (
              <>
                <div className="row" style={{ marginBottom: 8 }}><span className="faint small grow">What will be written to <span className="mono">{path}</span> on save.</span>
                  <button className="btn sm" onClick={() => Go.OpenInEditor(siteId, path)}><IconExternal size={13} />Open in editor</button></div>
                <pre className="code selectable" style={{ minHeight: 400 }}>{raw}</pre>
              </>
            ) : (
              <>
                {titleKey && <input className="title-input" placeholder="Title" value={fields[titleKey] ?? ''} onChange={e => set(titleKey, e.target.value)} />}
                {entry.hasBody ? <MarkdownEditor value={body} onChange={setBody} entryPath={path} /> : (
                  <div className="card" style={{ padding: 18 }}>
                    {sideFields.map(f => <FieldInput key={f.name} field={f} value={fields[f.name]} onChange={v => set(f.name, v)} entryPath={path} />)}
                    {sideFields.length === 0 && <div className="faint">This entry has no fields.</div>}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
        {entry.hasBody && tab === 'edit' && !showPreview && (
          <aside className="editor-side">
            <div className="section-title" style={{ marginBottom: 12 }}>{dev ? 'Front matter' : 'Details'}</div>
            {sideFields.map(f => <FieldInput key={f.name} field={f} value={fields[f.name]} onChange={v => set(f.name, v)} entryPath={path} />)}
            {dev && col?.schemaSource === 'inferred' && <p className="faint small">Fields were inferred from existing entries — no schema found.</p>}
          </aside>
        )}
        {showPreview && (
          devUrl ? <PreviewPane docked path={entryUrl} onClose={() => setShowPreview(false)} hint={dirty ? 'Save to see your latest changes.' : isDraft ? 'Drafts are usually visible in dev mode only.' : undefined} />
            : (
              <div className="preview docked" style={{ alignItems: 'center', justifyContent: 'center', display: 'flex' }}>
                <div className="empty"><IconSidebar size={28} /><h2 style={{ marginTop: 10 }}>Preview needs the dev server</h2>
                  <p>Start it to see this {dirty ? 'entry' : 'post'} rendered live.</p>
                  <button className="btn primary" disabled={ctx.devInfo.status === 'starting'} onClick={ctx.startDev}>{ctx.devInfo.status === 'starting' ? <><span className="spinner" />Starting…</> : 'Start dev server'}</button>
                  {ctx.devInfo.error && <p className="field-error">{ctx.devInfo.error}</p>}
                </div>
              </div>
            )
        )}
      </div>
      {conflict && (
        <Modal title="This file changed on disk" size="wide" onClose={() => setConflict(null)} icon={<IconAlert />} footer={<>
          <button className="btn" onClick={() => { setConflict(null); load(); }}>Use disk version</button>
          <button className="btn primary" onClick={() => save(true).then(ok => ok && toast('Saved your version', 'success'))}>Keep my version</button>
        </>}>
          <p className="muted" style={{ marginTop: 0 }}>Someone (or another editor) saved this file after you opened it. Choose which version wins.</p>
          <DiffView diff={lineDiff(conflict.diskRaw, conflict.newRaw)} />
        </Modal>
      )}
    </>
  );
}

async function hashOf(s: string) {
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return { Hash: Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('') };
}
