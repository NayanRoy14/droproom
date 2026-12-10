"use client";

import { useEffect, useRef } from 'react';
import { X, Check, UserPlus, QrCode } from 'lucide-react';
import type { JoinRequest, Participant } from '@droproom/shared';

interface PeopleDrawerProps {
  open: boolean;
  onClose: () => void;
  participants: Participant[];
  joinRequests: JoinRequest[];
  isAdmin: boolean;
  sessionId: string | null;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onRemove: (id: string) => void;
  onInvite: () => void;
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() || '').join('') || '?';
}

type ListProps = Pick<PeopleDrawerProps, 'participants' | 'joinRequests' | 'isAdmin' | 'sessionId' | 'onApprove' | 'onReject' | 'onRemove'>;

/** Waiting requests (host only) and everyone in the room. Used in the drawer and the desktop sidebar. */
export function PeopleList({ participants, joinRequests, isAdmin, sessionId, onApprove, onReject, onRemove }: ListProps) {
  const sorted = [...participants].sort((a, b) => (a.id === 'host' ? -1 : b.id === 'host' ? 1 : 0) || (a.status === b.status ? a.joinedAt - b.joinedAt : a.status === 'online' ? -1 : 1));
  return (
    <div className="space-y-5">
      {isAdmin && joinRequests.length > 0 && (
        <section>
          <h3 className="eyebrow px-1 mb-2">Waiting to join · {joinRequests.length}</h3>
          <ul className="space-y-1.5">
            {joinRequests.map(req => (
              <li key={req.id} className="flex items-center gap-2.5 p-2 rounded-xl bg-[var(--accent-soft)]">
                <span className="w-8 h-8 rounded-full grid place-items-center bg-[var(--panel)] text-[12px] font-semibold shrink-0">{initials(req.displayName)}</span>
                <span className="flex-1 min-w-0 truncate text-[14px] font-medium">{req.displayName}</span>
                <button type="button" onClick={() => onReject(req.id)} className="icon-btn icon-btn-sm is-danger" aria-label={`Decline ${req.displayName}`} title="Decline"><X size={16} /></button>
                <button type="button" onClick={() => onApprove(req.id)} className="btn btn-accent btn-sm h-8 px-2.5" aria-label={`Admit ${req.displayName}`}><Check size={15} /> Admit</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className="eyebrow px-1 mb-2">In this room</h3>
        <ul className="space-y-0.5">
          {sorted.map(p => {
            const isHost = p.id === 'host';
            const isMe = isAdmin ? isHost : p.id === sessionId;
            return (
              <li key={p.id} className="group flex items-center gap-2.5 p-2 rounded-xl hover:bg-[var(--surface)]">
                <span className="relative w-8 h-8 rounded-full grid place-items-center bg-[var(--surface)] border border-[var(--line)] text-[12px] font-semibold shrink-0">
                  {initials(p.displayName)}
                  <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[var(--panel)] ${p.status === 'online' ? 'bg-[var(--success)]' : 'bg-[var(--line-strong)]'}`} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-[14px]">{p.displayName}{isMe && <span className="text-[var(--muted)]"> (you)</span>}</span>
                  <span className="block text-[12px] text-[var(--muted)]">{isHost ? 'Host' : p.status === 'online' ? 'Online' : 'Away'}</span>
                </span>
                {isAdmin && !isHost && (
                  <button type="button" onClick={() => onRemove(p.id)} className="btn btn-danger-ghost btn-sm h-7 px-2 text-[12.5px] sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100">
                    Remove
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export function PeopleDrawer({ open, onClose, participants, joinRequests, isAdmin, sessionId, onApprove, onReject, onRemove, onInvite }: PeopleDrawerProps) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const online = participants.filter(p => p.status === 'online');

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-[rgba(8,10,9,0.45)] animate-fade" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-labelledby="people-title"
        className="absolute right-0 top-0 bottom-0 w-[340px] max-w-[88vw] flex flex-col bg-[var(--panel)] border-l border-[var(--line)] shadow-[var(--shadow-lg)] animate-drawer">
        <div className="h-14 shrink-0 flex items-center justify-between px-4 border-b border-[var(--line)]">
          <h2 id="people-title" className="font-semibold tracking-tight">People <span className="text-[var(--muted)] font-normal">· {online.length} online</span></h2>
          <button ref={closeBtn} type="button" onClick={onClose} className="icon-btn icon-btn-sm" aria-label="Close"><X size={17} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-5">
          <PeopleList participants={participants} joinRequests={joinRequests} isAdmin={isAdmin} sessionId={sessionId} onApprove={onApprove} onReject={onReject} onRemove={onRemove} />
        </div>

        <div className="p-3 border-t border-[var(--line)] pb-[max(12px,env(safe-area-inset-bottom))]">
          <button type="button" onClick={onInvite} className="btn btn-secondary btn-block">
            {isAdmin ? <UserPlus size={16} /> : <QrCode size={16} />} Invite people
          </button>
        </div>
      </aside>
    </div>
  );
}
