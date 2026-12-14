import { useEffect, useMemo, useState } from 'react';
import { Go, media, fileUrl, errMsg } from '../api';
import { useSite } from '../site';
import { Modal, useToast } from './ui';
import { IconSearch, IconUpload } from '../icons';

export default function MediaPicker({ onPick, onClose, imagesOnly = true }: { onPick: (f: media.File) => void; onClose: () => void; imagesOnly?: boolean }) {
  const { siteId, detail } = useSite();
  const [files, setFiles] = useState<media.File[] | null>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<media.File | null>(null);
  const toast = useToast();
  const load = () => Go.ListMedia(siteId).then(setFiles).catch(e => toast(errMsg(e), 'error'));
  useEffect(() => { load(); }, []);
  const shown = useMemo(() => (files || []).filter(f => (!imagesOnly || f.kind === 'image') && (!q || f.name.includes(q.toLowerCase()))), [files, q]);

  const upload = async () => {
    const roots = detail.site.mediaRoots || [];
    const target = roots.find(r => r === 'src/assets') || roots[0];
    try {
      const added = await Go.ImportMedia(siteId, target);
      if (added?.length) { await load(); toast(`Added ${added.length} file(s)`, 'success'); }
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <Modal title="Choose media" size="wide" onClose={onClose} footer={<>
      <button className="btn" onClick={upload}><IconUpload size={14} />Upload…</button>
      <div className="spacer" />
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!sel} onClick={() => sel && onPick(sel)}>Insert</button>
    </>}>
      <div className="toolbar"><div className="search"><IconSearch size={14} /><input className="input" autoFocus placeholder="Search media…" value={q} onChange={e => setQ(e.target.value)} /></div></div>
      {files === null ? <div className="empty"><span className="spinner" /></div> : shown.length === 0 ? <div className="empty">No images found.</div> : (
        <div className="media-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))' }}>
          {shown.map(f => (
            <div key={f.path} className={`media-tile ${sel?.path === f.path ? 'selected' : ''}`} onClick={() => setSel(f)} onDoubleClick={() => onPick(f)}>
              <div className={`media-thumb ${f.name.endsWith('.svg') ? 'contain' : ''}`} style={{ backgroundImage: `url("${fileUrl(siteId, f.path)}")` }} />
              <div className="media-meta"><div className="n truncate">{f.name}</div><div className="faint small truncate">{f.folder}</div></div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
