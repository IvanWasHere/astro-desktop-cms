import { useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import { fileUrl, resolveAssetPath, relativeFrom, modKey } from '../api';
import { useSite } from '../site';
import { Segmented } from './ui';
import { sanitizeHtml } from './sanitize';
import { stripMdxStatements } from './stripMdx';
import MediaPicker from './MediaPicker';
import { IconBold, IconItalic, IconLink, IconList, IconListOl, IconQuote, IconImage, IconCode } from '../icons';

type View = 'write' | 'split' | 'preview';

export default function MarkdownEditor({ value, onChange, entryPath }: { value: string; onChange: (v: string) => void; entryPath: string }) {
  const { siteId } = useSite();
  const ta = useRef<HTMLTextAreaElement>(null);
  const [view, setView] = useState<View>('write');
  const [picking, setPicking] = useState(false);

  const html = useMemo(() => {
    if (view === 'write') return '';
    const md = stripMdxStatements(value);
    const raw = marked.parse(md, { async: false, gfm: true }) as string;
    return sanitizeHtml(raw, src => {
      if (/^(https?:|data:image)/.test(src)) return null;
      const p = resolveAssetPath(entryPath, src);
      return p ? fileUrl(siteId, p) : null;
    });
  }, [value, view, entryPath]);

  const apply = (fn: (sel: string, before: string, after: string) => { text: string; selStart: number; selEnd: number }) => {
    const el = ta.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const r = fn(value.slice(s, e), value.slice(0, s), value.slice(e));
    onChange(r.text);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(r.selStart, r.selEnd); });
  };
  const wrap = (pre: string, post: string, placeholder: string) => apply((sel, before, after) => {
    const inner = sel || placeholder;
    return { text: before + pre + inner + post + after, selStart: before.length + pre.length, selEnd: before.length + pre.length + inner.length };
  });
  const prefix = (p: string | ((i: number) => string)) => apply((sel, before, after) => {
    const ls = before.lastIndexOf('\n') + 1;
    const head = before.slice(0, ls);
    const block = before.slice(ls) + sel;
    const lines = block.split('\n').map((l, i) => (typeof p === 'function' ? p(i) : p) + l);
    const out = lines.join('\n');
    return { text: head + out + after, selStart: head.length, selEnd: head.length + out.length };
  });
  const insert = (text: string) => apply((_sel, before, after) => ({ text: before + text + after, selStart: before.length + text.length, selEnd: before.length + text.length }));

  const onKey = (e: React.KeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key === 'b') { e.preventDefault(); wrap('**', '**', 'bold'); }
    if (mod && e.key === 'i') { e.preventDefault(); wrap('_', '_', 'italic'); }
    if (mod && e.key === 'k') { e.preventDefault(); wrap('[', '](https://)', 'link text'); }
  };

  const textarea = <textarea ref={ta} className="md-text" spellCheck value={value} onChange={e => onChange(e.target.value)} onKeyDown={onKey} placeholder="Write your content in Markdown…" />;
  const preview = <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />;

  return (
    <div className="md-editor">
      <div className="md-toolbar">
        {view !== 'preview' && <>
          <button className="btn ghost sm" title="Heading" onClick={() => prefix('## ')}>H2</button>
          <button className="btn ghost sm" title="Subheading" onClick={() => prefix('### ')}>H3</button>
          <span className="sep" />
          <button className="btn ghost sm icon" title={`Bold (${modKey}B)`} onClick={() => wrap('**', '**', 'bold')}><IconBold size={14} /></button>
          <button className="btn ghost sm icon" title={`Italic (${modKey}I)`} onClick={() => wrap('_', '_', 'italic')}><IconItalic size={14} /></button>
          <button className="btn ghost sm icon" title={`Link (${modKey}K)`} onClick={() => wrap('[', '](https://)', 'link text')}><IconLink size={14} /></button>
          <button className="btn ghost sm icon" title="Inline code" onClick={() => wrap('`', '`', 'code')}><IconCode size={14} /></button>
          <span className="sep" />
          <button className="btn ghost sm icon" title="Bulleted list" onClick={() => prefix('- ')}><IconList size={14} /></button>
          <button className="btn ghost sm icon" title="Numbered list" onClick={() => prefix(i => `${i + 1}. `)}><IconListOl size={14} /></button>
          <button className="btn ghost sm icon" title="Quote" onClick={() => prefix('> ')}><IconQuote size={14} /></button>
          <span className="sep" />
          <button className="btn ghost sm" title="Add media" onClick={() => setPicking(true)}><IconImage size={14} />Media</button>
        </>}
        <div className="spacer" />
        <Segmented<View> value={view} onChange={setView} options={[{ value: 'write', label: 'Write' }, { value: 'split', label: 'Split' }, { value: 'preview', label: 'Preview' }]} />
      </div>
      {view === 'write' && textarea}
      {view === 'preview' && preview}
      {view === 'split' && <div className="md-split">{textarea}{preview}</div>}
      {picking && <MediaPicker imagesOnly={false} onClose={() => setPicking(false)} onPick={f => {
        const path = f.root === 'public' ? f.url : relativeFrom(entryPath, f.path);
        const alt = f.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ');
        insert(f.kind === 'image' ? `![${alt}](${path})` : `[${f.name}](${path})`);
        setPicking(false);
      }} />}
    </div>
  );
}
