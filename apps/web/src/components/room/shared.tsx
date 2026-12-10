"use client";

import type { ReactionSummary } from '@droproom/shared';

export const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

export function timeAgo(ts: number, now = Date.now()) {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)} h ago`;
}

export function formatClock(ts: number) {
  return ts ? new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
}

export function ReactionBar({ reactions, isMine, onToggle, className = '' }: {
  reactions: ReactionSummary[];
  isMine: (r: ReactionSummary) => boolean;
  onToggle: (emoji: string) => void;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap gap-1 ${className}`}>
      {reactions.map(r => {
        const mine = isMine(r);
        return (
          <button key={r.emoji} type="button" onClick={() => onToggle(r.emoji)} className={`reaction ${mine ? 'is-mine' : ''}`}
            aria-pressed={mine} title={`${r.count} · ${mine ? 'click to remove' : 'click to add'}`}>
            <span className="text-[13px] leading-none">{r.emoji}</span>
            <span className="mono text-[11.5px]">{r.count}</span>
          </button>
        );
      })}
    </div>
  );
}
