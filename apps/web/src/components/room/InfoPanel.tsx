"use client";

import { useState, type ReactNode } from 'react';
import { X, Link2, Hash, Clock, DoorOpen, LogOut, QrCode, Check, Copy, ArrowLeft } from 'lucide-react';
import { MAX_ROOM_LIFETIME_MS, type JoinRequest, type Participant, type Room, type RoomSettings } from '@droproom/shared';
import { Avatar } from '../Avatar';

interface InfoPanelProps {
  room: Room;
  roomId: string;
  open: boolean;
  onClose: () => void;
  participants: Participant[];
  joinRequests: JoinRequest[];
  filesCount: number;
  filesSection: ReactNode;
  isAdmin: boolean;
  sessionId: string | null;
  now: number;
  expiresAt: number;
  remainingText: string;
  tab: 'members' | 'files';
  onTab: (t: 'members' | 'files') => void;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onRemove: (id: string) => void;
  onSettings: (s: Partial<RoomSettings>) => void;
  onInvite: () => void;
  onCopy: (text: string, what: string) => void;
  onLeave: () => void;
  onEnd: () => void;
}

function Switch({ id, checked, disabled, onToggle, label }: { id: string; checked: boolean; disabled?: boolean; onToggle: () => void; label: string }) {
  return <button id={id} type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={onToggle} className="switch" />;
}

