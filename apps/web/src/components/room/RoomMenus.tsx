"use client";

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Settings2 } from 'lucide-react';
import { MAX_ROOM_LIFETIME_MS, type JoinRequest, type Participant, type Room, type RoomSettings } from '@droproom/shared';
import { Avatar } from '../Avatar';

/** Button + popover that closes on outside click and Escape. */
function Menu({ label, button, children, width = 300, className = '' }: { label: string; button: ReactNode; children: ReactNode | ((close: () => void) => ReactNode); width?: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={label} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(o => !o)} className={className}>{button}</button>
      {open && (
        <div role="dialog" aria-label={label} className="popover right-0 top-full mt-2 p-3 max-w-[calc(100vw-24px)]" style={{ width }}>
          {typeof children === 'function' ? children(() => setOpen(false)) : children}
        </div>
      )}
    </div>
  );
}

export function PeopleMenu({ participants, joinRequests, isAdmin, sessionId, onApprove, onReject, onRemove }: {
  participants: Participant[];
  joinRequests: JoinRequest[];
  isAdmin: boolean;
  sessionId: string | null;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const online = participants.filter(p => p.status === 'online');
  const sorted = [...participants].sort((a, b) => (a.id === 'host' ? -1 : b.id === 'host' ? 1 : 0) || (a.status === b.status ? a.joinedAt - b.joinedAt : a.status === 'online' ? -1 : 1));
  const waiting = isAdmin ? joinRequests.length : 0;
  return (
    <Menu label={`People: ${online.length} online${waiting ? `, ${waiting} waiting` : ''}`} className="relative flex items-center gap-2 h-9 pl-1.5 pr-2.5 rounded-lg hover:bg-[var(--hover)]"
      button={<>
        <span className="avatar-stack">{online.slice(0, 3).map(p => <Avatar key={p.id} name={p.displayName} size={24} />)}</span>
        <span className="text-[13.5px] text-[var(--muted)]">{online.length}</span>
        {waiting > 0 && <span className="count-dot">{waiting}</span>}
      </>}>
      <h2 id="people-title" className="text-[13px] font-semibold mb-2">People <span className="font-normal text-[var(--faint)]">· {online.length} online</span></h2>
      {waiting > 0 && (
        <ul className="mb-2 space-y-1">
          {joinRequests.map(r => (
            <li key={r.id} className="flex items-center gap-2 p-1.5 rounded-lg bg-[var(--accent-soft)]">
              <Avatar name={r.displayName} size={26} />
              <span className="flex-1 min-w-0 truncate text-[13.5px]">{r.displayName}</span>
              <button type="button" className="btn btn-ghost btn-sm h-7 px-2" onClick={() => onReject(r.id)} aria-label={`Decline ${r.displayName}`}>Decline</button>
              <button type="button" className="btn btn-accent btn-sm h-7 px-2" onClick={() => onApprove(r.id)} aria-label={`Admit ${r.displayName}`}>Admit</button>
            </li>
          ))}
        </ul>
      )}
      <ul className="max-h-[320px] overflow-y-auto -mx-1">
        {sorted.map(m => {
          const isHost = m.id === 'host';
          const isMe = isAdmin ? isHost : m.id === sessionId;
          return (
            <li key={m.id} className="group flex items-center gap-2.5 px-1 py-1.5 rounded-lg">
              <Avatar name={m.displayName} size={26} online={m.status === 'online'} accent={isMe} />
              <span className="flex-1 min-w-0 truncate text-[14px]">
                {m.displayName}{isMe && <span className="text-[var(--muted)]"> (you)</span>}
                <span className="text-[var(--faint)]">{isHost ? ' · host' : m.status !== 'online' ? ' · away' : ''}</span>
              </span>
              {isAdmin && !isHost && <button type="button" className="btn btn-danger-ghost btn-sm h-7 px-2" onClick={() => onRemove(m.id)}>Remove</button>}
            </li>
          );
        })}
      </ul>
    </Menu>
  );
}

export function HostMenu({ room, now, onSettings, onEnd }: { room: Room; now: number; onSettings: (s: Partial<RoomSettings>) => void; onEnd: () => void }) {
  const pastDefault = now >= room.createdAt + MAX_ROOM_LIFETIME_MS;
  const Row = ({ id, title, hint, checked, disabled, onToggle }: { id: string; title: string; hint: string; checked: boolean; disabled?: boolean; onToggle: () => void }) => (
    <div className="flex items-start gap-3 py-2">
      <label htmlFor={id} className="flex-1 min-w-0 cursor-pointer">
        <span className="block text-[14px]">{title}</span>
        <span className="block text-[12.5px] text-[var(--muted)] leading-snug">{hint}</span>
      </label>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={onToggle} className="switch mt-0.5" />
    </div>
  );
  return (
    <Menu label="Room settings" className="icon-btn" button={<Settings2 size={18} />}>
      {close => <>
      <h2 className="text-[13px] font-semibold mb-1">Room settings</h2>
      <Row id="setting-extended" title="Keep for 24 hours" checked={!!room.extended} disabled={!!room.extended && pastDefault}
        hint={room.extended && pastDefault ? 'Already past 2 hours, so it can’t be shortened.' : 'Instead of 2 hours, even if everyone leaves.'}
        onToggle={() => onSettings({ extended: !room.extended })} />
      <Row id="setting-autojoin" title="Anyone with the link can join" checked={!!room.autoJoin}
        hint="People join as a guest without waiting for you." onToggle={() => onSettings({ autoJoin: !room.autoJoin })} />
      <div className="border-t border-[var(--line)] mt-2 pt-2">
        <button type="button" className="btn btn-danger-ghost btn-sm -ml-2" onClick={() => { close(); onEnd(); }}>End room for everyone</button>
      </div>
      </>}
    </Menu>
  );
}
