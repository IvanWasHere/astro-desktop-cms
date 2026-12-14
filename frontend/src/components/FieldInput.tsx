import { useEffect, useState } from 'react';
import { astro, fileUrl, resolveAssetPath, relativeFrom, humanize } from '../api';
import { useSite } from '../site';
import { TagInput, Toggle } from './ui';
import MediaPicker from './MediaPicker';
import { IconImage, IconX } from '../icons';

export default function FieldInput({ field, value, onChange, entryPath }: {
  field: astro.Field; value: any; onChange: (v: any) => void; entryPath: string;
}) {
  const { dev } = useSite();
  const label = (
    <div className="label">
      {humanize(field.name)}
      {!field.optional && <span style={{ color: 'var(--danger)' }}>*</span>}
      {dev && <span className="hint mono">{field.name}</span>}
    </div>
  );
  return <div className="field">{label}<Control field={field} value={value} onChange={onChange} entryPath={entryPath} /></div>;
}

function Control({ field, value, onChange, entryPath }: { field: astro.Field; value: any; onChange: (v: any) => void; entryPath: string }) {
  const empty = (v: any) => (field.optional && (v === '' || v === undefined) ? null : v);
  switch (field.type) {
    case 'text':
      return <textarea className="textarea" rows={3} value={value ?? ''} onChange={e => onChange(empty(e.target.value))} />;
    case 'number':
      return <input className="input" type="number" value={value ?? ''} onChange={e => onChange(e.target.value === '' ? (field.optional ? null : 0) : Number(e.target.value))} />;
    case 'boolean':
      return <Toggle on={!!value} onChange={onChange} />;
    case 'date': {
      const s = value ? String(value) : '';
      const hasTime = s.includes('T');
      return hasTime
        ? <input className="input" type="datetime-local" value={s.slice(0, 16)} onChange={e => onChange(empty(e.target.value ? e.target.value + s.slice(16) : ''))} />
        : <input className="input" type="date" value={s.slice(0, 10)} onChange={e => onChange(empty(e.target.value))} />;
    }
    case 'enum':
      return (
        <select className="select" value={value ?? ''} onChange={e => onChange(empty(e.target.value))}>
          {(field.optional || !value) && <option value="">—</option>}
          {(field.options || []).map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    case 'tags':
      return <TagInput value={Array.isArray(value) ? value.map(String) : []} onChange={onChange} />;
    case 'image':
      return <ImageControl value={value} onChange={v => onChange(empty(v))} entryPath={entryPath} />;
    case 'json':
      return <JsonControl value={value} onChange={onChange} />;
    case 'reference':
      return <input className="input" value={value ?? ''} placeholder="Entry id" onChange={e => onChange(empty(e.target.value))} />;
    default:
      return <input className="input" value={value ?? ''} onChange={e => onChange(empty(e.target.value))} />;
  }
}

function ImageControl({ value, onChange, entryPath }: { value: any; onChange: (v: any) => void; entryPath: string }) {
  const { siteId, dev } = useSite();
  const [picking, setPicking] = useState(false);
  const src = typeof value === 'string' ? value : value?.src;
  const resolved = src ? resolveAssetPath(entryPath, src) : null;
  const url = src && /^https?:/.test(src) ? src : resolved ? fileUrl(siteId, resolved) : '';
  return (
    <div className="image-field">
      <div className="thumb" style={url ? { backgroundImage: `url("${url}")` } : undefined} onClick={() => setPicking(true)}>
        {!url && <div className="col" style={{ alignItems: 'center', gap: 6, cursor: 'pointer' }}><IconImage size={22} /><span className="small">Choose an image</span></div>}
      </div>
      <div className="bar">
        <span className={`grow truncate small ${dev ? 'mono' : ''} faint`}>{src || 'No image'}</span>
        <button className="btn sm" onClick={() => setPicking(true)}>{src ? 'Replace' : 'Choose'}</button>
        {src && <button className="btn sm icon ghost" title="Remove" onClick={() => onChange('')}><IconX size={13} /></button>}
      </div>
      {picking && <MediaPicker onClose={() => setPicking(false)} onPick={f => {
        onChange(f.root === 'public' ? f.url : relativeFrom(entryPath, f.path));
        setPicking(false);
      }} />}
    </div>
  );
}

function JsonControl({ value, onChange }: { value: any; onChange: (v: any) => void }) {
  const [text, setText] = useState(() => (value === undefined ? '' : JSON.stringify(value, null, 2)));
  const [err, setErr] = useState('');
  useEffect(() => {
    try { if (JSON.stringify(JSON.parse(text)) === JSON.stringify(value)) return; } catch { /* keep user text */ return; }
    setText(value === undefined ? '' : JSON.stringify(value, null, 2));
  }, [value]);
  return (
    <>
      <textarea className={`textarea mono ${err ? 'invalid' : ''}`} rows={Math.min(10, text.split('\n').length + 1)} value={text}
        onChange={e => {
          setText(e.target.value);
          if (!e.target.value.trim()) { setErr(''); onChange(null); return; }
          try { onChange(JSON.parse(e.target.value)); setErr(''); } catch { setErr('Not valid JSON yet'); }
        }} />
      {err && <div className="field-error">{err}</div>}
    </>
  );
}
