import { useState } from 'react';
import { astro, humanize } from '../api';
import { useSite } from '../site';
import { Toggle } from './ui';
import { IconUp, IconDown, IconCopy, IconTrash, IconPlus, IconChevron, IconExternal } from '../icons';

// Local view of astro.CVal (generated class has optional fields + a convertValues method).
export type V = { kind: string; str?: string; num?: number; bool?: boolean; code?: string; keys?: string[]; entries: V[] };
const norm = (v: any): V => ({ ...v, entries: (v.entries || []).map(norm) });
const clone = (v: V): V => JSON.parse(JSON.stringify(v));

function blank(like?: V): V {
  if (!like) return { kind: 'string', str: '' } as V;
  switch (like.kind) {
    case 'object': return { kind: 'object', keys: [...(like.keys || [])], entries: (like.entries || []).map(e => blank(e)) } as V;
    case 'array': return { kind: 'array', entries: [] } as V;
    case 'number': return { kind: 'number', num: 0 } as V;
    case 'boolean': return { kind: 'boolean', bool: false } as V;
    case 'code': return clone(like);
    default: return { kind: 'string', str: '' } as V;
  }
}

function summary(v: V): string {
  if (v.kind === 'string') return v.str || '';
  if (v.kind === 'object') {
    const i = (v.entries || []).findIndex(e => e.kind === 'string' && e.str);
    return i >= 0 ? v.entries[i].str || '' : `${v.keys?.length ?? 0} fields`;
  }
  if (v.kind === 'number') return String(v.num ?? 0);
  return v.kind;
}

export function ValueEditor(props: { value: any; onChange: (v: any) => void; path: string; file: string }) {
  const value = norm(props.value); const { onChange, path, file } = props;
  const { detail } = useSite();
  switch (value.kind) {
    case 'string': {
      const long = (value.str || '').length > 80 || (value.str || '').includes('\n');
      return long
        ? <textarea className="textarea" rows={3} value={value.str || ''} onChange={e => onChange({ ...value, str: e.target.value } as V)} />
        : <input className="input" value={value.str || ''} onChange={e => onChange({ ...value, str: e.target.value } as V)} />;
    }
    case 'number':
      return <input className="input" type="number" value={value.num ?? 0} onChange={e => onChange({ ...value, num: Number(e.target.value) } as V)} />;
    case 'boolean':
      return <Toggle on={!!value.bool} onChange={b => onChange({ ...value, bool: b } as V)} />;
    case 'null':
      return <span className="faint small">empty (null)</span>;
    case 'code':
      return (
        <div className="row">
          <span className="code-pill grow" title={value.code}>{value.code}</span>
          <button className="btn sm ghost" title="Computed in code — edit in file" onClick={() => window.dispatchEvent(new CustomEvent('af-open', { detail: file }))}><IconExternal size={13} />Edit in file</button>
        </div>
      );
    case 'object': {
      const locales = detail.project.locales || [];
      if (isTranslationTable(value, locales)) return <TranslationGrid value={value} onChange={onChange} />;
      return (
        <div className="cfg-object">
          {(value.keys || []).map((k, i) => (
            <div key={k + i} className="field">
              <div className="label">{humanize(k)}<span className="hint mono">{k}</span></div>
              <ValueEditor value={value.entries[i]} path={`${path}.${k}`} file={file} onChange={nv => {
                const n = clone(value); n.entries[i] = nv; onChange(n);
              }} />
            </div>
          ))}
        </div>
      );
    }
    case 'array':
      return <ArrayEditor value={value} onChange={onChange} path={path} file={file} />;
  }
  return null;
}

