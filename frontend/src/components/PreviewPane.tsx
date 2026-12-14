import { useEffect, useRef, useState } from 'react';
import { Go } from '../api';
import { useSite, previewBase } from '../site';
import { IconRefresh, IconExternal, IconMonitor, IconTablet, IconPhone, IconX } from '../icons';

const WIDTHS = { desktop: '100%', tablet: '820px', mobile: '390px' } as const;

export default function PreviewPane({ path, docked, onClose, hint }: { path: string; docked?: boolean; onClose?: () => void; hint?: string }) {
  const ctx = useSite();
  const base = previewBase(ctx);
  const [addr, setAddr] = useState(path);
  const [src, setSrc] = useState(path);
  const [device, setDevice] = useState<keyof typeof WIDTHS>('desktop');
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => { setAddr(path); setSrc(path); }, [path]);
  // Saved files hot-reload via Astro's HMR inside the frame; reload as a fallback for content changes.
  useEffect(() => {
    if (!ctx.lastChanged.some(p => p.startsWith('src/content') || p.startsWith('src/data'))) return;
    const t = setTimeout(() => { try { frame.current?.contentWindow?.location.reload(); } catch { setSrc(s => s); } }, 700);
    return () => clearTimeout(t);
  }, [ctx.fsTick]);

  const url = base + (src.startsWith('/') ? src : '/' + src);
  return (
    <div className={`preview ${docked ? 'docked' : ''}`}>
      <div className="preview-bar">
        <button className="btn ghost sm icon" title="Reload" onClick={() => { if (frame.current) frame.current.src = url; }}><IconRefresh size={14} /></button>
        <form className="grow" onSubmit={e => { e.preventDefault(); setSrc(addr); }}>
          <input className="input mono" style={{ height: 28 }} value={addr} onChange={e => setAddr(e.target.value)} />
        </form>
        <button className={`btn ghost sm icon ${device === 'desktop' ? 'primary' : ''}`} onClick={() => setDevice('desktop')} title="Desktop"><IconMonitor size={14} /></button>
        <button className={`btn ghost sm icon ${device === 'tablet' ? 'primary' : ''}`} onClick={() => setDevice('tablet')} title="Tablet"><IconTablet size={14} /></button>
        <button className={`btn ghost sm icon ${device === 'mobile' ? 'primary' : ''}`} onClick={() => setDevice('mobile')} title="Mobile"><IconPhone size={14} /></button>
        <button className="btn ghost sm icon" title="Open in browser" onClick={() => Go.OpenURL(url)}><IconExternal size={14} /></button>
        {onClose && <button className="btn ghost sm icon" title="Close preview" onClick={onClose}><IconX size={14} /></button>}
      </div>
      {hint && <div className="small" style={{ padding: '5px 12px', background: 'var(--warn-soft)', color: 'var(--warn)' }}>{hint}</div>}
      <div className="preview-frame-wrap">
        <iframe ref={frame} src={url} style={{ width: WIDTHS[device], maxWidth: '100%' }} title="Site preview" />
      </div>
    </div>
  );
}
