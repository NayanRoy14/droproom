"use client";

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { ArrowRight, Radio, AlertCircle, Files, MessageSquare, Timer } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { DropLogo } from '@/components/DropLogo';
import { API_URL } from '@/lib/config';

const LocalRoomsModal = dynamic(() => import('@/components/LocalRoomsModal').then(m => m.LocalRoomsModal), { ssr: false });

const ROOM_INPUT = /^(?:https?:\/\/[^/?#]+\/r\/|\/r\/)?([a-z0-9]{4})\/?(?:[?#].*)?$/i;

export default function Home() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [joinId, setJoinId] = useState('');
  const [error, setError] = useState('');
  const [joinError, setJoinError] = useState('');
  const [showLocal, setShowLocal] = useState(false);

  const createRoom = async () => {
    if (creating) return;
    setCreating(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/api/rooms`, { method: 'POST' });
      if (!res.ok) throw new Error();
      const { roomId, adminToken } = await res.json();
      localStorage.setItem(`dropxyz_admin_${roomId}`, adminToken);
      router.push(`/r/${roomId}`);
    } catch {
      setError('Couldn’t create a room. Check your connection and try again.');
      setCreating(false);
    }
  };

  const joinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const match = joinId.trim().match(ROOM_INPUT);
    if (!match) {
      setJoinError('Enter a 4-character room code or paste an invite link.');
      return;
    }
    router.push(`/r/${match[1].toLowerCase()}`);
  };

  return (
    <main className="min-h-[100dvh] flex flex-col px-4 sm:px-8 pt-[max(16px,env(safe-area-inset-top))] pb-6">
      <header className="w-full max-w-[1040px] mx-auto flex items-center justify-between h-14">
        <span className="flex items-center gap-2 text-[19px] font-semibold tracking-[-0.03em]">
          <DropLogo size={24} /> DropXYZ
        </span>
        <ThemeToggle />
      </header>

      <div className="flex-1 grid place-items-center py-6 sm:py-10">
        <div className="w-full max-w-[920px] grid md:grid-cols-[1.05fr_1fr] overflow-hidden rounded-[24px] border border-[var(--line)] bg-[var(--panel)] shadow-[var(--shadow-lg)] animate-rise">
          {/* Intro */}
          <section className="relative bg-[var(--brand)] text-[var(--brand-fg)] p-7 sm:p-10 md:p-12 flex flex-col justify-end overflow-hidden min-h-[220px] md:min-h-[440px]">
            <div aria-hidden className="absolute -right-16 -top-16 w-64 h-64 rounded-full border border-white/10" />
            <div aria-hidden className="absolute -right-4 -top-4 w-40 h-40 rounded-full border border-white/10" />
            <DropLogo size={44} className="absolute right-7 top-7 sm:right-10 sm:top-10 text-[#b9ecda]" />
            <h1 className="text-[34px] sm:text-[44px] md:text-[52px] font-semibold leading-[1.02] tracking-[-0.045em]">
              Share a room.<br /><span className="text-[var(--brand-muted)]">Not an account.</span>
            </h1>
            <p className="mt-4 max-w-[34ch] text-[15px] leading-relaxed text-[var(--brand-muted)]">
              Pass files and messages between people and devices in one temporary space.
            </p>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-[var(--brand-fg)]">
              <li className="flex items-center gap-1.5"><Files size={15} className="opacity-70" /> Up to 1 GB per file</li>
              <li className="flex items-center gap-1.5"><MessageSquare size={15} className="opacity-70" /> Live chat</li>
              <li className="flex items-center gap-1.5"><Timer size={15} className="opacity-70" /> Gone in 2 h — or 24 h</li>
            </ul>
          </section>

          {/* Actions */}
          <section className="p-6 sm:p-10 md:p-12 flex flex-col justify-center gap-5" aria-label="Room access">
            {error && (
              <div role="alert" className="alert alert-danger animate-rise">
                <AlertCircle size={16} className="shrink-0 mt-px" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <button onClick={createRoom} disabled={creating} className="btn btn-primary btn-lg btn-block">
                {creating ? <><span className="spinner" /> Creating room…</> : <>Create a room <ArrowRight size={17} /></>}
              </button>
              <p className="mt-2 text-[13px] text-[var(--muted)]">You’ll be the host — approve who joins, or open it to anyone with the link.</p>
            </div>

            <div className="flex items-center gap-3 text-[12px] text-[var(--faint)]">
              <span className="h-px flex-1 bg-[var(--line)]" /> or join one <span className="h-px flex-1 bg-[var(--line)]" />
            </div>

            <form onSubmit={joinRoom} noValidate>
              <label htmlFor="room-code" className="block text-sm font-medium mb-2">Room code or invite link</label>
              <div className="flex gap-2">
                <input
                  id="room-code"
                  className="input mono uppercase placeholder:normal-case placeholder:font-sans"
                  placeholder="e.g. 7glk"
                  autoComplete="off" autoCapitalize="none" spellCheck={false}
                  value={joinId}
                  aria-invalid={Boolean(joinError)}
                  aria-describedby={joinError ? 'room-code-error' : undefined}
                  onChange={e => { setJoinId(e.target.value); setJoinError(''); }}
                />
                <button type="submit" disabled={!joinId.trim()} className="btn btn-secondary btn-lg shrink-0">Join</button>
              </div>
              {joinError && <p id="room-code-error" className="mt-2 text-[13px] text-[var(--danger)]">{joinError}</p>}
            </form>

            <button type="button" onClick={() => setShowLocal(true)} className="btn btn-ghost btn-block -mt-1 text-[var(--fg)]">
              <Radio size={16} className="text-[var(--accent)]" /> Find rooms on this network
            </button>
          </section>
        </div>
      </div>

      <footer className="text-center text-[12.5px] text-[var(--faint)]">
        Rooms close after 2 hours, or 24 hours if the host extends them. Files and messages are deleted with them.
      </footer>

      {showLocal && (
        <LocalRoomsModal
          isOpen={showLocal}
          onClose={() => setShowLocal(false)}
          onJoinRoom={id => router.push(`/r/${id}`)}
          onCreateRoom={createRoom}
        />
      )}
    </main>
  );
}
