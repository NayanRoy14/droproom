"use client";

import { useEffect, useState } from 'react';
import { Copy, Check, QrCode, Share2 } from 'lucide-react';
import { MAX_ROOM_LIFETIME_MS, type Room, type RoomSettings } from '@droproom/shared';

/** Always-visible sharing: code, link, copy, QR, native share — plus host settings as toggles. */
export function ShareCard({ room, roomId, isAdmin, now, onCopy, onQr, onSettings }: {
  room: Room;
  roomId: string;
  isAdmin: boolean;
  now: number;
  onCopy: (text: string) => Promise<boolean>;
  onQr: () => void;
  onSettings: (s: Partial<RoomSettings>) => void;
}) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [origin, setOrigin] = useState('https://dropxyz.vercel.app');
  useEffect(() => { setOrigin(window.location.origin); setCanShare(typeof navigator.share === 'function'); }, []);
  const link = `${origin}/r/${roomId}`;
  const pastDefault = now >= room.createdAt + MAX_ROOM_LIFETIME_MS;

  const copy = async (what: 'code' | 'link') => {
    if (await onCopy(what === 'code' ? roomId.toUpperCase() : link)) { setCopied(what); setTimeout(() => setCopied(c => (c === what ? null : c)), 1500); }
  };

  return (
    <section aria-label="Share this room" className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <button type="button" onClick={() => copy('code')} className="group text-left shrink-0" aria-label={`Copy room code ${roomId.toUpperCase()}`} title="Copy code">
          <span className="block text-[12px] text-[var(--muted)]">Room code</span>
          <span className="flex items-center gap-2">
            <span className="mono text-[28px] font-semibold tracking-[0.18em] uppercase leading-tight">{roomId}</span>
            {copied === 'code' ? <Check size={16} className="text-[var(--success)]" /> : <Copy size={15} className="text-[var(--faint)] group-hover:text-[var(--fg)]" />}
          </span>
        </button>

        <div className="flex-1 min-w-0 flex items-center gap-2">
          <label htmlFor="share-link" className="sr-only">Invite link</label>
          <input id="share-link" readOnly value={link} onFocus={e => e.currentTarget.select()} className="input h-10 mono text-[13px] min-w-0 max-sm:hidden" />
          <button type="button" onClick={() => copy('link')} className="btn btn-accent h-10 shrink-0 max-sm:flex-1">
            {copied === 'link' ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy link</>}
          </button>
          <button type="button" onClick={onQr} className="btn btn-secondary h-10 w-10 px-0 shrink-0" aria-label="Show QR code" title="QR code"><QrCode size={17} /></button>
          {canShare && (
            <button type="button" onClick={() => navigator.share({ title: 'DropXYZ room', text: `Room code ${roomId.toUpperCase()}`, url: link }).catch(() => {})}
              className="btn btn-secondary h-10 w-10 px-0 shrink-0" aria-label="Share" title="Share"><Share2 size={16} /></button>
          )}
        </div>
      </div>

      {isAdmin && (
        <div className="mt-4 pt-3 border-t border-[var(--line)] flex flex-wrap gap-x-6 gap-y-2">
          <label className="flex items-center gap-2.5 text-[13.5px] cursor-pointer">
            <button type="button" role="switch" id="setting-extended" aria-checked={!!room.extended} disabled={!!room.extended && pastDefault}
              onClick={() => onSettings({ extended: !room.extended })} className="switch" />
            Keep for 24 hours
          </label>
          <label className="flex items-center gap-2.5 text-[13.5px] cursor-pointer">
            <button type="button" role="switch" id="setting-autojoin" aria-checked={!!room.autoJoin}
              onClick={() => onSettings({ autoJoin: !room.autoJoin })} className="switch" />
            Anyone with the link can join
          </label>
        </div>
      )}
    </section>
  );
}