function ArrayEditor({ value, onChange, path, file }: { value: V; onChange: (v: V) => void; path: string; file: string }) {
  const items = value.entries || [];
  const [open, setOpen] = useState<number | null>(null);
  const scalar = items.every(i => i.kind !== 'object' && i.kind !== 'array');
  const set = (list: V[]) => onChange({ ...value, entries: list } as V);
  const move = (i: number, d: number) => { const l = [...items]; const [x] = l.splice(i, 1); l.splice(i + d, 0, x); set(l); };
  const controls = (i: number) => (
    <>
      <button className="btn ghost sm icon" disabled={i === 0} title="Move up" onClick={e => { e.stopPropagation(); move(i, -1); }}><IconUp size={13} /></button>
      <button className="btn ghost sm icon" disabled={i === items.length - 1} title="Move down" onClick={e => { e.stopPropagation(); move(i, 1); }}><IconDown size={13} /></button>
      <button className="btn ghost sm icon" title="Duplicate" onClick={e => { e.stopPropagation(); const l = [...items]; l.splice(i + 1, 0, clone(items[i])); set(l); }}><IconCopy size={13} /></button>
      <button className="btn ghost sm icon" title="Remove" onClick={e => { e.stopPropagation(); set(items.filter((_, j) => j !== i)); }}><IconTrash size={13} /></button>
    </>
  );
  return (
    <div>
      {items.map((it, i) => scalar ? (
        <div key={i} className="row" style={{ marginBottom: 6 }}>
          <div className="grow"><ValueEditor value={it} path={`${path}[${i}]`} file={file} onChange={nv => { const l = [...items]; l[i] = nv; set(l); }} /></div>
          {controls(i)}
        </div>
      ) : (
        <div key={i} className="cfg-item">
          <div className="cfg-item-head" onClick={() => setOpen(open === i ? null : i)}>
            <span style={{ transform: open === i ? 'rotate(90deg)' : '', transition: 'transform .12s', display: 'flex' }}><IconChevron size={13} /></span>
            <span className="grow truncate" style={{ fontWeight: 500 }}>{summary(it) || `Item ${i + 1}`}</span>
            {controls(i)}
          </div>
          {open === i && <div className="cfg-item-body"><ValueEditor value={it} path={`${path}[${i}]`} file={file} onChange={nv => { const l = [...items]; l[i] = nv; set(l); }} /></div>}
        </div>
      ))}
      <button className="btn sm" onClick={() => { set([...items, blank(items[items.length - 1])]); if (!scalar || items.length === 0) setOpen(items.length); }}><IconPlus size={13} />Add item</button>
    </div>
  );
}

function isTranslationTable(v: V, locales: string[]) {
  const keys = v.keys || [];
  return locales.length > 1 && keys.length > 1 && keys.every(k => locales.includes(k)) && (v.entries || []).every(e => e.kind === 'object');
}

/** Config files that hold one object per locale are shown as translation pairs side by side. */
function TranslationGrid({ value, onChange }: { value: V; onChange: (v: V) => void }) {
  const locales = value.keys || [];
  const rows: string[] = [];
  for (const e of value.entries) for (const k of e.keys || []) if (!rows.includes(k)) rows.push(k);
  const update = (li: number, key: string, text: string) => {
    const n = clone(value);
    const obj = n.entries[li];
    const idx = (obj.keys || []).indexOf(key);
    if (idx >= 0) obj.entries[idx] = { ...obj.entries[idx], kind: 'string', str: text } as V;
    else { obj.keys = [...(obj.keys || []), key]; obj.entries = [...(obj.entries || []), { kind: 'string', str: text } as V]; }
    onChange(n);
  };
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="tr-grid">
        <thead><tr><th>Key</th>{locales.map(l => <th key={l}>{l.toUpperCase()}</th>)}</tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r}>
              <td className="key">{r}</td>
              {value.entries.map((obj, li) => {
                const idx = (obj.keys || []).indexOf(r);
                const cell = idx >= 0 ? obj.entries[idx] : null;
                if (cell && cell.kind !== 'string') return <td key={li}><span className="code-pill">{cell.code || cell.kind}</span></td>;
                return <td key={li}><input className={`input ${cell ? '' : 'invalid'}`} placeholder={cell ? '' : 'missing'} value={cell?.str || ''} onChange={e => update(li, r, e.target.value)} /></td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
