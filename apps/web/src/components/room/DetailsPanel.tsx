"use client";

import type { ReactNode } from 'react';
import { X, LogOut } from 'lucide-react';
import { MAX_ROOM_LIFETIME_MS, type JoinRequest, type Participant, type Room, type RoomSettings } from '@droproom/shared';
import { Avatar } from '../Avatar';

interface DetailsPanelProps {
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
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onRemove: (id: string) => void;
  onSettings: (s: Partial<RoomSettings>) => void;
  onLeave: () => void;
  onEnd: () => void;
}

function SettingRow({ id, title, hint, checked, disabled, onToggle }: { id: string; title: string; hint: string; checked: boolean; disabled?: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-start gap-3 py-2">
      <label htmlFor={id} className="flex-1 min-w-0 cursor-pointer">
        <span className="block text-[14px]">{title}</span>
        <span className="block text-[12.5px] text-[var(--muted)] leading-snug">{hint}</span>
      </label>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={onToggle} className="switch mt-0.5" />
    </div>
  );
}

export function DetailsPanel(p: DetailsPanelProps) {
  const pastDefault = p.now >= p.room.createdAt + MAX_ROOM_LIFETIME_MS;
  const sorted = [...p.participants].sort((a, b) => (a.id === 'host' ? -1 : b.id === 'host' ? 1 : 0) || (a.status === b.status ? a.joinedAt - b.joinedAt : a.status === 'online' ? -1 : 1));
  const online = p.participants.filter(x => x.status === 'online').length;

  return (
    <aside className="details" hidden={!p.open} aria-labelledby="details-title">
      <div className="h-14 shrink-0 flex items-center justify-between px-4">
        <h2 id="details-title" className="font-semibold">Details</h2>
        <button type="button" onClick={p.onClose} className="icon-btn" aria-label="Close details"><X size={18} /></button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="px-4 pb-4">
          <p className="serif text-[24px] leading-tight">Room <span className="mono uppercase text-[20px] tracking-wider">{p.roomId}</span></p>
          <p className={`mt-1 text-[13.5px] ${p.expiresAt - p.now < 10 * 60_000 ? 'text-[var(--warning)]' : 'text-[var(--muted)]'}`}>
            {p.remainingText} · closes {new Date(p.expiresAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}. Files and messages are deleted then.
          </p>
        </div>

        {p.isAdmin && (
          <section className="details-section" aria-label="Room settings">
            <h3 className="details-title">Settings</h3>
            <SettingRow id="setting-extended" title="Keep for 24 hours" checked={!!p.room.extended} disabled={!!p.room.extended && pastDefault}
              hint={p.room.extended && pastDefault ? 'Already past 2 hours, so it can’t be shortened.' : 'Instead of 2 hours, even if everyone leaves.'}
              onToggle={() => p.onSettings({ extended: !p.room.extended })} />
            <SettingRow id="setting-autojoin" title="Anyone with the link can join" checked={!!p.room.autoJoin}
              hint="People join as a guest without waiting for you." onToggle={() => p.onSettings({ autoJoin: !p.room.autoJoin })} />
          </section>
        )}

        <section className="details-section" aria-labelledby="people-title">
          <h3 id="people-title" className="details-title">People <span className="font-normal text-[var(--faint)]">{online} online</span></h3>
          {p.isAdmin && p.joinRequests.length > 0 && (
            <ul className="mb-2 space-y-1">
              {p.joinRequests.map(req => (
                <li key={req.id} className="flex items-center gap-2.5 p-2 -mx-2 rounded-lg bg-[var(--accent-soft)]">
                  <Avatar name={req.displayName} size={28} />
                  <span className="flex-1 min-w-0 truncate text-[14px]">{req.displayName} <span className="text-[var(--muted)]">wants to join</span></span>
                  <button type="button" onClick={() => p.onReject(req.id)} className="btn btn-ghost btn-sm" aria-label={`Decline ${req.displayName}`}>Decline</button>
                  <button type="button" onClick={() => p.onApprove(req.id)} className="btn btn-accent btn-sm" aria-label={`Admit ${req.displayName}`}>Admit</button>
                </li>
              ))}
            </ul>
          )}
          <ul className="-mx-2">
            {sorted.map(m => {
              const isHost = m.id === 'host';
              const isMe = p.isAdmin ? isHost : m.id === p.sessionId;
              return (
                <li key={m.id} className="group flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-[var(--hover)]">
                  <Avatar name={m.displayName} size={28} online={m.status === 'online'} accent={isMe} />
                  <span className="flex-1 min-w-0 truncate text-[14px]">
                    {m.displayName}{isMe && <span className="text-[var(--muted)]"> (you)</span>}
                    {isHost && <span className="text-[var(--faint)]"> · host</span>}
                    {m.status !== 'online' && <span className="text-[var(--faint)]"> · away</span>}
                  </span>
                  {p.isAdmin && !isHost && (
                    <button type="button" onClick={() => p.onRemove(m.id)} className="btn btn-danger-ghost btn-sm h-7 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100">Remove</button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="details-section" aria-labelledby="files-title">
          <h3 id="files-title" className="details-title">Files <span className="font-normal text-[var(--faint)]">{p.filesCount}</span></h3>
          {p.filesSection}
        </section>

        <div className="details-section">
          {p.isAdmin
            ? <button type="button" className="btn btn-danger-ghost btn-sm -ml-2" onClick={p.onEnd}><LogOut size={15} /> End room for everyone</button>
            : <button type="button" className="btn btn-danger-ghost btn-sm -ml-2" onClick={p.onLeave}><LogOut size={15} /> Leave room</button>}
        </div>
      </div>
    </aside>
  );
}
