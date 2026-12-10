"use client";

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Plus, LogIn, Radio, Moon, X, ArrowRight } from 'lucide-react';
import { DropLogo } from './DropLogo';
import { getRecentRooms, onRecentRoomsChange, type RecentRoom } from '@/lib/recentRooms';
import { parseRoomCode } from '@/lib/roomCode';

const LocalRoomsModal = dynamic(() => import('./LocalRoomsModal').then(m => m.LocalRoomsModal), { ssr: false });

function useDarkMode() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const read = () => {
      const t = document.documentElement.getAttribute('data-theme');
      setDark(t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches);
    };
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

export function Sidebar({ activeId, onCreateRoom, creating, open, onClose }: {
  activeId?: string;
  onCreateRoom: () => void;
  creating?: boolean;
  /** Phones/tablets: whether the drawer is showing. Ignored on desktop. */
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [rooms, setRooms] = useState<RecentRoom[]>([]);
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [nearby, setNearby] = useState(false);
  const { dark, toggle } = useDarkMode();
  const joinInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const load = () => setRooms(getRecentRooms());
    load();
    const off = onRecentRoomsChange(load);
    const t = setInterval(load, 60_000);
    return () => { off(); clearInterval(t); };
  }, []);

  useEffect(() => { if (joining) joinInput.current?.focus(); }, [joining]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);

  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const id = parseRoomCode(code);
    if (!id) { setError('Enter a 4-character code or an invite link.'); return; }
    setJoining(false); setCode(''); onClose();
    router.push(`/r/${id}`);
  };

  return (
    <>
      {open && <div className="lg:hidden fixed inset-0 z-[54] bg-[rgba(20,19,17,0.35)] animate-fade" onClick={onClose} aria-hidden />}
      <aside className={`sidebar ${open ? '' : 'max-lg:hidden'}`} aria-label="Navigation">
        <div className="h-14 shrink-0 flex items-center justify-between px-4">
          <a href="/" className="flex items-center gap-2 font-semibold tracking-tight"><DropLogo size={20} /> DropXYZ</a>
          <button type="button" className="icon-btn lg:hidden" onClick={onClose} aria-label="Close menu"><X size={18} /></button>
        </div>

        <nav className="px-2 space-y-0.5">
          <button type="button" className="side-item" onClick={() => { onClose(); onCreateRoom(); }} disabled={creating}>
            {creating ? <span className="spinner w-4 h-4 text-[var(--muted)]" /> : <Plus size={17} className="text-[var(--muted)]" />} New room
          </button>
          <button type="button" className="side-item" aria-expanded={joining} onClick={() => { setJoining(j => !j); setError(''); }}>
            <LogIn size={17} className="text-[var(--muted)]" /> Join a room
          </button>
          {joining && (
            <form onSubmit={join} className="px-1 pt-1 pb-2 animate-rise">
              <div className="flex gap-1.5">
                <label htmlFor="join-code" className="sr-only">Room code or invite link</label>
                <input id="join-code" ref={joinInput} className="input h-9 text-[14px]" placeholder="Code or link" autoComplete="off" spellCheck={false}
                  value={code} aria-invalid={!!error} aria-describedby={error ? 'join-code-error' : undefined}
                  onChange={e => { setCode(e.target.value); setError(''); }} />
                <button type="submit" className="btn btn-accent h-9 w-9 px-0 shrink-0" aria-label="Join" disabled={!code.trim()}><ArrowRight size={16} /></button>
              </div>
              {error && <p id="join-code-error" role="alert" className="mt-1.5 px-1 text-[12.5px] text-[var(--danger)]">{error}</p>}
            </form>
          )}
          <button type="button" className="side-item" onClick={() => setNearby(true)}>
            <Radio size={17} className="text-[var(--muted)]" /> Rooms nearby
          </button>
        </nav>

        <div className="side-label">Recent</div>
        <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2">
          {rooms.length === 0 ? (
            <p className="px-2.5 text-[13px] text-[var(--faint)]">Rooms you open on this device appear here until they close.</p>
          ) : (
            <ul className="space-y-0.5">
              {rooms.map(r => (
                <li key={r.id}>
                  <a href={`/r/${r.id}`} onClick={e => { e.preventDefault(); onClose(); if (r.id !== activeId) router.push(`/r/${r.id}`); }}
                    className="side-item" aria-current={r.id === activeId ? 'page' : undefined}>
                    <span className="flex-1 min-w-0 truncate">Room <span className="mono uppercase">{r.id}</span></span>
                    {r.isHost && <span className="text-[12px] text-[var(--muted)]">host</span>}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-2 border-t border-[var(--line)]">
          <button type="button" role="switch" aria-checked={dark} className="side-item" onClick={toggle}>
            <Moon size={17} className="text-[var(--muted)]" /> <span className="flex-1">Dark mode</span>
            <span className="switch" aria-hidden aria-checked={dark} />
          </button>
        </div>
      </aside>

      {nearby && <LocalRoomsModal isOpen={nearby} onClose={() => setNearby(false)} onJoinRoom={id => { onClose(); router.push(`/r/${id}`); }} onCreateRoom={onCreateRoom} />}
    </>
  );
}
