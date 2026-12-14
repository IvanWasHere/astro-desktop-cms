import { useEffect, useState } from 'react';
import { Go, gitsvc, errMsg } from '../api';
import { useSite, PublishRequest } from '../site';
import { Modal, DiffView, useToast } from './ui';
import { IconRocket, IconCheck, IconX, IconChevron } from '../icons';

type StepState = 'pending' | 'active' | 'done' | 'fail' | 'skip';
type Step = { key: 'stage' | 'commit' | 'push' | 'deploy'; label: string; state: StepState; detail?: string; help?: string };

export default function PublishSheet({ req, onClose }: { req: PublishRequest; onClose: () => void }) {
  const ctx = useSite();
  const { siteId, dev, detail } = ctx;
  const [status, setStatus] = useState<gitsvc.Status | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState('');
  const [messageTouched, setMessageTouched] = useState(false);
  const [deploy, setDeploy] = useState(!!detail.site.deployHook);
  const [diff, setDiff] = useState<string | null>(null);
  const [showDiff, setShowDiff] = useState(false);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [running, setRunning] = useState(false);
  const toast = useToast();

  useEffect(() => {
    Go.GitStatus(siteId).then(st => {
      setStatus(st);
      const all = st.files.map(f => f.path);
      const want = req.paths ? req.paths.filter(p => all.includes(p)) : all;
      setSelected(new Set(want));
    });
  }, []);
  const paths = [...selected];
  // Keep the suggested message in sync with the selection until the user writes their own.
  useEffect(() => {
    if (!status || messageTouched) return;
    Go.SuggestCommitMessage(siteId, paths.length ? paths : ['-'], req.action || 'update').then(setMessage);
  }, [status, selected]);
  useEffect(() => { if (showDiff) Go.GitDiff(siteId, paths).then(setDiff).catch(e => setDiff(errMsg(e))); }, [showDiff, selected]);

  const set = (key: Step['key'], p: Partial<Step>) => setSteps(s => s!.map(x => (x.key === key ? { ...x, ...p } : x)));

  const run = async () => {
    setRunning(true);
    const initial: Step[] = [
      { key: 'stage', label: `Stage ${paths.length} file${paths.length === 1 ? '' : 's'}`, state: 'active' },
      { key: 'commit', label: 'Commit', state: 'pending' },
      { key: 'push', label: `Push to origin/${status?.branch}`, state: 'pending' },
      { key: 'deploy', label: 'Trigger deploy', state: deploy && detail.site.deployHook ? 'pending' : 'skip', detail: detail.site.deployHook ? undefined : 'No deploy hook configured' },
    ];
    setSteps(initial);
    // 1. Stage (validated here; git add runs as part of the commit call so nothing is half-staged)
    set('stage', { state: 'done' });
    // 2. Commit
    set('commit', { state: 'active' });
    try {
      const hash = await Go.PublishCommit(siteId, paths, message);
      set('commit', { state: 'done', detail: `${hash} · ${message}` });
    } catch (e) {
      set('commit', { state: 'fail', detail: errMsg(e) });
      set('push', { state: 'skip' }); set('deploy', { state: 'skip' });
      setRunning(false); return;
    }
    // 3. Push
    set('push', { state: 'active' });
    const pr = await Go.PublishPush(siteId).catch(e => ({ ok: false, output: errMsg(e), reason: 'other', help: '' } as gitsvc.PushResult));
    if (!pr.ok) {
      set('push', { state: 'fail', detail: pr.output.split('\n').slice(-4).join('\n'), help: pr.help || 'The commit was saved locally. Fix the problem above and publish again — the commit will be pushed then.' });
      set('deploy', { state: 'skip' });
      setRunning(false); return;
    }
    set('push', { state: 'done' });
    // 4. Deploy hook (fire-and-forget)
    if (deploy && detail.site.deployHook) {
      set('deploy', { state: 'active' });
      try { const s = await Go.PublishDeploy(siteId); set('deploy', { state: 'done', detail: `Deploy triggered (${s}). Your host is building the site now.` }); }
      catch (e) { set('deploy', { state: 'fail', detail: errMsg(e), help: 'Your changes are pushed. Check the deploy hook URL in Site setup.' }); setRunning(false); return; }
    }
    setRunning(false);
    toast(dev ? 'Pushed' : 'Published! Your changes are on their way to the live site.', 'success');
    req.onDone?.();
  };

  const finished = steps && !running;
  const failed = steps?.some(s => s.state === 'fail');
  const title = req.title ? `Publish “${req.title}”` : dev ? 'Commit & push' : 'Publish to live';

  if (status && !status.isRepo) {
    return <Modal title={title} onClose={onClose} footer={<button className="btn" onClick={onClose}>Close</button>}>
      <p>This site isn't a Git repository, so there's nowhere to publish to yet.</p>
      {dev && <p className="muted">Initialise Git and add a remote in Site setup, then try again.</p>}
    </Modal>;
  }

  return (
    <Modal title={title} size="wide" icon={<IconRocket />} onClose={() => !running && onClose()} footer={
      steps ? <>
        {failed && !running && <button className="btn" onClick={() => setSteps(null)}>Back</button>}
        <button className="btn primary" disabled={running} onClick={onClose}>{running ? 'Publishing…' : 'Done'}</button>
      </> : <>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!status || paths.length === 0 || !message.trim()} onClick={run}><IconRocket size={14} />{dev ? 'Commit & push' : 'Publish now'}</button>
      </>}>
      {!status ? <div className="empty"><span className="spinner" /></div> : steps ? (
        <div className="steps">
          {steps.map((s, i) => (
            <div key={s.key} className={`step ${s.state}`}>
              <div className="step-icon">{s.state === 'done' ? <IconCheck size={13} /> : s.state === 'fail' ? <IconX size={13} /> : s.state === 'active' ? <span className="spinner" style={{ width: 12, height: 12 }} /> : i + 1}</div>
              <div className="grow">
                <div style={{ fontWeight: 550, color: s.state === 'skip' ? 'var(--text-3)' : undefined }}>{s.label}{s.state === 'skip' && ' — skipped'}</div>
                {s.detail && <div className={`small ${s.state === 'fail' ? '' : 'muted'}`} style={{ whiteSpace: 'pre-wrap', color: s.state === 'fail' ? 'var(--danger)' : undefined }}>{s.detail}</div>}
                {s.help && <div className="help">{s.help}</div>}
              </div>
            </div>
          ))}
          {finished && !failed && <div className="banner info" style={{ marginTop: 10 }}>All done. {deploy && detail.site.deployHook ? 'Your host will finish building in a minute or two.' : 'Your host will pick up the push if it builds from Git.'}</div>}
        </div>
      ) : (
        <>
          {status.files.length === 0 ? <div className="empty">Nothing to publish — everything is up to date.</div> : (
            <>
              <div className="row" style={{ marginBottom: 6 }}>
                <div className="section-title grow">{req.paths ? 'Files in this publish' : 'Changes to publish'}</div>
                {dev && <a className="small" onClick={() => setSelected(new Set(selected.size === status.files.length ? [] : status.files.map(f => f.path)))}>{selected.size === status.files.length ? 'Select none' : 'Select all'}</a>}
              </div>
              <div className="file-list" style={{ marginBottom: 14 }}>
                {status.files.filter(f => dev || !req.paths || selected.has(f.path)).map(f => (
                  <label key={f.path} className="file-row" style={{ cursor: 'pointer' }}>
                    <input type="checkbox" checked={selected.has(f.path)} onChange={e => { const n = new Set(selected); e.target.checked ? n.add(f.path) : n.delete(f.path); setSelected(n); }} />
                    <span className={`st-code st-${f.code}`}>{f.code}</span>
                    <span className="truncate grow">{dev ? f.path : f.path.split('/').pop()}</span>
                    {!dev && <span className="faint small">{f.code === '??' || f.code === 'A' ? 'new' : f.code === 'D' ? 'deleted' : 'edited'}</span>}
                  </label>
                ))}
              </div>
              <div className="field">
                <div className="label">{dev ? 'Commit message' : 'Describe this change'}</div>
                <input className="input" value={message} onChange={e => { setMessageTouched(true); setMessage(e.target.value); }} />
              </div>
              <label className="check" style={{ marginBottom: 12, opacity: detail.site.deployHook ? 1 : .55 }}>
                <input type="checkbox" disabled={!detail.site.deployHook} checked={deploy && !!detail.site.deployHook} onChange={e => setDeploy(e.target.checked)} />
                Trigger deploy hook after pushing {!detail.site.deployHook && <span className="faint small">(set one up in Site setup)</span>}
              </label>
              <div>
                <a className="row small" style={{ gap: 4 }} onClick={() => setShowDiff(s => !s)}>
                  <span style={{ transform: showDiff ? 'rotate(90deg)' : '', display: 'flex', transition: 'transform .12s' }}><IconChevron size={12} /></span>Review changes
                </a>
                {showDiff && <div style={{ marginTop: 8 }}>{diff === null ? <span className="spinner" /> : <DiffView diff={diff} />}</div>}
              </div>
              {dev && <p className="faint small" style={{ marginBottom: 0 }}>Runs <code>git add</code>, <code>git commit</code> and <code>git push origin {status.branch}</code>{status.ahead > 0 ? ` (branch is ${status.ahead} commit(s) ahead — those will be pushed too)` : ''}.</p>}
            </>
          )}
        </>
      )}
    </Modal>
  );
}
