import { useEffect, useState } from 'react';
import { Go, astro, errMsg } from '../api';
import { useSite } from '../site';
import { useToast, useDebounced, Toggle } from '../components/ui';
import { IconPlus, IconTrash, IconUp, IconDown } from '../icons';

const TYPES = [
  ['string', 'Text'], ['text', 'Long text'], ['number', 'Number'], ['boolean', 'Yes / no'], ['date', 'Date'],
  ['enum', 'Choice'], ['tags', 'Tags'], ['image', 'Image'], ['json', 'Any (JSON)'],
] as const;

type F = { name: string; type: string; optional: boolean; options: string[]; default: string };

export default function CollectionWizard() {
  const ctx = useSite();
  const legacy = ctx.detail.project.legacyContent;
  const [name, setName] = useState('');
  const [folder, setFolder] = useState('');
  const [folderTouched, setFolderTouched] = useState(false);
  const [entryType, setEntryType] = useState<'markdown' | 'data'>('markdown');
  const [translatable, setTranslatable] = useState(false);
  const [fields, setFields] = useState<F[]>([
    { name: 'title', type: 'string', optional: false, options: [], default: '' },
    { name: 'description', type: 'text', optional: true, options: [], default: '' },
    { name: 'pubDate', type: 'date', optional: false, options: [], default: '' },
    { name: 'draft', type: 'boolean', optional: false, options: [], default: 'false' },
  ]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const effFolder = folderTouched ? folder : `src/content/${name || 'name'}`;
  const spec = { name, folder: effFolder, entryType, translatable, fields: fields.map(f => ({ ...f, code: '' })) } as unknown as astro.CollectionSpec;
  const debounced = useDebounced(JSON.stringify(spec), 200);
  useEffect(() => { Go.PreviewCollectionCode(ctx.siteId, spec).then(setCode); }, [debounced]);

  const valid = /^[A-Za-z_$][\w$]*$/.test(name) && fields.every(f => /^[A-Za-z_$][\w$-]*$/.test(f.name));
  const upd = (i: number, p: Partial<F>) => setFields(l => l.map((f, j) => (j === i ? { ...f, ...p } : f)));
  const move = (i: number, d: number) => setFields(l => { const n = [...l]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n; });

  const create = async () => {
    setBusy(true);
    try {
      await Go.CreateCollection(ctx.siteId, spec);
      await ctx.refresh();
      toast(`Collection “${name}” created`, 'success');
      ctx.navigate({ v: 'collection', name });
    } catch (e) { toast(errMsg(e), 'error'); }
    setBusy(false);
  };

  return (
    <>
      <div className="topbar drag"><h2>New collection</h2><div className="spacer" />
        <button className="btn nodrag" onClick={() => ctx.navigate({ v: 'overview' })}>Cancel</button>
        <button className="btn primary nodrag" disabled={!valid || busy} onClick={create}>Create collection</button></div>
      <div className="content">
        <div className="two-col" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div>
            <div className="card" style={{ padding: 18, marginBottom: 16 }}>
              <div className="field"><div className="label">Name <span className="hint">used in code, e.g. blog, docs, team</span></div>
                <input className={`input mono ${name && !valid ? 'invalid' : ''}`} autoFocus value={name} onChange={e => setName(e.target.value.replace(/\s/g, ''))} /></div>
              {!legacy && <div className="field"><div className="label">Folder</div>
                <input className="input mono" value={effFolder} onChange={e => { setFolderTouched(true); setFolder(e.target.value); }} /></div>}
              <div className="field"><div className="label">Entry type</div>
                <div className="mode-cards">
                  <div className={`mode-card ${entryType === 'markdown' ? 'active' : ''}`} onClick={() => setEntryType('markdown')}><b>Markdown</b><p>Fields plus a body (.md / .mdx)</p></div>
                  <div className={`mode-card ${entryType === 'data' ? 'active' : ''}`} onClick={() => setEntryType('data')}><b>Data only</b><p>Just fields (.json / .yaml)</p></div>
                </div></div>
              {(ctx.detail.project.locales || []).length > 0 && (
                <label className="row"><Toggle on={translatable} onChange={setTranslatable} /><span>Translatable — one subfolder per locale ({ctx.detail.project.locales.join(', ')})</span></label>
              )}
            </div>
            <div className="card" style={{ padding: 18 }}>
              <div className="row" style={{ marginBottom: 10 }}><h3 className="grow">Fields</h3>
                <button className="btn sm" onClick={() => setFields(l => [...l, { name: '', type: 'string', optional: true, options: [], default: '' }])}><IconPlus size={13} />Add field</button></div>
              {fields.map((f, i) => (
                <div key={i} style={{ marginBottom: 10 }}>
                  <div className="field-builder-row">
                    <input className="input mono" placeholder="fieldName" value={f.name} onChange={e => upd(i, { name: e.target.value })} />
                    <select className="select" value={f.type} onChange={e => upd(i, { type: e.target.value })}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                    <label className="check small" title="Optional"><input type="checkbox" checked={f.optional} onChange={e => upd(i, { optional: e.target.checked })} />opt.</label>
                    <div className="row" style={{ gap: 0 }}>
                      <button className="btn ghost sm icon" disabled={i === 0} onClick={() => move(i, -1)}><IconUp size={12} /></button>
                      <button className="btn ghost sm icon" disabled={i === fields.length - 1} onClick={() => move(i, 1)}><IconDown size={12} /></button>
                      <button className="btn ghost sm icon" onClick={() => setFields(l => l.filter((_, j) => j !== i))}><IconTrash size={12} /></button>
                    </div>
                  </div>
                  {f.type === 'enum' && <input className="input small" placeholder="Choices, comma separated" value={f.options.join(', ')} onChange={e => upd(i, { options: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} />}
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="section-title" style={{ marginBottom: 6 }}>Will be added to {ctx.detail.project.contentConfig || (legacy ? 'src/content/config.ts' : 'src/content.config.ts')}</div>
            <pre className="code" style={{ position: 'sticky', top: 0 }}>{code}</pre>
            <p className="faint small">The definition is inserted before <code>export const collections</code> and the name is added to it. Imports are added if missing.</p>
          </div>
        </div>
      </div>
    </>
  );
}
