import { useEffect, useMemo, useState } from 'react';
import { Go, astro, humanize, errMsg, modKey } from '../api';
import { useSite } from '../site';
import { useToast } from '../components/ui';
import { ValueEditor } from '../components/ConfigForm';
import { IconExternal, IconSliders, IconAlert } from '../icons';

export default function ConfigView({ initial }: { initial?: string }) {
  const ctx = useSite();
  const { siteId, dev } = ctx;
  const [files, setFiles] = useState<astro.ConfigFileInfo[] | null>(null);
  const [sel, setSel] = useState<string | undefined>(initial);
  const [doc, setDoc] = useState<astro.ConfigDoc | null>(null);
  const [exportsState, setExports] = useState<astro.ConfigExport[]>([]);
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const toast = useToast();

  useEffect(() => { Go.ListConfigFiles(siteId).then(f => { setFiles(f); setSel(s => s || f[0]?.path); }).catch(e => toast(errMsg(e), 'error')); }, [ctx.fsTick]);
  const loadDoc = (p: string) => Go.GetConfigFile(siteId, p).then(d => { setDoc(d); setExports(d.exports); setStale(false); }).catch(e => toast(errMsg(e), 'error'));
  useEffect(() => { if (sel) loadDoc(sel); }, [sel]);
  const dirty = useMemo(() => !!doc && JSON.stringify(doc.exports) !== JSON.stringify(exportsState), [doc, exportsState]);
  useEffect(() => { ctx.setDirty(dirty); return () => ctx.setDirty(false); }, [dirty]);
  useEffect(() => {
    if (sel && ctx.lastChanged.includes(sel)) { if (dirty) setStale(true); else loadDoc(sel); }
  }, [ctx.fsTick]);
  useEffect(() => {
    const open = (e: Event) => Go.OpenInEditor(siteId, (e as CustomEvent).detail);
    window.addEventListener('af-open', open);
    return () => window.removeEventListener('af-open', open);
  }, []);

  const save = async () => {
    if (!doc || !sel) return;
    setSaving(true);
    try {
      await Go.SaveConfigFile(siteId, sel, doc.hash, exportsState);
      await loadDoc(sel);
      toast('Saved', 'success');
    } catch (e) {
      const m = errMsg(e);
      toast(m.startsWith('conflict') ? 'This file changed on disk. Reload it, then reapply your edits.' : m, 'error');
      if (m.startsWith('conflict')) setStale(true);
    }
    setSaving(false);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 's' && dirty) { e.preventDefault(); save(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const choose = (p: string) => { if (p === sel) return; if (dirty) ctx.navigate({ v: 'config', path: p }).then(() => setSel(p)); else setSel(p); };
  const groups = useMemo(() => {
    const g: Record<string, astro.ConfigFileInfo[]> = {};
    for (const f of files || []) (g[f.group] ||= []).push(f);
    return g;
  }, [files]);

  return (
    <>
      <div className="topbar drag">
        <h2>{dev ? 'Config files' : 'Settings'}</h2>
        {dev && sel && <span className="code-pill nodrag">{sel}</span>}
        <div className="spacer" />
        {sel && <button className="btn nodrag" onClick={() => Go.OpenInEditor(siteId, sel)}><IconExternal size={14} />Open file</button>}
        <button className="btn primary nodrag" disabled={!dirty || saving} onClick={save}>Save<span className="kbd">{modKey}S</span></button>
      </div>
      <div className="content flush">
        {files && files.length === 0 ? (
          <div className="empty grow"><IconSliders size={28} /><h2 style={{ marginTop: 10 }}>No editable settings found</h2>
            <p>AstroForge looks for data files in <code>src/data</code>, <code>src/i18n</code>, <code>src/config</code> and files like <code>src/consts.ts</code>.</p></div>
        ) : (
          <div className="cfg-layout">
            <div className="cfg-list">
              {Object.entries(groups).map(([g, list]) => (
                <div key={g} className="nav-group" style={{ marginTop: 0, marginBottom: 12 }}>
                  <div className="section-title">{humanize(g)}</div>
                  {list.map(f => (
                    <div key={f.path} className={`nav-item ${f.path === sel ? 'active' : ''}`} onClick={() => choose(f.path)}>
                      <span className="truncate">{dev ? f.name : humanize(f.name)}</span><span className="count">{f.exports}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <div className="cfg-main">
              {stale && <div className="banner warn"><IconAlert size={16} /><span className="grow">This file changed on disk.</span><button className="btn sm" onClick={() => sel && loadDoc(sel)}>Reload</button></div>}
              {!doc ? <div className="empty"><span className="spinner" /></div> : exportsState.map((ex, i) => (
                <div key={ex.name} className="card cfg-section">
                  <div className="row" style={{ marginBottom: 14 }}>
                    <h3 className="grow">{humanize(ex.name)}</h3>
                    {dev && <span className="mono faint small">{doc.format === 'ts' ? (ex.name === 'default' ? 'export default' : `export const ${ex.name}`) : doc.format}</span>}
                  </div>
                  <ValueEditor value={ex.value} path={ex.name} file={doc.path} onChange={v => setExports(list => list.map((e, j) => (j === i ? { ...e, value: v } as astro.ConfigExport : e)))} />
                </div>
              ))}
              {doc && dev && <p className="faint small">Saving rewrites only the values you changed; comments and formatting are kept. Values computed in code are read-only.</p>}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
