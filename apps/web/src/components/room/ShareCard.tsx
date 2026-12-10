"use client";

import { useEffect, useState } from 'react';
import { Copy, Check, QrCode, Share2 } from 'lucide-react';
import { MAX_ROOM_LIFETIME_MS, type Room, type RoomSettings } from '@droproom/shared';

/** Room code + link + copy/QR/share in one aligned row (lives in the top bar). */
export function ShareBar({ roomId, onCopy, onQr }: {
  roomId: string;
  onCopy: (text: string) => Promise<boolean>;
  onQr: () => void;
}) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [origin, setOrigin] = useState('https://dropxyz.vercel.app');
  useEffect(() => { setOrigin(window.location.origin); setCanShare(typeof navigator.share === 'function'); }, []);
  const link = `${origin}/r/${roomId}`;

  const copy = async (what: 'code' | 'link') => {
    if (await onCopy(what === 'code' ? roomId.toUpperCase() : link)) { setCopied(what); setTimeout(() => setCopied(c => (c === what ? null : c)), 1500); }
  };

  return (
    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0" role="group" aria-label="Share this room">
      <button type="button" onClick={() => copy('code')} title="Copy room code" aria-label={`Copy room code ${roomId.toUpperCase()}`}
        className="h-9 shrink-0 inline-flex items-center gap-1.5 pl-2.5 pr-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] hover:bg-[var(--surface)] transition-colors">
        <span className="mono text-[15px] font-semibold tracking-[0.14em] uppercase">{roomId}</span>
        {copied === 'code' ? <Check size={14} className="text-[var(--success)]" /> : <Copy size={13} className="text-[var(--faint)]" />}
      </button>
      <label htmlFor="share-link" className="sr-only">Invite link</label>
      <input id="share-link" readOnly value={link} onFocus={e => e.currentTarget.select()}
        className="input h-9 w-[260px] lg:w-[320px] min-w-0 mono text-[13px] max-md:hidden" />
      <button type="button" onClick={() => copy('link')} className="btn btn-accent btn-sm h-9 shrink-0 max-sm:w-9 max-sm:px-0" aria-label="Copy link">
        {copied === 'link' ? <Check size={15} /> : <Copy size={15} />}<span className="max-sm:hidden">{copied === 'link' ? 'Copied' : 'Copy link'}</span>
      </button>
      <button type="button" onClick={onQr} className="btn btn-secondary btn-sm h-9 w-9 px-0 shrink-0" aria-label="Show QR code" title="QR code"><QrCode size={16} /></button>
      {canShare && (
        <button type="button" onClick={() => navigator.share({ title: 'DropXYZ room', text: `Room code ${roomId.toUpperCase()}`, url: link }).catch(() => {})}
          className="btn btn-secondary btn-sm h-9 w-9 px-0 shrink-0" aria-label="Share" title="Share"><Share2 size={15} /></button>
      )}
    </div>
  );
}

/** Host-only room settings as visible toggles (slim strip under the top bar). */
export function HostSettings({ room, now, onSettings }: { room: Room; now: number; onSettings: (s: Partial<RoomSettings>) => void }) {
  const pastDefault = now >= room.createdAt + MAX_ROOM_LIFETIME_MS;
  return (
    <div className="shrink-0 flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2 border-b border-[var(--line)] text-[13.5px]" aria-label="Room settings" role="group">
      <label className="flex items-center gap-2.5 cursor-pointer">
        <button type="button" role="switch" id="setting-extended" aria-checked={!!room.extended} disabled={!!room.extended && pastDefault}
          onClick={() => onSettings({ extended: !room.extended })} className="switch" />
        Keep for 24 hours
      </label>
      <label className="flex items-center gap-2.5 cursor-pointer">
        <button type="button" role="switch" id="setting-autojoin" aria-checked={!!room.autoJoin}
          onClick={() => onSettings({ autoJoin: !room.autoJoin })} className="switch" />
        Anyone with the link can join
      </label>
    </div>
  );
}
