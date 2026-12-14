import { useSite, previewBase } from '../site';
import PreviewPane from '../components/PreviewPane';
import { IconEye } from '../icons';

export default function PreviewView({ initialPath }: { initialPath?: string }) {
  const ctx = useSite();
  const base = previewBase(ctx);
  const p = ctx.detail.project;
  const start = initialPath || (p.base && p.base !== '/' ? p.base.replace(/\/?$/, '/') : '/');
  return (
    <>
      <div className="topbar drag"><h2>Live preview</h2>{base && <span className="faint small">{base}</span>}</div>
      <div className="content flush">
        {base ? <PreviewPane path={start} /> : (
          <div className="empty grow" style={{ paddingTop: 120 }}>
            <IconEye size={30} />
            <h2 style={{ marginTop: 12 }}>See your site as you edit</h2>
            <p>The preview runs your site's Astro dev server on this computer.{ctx.dev && ` (astro dev --port ${ctx.detail.site.devPort || 4321})`}</p>
            {!p.hasNodeModules ? <p className="muted">Install dependencies first (bottom of the sidebar).</p> : (
              <button className="btn primary lg" disabled={ctx.devInfo.status === 'starting'} onClick={ctx.startDev}>
                {ctx.devInfo.status === 'starting' ? <><span className="spinner" />Starting…</> : 'Start preview'}
              </button>
            )}
            {ctx.devInfo.error && <p className="field-error">{ctx.devInfo.error}</p>}
          </div>
        )}
      </div>
    </>
  );
}
