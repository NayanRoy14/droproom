"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Link as LinkIcon, AlertCircle, X, Radio } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { DropLogo } from '@/components/DropLogo';
import { LocalRoomsModal } from '@/components/LocalRoomsModal';
import { API_URL } from '@/lib/config';

export default function Home() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [joinId, setJoinId] = useState('');
  const [error, setError] = useState('');
  const [showLocalModal, setShowLocalModal] = useState(false);

  const createRoom = async () => {
    setCreating(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/api/rooms`, { method: 'POST' });
      if (!res.ok) throw new Error('Could not create room.');
      const { roomId, adminToken } = await res.json();
      
      localStorage.setItem(`dropxyz_admin_${roomId}`, adminToken);
      localStorage.setItem(`droproom_admin_${roomId}`, adminToken);
      router.push(`/r/${roomId}`);
    } catch (e: any) {
      setError(e.message || 'Could not create room.');
      setCreating(false);
    }
  };

  const joinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinId.trim()) return;
    const match = joinId.trim().match(/^(?:https?:\/\/[^/?#]+\/r\/|\/r\/)?([a-z0-9]{4})\/?(?:[?#].*)?$/i);
    if (!match) {
      setError('Enter a four-character room code or a room invite link.');
      return;
    }
    const finalId = match[1].toLowerCase();
    router.push(`/r/${finalId}`);
  };

  return (
    <main className="home-shell">
      <header className="home-header">
        <span className="brand-lockup"><DropLogo size={26} /> DropXYZ</span>
        <ThemeToggle />
      </header>

      <div className="home-panel">
        <section className="home-intro">
          <div className="brand-orbit" aria-hidden="true"><DropLogo size={80} className="orbit-mark" /></div>
          <h1>Share a room.</h1>
          <p>Pass files and messages between people and devices in one temporary space.</p>
        </section>
        <section className="home-actions" aria-label="Room access">
        {error && (
          <div role="alert" className="mb-5 flex items-center justify-between gap-2.5 text-xs text-[var(--danger)] bg-[var(--danger-bg)] border border-[var(--danger-line)] rounded-xl p-3.5 animate-slide-down">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">{error}</span>
            </div>
            <button aria-label="Dismiss error" onClick={() => setError('')} className="hover:opacity-75 shrink-0 p-0.5">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="space-y-4 sm:space-y-4.5">
          <button 
            onClick={createRoom} 
            disabled={creating}
            className="w-full h-12 bg-[var(--fg)] text-[var(--bg)] rounded-xl font-medium text-sm hover:opacity-90 active:scale-[0.99] transition-all disabled:opacity-40 flex items-center justify-center gap-2 shadow-xs cursor-pointer"
          >
            {creating ? (
              <div className="flex items-center gap-2.5">
                <div className="w-4 h-4 border-2 border-[var(--bg)] border-t-transparent rounded-full animate-spin" />
                <span>Creating room…</span>
              </div>
            ) : (
              <>
                <span>Create a room</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <div className="flex items-center gap-4 py-1.5">
            <div className="dotted-rule" />
            <span className="text-[10px] uppercase tracking-widest text-[var(--faint)] font-mono">
              or
            </span>
            <div className="dotted-rule" />
          </div>

          <label htmlFor="room-code" className="block text-sm font-medium">Join an existing room</label>
          <form onSubmit={joinRoom} className="relative flex items-center">
            <LinkIcon className="absolute left-4 w-4 h-4 text-[var(--faint)] pointer-events-none" />
            <input 
              type="text" 
              id="room-code"
              autoCapitalize="none" spellCheck={false}
              placeholder="Room code or invite link"
              value={joinId}
              onChange={e => { setJoinId(e.target.value); setError(''); }}
              className="w-full h-12 pl-11 pr-24 bg-[var(--surface)]/70 hover:bg-[var(--surface)] focus:bg-[var(--bg)] rounded-xl text-sm placeholder:text-[var(--faint)] outline-none border border-[var(--line)] focus:border-[var(--fg)] transition-all"
            />
            <button 
              type="submit" 
              disabled={!joinId.trim()}
              className="absolute right-1.5 h-9 px-3.5 text-xs font-medium bg-[var(--bg)] border border-[var(--line)] text-[var(--fg)] rounded-lg hover:border-[var(--fg)] hover:bg-[var(--hover)] active:scale-95 transition-all disabled:opacity-30 disabled:pointer-events-none shadow-2xs cursor-pointer"
            >
              Join ↗
            </button>
          </form>

          {/* Discover Nearby Rooms on Local Network */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowLocalModal(true)}
              className="w-full h-11 flex items-center justify-center gap-2 bg-[var(--surface)] hover:bg-[var(--hover)] border border-[var(--line)] hover:border-[var(--fg)] text-[var(--fg)] rounded-xl text-xs sm:text-sm font-medium transition-all active:scale-[0.99] cursor-pointer shadow-2xs"
            >
              <Radio className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Discover Nearby Rooms</span>
            </button>
          </div>
        </div>
        </section>
      </div>

      {/* Local Rooms Discovery Modal */}
      <LocalRoomsModal 
        isOpen={showLocalModal} 
        onClose={() => setShowLocalModal(false)}
        onJoinRoom={id => router.push(`/r/${id}`)}
        onCreateRoom={createRoom}
      />

      {/* Refined Minimal Footer */}
      <footer className="w-full max-w-[480px] sm:max-w-[520px] mx-auto text-center py-4">
        <p className="text-xs text-[var(--faint)]">
          Rooms stay open for up to two hours. Hosts can close them earlier.
        </p>
      </footer>

    </main>
  );
}
