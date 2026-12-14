import { useState } from 'react';
import { Go, errMsg, humanize } from '../api';
import { useSite } from '../site';
import { Modal, useToast } from './ui';

export function slugify(s: string) {
  return s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export default function NewEntryDialog({ collection, onClose, locale: initialLocale }: { collection: string; onClose: () => void; locale?: string }) {
  const ctx = useSite();
  const col = ctx.collection(collection);
  const locales = col?.translatable ? ctx.detail.project.locales || [] : [];
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [locale, setLocale] = useState(initialLocale || ctx.detail.project.defaultLocale || '');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const effSlug = slugTouched ? slug : slugify(title);

  const create = async () => {
    setBusy(true);
    try {
      const path = await Go.CreateEntry(ctx.siteId, collection, title, effSlug, locales.length ? locale : '');
      await ctx.refresh();
      onClose();
      ctx.navigate({ v: 'entry', collection, path });
    } catch (e) { toast(errMsg(e), 'error'); }
    setBusy(false);
  };

  return (
    <Modal title={`New ${humanize(collection).replace(/s$/, '').toLowerCase()}`} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!title.trim() || !effSlug || busy} onClick={create}>Create</button>
    </>}>
      <div className="field">
        <div className="label">Title</div>
        <input className="input" autoFocus value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && title.trim() && create()} placeholder="My new post" />
      </div>
      {ctx.dev && (
        <div className="field">
          <div className="label">Slug <span className="hint">file name and URL segment</span></div>
          <input className="input mono" value={effSlug} onChange={e => { setSlugTouched(true); setSlug(e.target.value); }} />
        </div>
      )}
      {locales.length > 0 && (
        <div className="field">
          <div className="label">Language</div>
          <select className="select" value={locale} onChange={e => setLocale(e.target.value)}>{locales.map(l => <option key={l}>{l}</option>)}</select>
        </div>
      )}
    </Modal>
  );
}
