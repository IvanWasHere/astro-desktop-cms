import { useEffect, useState } from 'react';
import { Go, main, errMsg, Mode } from '../api';
import { Modal, useToast } from './ui';
import { IconFolder, IconCheck } from '../icons';

export default function AddSiteDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (id: string) => void }) {
  const [insp, setInsp] = useState<main.FolderInspection | null>(null);
  const [name, setName] = useState('');
  const [mode, setMode] = useState<Mode>('editor');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const pick = async () => {
    const path = await Go.PickFolder();
    if (!path) return;
    const r = await Go.InspectFolder(path);
    setInsp(r);
    setName(r.name);
    setMode((r.suggestedMode as Mode) || 'editor');
  };
  useEffect(() => { pick(); }, []);

  const add = async () => {
    if (!insp) return;
    setBusy(true);
    try {
      const s = await Go.AddSite(insp.path, name || insp.name, mode);
      onAdded(s.id);
    } catch (e) { toast(errMsg(e), 'error'); }
    setBusy(false);
  };

  return (
    <Modal title="Add a site" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!insp?.isAstro || busy} onClick={add}>Add site</button>
    </>}>
      <div className="field">
        <div className="label">Folder</div>
        <div className="row">
          <div className="code-pill grow">{insp?.path || 'No folder chosen'}</div>
          <button className="btn" onClick={pick}><IconFolder />Choose…</button>
        </div>
        {insp?.error && <div className="field-error">{insp.error}</div>}
        {insp?.isAstro && (
          <div className="row small" style={{ marginTop: 8, gap: 6, color: 'var(--ok)' }}>
            <IconCheck size={14} />Astro project detected{insp.astroVersion && ` (v${insp.astroVersion})`} · {insp.collections} collection{insp.collections === 1 ? '' : 's'} · {insp.hasGit ? 'Git repository' : 'no Git yet'}
          </div>
        )}
      </div>
      {insp?.isAstro && <>
        <div className="field">
          <div className="label">Display name</div>
          <input className="input" value={name} onChange={e => setName(e.target.value)} />
        </div>
        <div className="field">
          <div className="label">How will you use this site? <span className="hint">You can switch any time.</span></div>
          <div className="mode-cards">
            <div className={`mode-card ${mode === 'editor' ? 'active' : ''}`} onClick={() => setMode('editor')}>
              <div className="row"><b>Editor</b>{insp.suggestedMode === 'editor' && <span className="badge accent">Suggested</span>}</div>
              <p>Write posts and update pages. Hides files, Git and schemas.</p>
            </div>
            <div className={`mode-card ${mode === 'developer' ? 'active' : ''}`} onClick={() => setMode('developer')}>
              <div className="row"><b>Developer</b>{insp.suggestedMode === 'developer' && <span className="badge accent">Suggested</span>}</div>
              <p>File paths, raw front matter, Git status, schema tools.</p>
            </div>
          </div>
        </div>
      </>}
    </Modal>
  );
}
