import { useEffect, useMemo, useState } from 'react';
import { Go, media, fileUrl, fmtSize, relTime, copy, errMsg } from '../api';
import { useSite } from '../site';
import { useConfirm, useToast, Segmented } from '../components/ui';
import { IconSearch, IconUpload, IconCopy, IconTrash, IconFolder, IconFile, IconX } from '../icons';

type Kind = 'all' | 'image' | 'video' | 'document' | 'other';

export default function MediaLibrary() {
  const ctx = useSite();
  const { siteId, dev, detail } = ctx;
  const [files, setFiles] = useState<media.File[] | null>(null);
  const [folders, setFolders] = useState<string[]>([]);
  const [target, setTarget] = useState('');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const [unused, setUnused] = useState(false);
  const [sel, setSel] = useState<media.File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(0);
  const toast = useToast();
  const confirm = useConfirm();

  const load = () => Go.ListMedia(siteId).then(f => { setFiles(f); setSel(s => s && (f.find(x => x.path === s.path) || null)); }).catch(e => toast(errMsg(e), 'error'));
  useEffect(() => { load(); }, [ctx.fsTick]);
  useEffect(() => {
    Go.ListMediaFolders(siteId).then(f => { setFolders(f); setTarget(t => t || f.find(x => x === 'src/assets') || f[0] || ''); });
  }, [ctx.fsTick]);

  const shown = useMemo(() => (files || []).filter(f =>
    (kind === 'all' || (kind === 'other' ? !['image', 'video', 'document'].includes(f.kind) : f.kind === kind)) &&
    (!unused || f.usedIn.length === 0) &&
    (!q || f.name.toLowerCase().includes(q.toLowerCase()) || f.folder.toLowerCase().includes(q.toLowerCase()))), [files, q, kind, unused]);

  const importFiles = async () => {
    try {
      const added = await Go.ImportMedia(siteId, target);
      if (added?.length) toast(`Added ${added.length} file${added.length > 1 ? 's' : ''}`, 'success');
      load();
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const list = Array.from(e.dataTransfer.files);
    if (!list.length) return;
    setUploading(list.length);
    let ok = 0;
    for (const f of list) {
      try {
        const b64 = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
        await Go.UploadMedia(siteId, target, f.name, b64);
        ok++;
      } catch (err) { toast(`${f.name}: ${errMsg(err)}`, 'error'); }
      setUploading(n => n - 1);
    }
    if (ok) toast(`Uploaded ${ok} file${ok > 1 ? 's' : ''} to ${target}`, 'success');
    load();
  };

  const remove = async (f: media.File) => {
    const warn = f.usedIn.length ? ` It is used in ${f.usedIn.length} file(s) — those references will break.` : '';
    if (!(await confirm({ title: `Delete ${f.name}?`, body: `This removes the file from disk.${warn}`, confirm: 'Delete', danger: true }))) return;
    try { await Go.DeleteMedia(siteId, f.path); setSel(null); load(); } catch (e) { toast(errMsg(e), 'error'); }
  };

  const openUsage = (rel: string) => {
    const col = detail.collections.find(c => c.kind !== 'file' && rel.startsWith(c.folder + '/'));
    if (col) ctx.navigate({ v: 'entry', collection: col.name, path: rel });
    else Go.OpenInEditor(siteId, rel);
  };

  const varName = (n: string) => n.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : '')).replace(/^\d/, '_$&') || 'img';
  const snippets = (f: media.File) => {
    const out: { label: string; text: string }[] = [{ label: 'Path', text: f.path }];
    if (f.url) out.push({ label: 'URL', text: f.url });
    if (f.root !== 'public') {
      out.push({ label: 'import', text: `import ${varName(f.name)} from '/${f.path}';` });
      if (f.kind === 'image') out.push({ label: '<Image>', text: `<Image src={${varName(f.name)}} alt="" />` });
    } else if (f.kind === 'image') {
      out.push({ label: '<img>', text: `<img src="${f.url}" alt=""${f.width ? ` width="${f.width}" height="${f.height}"` : ''} />` });
    }
    return out;
  };

  return (
    <div className="col" style={{ flex: 1, minHeight: 0 }}
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={e => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={onDrop}>
      <div className="topbar drag">
        <h2>Media</h2>
        <span className="faint small">{files?.length ?? 0} files</span>
        <div className="spacer" />
        <div className="row nodrag small">
          <span className="faint">Upload to</span>
          <select className="select" style={{ width: 'auto', height: 28 }} value={target} onChange={e => setTarget(e.target.value)}>
            {folders.map(f => <option key={f}>{f}</option>)}
          </select>
        </div>
        <button className="btn primary nodrag" onClick={importFiles}><IconUpload size={14} />Upload</button>
      </div>
      <div className="row" style={{ flex: 1, minHeight: 0, alignItems: 'stretch', gap: 0 }}>
        <div className="content grow">
          <div className="toolbar">
            <div className="search"><IconSearch size={14} /><input className="input" placeholder="Filter by name…" value={q} onChange={e => setQ(e.target.value)} /></div>
            <Segmented<Kind> value={kind} onChange={setKind} options={[{ value: 'all', label: 'All' }, { value: 'image', label: 'Images' }, { value: 'video', label: 'Video' }, { value: 'document', label: 'Docs' }, { value: 'other', label: 'Other' }]} />
            <label className="check small"><input type="checkbox" checked={unused} onChange={e => setUnused(e.target.checked)} />Unused only</label>
            <div className="spacer" />
            {uploading > 0 && <span className="row small"><span className="spinner" />Uploading {uploading}…</span>}
            <span className="faint small">Tip: drop files anywhere here</span>
          </div>
          {files === null ? <div className="empty"><span className="spinner" /></div> : shown.length === 0 ? (
            <div className="empty"><h2>{files.length ? 'No matches' : 'No media yet'}</h2><p>{files.length ? 'Try a different filter.' : 'Upload images, video or documents to use in your content.'}</p></div>
          ) : (
            <div className="media-grid">
              {shown.map(f => (
                <div key={f.path} className={`media-tile ${sel?.path === f.path ? 'selected' : ''}`} onClick={() => setSel(f)}>
                  <div className={`media-thumb ${f.name.endsWith('.svg') || f.name.endsWith('.ico') ? 'contain' : ''}`}
                    style={f.kind === 'image' ? { backgroundImage: `url("${fileUrl(siteId, f.path)}")` } : undefined}>
                    {f.kind !== 'image' && <div className="col" style={{ alignItems: 'center' }}><IconFile size={26} /><span className="small mono">{f.name.split('.').pop()}</span></div>}
                    {f.usedIn.length === 0 && <span className="badge warn unused">Unused</span>}
                  </div>
                  <div className="media-meta"><div className="n truncate">{f.name}</div><div className="faint small truncate">{dev ? f.folder : fmtSize(f.size)}</div></div>
                </div>
              ))}
            </div>
          )}
        </div>
        {sel && (
          <aside className="drawer">
            <div className="row" style={{ marginBottom: 12 }}><h3 className="grow truncate">{sel.name}</h3><button className="btn ghost sm icon" onClick={() => setSel(null)}><IconX size={14} /></button></div>
            {sel.kind === 'image' && <div className="media-thumb contain card" style={{ backgroundImage: `url("${fileUrl(siteId, sel.path)}")`, marginBottom: 14, boxShadow: 'none' }} />}
            {sel.kind === 'video' && <video src={fileUrl(siteId, sel.path)} controls style={{ width: '100%', borderRadius: 8, marginBottom: 14 }} />}
            <div className="kv" style={{ marginBottom: 16 }}>
              <span className="k">Folder</span><span className="mono truncate">{sel.folder}</span>
              <span className="k">Size</span><span>{fmtSize(sel.size)}</span>
              {sel.width > 0 && <><span className="k">Dimensions</span><span>{sel.width} × {sel.height}</span></>}
              <span className="k">Modified</span><span>{relTime(sel.modified)}</span>
            </div>
            <div className="section-title" style={{ marginBottom: 6 }}>Used in</div>
            {sel.usedIn.length === 0 ? <div className="faint small" style={{ marginBottom: 16 }}>Not referenced anywhere.</div> : (
              <div className="file-list" style={{ marginBottom: 16 }}>
                {sel.usedIn.map(u => <div key={u} className="file-row" style={{ cursor: 'pointer' }} onClick={() => openUsage(u)}><IconFile size={13} /><a className="truncate">{u}</a></div>)}
              </div>
            )}
            <div className="section-title" style={{ marginBottom: 6 }}>Copy</div>
            <div className="col" style={{ gap: 6, marginBottom: 16 }}>
              {snippets(sel).map(s => (
                <div key={s.label} className="row">
                  <span className="faint small" style={{ width: 56 }}>{s.label}</span>
                  <span className="code-pill grow" title={s.text}>{s.text}</span>
                  <button className="btn sm icon" title="Copy" onClick={() => { copy(s.text); toast('Copied'); }}><IconCopy size={13} /></button>
                </div>
              ))}
            </div>
            <div className="row">
              <button className="btn sm" onClick={() => Go.RevealInFolder(siteId, sel.path)}><IconFolder size={13} />Show in folder</button>
              <div className="spacer" />
              <button className="btn sm danger" onClick={() => remove(sel)}><IconTrash size={13} />Delete</button>
            </div>
          </aside>
        )}
      </div>
      {dragging && <div className="dropzone">Drop to upload to {target}</div>}
    </div>
  );
}