export function InfoPanel(p: InfoPanelProps) {
  const [copied, setCopied] = useState<string | null>(null);
  const link = typeof window !== 'undefined' ? `${window.location.origin}/r/${p.roomId}` : `/r/${p.roomId}`;
  const online = p.participants.filter(x => x.status === 'online').length;
  const pastDefault = p.now >= p.room.createdAt + MAX_ROOM_LIFETIME_MS;
  const sorted = [...p.participants].sort((a, b) => (a.id === 'host' ? -1 : b.id === 'host' ? 1 : 0) || (a.status === b.status ? a.joinedAt - b.joinedAt : a.status === 'online' ? -1 : 1));

  const copy = (text: string, what: string) => {
    p.onCopy(text, what);
    setCopied(what);
    setTimeout(() => setCopied(c => (c === what ? null : c)), 1500);
  };

  return (
    <aside className="info-panel" hidden={!p.open} aria-labelledby="info-title">
      <div className="tg-header !border-b-0">
        <button type="button" onClick={p.onClose} className="icon-btn" aria-label="Close room info">
          <span className="sm:hidden"><ArrowLeft size={21} /></span><span className="max-sm:hidden"><X size={21} /></span>
        </button>
        <h2 id="info-title" className="font-semibold text-[17px] ml-2">Room info</h2>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="flex flex-col items-center text-center px-4 pt-2 pb-5">
          <Avatar id={p.roomId} name={p.roomId} text={p.roomId.slice(0, 2).toUpperCase()} size={104} />
          <p className="mt-3 text-[21px] font-semibold">Room <span className="mono uppercase tracking-wider">{p.roomId}</span></p>
          <p className="text-[14px] text-[var(--muted)]">{p.participants.length} {p.participants.length === 1 ? 'member' : 'members'}, {online} online</p>
        </div>

        <div className="px-2 pb-2">
          <button type="button" className="info-row" onClick={() => copy(link, 'link')}>
            <Link2 size={22} />
            <span className="flex-1 min-w-0">
              <span className="block truncate text-[15px] text-[var(--accent)]">{link.replace(/^https?:\/\//, '')}</span>
              <span className="block text-[13px] text-[var(--muted)]">{copied === 'link' ? 'Copied to clipboard' : 'Invite link — tap to copy'}</span>
            </span>
            {copied === 'link' ? <Check size={18} className="!text-[var(--success)]" /> : <Copy size={17} />}
          </button>
          <div className="info-row">
            <Hash size={22} />
            <span className="flex-1 min-w-0">
              <span className="block mono uppercase tracking-[0.2em] text-[16px] font-semibold">{p.roomId}</span>
              <span className="block text-[13px] text-[var(--muted)]">Room code</span>
            </span>
            <button type="button" className="icon-btn" onClick={p.onInvite} aria-label="Show QR code" title="Show QR code"><QrCode size={18} /></button>
          </div>
          <div className="info-row">
            <Clock size={22} className={p.expiresAt - p.now < 10 * 60_000 ? '!text-[var(--warning)]' : ''} />
            <span className="flex-1 min-w-0">
              <span className="block text-[15px]">{p.remainingText}</span>
              <span className="block text-[13px] text-[var(--muted)]">
                Closes {new Date(p.expiresAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })} — files and messages are deleted
              </span>
            </span>
          </div>
        </div>

        {p.isAdmin && (
          <div className="px-2 py-2 border-t-[10px] border-[var(--surface)]">
            <p className="px-4 pt-1 pb-1.5 text-[14px] font-semibold text-[var(--accent)]">Host settings</p>
            <label htmlFor="info-extended" className="info-row cursor-pointer">
              <Clock size={22} />
              <span className="flex-1 min-w-0">
                <span className="block text-[15px]">Keep room for 24 hours</span>
                <span className="block text-[13px] text-[var(--muted)]">{p.room.extended && pastDefault ? 'Already past 2 hours, so it can’t be shortened' : 'Instead of 2 hours — even if everyone leaves'}</span>
              </span>
              <Switch id="info-extended" label="Keep room for 24 hours" checked={!!p.room.extended} disabled={!!p.room.extended && pastDefault} onToggle={() => p.onSettings({ extended: !p.room.extended })} />
            </label>
            <label htmlFor="info-autojoin" className="info-row cursor-pointer">
              <DoorOpen size={22} />
              <span className="flex-1 min-w-0">
                <span className="block text-[15px]">Anyone with the link can join</span>
                <span className="block text-[13px] text-[var(--muted)]">Visitors enter as a guest, without waiting for you</span>
              </span>
              <Switch id="info-autojoin" label="Anyone with the link can join" checked={!!p.room.autoJoin} onToggle={() => p.onSettings({ autoJoin: !p.room.autoJoin })} />
            </label>
          </div>
        )}

        <div className="border-t-[10px] border-[var(--surface)]">
          <div className="tg-tabs" role="tablist" aria-label="Room details">
            <button type="button" role="tab" className="tg-tab" aria-selected={p.tab === 'members'} onClick={() => p.onTab('members')}>
              Members <span className="text-[var(--faint)] font-normal">{p.participants.length}</span>
            </button>
            <button type="button" role="tab" className="tg-tab" aria-selected={p.tab === 'files'} onClick={() => p.onTab('files')}>
              Files <span className="text-[var(--faint)] font-normal">{p.filesCount}</span>
            </button>
          </div>

          <section hidden={p.tab !== 'members'} aria-labelledby="people-title" className="px-2 py-2">
            <h3 id="people-title" className="sr-only">Members</h3>
            {p.isAdmin && p.joinRequests.length > 0 && (
              <div className="mb-2">
                <p className="px-4 pt-1 pb-1 text-[14px] font-semibold text-[var(--accent)]">Waiting to join · {p.joinRequests.length}</p>
                {p.joinRequests.map(req => (
                  <div key={req.id} className="flex items-center gap-3 px-3 py-2 rounded-xl">
                    <Avatar id={req.id} name={req.displayName} size={42} />
                    <span className="flex-1 min-w-0 truncate font-medium">{req.displayName}</span>
                    <button type="button" onClick={() => p.onReject(req.id)} className="btn btn-ghost btn-sm" aria-label={`Decline ${req.displayName}`}>Decline</button>
                    <button type="button" onClick={() => p.onApprove(req.id)} className="btn btn-accent btn-sm" aria-label={`Admit ${req.displayName}`}>Admit</button>
                  </div>
                ))}
              </div>
            )}
            <ul>
              {sorted.map(m => {
                const isHost = m.id === 'host';
                const isMe = p.isAdmin ? isHost : m.id === p.sessionId;
                return (
                  <li key={m.id} className="group flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-[var(--surface)]">
                    <Avatar id={m.id} name={m.displayName} size={42} online={m.status === 'online'} />
                    <span className="flex-1 min-w-0">
                      <span className="block truncate text-[15px] font-medium">{m.displayName}{isMe && <span className="text-[var(--muted)] font-normal"> (you)</span>}</span>
                      <span className={`block text-[13px] ${m.status === 'online' ? 'text-[var(--accent)]' : 'text-[var(--muted)]'}`}>{m.status === 'online' ? 'online' : 'last seen recently'}</span>
                    </span>
                    {isHost && <span className="text-[13px] text-[var(--muted)]">host</span>}
                    {p.isAdmin && !isHost && (
                      <button type="button" onClick={() => p.onRemove(m.id)} className="btn btn-danger-ghost btn-sm sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100">Remove</button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section hidden={p.tab !== 'files'} className="px-3 py-3" aria-label="Files">
            {p.filesSection}
          </section>
        </div>

        <div className="px-2 py-2 border-t-[10px] border-[var(--surface)]">
          {p.isAdmin ? (
            <button type="button" className="info-row text-[var(--danger)]" onClick={p.onEnd}><LogOut size={22} className="!text-[var(--danger)]" /> End room for everyone</button>
          ) : (
            <button type="button" className="info-row text-[var(--danger)]" onClick={p.onLeave}><LogOut size={22} className="!text-[var(--danger)]" /> Leave room</button>
          )}
        </div>
      </div>
    </aside>
  );
}
