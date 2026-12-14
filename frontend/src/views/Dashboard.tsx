import { useEffect, useState } from 'react';
import { Go, main, relTime, errMsg } from '../api';
import { IconBranch, IconPlus, IconRocket, IconFolder, IconAlert, IconTrash, LogoMark } from '../icons';
import { useConfirm, useToast } from '../components/ui';
import AddSiteDialog from '../components/AddSiteDialog';

export default function Dashboard({ onOpen }: { onOpen: (id: string, publish?: boolean) => void }) {
  const [cards, setCards] = useState<main.SiteCard[] | null>(null);
  const [adding, setAdding] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();

  const load = () => Go.ListSites().then(setCards).catch(e => toast(errMsg(e), 'error'));
  useEffect(() => { load(); }, []);

  const remove = async (c: main.SiteCard) => {
    if (await confirm({ title: `Remove “${c.site.name}”?`, body: 'The site is only removed from AstroForge. No files are deleted.', confirm: 'Remove', danger: true })) {
      await Go.RemoveSite(c.site.id);
      load();
    }
  };

  return (
    <div className="dash">
      <div className="dash-head drag">
        <div className="logo"><div className="logo-mark"><LogoMark /></div>AstroForge</div>
        <div className="spacer" />
        {cards && cards.length > 0 && <button className="btn primary nodrag" onClick={() => setAdding(true)}><IconPlus />Add site</button>}
      </div>
      <div className="dash-body">
        {cards === null ? <div className="empty"><span className="spinner" /></div> : cards.length === 0 ? (
          <div className="hero-empty">
            <div className="logo-mark"><LogoMark size={28} /></div>
            <h1>Add your first Astro site</h1>
            <p className="muted" style={{ margin: '10px 0 24px', fontSize: 14 }}>
              AstroForge edits your site's own files — posts, media, pages and settings — and publishes them with one click. No database, no server.
            </p>
            <button className="btn primary lg" onClick={() => setAdding(true)}><IconFolder />Choose a site folder</button>
          </div>
        ) : (
          <>
            <div className="row" style={{ marginBottom: 16 }}>
              <h1>Your sites</h1>
              <span className="badge">{cards.length}</span>
            </div>
            <div className="site-grid">
              {cards.map(c => (
                <div key={c.site.id} className="card site-card" onClick={() => c.exists && onOpen(c.site.id)}>
                  <div className="row">
                    <div className="grow">
                      <div className="row"><h2 className="truncate">{c.site.name}</h2>{c.devStatus === 'running' && <span className="dot ok" title="Dev server running" />}</div>
                      <div className="faint small truncate" title={c.site.path}>{c.site.path}</div>
                    </div>
                    <button className="btn ghost icon sm" title="Remove from AstroForge" onClick={e => { e.stopPropagation(); remove(c); }}><IconTrash /></button>
                  </div>
                  {c.error ? <div className="banner danger small"><IconAlert />{c.error}</div> : (
                    <>
                      <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                        {c.astroVersion && <span className="badge accent">Astro {c.astroVersion}</span>}
                        {c.isRepo ? <span className="badge"><IconBranch size={12} />{c.branch || 'no branch'}</span> : <span className="badge">No Git</span>}
                        {c.isRepo && (c.changedFiles > 0 ? <span className="badge warn">{c.changedFiles} unpublished</span> : <span className="badge ok">Up to date</span>)}
                        <span className="badge">{c.site.mode === 'developer' ? 'Developer' : 'Editor'}</span>
                      </div>
                      <div className="stats">
                        <div className="stat"><div className="v">{c.entryCount}</div><div className="k">Entries</div></div>
                        <div className="stat"><div className="v">{c.mediaCount}</div><div className="k">Media</div></div>
                        <div className="stat"><div className="v small" style={{ fontSize: 13, paddingTop: 3 }}>{relTime(c.site.lastPublished)}</div><div className="k">Published</div></div>
                      </div>
                      <div className="row">
                        <button className="btn sm" onClick={e => { e.stopPropagation(); onOpen(c.site.id); }}>Open</button>
                        <div className="spacer" />
                        {c.isRepo && <button className="btn sm primary" disabled={c.changedFiles === 0} onClick={e => { e.stopPropagation(); onOpen(c.site.id, true); }}><IconRocket size={14} />Publish</button>}
                      </div>
                    </>
                  )}
                </div>
              ))}
              <div className="add-card" onClick={() => setAdding(true)}><IconPlus size={22} /><span>Add a site</span></div>
            </div>
          </>
        )}
      </div>
      {adding && <AddSiteDialog onClose={() => setAdding(false)} onAdded={id => { setAdding(false); onOpen(id); }} />}
    </div>
  );
}
