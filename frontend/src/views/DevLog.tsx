import { useEffect, useRef, useState } from 'react';
import { Go, errMsg } from '../api';
import { useSite } from '../site';
import { useToast } from '../components/ui';
import { IconPlay, IconStop, IconRefresh } from '../icons';

export default function DevLog() {
  const ctx = useSite();
  const ref = useRef<HTMLDivElement>(null);
  const [syncing, setSyncing] = useState(false);
  const toast = useToast();
  useEffect(() => { ref.current?.scrollTo(0, ref.current.scrollHeight); }, [ctx.logs]);
  const st = ctx.devInfo.status;
  const sync = async () => {
    setSyncing(true);
    try { const out = await Go.RunAstroSync(ctx.siteId); toast(out.trim().split('\n').pop() || 'Synced', 'success'); ctx.refresh(); }
    catch (e) { toast(errMsg(e), 'error'); }
    setSyncing(false);
  };
  return (
    <>
      <div className="topbar drag">
        <h2>Dev server</h2>
        <span className={`badge ${st === 'running' ? 'ok' : st === 'error' ? 'danger' : ''}`}>{st}{ctx.devInfo.url && ` · ${ctx.devInfo.url}`}</span>
        <div className="spacer" />
        <button className="btn nodrag" disabled={syncing} onClick={sync}>{syncing ? <span className="spinner" /> : <IconRefresh size={14} />}astro sync</button>
        {st === 'running' || st === 'starting'
          ? <button className="btn nodrag" onClick={() => Go.StopDevServer(ctx.siteId)}><IconStop size={14} />Stop</button>
          : <button className="btn primary nodrag" onClick={ctx.startDev}><IconPlay size={14} />Start</button>}
      </div>
      <div className="content" style={{ display: 'flex', flexDirection: 'column' }}>
        {ctx.devInfo.error && <div className="banner danger">{ctx.devInfo.error}</div>}
        <div className="logs grow" ref={ref}>{ctx.logs.length ? ctx.logs.join('\n') : 'No output yet.'}</div>
      </div>
    </>
  );
}
