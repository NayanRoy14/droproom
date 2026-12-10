"use client";

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowRight, Menu, Plus, Upload, Radio } from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { DropLogo } from '@/components/DropLogo';
import { filesFromDataTransfer } from '@/lib/dropFiles';
import { useCreateRoom } from '@/lib/useCreateRoom';
import { parseRoomCode } from '@/lib/roomCode';

const LocalRoomsModal = dynamic(() => import('@/components/LocalRoomsModal').then(m => m.LocalRoomsModal), { ssr: false });

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Up late?' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function Home() {
  const router = useRouter();
  const { createRoom, creating, error, clearError } = useCreateRoom();
  const [menuOpen, setMenuOpen] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [over, setOver] = useState(false);
  const [nearby, setNearby] = useState(false);
  const [hello, setHello] = useState('Hello');
  const depth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => setHello(greeting()), []);

  // Drop files anywhere to start a room with them.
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
    if (!id) { setCodeError('Enter a 4-character room code, or paste an invite link.'); return; }
    router.push(`/r/${id}`);
  };

  return (
    <div className="h-[100dvh] flex overflow-hidden">
      <Sidebar onCreateRoom={() => createRoom()} creating={creating} open={menuOpen} onClose={() => setMenuOpen(false)} />

      <main className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden h-14 shrink-0 flex items-center gap-2 px-3">
          <button type="button" className="icon-btn" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={19} /></button>
          <span className="flex items-center gap-2 font-semibold"><DropLogo size={18} /> DropXYZ</span>
        </header>

        <div className="flex-1 flex flex-col items-center justify-center px-4 pb-16">
          <div className="w-full max-w-[640px]">
            <h1 className="serif text-center text-[34px] sm:text-[42px] leading-tight">
              {over ? 'Drop to start a room' : hello}
            </h1>
            <p className="mt-2 text-center text-[15.5px] text-[var(--muted)]">Pass files and messages between people and devices. Nothing is kept once the room closes.</p>

            <form onSubmit={join} className="composer mt-8">
              <label htmlFor="home-code" className="sr-only">Room code or invite link</label>
              <div className="flex items-center gap-2 p-2 pl-4">
                <input id="home-code" className="flex-1 min-w-0 h-12 bg-transparent outline-none text-[16px] placeholder:text-[var(--faint)]"
                  placeholder="Room code or invite link" autoComplete="off" spellCheck={false}
                  value={code} aria-invalid={!!codeError} aria-describedby="home-code-hint"
                  onChange={e => { setCode(e.target.value); setCodeError(''); }} />
                <button type="submit" className="send-btn w-10 h-10" disabled={!code.trim()} aria-label="Join room"><ArrowRight size={18} /></button>
              </div>
            </form>
            <p id="home-code-hint" role={codeError ? 'alert' : undefined} className={`mt-2 px-2 text-[13px] ${codeError ? 'text-[var(--danger)]' : 'sr-only'}`}>{codeError || 'For example 7GLK'}</p>

            <input ref={fileInput} type="file" multiple className="hidden" onChange={e => {
              const files = Array.from(e.target.files || []);
              e.target.value = '';
              if (files.length) createRoom(files);
            }} />
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button type="button" className="btn btn-secondary btn-sm rounded-full" onClick={() => createRoom()} disabled={creating}>
                {creating ? <span className="spinner w-3.5 h-3.5" /> : <Plus size={15} />} New room
              </button>
              <button type="button" className="btn btn-secondary btn-sm rounded-full" onClick={() => fileInput.current?.click()} disabled={creating}>
                <Upload size={15} /> Upload files
              </button>
              <button type="button" className="btn btn-secondary btn-sm rounded-full" onClick={() => setNearby(true)}>
                <Radio size={15} /> Rooms nearby
              </button>
            </div>

            {error && (
              <div role="alert" className="alert alert-danger mt-6">
                <AlertCircle size={16} className="shrink-0 mt-px" /><span className="flex-1">{error}</span>
                <button type="button" className="underline" onClick={clearError}>Dismiss</button>
              </div>
            )}
          </div>
        </div>

        <p className="pb-4 text-center text-[12.5px] text-[var(--faint)]">Rooms close after 2 hours, or 24 if the host extends them.</p>
      </main>

      {nearby && <LocalRoomsModal isOpen={nearby} onClose={() => setNearby(false)} onJoinRoom={id => router.push(`/r/${id}`)} onCreateRoom={() => createRoom()} />}
    </div>
  );
}
