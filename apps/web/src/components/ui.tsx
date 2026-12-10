"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { X, AlertCircle, CheckCircle2 } from 'lucide-react';
import { DropLogo } from './DropLogo';

/** Accessible dialog: Escape and backdrop click close it, focus moves inside. */
export function Modal({
  open, onClose, title, children, sheetOnMobile = true, maxWidth = 400, dismissible = true, labelledBy,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  sheetOnMobile?: boolean;
  maxWidth?: number;
  dismissible?: boolean;
  labelledBy?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>('[data-autofocus], button, input, [href]');
    first?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && dismissible) onClose(); };
    window.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, [open, onClose, dismissible]);

  if (!open) return null;
  return (
    <div className={`backdrop ${sheetOnMobile ? 'sheet-on-mobile' : ''}`} onMouseDown={e => { if (dismissible && e.target === e.currentTarget) onClose(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={labelledBy} className="modal" style={{ maxWidth }}>
        {title !== undefined && (
          <div className="modal-head">
            <h2 id={labelledBy} className="modal-title">{title}</h2>
            {dismissible && (
              <button type="button" className="icon-btn icon-btn-sm" onClick={onClose} aria-label="Close" title="Close">
                <X size={17} />
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

type Toast = { id: number; text: string; tone: 'info' | 'error' };

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const push = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = ++seq.current;
    setToasts(t => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), tone === 'error' ? 5000 : 2600);
  }, []);
  const view = (
    <div className="toast-stack" aria-live="polite">
      {toasts.map(t => (
        <div key={t.id} className={`toast ${t.tone === 'error' ? 'is-error' : ''}`} role={t.tone === 'error' ? 'alert' : 'status'}>
          {t.tone === 'error' ? <AlertCircle size={16} className="shrink-0" /> : <CheckCircle2 size={16} className="shrink-0" />}
          <span className="min-w-0">{t.text}</span>
        </div>
      ))}
    </div>
  );
  return { push, view };
}

/** Centered full-screen card used for connecting / join / waiting / ended states. */
export function StatusScreen({ icon, title, children, actions, eyebrow }: {
  icon?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <main className="wallpaper min-h-[100dvh] flex flex-col items-center justify-center px-4 py-10">
      <a href="/" className="flex items-center gap-2 mb-6 px-3 py-1.5 rounded-full bg-[var(--panel)] shadow-[var(--shadow-sm)] text-[var(--fg)] font-semibold tracking-tight hover:opacity-90 transition-opacity">
        <DropLogo size={22} />
        DropXYZ
      </a>
      <div className="card w-full max-w-[400px] p-6 sm:p-8 text-center animate-rise">
        {icon && <div className="mx-auto mb-4 w-12 h-12 rounded-2xl grid place-items-center bg-[var(--surface)] text-[var(--fg)]">{icon}</div>}
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h1 className="display text-[26px] font-semibold leading-tight">{title}</h1>
        {children && <div className="mt-2 text-sm text-[var(--muted)] leading-relaxed">{children}</div>}
        {actions && <div className="mt-6 space-y-2.5">{actions}</div>}
      </div>
    </main>
  );
}
