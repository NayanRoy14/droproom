"use client";

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Plus, Upload } from 'lucide-react';
import { RoomList } from '@/components/shell/RoomList';
import { filesFromDataTransfer } from '@/lib/dropFiles';
import { useCreateRoom } from '@/lib/useCreateRoom';

export default function Home() {
  const { createRoom, creating, error, clearError } = useCreateRoom();
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  // Drop files anywhere to open a room with them.
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types?.includes('Files'));
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current++; setOver(true); };
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); };
    const overFn = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = async (e: DragEvent) => {
      if (!hasFiles(e) || !e.dataTransfer) return;
      e.preventDefault();
      depth.current = 0;
      setOver(false);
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

  return (
    <div className="shell">
      <RoomList onCreateRoom={() => createRoom()} creating={creating} />

      <main className="shell-main wallpaper max-lg:hidden">
        <div className="flex-1 grid place-items-center p-6">
          <div className="text-center">
            <p className="inline-block rounded-full px-4 py-1.5 text-[15px] font-medium text-white" style={{ background: 'color-mix(in srgb, #0f3b40 45%, transparent)', backdropFilter: 'blur(6px)' }}>
              Select a room, or start a new one
            </p>

            <input ref={fileInput} type="file" multiple className="hidden" onChange={e => {
              const files = Array.from(e.target.files || []);
              e.target.value = '';
              if (files.length) createRoom(files);
            }} />
            <div className={`mt-6 mx-auto w-[360px] rounded-3xl bg-[var(--panel)] p-6 shadow-[var(--shadow-lg)] transition-transform ${over ? 'scale-[1.03] ring-2 ring-[var(--accent)]' : ''}`}>
              <div className="mx-auto w-14 h-14 rounded-full grid place-items-center bg-[var(--accent-soft)] text-[var(--accent)]"><Upload size={24} /></div>
              <p className="mt-3 text-[18px] font-semibold">{over ? 'Let go to share' : creating ? 'Opening your room…' : 'Drop files to start a room'}</p>
              <p className="mt-1 text-[14px] text-[var(--muted)]">We’ll open a room and upload them. Up to 1 GB per file.</p>
              <div className="mt-5 grid grid-cols-2 gap-2">
                <button type="button" className="btn btn-secondary" onClick={() => fileInput.current?.click()} disabled={creating}>Choose files</button>
                <button type="button" className="btn btn-accent" onClick={() => createRoom()} disabled={creating}><Plus size={17} /> New room</button>
              </div>
              {error && (
                <div role="alert" className="alert alert-danger mt-4 text-left">
                  <AlertCircle size={16} className="shrink-0 mt-px" /><span className="flex-1">{error}</span>
                  <button type="button" className="underline" onClick={clearError}>Dismiss</button>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {error && (
        <div role="alert" className="lg:hidden fixed left-3 right-3 bottom-24 z-50 alert alert-danger bg-[var(--panel)] shadow-[var(--shadow-lg)]">
          <AlertCircle size={16} className="shrink-0 mt-px" /><span className="flex-1">{error}</span>
          <button type="button" className="underline" onClick={clearError}>Dismiss</button>
        </div>
      )}
    </div>
  );
}
