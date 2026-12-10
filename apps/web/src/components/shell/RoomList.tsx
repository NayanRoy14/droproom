"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Menu, Search, Pencil, Plus, Hash, Radio, Moon, Sun, X } from 'lucide-react';
import { Avatar } from '../Avatar';
import { DropLogo } from '../DropLogo';
import { Modal } from '../ui';
import { CodeInput, parseRoomCode } from '../CodeInput';
import { getRecentRooms, onRecentRoomsChange, type RecentRoom } from '@/lib/recentRooms';

const LocalRoomsModal = dynamic(() => import('../LocalRoomsModal').then(m => m.LocalRoomsModal), { ssr: false });

function shortTime(ts: number) {
  const d = new Date(ts);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { weekday: 'short' });
}

function useTheme() {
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

export interface LiveRoomSummary { id: string; lastText?: string; lastAt?: number; }

export function RoomList({ activeId, live, onCreateRoom, creating }: {
  activeId?: string;
  live?: LiveRoomSummary;
  onCreateRoom: () => void;
  creating?: boolean;
}) {
  const router = useRouter();
  const [rooms, setRooms] = useState<RecentRoom[]>([]);
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState(false);
  const [fabMenu, setFabMenu] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [code, setCode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [nearby, setNearby] = useState(false);
  const { dark, toggle } = useTheme();
  const menuRef = useRef<HTMLDivElement>(null);
  const fabRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const load = () => setRooms(getRecentRooms());
    load();
    const off = onRecentRoomsChange(load);
    const t = setInterval(load, 60_000);
    return () => { off(); clearInterval(t); };
  }, []);

  useEffect(() => {
    if (!menu && !fabMenu) return;
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
      if (!fabRef.current?.contains(e.target as Node)) setFabMenu(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(false); setFabMenu(false); } };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [menu, fabMenu]);

  const list = useMemo(() => {
    const merged = rooms.map(r => (live && r.id === live.id ? { ...r, lastText: live.lastText ?? r.lastText, lastAt: live.lastAt ?? r.lastAt } : r));
    if (live && !merged.some(r => r.id === live.id)) merged.unshift({ id: live.id, isHost: false, lastText: live.lastText, lastAt: live.lastAt || Date.now(), expiresAt: Date.now() + 1 });
    const q = query.trim().toLowerCase();
    return merged.filter(r => !q || r.id.includes(q) || (r.lastText || '').toLowerCase().includes(q));
  }, [rooms, live, query]);

  const join = (c: string) => {
    const parsed = parseRoomCode(c);
    if (!parsed) { setJoinError('Room codes are 4 letters or numbers.'); return; }
    setJoinOpen(false);
    router.push(`/r/${parsed}`);
  };

  return (
    <aside className="shell-list" aria-label="Your rooms">
      <div className="h-14 shrink-0 flex items-center gap-2 px-3 pt-[env(safe-area-inset-top)] box-content">
        <div ref={menuRef} className="relative">
          <button type="button" className="icon-btn" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}><Menu size={21} /></button>
          {menu && (
            <div className="popover left-0 top-full mt-1 p-1.5 w-[250px]" role="menu">
              <div className="flex items-center gap-2 px-2.5 py-2 mb-1 border-b border-[var(--line)]">
                <DropLogo size={20} /><span className="font-semibold">DropXYZ</span>
              </div>
              <button type="button" role="menuitem" className="menu-item" onClick={() => { setMenu(false); setNearby(true); }}>
                <Radio size={17} className="text-[var(--muted)]" /> Rooms on this network
              </button>
              <button type="button" role="menuitemcheckbox" aria-checked={dark} className="menu-item" onClick={toggle}>
                {dark ? <Sun size={17} className="text-[var(--muted)]" /> : <Moon size={17} className="text-[var(--muted)]" />}
                <span className="flex-1">Dark mode</span>
                <span className="switch scale-75 origin-right" aria-hidden aria-checked={dark} />
              </button>
              <p className="px-2.5 pt-2 pb-1 text-[12px] text-[var(--faint)]">Rooms close after 2 h (or 24 h). This list is kept on this device only.</p>
            </div>
          )}
        </div>
        <label className="relative flex-1">
          <span className="sr-only">Search rooms</span>
          <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--faint)] pointer-events-none" />
          <input className="tg-search w-full" placeholder="Search" value={query} onChange={e => setQuery(e.target.value)} />
          {query && <button type="button" onClick={() => setQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 icon-btn icon-btn-sm" aria-label="Clear search"><X size={15} /></button>}
        </label>
      </div>

      <nav className="flex-1 min-h-0 overflow-y-auto px-2 pb-24" aria-label="Rooms">
        {list.length === 0 ? (
          query ? (
            <p className="px-4 py-10 text-center text-sm text-[var(--muted)]">No rooms match “{query}”.</p>
          ) : (
            <div className="px-4 py-10 text-center">
              <div className="mx-auto mb-4 w-16 h-16 rounded-full grid place-items-center bg-[var(--accent-soft)] text-[var(--accent)]"><DropLogo size={30} /></div>
              <p className="font-semibold text-[17px]">No rooms yet</p>
              <p className="mt-1 text-sm text-[var(--muted)] max-w-[28ch] mx-auto">Rooms you create or join on this device show up here until they close.</p>
              <div className="mt-5 flex flex-col gap-2 max-w-[240px] mx-auto">
                <button type="button" onClick={onCreateRoom} disabled={creating} className="btn btn-accent">{creating ? <><span className="spinner" /> Creating…</> : <><Plus size={17} /> New room</>}</button>
                <button type="button" onClick={() => { setJoinOpen(true); setCode(''); setJoinError(''); }} className="btn btn-secondary"><Hash size={16} /> Join with code</button>
              </div>
            </div>
          )
        ) : (
          <ul className="space-y-0.5">
            {list.map(r => {
              const left = r.expiresAt - Date.now();
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => r.id !== activeId && router.push(`/r/${r.id}`)}
                    className={`tg-item ${r.id === activeId ? 'is-active' : ''}`} aria-current={r.id === activeId ? 'page' : undefined}>
                    <Avatar id={r.id} name={r.id} text={r.id.slice(0, 2).toUpperCase()} size={52} />
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="font-semibold truncate">Room <span className="mono uppercase tracking-wider">{r.id}</span></span>
                        <span className="tg-item-time ml-auto shrink-0">{shortTime(r.lastAt)}</span>
                      </span>
                      <span className="flex items-center gap-2 mt-0.5">
                        <span className="tg-item-sub truncate flex-1">{r.lastText || (r.isHost ? 'You created this room' : 'You joined this room')}</span>
                        {r.isHost && <span className={`shrink-0 text-[11px] font-semibold px-1.5 py-0.5 rounded-md ${r.id === activeId ? 'bg-[var(--accent-fg)] text-[var(--accent)]' : 'bg-[var(--accent-soft)] text-[var(--accent)]'}`}>Host</span>}
                        {left > 0 && left < 15 * 60_000 && <span className="shrink-0 text-[11px] font-semibold text-[var(--warning)]">{Math.ceil(left / 60_000)}m</span>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      <div ref={fabRef}>
        {fabMenu && (
          <div className="popover right-5 bottom-[88px] p-1.5 w-[220px]" role="menu" style={{ position: 'absolute' }}>
            <button type="button" role="menuitem" className="menu-item" onClick={() => { setFabMenu(false); onCreateRoom(); }} aria-label="New room">
              <Plus size={18} className="text-[var(--muted)]" /> New room
            </button>
            <button type="button" role="menuitem" className="menu-item" onClick={() => { setFabMenu(false); setJoinOpen(true); setCode(''); setJoinError(''); }}>
              <Hash size={17} className="text-[var(--muted)]" /> Join with code
            </button>
          </div>
        )}
        <button type="button" className="fab" aria-label="New room or join" aria-expanded={fabMenu} onClick={() => setFabMenu(v => !v)} disabled={creating}>
          {creating ? <span className="spinner w-5 h-5" /> : fabMenu ? <X size={24} /> : <Pencil size={22} />}
        </button>
      </div>

      <Modal open={joinOpen} onClose={() => setJoinOpen(false)} title="Join a room" labelledBy="join-title" maxWidth={380}>
        <form className="modal-body pt-2" onSubmit={e => { e.preventDefault(); join(code); }}>
          <p className="text-sm text-[var(--muted)] mb-4">Type the 4-character code, or paste an invite link into the first box.</p>
          <CodeInput value={code} invalid={!!joinError} describedBy="join-error" onChange={c => { setCode(c); setJoinError(''); }} onComplete={join} />
          <p id="join-error" role={joinError ? 'alert' : undefined} className="mt-2 min-h-[18px] text-[13px] text-[var(--danger)]">{joinError}</p>
          <button type="submit" disabled={code.replace(/\s/g, '').length < 4} className="btn btn-accent btn-block mt-2">Join room</button>
        </form>
      </Modal>

      {nearby && (
        <LocalRoomsModal isOpen={nearby} onClose={() => setNearby(false)} onJoinRoom={id => router.push(`/r/${id}`)} onCreateRoom={onCreateRoom} />
      )}
    </aside>
  );
}
