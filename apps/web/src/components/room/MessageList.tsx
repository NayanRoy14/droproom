"use client";

import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Reply, Copy, Trash2, ArrowDown, SmilePlus, Check } from 'lucide-react';
import type { ChatMessage, ReactionSummary } from '@droproom/shared';
import { Avatar } from '../Avatar';
import { QUICK_EMOJIS, formatClock } from './shared';

const DELETE_WINDOW_MS = 120_000;
const GROUP_GAP_MS = 5 * 60_000;

type Item = { kind: 'msg'; id: string; ts: number; senderId: string; senderName: string; msg: ChatMessage };

interface MessageListProps {
  messages: ChatMessage[];
  sessionId: string | null;
  isAdmin: boolean;
  now: number;
  highlightedId: string | null;
  onReply: (msg: ChatMessage) => void;
  onReact: (id: string, emoji: string) => void;
  onDelete: (id: string) => void;
  onCopy: (text: string) => Promise<boolean>;
  onJumpTo: (type: 'message' | 'file', id: string) => void;
}

function dayLabel(ts: number) {
  const d = new Date(ts);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

export const MessageList = memo(function MessageList({
  messages, sessionId, isAdmin, now, highlightedId,
  onReply, onReact, onDelete, onCopy, onJumpTo,
}: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const activatedAt = useRef(0);
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [atBottom, setAtBottom] = useState(true);

  const isMine = useCallback((id: string) => id === sessionId || (isAdmin && (id === 'host' || id === 'admin')), [sessionId, isAdmin]);
  const mineReaction = (r: ReactionSummary) => Boolean((sessionId && r.userIds.includes(sessionId)) || (isAdmin && r.userIds.includes('host')));

  const items = useMemo<Item[]>(() => messages.map(m => ({ kind: 'msg' as const, id: m.id, ts: m.timestamp, senderId: m.senderId, senderName: m.senderName, msg: m })), [messages]);

  const last = items[items.length - 1];
  const prevCount = useRef(items.length);
  useLayoutEffect(() => {
    const el = scroller.current;
    const added = items.length - prevCount.current;
    prevCount.current = items.length;
    if (!el) return;
    if (stickToBottom.current || (last && isMine(last.senderId))) { el.scrollTop = el.scrollHeight; setUnseen(0); }
    else if (added > 0) setUnseen(n => n + added);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, last?.id]);

  // Tapping elsewhere closes the touch action row / reaction picker.
  useEffect(() => {
    if (!activeId && !pickerId) return;
    const close = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.('.msg')) { setActiveId(null); setPickerId(null); } };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [activeId, pickerId]);

  const copy = async (m: ChatMessage) => {
    if (await onCopy(m.message)) { setCopiedId(m.id); setTimeout(() => setCopiedId(c => (c === m.id ? null : c)), 1400); }
  };

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div ref={scroller} className="chat-scroll flex-1 overflow-y-auto overscroll-contain" role="log" aria-label="Chat messages" aria-live="polite"
        onScroll={e => { const el = e.currentTarget; const b = el.scrollHeight - el.scrollTop - el.clientHeight < 80; stickToBottom.current = b; setAtBottom(b); if (b) setUnseen(0); }}>
        <div className="min-h-full flex flex-col justify-end py-4">
          {items.length === 0 ? (
            <div className="my-auto text-center py-10 px-4">
              <p className="font-medium">No messages yet</p>
              <p className="mt-1 text-[13.5px] text-[var(--muted)]">Use chat to say what you’re sharing or ask for a file.</p>
            </div>
          ) : (
            <ol>
              {items.map((item, i) => {
                const me = isMine(item.senderId);
                const prev = items[i - 1];
                const sameDay = !!prev && new Date(prev.ts).toDateString() === new Date(item.ts).toDateString();
                const grouped = sameDay && prev!.senderId === item.senderId && item.ts - prev!.ts <= GROUP_GAP_MS;
                const reactions = item.msg.reactions;
                const react = (e: string) => onReact(item.id, e);
                const canDelete = me && now - item.ts <= DELETE_WINDOW_MS;

                return (
                  <Fragment key={`${item.kind}-${item.id}`}>
                    {!sameDay && <li className="day-divider"><span>{dayLabel(item.ts)}</span></li>}
                    <li
                      id={`item-${item.id}`}
                      data-kind={item.kind}
                      className={`msg ${me ? 'msg-me is-me' : 'msg-them is-them'} ${grouped ? 'mt-0.5' : 'mt-4'} ${activeId === item.id || pickerId === item.id ? 'is-active' : ''} ${highlightedId === item.id ? 'flash' : ''}`}
                      onClick={e => {
                        if (!window.matchMedia('(hover: none)').matches) return;
                        if ((e.target as HTMLElement).closest('button, a')) return;
                        activatedAt.current = Date.now();
                        setActiveId(a => (a === item.id ? null : item.id));
                      }}
                    >
                      <div className={`flex gap-3 ${me ? 'justify-end' : ''}`}>
                        {!me && (grouped ? <span className="w-7 shrink-0" aria-hidden /> : <Avatar name={item.senderName} size={28} />)}
                        <div className={`min-w-0 ${me ? 'max-w-[88%] flex flex-col items-end' : 'flex-1'}`}>
                          {!me && !grouped && (
                            <p className="flex items-baseline gap-2 mb-0.5 text-[13.5px]">
                              <span className="font-semibold">{item.senderName}</span>
                              <time className="text-[12px] text-[var(--faint)]" dateTime={new Date(item.ts).toISOString()}>{formatClock(item.ts)}</time>
                            </p>
                          )}

                          <div className={me ? 'text-right' : ''}>
                            <div className="msg-text" dir="auto">
                              {item.msg.replyTo && (
                                <button type="button" className="quote" onClick={() => onJumpTo(item.msg.replyTo!.type, item.msg.replyTo!.id)} title="Jump to the original">
                                  <span className="font-medium">{item.msg.replyTo.name}</span>
                                  <span className="block truncate">{item.msg.replyTo.preview}</span>
                                </button>
                              )}
                              <span data-message-body>{item.msg.message}</span>
                            </div>
                          </div>

                          {reactions && reactions.length > 0 && (
                            <div className={`flex flex-wrap gap-1 mt-1.5 ${me ? 'justify-end' : ''}`}>
                              {reactions.map(r => (
                                <button key={r.emoji} type="button" className={`reaction ${mineReaction(r) ? 'is-mine' : ''}`} aria-pressed={mineReaction(r)} onClick={() => react(r.emoji)}>
                                  <span>{r.emoji}</span><span className="mono">{r.count}</span>
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="msg-actions" onClickCapture={e => {
                            // Ignore a tap that lands here while the toolbar is still appearing.
                            if (Date.now() - activatedAt.current < 200) { e.preventDefault(); e.stopPropagation(); }
                          }}>
                            {me && <time className="px-1.5 text-[12px] text-[var(--faint)]" dateTime={new Date(item.ts).toISOString()}>{formatClock(item.ts)}</time>}
                            {pickerId === item.id ? (
                              QUICK_EMOJIS.map(e => (
                                <button key={e} type="button" className="icon-btn icon-btn-sm text-[16px]" aria-label={`React ${e}`} onClick={() => { react(e); setPickerId(null); setActiveId(null); }}>{e}</button>
                              ))
                            ) : (
                              <>
                                <button type="button" className="icon-btn icon-btn-sm" aria-label="Reply" title="Reply" onClick={() => { onReply(item.msg); setActiveId(null); }}><Reply size={15} /></button>
                                <button type="button" className="icon-btn icon-btn-sm" aria-label="React" title="React" onClick={() => setPickerId(item.id)}><SmilePlus size={15} /></button>
                                <button type="button" className="icon-btn icon-btn-sm" aria-label="Copy text" title="Copy" onClick={() => copy(item.msg)}>
                                  {copiedId === item.id ? <Check size={15} className="text-[var(--success)]" /> : <Copy size={15} />}
                                </button>
                                {canDelete && (
                                  <button type="button" className="icon-btn icon-btn-sm is-danger" aria-label="Delete for everyone" title="Delete for everyone"
                                    onClick={() => { onDelete(item.id); setActiveId(null); }}><Trash2 size={15} /></button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  </Fragment>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      {!atBottom && (
        <button type="button" className="jump-latest absolute left-1/2 -translate-x-1/2 bottom-3 z-10 btn btn-secondary btn-sm rounded-full shadow-[var(--shadow-md)] animate-rise"
          onClick={() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); setUnseen(0); }}
          aria-label={unseen ? `${unseen} new — jump to latest` : 'Jump to latest'}>
          <ArrowDown size={15} /> {unseen ? `${unseen} new` : 'Latest'}
        </button>
      )}
    </div>
  );
});
