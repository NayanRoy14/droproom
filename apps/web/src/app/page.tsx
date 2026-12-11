"use client";

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { AlertCircle, Moon, Sun, Upload, Plus, Radio, ArrowRight } from 'lucide-react';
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
    if (!id) { setCodeError('Enter a 4-character code or an invite link.'); return; }
    router.push(`/r/${id}`);
  };

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <header className="w-full max-w-[720px] mx-auto min-h-16 flex items-center justify-between px-5" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <span className="flex items-center gap-2 font-semibold"><DropLogo size={20} /> DropXYZ</span>
        <button type="button" className="icon-btn" onClick={toggle} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
      </header>

      <main className="flex-1 w-full max-w-[720px] mx-auto px-5 flex flex-col justify-center pb-16">
        <h1 className="serif text-center text-[36px] sm:text-[48px] leading-[1.1]">Share files. <span className="whitespace-nowrap">No sign‑up.</span></h1>
        <p className="mt-2 text-center text-[15.5px] text-[var(--muted)]">Rooms delete themselves after two hours.</p>

        <input ref={fileInput} type="file" multiple className="hidden" onChange={e => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length) createRoom(files);
        }} />
        <button type="button" onClick={() => fileInput.current?.click()} disabled={creating}
          className={`dropzone is-empty mt-8 ${over ? 'is-over' : ''}`} aria-describedby="drop-hint">
          <span className="grid place-items-center w-12 h-12 rounded-full bg-[var(--accent)] text-[var(--accent-fg)]">
            {creating ? <span className="spinner w-5 h-5" /> : <Upload size={21} />}
          </span>
          <span className="text-[17px] font-medium">{creating ? 'Opening your room…' : over ? 'Let go to share' : 'Choose files'}</span>
          <span id="drop-hint" className="text-[13.5px] text-[var(--muted)]"><span className="max-sm:hidden">or drop them here · </span>up to 1 GB each</span>
        </button>

        <div className="mt-4 flex flex-col sm:flex-row gap-2">
          <button type="button" className="btn btn-secondary h-11" onClick={() => createRoom()} disabled={creating}><Plus size={16} /> Empty room</button>
          <form onSubmit={join} className="flex-1 flex gap-2">
            <label htmlFor="home-code" className="sr-only">Room code or invite link</label>
            <input id="home-code" className="input h-11 min-w-0" placeholder="Room code or link" autoComplete="off" spellCheck={false}
              value={code} aria-invalid={!!codeError} aria-describedby={codeError ? 'home-code-error' : undefined}
              onChange={e => { setCode(e.target.value); setCodeError(''); }} />
            <button type="submit" className="btn btn-secondary h-11 w-11 px-0 shrink-0" disabled={!code.trim()} aria-label="Join room"><ArrowRight size={17} /></button>
          </form>
          <button type="button" className="btn btn-secondary h-11" onClick={() => setNearby(true)}><Radio size={16} /> Nearby</button>
        </div>
        {codeError && <p id="home-code-error" role="alert" className="mt-2 text-[13px] text-[var(--danger)]">{codeError}</p>}
        {error && (
          <div role="alert" className="alert alert-danger mt-4">
            <AlertCircle size={16} className="shrink-0 mt-px" /><span className="flex-1">{error}</span>
            <button type="button" className="underline" onClick={clearError}>Dismiss</button>
          </div>
        )}

        {recent.length > 0 && (
          <nav aria-label="Your rooms" className="mt-6 flex flex-wrap items-center gap-2">
            <span className="text-[13px] text-[var(--muted)] mr-1">Your rooms</span>
            {recent.slice(0, 6).map(r => (
              <a key={r.id} href={`/r/${r.id}`} className="btn btn-ghost btn-sm border border-[var(--line)] mono uppercase">{r.id}</a>
            ))}
          </nav>
        )}
      </main>

      {nearby && <LocalRoomsModal isOpen={nearby} onClose={() => setNearby(false)} onJoinRoom={(id: string) => router.push(`/r/${id}`)} onCreateRoom={() => createRoom()} />}
    </div>
  );
}
