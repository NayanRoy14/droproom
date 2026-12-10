"use client";

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { AlertCircle, Moon, Sun, Upload } from 'lucide-react';
import { DropLogo } from '@/components/DropLogo';
import { filesFromDataTransfer } from '@/lib/dropFiles';
import { useCreateRoom } from '@/lib/useCreateRoom';
import { parseRoomCode } from '@/lib/roomCode';
import { getRecentRooms, onRecentRoomsChange, type RecentRoom } from '@/lib/recentRooms';

const LocalRoomsModal = dynamic(() => import('@/components/LocalRoomsModal').then(m => m.LocalRoomsModal), { ssr: false });

function useDarkMode() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const read = () => { const t = document.documentElement.getAttribute('data-theme'); setDark(t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches); };
    read();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', read);
    return () => mq.removeEventListener('change', read);
  }, []);
  const toggle = () => {
    const next = dark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('droproom_theme', next); } catch {}
    setDark(!dark);
  };
  return { dark, toggle };
}

function left(ms: number) {
  const m = Math.max(0, Math.ceil(ms / 60_000));
  return m < 60 ? `${m}m left` : `${Math.floor(m / 60)}h ${m % 60}m left`;
}

export default function Home() {
  const router = useRouter();
  const { createRoom, creating, error, clearError } = useCreateRoom();
  const { dark, toggle } = useDarkMode();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [over, setOver] = useState(false);
  const [nearby, setNearby] = useState(false);
  const [recent, setRecent] = useState<RecentRoom[]>([]);
  const depth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const load = () => setRecent(getRecentRooms());
    load();
    return onRecentRoomsChange(load);
  }, []);

  // Drop files anywhere to open a room with them.
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types?.includes('Files'));
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current++; setOver(true); };
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); };
    const overFn = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = async (e: DragEvent) => {
      if (!hasFiles(e) || !e.dataTransfer) return;
      e.preventDefault(); depth.current = 0; setOver(false);
      const files = await filesFromDataTransfer(e.dataTransfer);
      if (files.length) createRoom(files);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', overFn);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', overFn);
      window.removeEventListener('drop', drop);
    };
  }, [createRoom]);

  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const id = parseRoomCode(code);
    if (!id) { setCodeError('Codes are 4 letters or numbers — or paste the invite link.'); return; }
    router.push(`/r/${id}`);
  };

  return (
    <div className={`min-h-[100dvh] flex flex-col transition-colors ${over ? 'bg-[var(--accent-soft)]' : ''}`}>
      <header className="w-full max-w-[1040px] mx-auto min-h-16 flex items-center justify-between px-5 sm:px-8" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <span className="flex items-center gap-2 font-semibold"><DropLogo size={20} /> DropXYZ</span>
        <button type="button" className="icon-btn" onClick={toggle} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
      </header>

      <main className="flex-1 w-full max-w-[1040px] mx-auto px-5 sm:px-8">
        <section className="pt-10 sm:pt-20 pb-14 max-w-[680px]">
          <p className="eyebrow">File sharing · no account needed</p>
          <h1 className="serif mt-3 text-[40px] sm:text-[56px] leading-[1.05]">
            {over ? 'Let go to share these files.' : <>Share files with anyone,<br className="max-sm:hidden" /> then let them disappear.</>}
          </h1>
          <p className="mt-5 text-[17px] leading-relaxed text-[var(--muted)] max-w-[52ch]">
            Open a room, add your files and send the link. People download on any device, no sign-up. The room and everything in it is deleted after two hours.
          </p>

          <input ref={fileInput} type="file" multiple className="hidden" onChange={e => {
            const files = Array.from(e.target.files || []);
            e.target.value = '';
            if (files.length) createRoom(files);
          }} />
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <button type="button" className="btn btn-accent btn-lg" onClick={() => fileInput.current?.click()} disabled={creating}>
              {creating ? <><span className="spinner" /> Opening room…</> : <><Upload size={17} /> Choose files</>}
            </button>
            <span className="text-[14px] text-[var(--muted)]">
              <span className="max-sm:hidden">or drop them anywhere on this page · </span>
              <button type="button" className="text-[var(--fg)] underline underline-offset-4 decoration-[var(--line-strong)] hover:decoration-[var(--fg)]" onClick={() => createRoom()} disabled={creating}>create an empty room</button>
            </span>
          </div>
          {error && (
            <div role="alert" className="alert alert-danger mt-5 max-w-[520px]">
              <AlertCircle size={16} className="shrink-0 mt-px" /><span className="flex-1">{error}</span>
              <button type="button" className="underline" onClick={clearError}>Dismiss</button>
            </div>
          )}

          <form onSubmit={join} className="mt-10 pt-6 border-t border-[var(--line)] max-w-[520px]">
            <label htmlFor="home-code" className="text-[14px] font-medium">Have a code?</label>
            <div className="mt-2 flex gap-2">
              <input id="home-code" className="input h-10 max-w-[260px] mono" placeholder="e.g. 7GLK or a link" autoComplete="off" spellCheck={false}
                value={code} aria-invalid={!!codeError} aria-describedby={codeError ? 'home-code-error' : undefined}
                onChange={e => { setCode(e.target.value); setCodeError(''); }} />
              <button type="submit" className="btn btn-secondary h-10" disabled={!code.trim()}>Join</button>
              <button type="button" className="btn btn-ghost h-10 max-sm:hidden" onClick={() => setNearby(true)}>Rooms nearby</button>
            </div>
            {codeError && <p id="home-code-error" role="alert" className="mt-2 text-[13px] text-[var(--danger)]">{codeError}</p>}
            <button type="button" className="sm:hidden mt-2 text-[13.5px] text-[var(--muted)] underline underline-offset-4" onClick={() => setNearby(true)}>Find rooms nearby</button>
          </form>

          {recent.length > 0 && (
            <div className="mt-10">
              <h2 className="text-[14px] font-medium">Your rooms</h2>
              <ul className="mt-2 -mx-2">
                {recent.slice(0, 5).map(r => (
                  <li key={r.id}>
                    <a href={`/r/${r.id}`} className="flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-[var(--hover)] text-[14px]">
                      <span className="mono uppercase font-medium">{r.id}</span>
                      <span className="text-[var(--muted)]">{r.isHost ? 'You host' : 'Joined'}</span>
                      <span className="ml-auto text-[13px] text-[var(--muted)]">{left(r.expiresAt - Date.now())}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section aria-label="How it works" className="grid sm:grid-cols-3 gap-6 sm:gap-10 py-10 border-t border-[var(--line)]">
          {[
            ['Open a room', 'Choose files or drop them here. A room opens and they start uploading.'],
            ['Share the link', 'Send the link, show the QR code, or read out the 4-character code.'],
            ['It disappears', 'After two hours (or 24 if you extend it) the room and its files are deleted.'],
          ].map(([t, d], i) => (
            <div key={t}>
              <p className="mono text-[12px] text-[var(--faint)]">0{i + 1}</p>
              <p className="mt-1.5 font-medium">{t}</p>
              <p className="mt-1 text-[14px] leading-relaxed text-[var(--muted)]">{d}</p>
            </div>
          ))}
        </section>
      </main>

      {nearby && <LocalRoomsModal isOpen={nearby} onClose={() => setNearby(false)} onJoinRoom={id => router.push(`/r/${id}`)} onCreateRoom={() => createRoom()} />}
    </div>
  );
}
