"use client";

import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Reply, Smile, Copy, Check, Trash2, FileText, MessagesSquare, Download, ArrowDown, MessageSquareQuote } from 'lucide-react';
import type { ChatMessage, FileMetadata, ReactionSummary } from '@droproom/shared';
import { formatBytes } from '@/lib/utils';
import { QUICK_EMOJIS, ReactionBar, formatClock } from './shared';
import { FileKindIcon } from './FileList';

const DELETE_WINDOW_MS = 120_000;
const GROUP_GAP_MS = 5 * 60_000;
const SWIPE_TRIGGER = 56;

type Item =
  | { kind: 'msg'; id: string; ts: number; senderId: string; senderName: string; msg: ChatMessage }
  | { kind: 'file'; id: string; ts: number; senderId: string; senderName: string; file: FileMetadata };

interface MessageListProps {
  messages: ChatMessage[];
  files: FileMetadata[];
  sessionId: string | null;
  isAdmin: boolean;
  now: number;
  highlightedId: string | null;
  downloadingId: string | null;
  onReply: (msg: ChatMessage) => void;
  onMentionFile: (file: FileMetadata) => void;
  onReact: (id: string, emoji: string) => void;
  onReactFile: (id: string, emoji: string) => void;
  onDelete: (id: string) => void;
  onDownload: (file: FileMetadata) => void;
  onCopy: (text: string) => Promise<boolean>;
  onJumpTo: (type: 'message' | 'file', id: string) => void;
  visible: boolean;
}

/** Stable hue per person so names and avatars keep their color. */
function hueFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return [212, 268, 330, 18, 145, 182, 42, 290][h % 8];
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() || '').join('') || '?';
}

