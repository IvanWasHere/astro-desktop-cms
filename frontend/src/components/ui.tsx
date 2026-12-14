import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { IconX } from '../icons';

/* ---------- Toasts ---------- */
type Toast = { id: number; text: string; kind: 'info' | 'error' | 'success' };
const ToastCtx = createContext<(text: string, kind?: Toast['kind']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, text, kind }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), kind === 'error' ? 7000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts">
        {toasts.map(t => (
          <div key={t.id} className={`toast ${t.kind}`} onClick={() => setToasts(x => x.filter(y => y.id !== t.id))}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Modal ---------- */
export function Modal({ title, onClose, children, footer, size, icon }: {
  title: React.ReactNode; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode;
  size?: 'wide' | 'xwide'; icon?: React.ReactNode;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${size ?? ''}`}>
        <div className="modal-head">
          {icon}
          <h2 className="grow">{title}</h2>
          <button className="btn ghost icon sm" onClick={onClose}><IconX /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------- Confirm (in-app; never a browser dialog) ---------- */
type ConfirmOpts = { title: string; body?: React.ReactNode; confirm?: string; danger?: boolean; cancel?: string };
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const ask = useCallback((o: ConfirmOpts) => new Promise<boolean>(resolve => setState({ ...o, resolve })), []);
  const done = (v: boolean) => { state?.resolve(v); setState(null); };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      {state && (
        <Modal title={state.title} onClose={() => done(false)} footer={<>
          <button className="btn" onClick={() => done(false)}>{state.cancel ?? 'Cancel'}</button>
          <button className={`btn ${state.danger ? 'danger solid' : 'primary'}`} autoFocus onClick={() => done(true)}>{state.confirm ?? 'OK'}</button>
        </>}>
          <div className="muted">{state.body}</div>
        </Modal>
      )}
    </ConfirmCtx.Provider>
  );
}

/* ---------- Small controls ---------- */
export function Toggle({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <button type="button" disabled={disabled} className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />;
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: React.ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map(o => (
        <button key={o.value} className={o.value === value ? 'active' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function TagInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState('');
  const add = (t: string) => {
    const parts = t.split(',').map(s => s.trim()).filter(Boolean).filter(s => !value.includes(s));
    if (parts.length) onChange([...value, ...parts]);
    setText('');
  };
  return (
    <div className="tags">
      {value.map(t => (
        <span key={t} className="tag">{t}<button onClick={() => onChange(value.filter(x => x !== t))}>×</button></span>
      ))}
      <input value={text} placeholder={value.length ? '' : placeholder ?? 'Add…'} onChange={e => setText(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); }
          if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={() => text && add(text)} />
    </div>
  );
}

export function DiffView({ diff }: { diff: string }) {
  if (!diff.trim()) return <div className="faint small">No textual changes.</div>;
  return (
    <pre className="code diff selectable" style={{ maxHeight: 420 }}>
      {diff.split('\n').map((l, i) => {
        const cls = l.startsWith('diff --git') ? 'meta' : l.startsWith('+++') || l.startsWith('---') ? 'meta'
          : l.startsWith('@@') ? 'hunk' : l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : '';
        return <span key={i} className={cls}>{l || ' '}{cls ? '' : '\n'}</span>;
      })}
    </pre>
  );
}

/** A minimal line diff (LCS) for comparing two versions of a file in the conflict dialog. */
export function lineDiff(a: string, b: string): string {
  const A = a.split('\n'), B = b.split('\n');
  if (A.length * B.length > 4_000_000) return '--- disk\n+++ yours\n(files too large to diff)';
  const dp: number[][] = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--)
    for (let j = B.length - 1; j >= 0; j--)
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: string[] = ['--- on disk', '+++ your version'];
  let i = 0, j = 0;
  while (i < A.length || j < B.length) {
    if (i < A.length && j < B.length && A[i] === B[j]) { out.push(' ' + A[i]); i++; j++; }
    else if (j < B.length && (i >= A.length || dp[i][j + 1] >= dp[i + 1][j])) { out.push('+' + B[j]); j++; }
    else { out.push('-' + A[i]); i++; }
  }
  return out.join('\n');
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export function useLatest<T>(v: T) {
  const r = useRef(v);
  r.current = v;
  return r;
}
