// Markdown previews render inside the app's webview, which has access to the Go bindings.
// Content may come from any cloned repository, so strip anything that could execute.
const BLOCKED = new Set(['SCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'STYLE', 'BASE', 'FORM']);

export function sanitizeHtml(html: string, rewriteSrc?: (src: string) => string | null): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement;
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      if (BLOCKED.has(child.tagName)) { child.remove(); continue; }
      for (const attr of Array.from(child.attributes)) {
        const n = attr.name.toLowerCase();
        const v = attr.value.trim().toLowerCase();
        if (n.startsWith('on') || n === 'srcdoc' || ((n === 'href' || n === 'src' || n === 'xlink:href' || n === 'action' || n === 'formaction') && (v.startsWith('javascript:') || v.startsWith('data:text') || v.startsWith('vbscript:')))) {
          child.removeAttribute(attr.name);
        }
      }
      if (child.tagName === 'IMG' && rewriteSrc) {
        const src = child.getAttribute('src') || '';
        const r = rewriteSrc(src);
        if (r) child.setAttribute('src', r);
      }
      if (child.tagName === 'A') { child.setAttribute('target', '_blank'); child.setAttribute('rel', 'noreferrer'); }
      walk(child);
    }
  };
  walk(root);
  return root.innerHTML;
}