function dayLabel(ts: number) {
  const d = new Date(ts);
  const today = new Date();
  const yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

export const MessageList = memo(function MessageList({
  messages, files, sessionId, isAdmin, now, highlightedId, downloadingId,
  onReply, onMentionFile, onReact, onReactFile, onDelete, onDownload, onCopy, onJumpTo, visible,
}: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [atBottom, setAtBottom] = useState(true);

  const isMine = (senderId: string) => senderId === sessionId || (isAdmin && (senderId === 'host' || senderId === 'admin'));
  const isMineReaction = (r: ReactionSummary) => Boolean((sessionId && r.userIds.includes(sessionId)) || (isAdmin && r.userIds.includes('host')));

  // One timeline of messages and shared files, oldest first.
  const items = useMemo<Item[]>(() => {
    const list: Item[] = [
      ...messages.map(m => ({ kind: 'msg' as const, id: m.id, ts: m.timestamp, senderId: m.senderId, senderName: m.senderName, msg: m })),
      ...files.map(f => ({ kind: 'file' as const, id: f.id, ts: f.createdAt || 0, senderId: f.uploaderId === 'admin' ? 'host' : f.uploaderId, senderName: f.uploaderName, file: f })),
    ];
    return list.sort((a, b) => a.ts - b.ts);
  }, [messages, files]);

  // Keep the view pinned to the newest item unless the reader scrolled up.
  const last = items[items.length - 1];
  const prevCount = useRef(items.length);
  useLayoutEffect(() => {
    const el = scroller.current;
    const added = items.length - prevCount.current;
    prevCount.current = items.length;
    if (!el) return;
    if (stickToBottom.current || (last && isMine(last.senderId))) {
      el.scrollTop = el.scrollHeight;
      setUnseen(0);
    } else if (added > 0) {
      setUnseen(n => n + added);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, last?.id]);

  // Hidden panes lose their scroll position; jump to the newest item when shown.
  useLayoutEffect(() => {
    if (visible && scroller.current) {
      scroller.current.scrollTop = scroller.current.scrollHeight;
      stickToBottom.current = true;
      setAtBottom(true);
      setUnseen(0);
    }
  }, [visible]);

  useEffect(() => {
    if (!activeId && !pickerId) return;
    const close = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest?.('.msg')) { setActiveId(null); setPickerId(null); }
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [activeId, pickerId]);

  const copy = async (m: ChatMessage) => {
    if (await onCopy(m.message)) {
      setCopiedId(m.id);
      setTimeout(() => setCopiedId(c => (c === m.id ? null : c)), 1200);
    }
  };

  const scrollToBottom = () => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setUnseen(0);
  };

  // ── Swipe right to reply (touch only) ──
  const swipe = useRef<{ id: string; x: number; y: number; dx: number; el: HTMLElement; locked: boolean | null } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLElement>, id: string) => {
    if (e.pointerType !== 'touch') return;
    swipe.current = { id, x: e.clientX, y: e.clientY, dx: 0, el: e.currentTarget, locked: null };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const s = swipe.current;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (s.locked === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) s.locked = Math.abs(dx) > Math.abs(dy) && dx > 0;
    if (!s.locked) return;
    s.dx = Math.max(0, Math.min(dx, 80));
    s.el.style.transform = `translateX(${s.dx}px)`;
    const hint = s.el.querySelector<HTMLElement>('.swipe-hint');
    if (hint) { hint.style.opacity = String(Math.min(1, s.dx / SWIPE_TRIGGER)); hint.style.transform = `translateY(-50%) scale(${0.6 + 0.4 * Math.min(1, s.dx / SWIPE_TRIGGER)})`; }
  };
  const onPointerEnd = (trigger: () => void) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    s.el.style.transition = 'transform .2s cubic-bezier(.16,1,.3,1)';
    s.el.style.transform = '';
    const hint = s.el.querySelector<HTMLElement>('.swipe-hint');
    if (hint) hint.style.opacity = '0';
    setTimeout(() => { s.el.style.transition = ''; }, 220);
    if (s.dx >= SWIPE_TRIGGER) { navigator.vibrate?.(10); trigger(); }
  };

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div
        ref={scroller}
        onScroll={e => {
          const el = e.currentTarget;
          const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          stickToBottom.current = bottom;
          setAtBottom(bottom);
          if (bottom) setUnseen(0);
        }}
        className="flex-1 overflow-y-auto overscroll-contain px-3 sm:px-5 pt-11 pb-3"
        role="log"
        aria-label="Chat messages"
        aria-live="polite"
      >
        {items.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-10">
            <div className="w-12 h-12 rounded-2xl grid place-items-center bg-[var(--surface)] text-[var(--muted)] mb-3"><MessagesSquare size={20} /></div>
            <p className="font-medium">No messages yet</p>
            <p className="mt-1 text-[13px] text-[var(--muted)]">Say hello or attach a file — everyone in the room sees it instantly.</p>
          </div>
        ) : (
          <ol className="flex flex-col">
            {items.map((item, i) => {
              const me = isMine(item.senderId);
              const prev = items[i - 1];
              const next = items[i + 1];
              const newDay = !prev || new Date(prev.ts).toDateString() !== new Date(item.ts).toDateString();
              const joinsPrev = !newDay && !!prev && prev.senderId === item.senderId && item.ts - prev.ts <= GROUP_GAP_MS;
              const joinsNext = !!next && next.senderId === item.senderId && next.ts - item.ts <= GROUP_GAP_MS
                && new Date(next.ts).toDateString() === new Date(item.ts).toDateString();
              const pos = joinsPrev && joinsNext ? 'pos-middle' : joinsPrev ? 'pos-last' : joinsNext ? 'pos-first' : 'pos-single';
              const hue = hueFor(item.senderId);
              const showActions = activeId === item.id || pickerId === item.id;
              const reactions = item.kind === 'msg' ? item.msg.reactions : item.file.reactions;
              const react = (emoji: string) => (item.kind === 'msg' ? onReact(item.id, emoji) : onReactFile(item.id, emoji));
              const reply = () => (item.kind === 'msg' ? onReply(item.msg) : onMentionFile(item.file));

              return (
                <Fragment key={`${item.kind}-${item.id}`}>
                  {newDay && <li className="day-divider" role="separator"><span>{dayLabel(item.ts)}</span></li>}
                  <li
                    id={item.kind === 'file' ? `chat-file-${item.id}` : `item-${item.id}`}
                    data-kind={item.kind}
                    className={`msg relative flex items-end gap-2 ${me ? 'justify-end is-me' : 'is-them'} ${pos} ${joinsPrev ? 'mt-0.5' : newDay ? '' : 'mt-3'} ${showActions ? 'is-active' : ''}`}
                    style={{ ['--hue' as any]: hue }}
                  >
                    {!me && (
                      joinsNext
                        ? <span className="w-7 shrink-0" aria-hidden />
                        : <span className="avatar" aria-hidden title={item.senderName}>{initials(item.senderName)}</span>
                    )}

                    <div className={`relative max-w-[82%] sm:max-w-[75%] flex flex-col ${me ? 'items-end' : 'items-start'}`}>
                      {!me && !joinsPrev && <span className="sender-name text-[12px] font-semibold mb-1 ml-1">{item.senderName}</span>}

                      <div
                        className="swipe relative"
                        onPointerDown={e => onPointerDown(e, item.id)}
                        onPointerMove={onPointerMove}
                        onPointerUp={() => onPointerEnd(reply)}
                        onPointerCancel={() => onPointerEnd(() => {})}
                      >
                        <span className="swipe-hint" aria-hidden><Reply size={18} /></span>
                        <div
                          className={`bubble ${me ? 'bubble-me' : 'bubble-them'} ${highlightedId === item.id ? 'flash' : ''}`}
                          onClick={() => { if (window.matchMedia('(hover: none)').matches) setActiveId(activeId === item.id ? null : item.id); }}
                        >
                          {item.kind === 'msg' ? (
                            <>
                              {item.msg.replyTo && (
                                <button type="button" className="quote" onClick={e => { e.stopPropagation(); onJumpTo(item.msg.replyTo!.type, item.msg.replyTo!.id); }} title="Jump to the original">
                                  <span className="flex items-center gap-1 font-semibold">
                                    {item.msg.replyTo.type === 'file' ? <FileText size={12} className="shrink-0" /> : <Reply size={12} className="shrink-0" />}
                                    <span className="truncate">{item.msg.replyTo.name}</span>
                                  </span>
                                  <span className="block truncate opacity-75">{item.msg.replyTo.preview}</span>
                                </button>
                              )}
                              <span dir="auto" data-message-body>{item.msg.message}</span>
                            </>
                          ) : (
                            <div className="file-bubble py-1">
                              <FileKindIcon name={item.file.originalName.split('/').pop() || item.file.originalName} />
                              <div className="min-w-0 flex-1">
                                <p className="font-medium text-[14px] truncate" title={item.file.originalName}>{item.file.originalName.split('/').pop()}</p>
                                <p className="text-[12px] opacity-75 mono">{formatBytes(item.file.size, 1)}</p>
                              </div>
                              <button type="button" className="btn btn-secondary btn-sm w-9 px-0 shrink-0" aria-label={`Download ${item.file.originalName}`} title="Download"
                                disabled={downloadingId === item.id} onClick={e => { e.stopPropagation(); onDownload(item.file); }}>
                                {downloadingId === item.id ? <span className="spinner w-3.5 h-3.5" /> : <Download size={16} />}
                              </button>
                            </div>
                          )}
                          <time dateTime={new Date(item.ts).toISOString()} className="inline-block align-bottom ml-2.5 float-right mt-1.5 text-[10.5px] leading-none opacity-60 select-none tabular-nums">
                            {formatClock(item.ts)}
                          </time>
                        </div>
                      </div>

                      {reactions && reactions.length > 0 && (
                        <ReactionBar reactions={reactions} isMine={isMineReaction} onToggle={react} className={`reactions-tuck ${me ? 'justify-end mr-2' : 'ml-2'}`} />
                      )}

                      {/* Hover / tap actions */}
                      <div className={`msg-actions absolute z-20 -top-9 ${me ? 'right-0' : 'left-0'}`}>
                        {pickerId === item.id ? (
                          QUICK_EMOJIS.map(emoji => (
                            <button key={emoji} type="button" className="w-8 h-8 rounded-lg text-[17px] hover:bg-[var(--hover)]" aria-label={`React ${emoji}`}
                              onClick={() => { react(emoji); setPickerId(null); setActiveId(null); }}>{emoji}</button>
                          ))
                        ) : (
                          <>
                            <button type="button" className="icon-btn icon-btn-sm" aria-label={item.kind === 'msg' ? 'Reply' : 'Mention in chat'} title={item.kind === 'msg' ? 'Reply' : 'Mention in chat'}
                              onClick={() => { reply(); setActiveId(null); }}>
                              {item.kind === 'msg' ? <Reply size={15} /> : <MessageSquareQuote size={15} />}
                            </button>
                            <button type="button" className="icon-btn icon-btn-sm" aria-label="React" title="React" onClick={() => { setPickerId(item.id); setActiveId(item.id); }}><Smile size={15} /></button>
                            {item.kind === 'msg' ? (
                              <>
                                <button type="button" className="icon-btn icon-btn-sm" aria-label="Copy text" title="Copy" onClick={() => copy(item.msg)}>
                                  {copiedId === item.id ? <Check size={15} className="text-[var(--success)]" /> : <Copy size={15} />}
                                </button>
                                {me && now - item.ts <= DELETE_WINDOW_MS && (
                                  <button type="button" className="icon-btn icon-btn-sm is-danger" aria-label="Delete for everyone" title="Delete for everyone (within 2 min)"
                                    onClick={() => { onDelete(item.id); setActiveId(null); }}><Trash2 size={15} /></button>
                                )}
                              </>
                            ) : (
                              <button type="button" className="icon-btn icon-btn-sm" aria-label="Download" title="Download" onClick={() => { onDownload(item.file); setActiveId(null); }}><Download size={15} /></button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                </Fragment>
              );
            })}
          </ol>
        )}
      </div>

      {!atBottom && (
        <button type="button" className="jump-latest" onClick={scrollToBottom} aria-label={unseen ? `${unseen} new — jump to latest` : 'Jump to latest'}>
          {unseen > 0 && <span className="seg-count is-unread">{unseen}</span>}
          <ArrowDown size={15} /> Latest
        </button>
      )}
    </div>
  );
});
