"use client";

import { X } from 'lucide-react';
import type { JoinRequest, Participant } from '@droproom/shared';
import { Avatar } from '../Avatar';

/** Visible people list: join requests first (host), then everyone in the room. */
export function PeopleList({ participants, joinRequests, isAdmin, sessionId, onApprove, onReject, onRemove }: {
  participants: Participant[];
  joinRequests: JoinRequest[];
  isAdmin: boolean;
  sessionId: string | null;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const online = participants.filter(p => p.status === 'online').length;
  const sorted = [...participants].sort((a, b) => (a.id === 'host' ? -1 : b.id === 'host' ? 1 : 0) || (a.status === b.status ? a.joinedAt - b.joinedAt : a.status === 'online' ? -1 : 1));
  return (
    <section aria-labelledby="people-title">
      <h2 id="people-title" className="text-[13px] font-semibold mb-1.5">People <span className="font-normal text-[var(--faint)]">· {online} online</span></h2>
      {isAdmin && joinRequests.length > 0 && (
        <ul className="mb-1.5 space-y-1">
          {joinRequests.map(r => (
            <li key={r.id} className="flex items-center gap-2 p-1.5 rounded-lg bg-[var(--accent-soft)]">
              <Avatar name={r.displayName} size={24} />
              <span className="flex-1 min-w-0 truncate text-[13.5px]">{r.displayName}</span>
              <button type="button" className="btn btn-ghost btn-sm h-7 px-2" onClick={() => onReject(r.id)} aria-label={`Decline ${r.displayName}`}>Decline</button>
              <button type="button" className="btn btn-accent btn-sm h-7 px-2" onClick={() => onApprove(r.id)} aria-label={`Admit ${r.displayName}`}>Admit</button>
            </li>
          ))}
        </ul>
      )}
      <ul className="-mx-1">
        {sorted.map(m => {
          const isHost = m.id === 'host';
          const isMe = isAdmin ? isHost : m.id === sessionId;
          return (
            <li key={m.id} className="flex items-center gap-2.5 px-1 py-1 rounded-lg">
              <Avatar name={m.displayName} size={24} online={m.status === 'online'} accent={isMe} />
              <span className="flex-1 min-w-0 truncate text-[13.5px]">
                {m.displayName}{isMe && <span className="text-[var(--muted)]"> (you)</span>}
                <span className="text-[var(--faint)]">{isHost ? ' · host' : m.status !== 'online' ? ' · away' : ''}</span>
              </span>
              {isAdmin && !isHost && (
                <button type="button" className="icon-btn icon-btn-sm is-danger" onClick={() => onRemove(m.id)} aria-label={`Remove ${m.displayName}`} title="Remove from room"><X size={14} /></button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
