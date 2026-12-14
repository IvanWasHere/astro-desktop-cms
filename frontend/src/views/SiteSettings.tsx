import { useState } from 'react';
import { Go, registry, errMsg } from '../api';
import { useSite } from '../site';
import { useConfirm, useToast } from '../components/ui';
import { IconFolder, IconTrash, IconRefresh } from '../icons';

export default function SiteSettings({ onRemoved }: { onRemoved: () => void }) {
  const ctx = useSite();
  const { detail, siteId, dev } = ctx;
  const [s, setS] = useState<registry.Site>({ ...detail.site } as registry.Site);
  const [roots, setRoots] = useState((detail.site.mediaRoots || []).join(', '));
  const [busy, setBusy] = useState('');
  const toast = useToast();
  const confirm = useConfirm();
  const p = detail.project;

  const save = async () => {
    try {
      await Go.UpdateSite({ ...s, mediaRoots: roots.split(',').map(r => r.trim().replace(/^\/|\/$/g, '')).filter(Boolean) } as any);
      await ctx.refresh();
      toast('Settings saved', 'success');
    } catch (e) { toast(errMsg(e), 'error'); }
  };
  const remove = async () => {
    if (await confirm({ title: `Remove ${detail.site.name} from AstroForge?`, body: 'No files are deleted — the site folder stays exactly as it is.', confirm: 'Remove', danger: true })) {
      await Go.RemoveSite(siteId);
      onRemoved();
    }
  };
  const run = async (label: string, fn: () => Promise<any>, done: string) => {
    setBusy(label);
    try { await fn(); toast(done, 'success'); await ctx.refresh(); } catch (e) { toast(errMsg(e), 'error'); }
    setBusy('');
  };

  return (
    <>
      <div className="topbar drag"><h2>Site setup</h2><div className="spacer" /><button className="btn primary nodrag" onClick={save}>Save changes</button></div>
      <div className="content">
        <div style={{ maxWidth: 680 }}>
          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <h3 style={{ marginBottom: 14 }}>General</h3>
            <div className="field"><div className="label">Display name</div><input className="input" value={s.name} onChange={e => setS({ ...s, name: e.target.value } as registry.Site)} /></div>
            <div className="field"><div className="label">Folder</div>
              <div className="row"><span className="code-pill grow">{s.path}</span><button className="btn sm" onClick={() => Go.RevealInFolder(siteId, '.')}><IconFolder size={13} />Show</button></div></div>
            <div className="field"><div className="label">Mode</div>
              <select className="select" value={s.mode} onChange={e => setS({ ...s, mode: e.target.value } as registry.Site)}>
                <option value="editor">Editor — simple content editing</option>
                <option value="developer">Developer — files, Git and schemas</option>
              </select></div>
          </div>
          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <h3 style={{ marginBottom: 4 }}>Publishing</h3>
            <p className="faint small" style={{ marginTop: 0 }}>After pushing to Git, AstroForge can ping your host to start a build. Paste a build hook from Vercel, Netlify or Cloudflare Pages.</p>
            <div className="field"><div className="label">Deploy hook URL <span className="hint">optional</span></div>
              <input className="input mono" placeholder="https://api.netlify.com/build_hooks/…" value={s.deployHook} onChange={e => setS({ ...s, deployHook: e.target.value } as registry.Site)} /></div>
            {detail.git.isRepo ? (
              <div className="kv">
                <span className="k">Branch</span><span className="mono">{detail.git.branch}</span>
                <span className="k">Remote</span><span className="mono truncate">{detail.git.remote || '— none —'}</span>
              </div>
            ) : (
              <div className="banner info small"><span className="grow">This folder is not a Git repository yet.</span>
                {dev && <button className="btn sm" disabled={!!busy} onClick={() => run('git', () => Go.InitGit(siteId), 'Git repository initialised')}>Initialise Git</button>}</div>
            )}
          </div>
          {dev && (
            <div className="card" style={{ padding: 20, marginBottom: 16 }}>
              <h3 style={{ marginBottom: 14 }}>Developer</h3>
              <div className="field"><div className="label">Media folders <span className="hint">comma separated, relative to the site</span></div>
                <input className="input mono" value={roots} onChange={e => setRoots(e.target.value)} /></div>
              <div className="field"><div className="label">Dev server port</div>
                <input className="input" type="number" style={{ width: 120 }} value={s.devPort} onChange={e => setS({ ...s, devPort: Number(e.target.value) } as registry.Site)} /></div>
              <div className="kv" style={{ marginBottom: 14 }}>
                <span className="k">Astro</span><span>{p.astroVersion || 'unknown'}</span>
                <span className="k">Config</span><span className="mono">{p.configFile}</span>
                <span className="k">Content</span><span className="mono">{p.contentConfig || '—'}{p.legacyContent ? ' (legacy)' : ''}</span>
                <span className="k">Base</span><span className="mono">{p.base || '/'}</span>
                <span className="k">Locales</span><span>{p.locales?.length ? `${p.locales.join(', ')} (default ${p.defaultLocale})` : '—'}</span>
                <span className="k">Packages</span><span>{p.packageManager}{p.hasNodeModules ? '' : ' · not installed'}</span>
              </div>
              <div className="row">
                <button className="btn sm" disabled={!!busy} onClick={() => run('sync', () => Go.RunAstroSync(siteId), 'astro sync finished')}>{busy === 'sync' ? <span className="spinner" /> : <IconRefresh size={13} />}Run astro sync</button>
                <button className="btn sm" disabled={!!busy} onClick={() => run('install', () => Go.InstallDependencies(siteId), 'Installing dependencies…')}>Reinstall dependencies</button>
              </div>
            </div>
          )}
          <div className="card" style={{ padding: 20 }}>
            <h3 style={{ marginBottom: 4 }}>Remove site</h3>
            <p className="faint small" style={{ marginTop: 0 }}>Stops managing this site in AstroForge. Your files are not touched.</p>
            <button className="btn danger" onClick={remove}><IconTrash size={14} />Remove from AstroForge</button>
          </div>
        </div>
      </div>
    </>
  );
}
