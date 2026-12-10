"use client";

import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Reply, Copy, Trash2, FileText, Download, ArrowDown, MessageSquareQuote, ChevronDown, Check } from 'lucide-react';
import type { ChatMessage, FileMetadata, ReactionSummary } from '@droproom/shared';
import { formatBytes } from '@/lib/utils';
import { Avatar, nameColors } from '../Avatar';
import { QUICK_EMOJIS, formatClock } from './shared';

const DELETE_WINDOW_MS = 120_000;
const GROUP_GAP_MS = 5 * 60_000;
const SWIPE_TRIGGER = 56;
const LONG_PRESS_MS = 450;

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
  onDeleteFile: (id: string) => void;
  onDownload: (file: FileMetadata) => void;
  onCopy: (text: string) => Promise<boolean>;
  onJumpTo: (type: 'message' | 'file', id: string) => void;
  visible: boolean;
}

function dayLabel(ts: number) {
  const d = new Date(ts);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'long', day: 'numeric' });
}

type Menu = { item: Item; x: number; y: number };

export const MessageList = memo(function MessageList({
  messages, files, sessionId, isAdmin, now, highlightedId, downloadingId,
  onReply, onMentionFile, onReact, onReactFile, onDelete, onDeleteFile, onDownload, onCopy, onJumpTo, visible,
}: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [atBottom, setAtBottom] = useState(true);

  const isMine = useCallback((senderId: string) => senderId === sessionId || (isAdmin && (senderId === 'host' || senderId === 'admin')), [sessionId, isAdmin]);
  const isMineReaction = (r: ReactionSummary) => Boolean((sessionId && r.userIds.includes(sessionId)) || (isAdmin && r.userIds.includes('host')));

  const items = useMemo<Item[]>(() => [
    ...messages.map(m => ({ kind: 'msg' as const, id: m.id, ts: m.timestamp, senderId: m.senderId, senderName: m.senderName, msg: m })),
    ...files.map(f => ({ kind: 'file' as const, id: f.id, ts: f.createdAt || 0, senderId: f.uploaderId === 'admin' ? 'host' : f.uploaderId, senderName: f.uploaderName, file: f })),
  ].sort((a, b) => a.ts - b.ts), [messages, files]);

  // Stay pinned to the newest item unless the reader scrolled up.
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

  useLayoutEffect(() => {
    if (visible && scroller.current) {
      scroller.current.scrollTop = scroller.current.scrollHeight;
      stickToBottom.current = true; setAtBottom(true); setUnseen(0);
    }
  }, [visible]);

  // Close the context menu on outside click, Escape or scroll.
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { if (!(e.target as HTMLElement).closest?.('.ctx-menu')) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    const sc = scroller.current;
    const onScroll = () => setMenu(null);
    sc?.addEventListener('scroll', onScroll, { passive: true });
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); sc?.removeEventListener('scroll', onScroll); };
  }, [menu]);

  const openMenu = (item: Item, x: number, y: number) => {
    const w = 230, h = 230;
    setMenu({ item, x: Math.max(8, Math.min(x, window.innerWidth - w - 8)), y: Math.max(8, Math.min(y, window.innerHeight - h - 8)) });
  };

  // After a long-press the finger is still down; the click that follows its release
  // must not land on a menu item (it could be "Delete for everyone").
  const swallowClick = useRef(false);
  const openMenuBeside = (item: Item, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const w = 230, h = 236;
    const x = isMine(item.senderId) ? r.right - w : r.left;
    const y = r.bottom + 6 + h <= window.innerHeight ? r.bottom + 6 : r.top - h - 6;
    swallowClick.current = true;
    setTimeout(() => { swallowClick.current = false; }, 700);
    openMenu(item, x, y);
  };

  // Touch: long-press opens the menu, swipe right replies.
  const touch = useRef<{ x: number; y: number; dx: number; el: HTMLElement; locked: boolean | null; timer: ReturnType<typeof setTimeout> | null } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLElement>, item: Item) => {
    if (e.pointerType !== 'touch') return;
    const { clientX, clientY } = e;
    const el = e.currentTarget;
    const timer = setTimeout(() => { navigator.vibrate?.(8); openMenuBeside(item, el); touch.current = null; }, LONG_PRESS_MS);
    touch.current = { x: clientX, y: clientY, dx: 0, el: e.currentTarget, locked: null, timer };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const t = touch.current;
    if (!t) return;
    const dx = e.clientX - t.x, dy = e.clientY - t.y;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) { if (t.timer) clearTimeout(t.timer); t.timer = null; }
    if (t.locked === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) t.locked = Math.abs(dx) > Math.abs(dy) && dx > 0;
    if (!t.locked) return;
    t.dx = Math.max(0, Math.min(dx, 80));
    t.el.style.transform = `translateX(${t.dx}px)`;
    const hint = t.el.querySelector<HTMLElement>('.swipe-hint');
    if (hint) { const k = Math.min(1, t.dx / SWIPE_TRIGGER); hint.style.opacity = String(k); hint.style.transform = `translateY(-50%) scale(${0.6 + 0.4 * k})`; }
  };
  const onPointerEnd = (reply: () => void) => {
    const t = touch.current;
    touch.current = null;
    if (!t) return;
    if (t.timer) clearTimeout(t.timer);
    t.el.style.transition = 'transform .2s cubic-bezier(.16,1,.3,1)';
    t.el.style.transform = '';
    const hint = t.el.querySelector<HTMLElement>('.swipe-hint');
    if (hint) hint.style.opacity = '0';
    setTimeout(() => { t.el.style.transition = ''; }, 220);
    if (t.dx >= SWIPE_TRIGGER) { navigator.vibrate?.(10); reply(); }
  };

  const reactTo = (item: Item, emoji: string) => (item.kind === 'msg' ? onReact(item.id, emoji) : onReactFile(item.id, emoji));
  const replyTo = (item: Item) => (item.kind === 'msg' ? onReply(item.msg) : onMentionFile(item.file));

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div
        ref={scroller}
        onScroll={e => {
          const el = e.currentTarget;
          const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          stickToBottom.current = bottom; setAtBottom(bottom);
          if (bottom) setUnseen(0);
        }}
        className="flex-1 overflow-y-auto overscroll-contain px-2 sm:px-4 pb-2"
        role="log" aria-label="Chat messages" aria-live="polite"
      >
        <div className="chat-column min-h-full flex flex-col justify-end">
          {items.length === 0 ? (
            <div className="my-auto mx-auto text-center rounded-2xl px-6 py-5 text-white max-w-[290px]" style={{ background: 'color-mix(in srgb, #0f3b40 45%, transparent)', backdropFilter: 'blur(6px)' }}>
              <p className="font-semibold">No messages here yet…</p>
              <p className="mt-1 text-[14px]">Say hello, or attach a file with the 📎 button.</p>
            </div>
          ) : (
            <ol className="flex flex-col pt-2">
              {items.map((item, i) => {
                const me = isMine(item.senderId);
                const prev = items[i - 1];
                const next = items[i + 1];
                const sameDay = (a?: Item, b?: Item) => !!a && !!b && new Date(a.ts).toDateString() === new Date(b.ts).toDateString();
                const newDay = !sameDay(prev, item);
                const joinsPrev = !newDay && prev!.senderId === item.senderId && item.ts - prev!.ts <= GROUP_GAP_MS;
                const joinsNext = !!next && sameDay(item, next) && next.senderId === item.senderId && next.ts - item.ts <= GROUP_GAP_MS;
                const reactions = item.kind === 'msg' ? item.msg.reactions : item.file.reactions;
                const [nameLight, nameDark] = nameColors(item.senderId);
                const displayName = item.kind === 'file' ? item.file.originalName.split('/').pop() || item.file.originalName : '';

                return (
                  <Fragment key={`${item.kind}-${item.id}`}>
                    {newDay && <li className="date-chip" role="separator"><span>{dayLabel(item.ts)}</span></li>}
                    <li
                      id={item.kind === 'file' ? `chat-file-${item.id}` : `item-${item.id}`}
                      data-kind={item.kind}
                      className={`msg relative flex items-end gap-2 ${me ? 'justify-end is-me' : 'is-them'} ${joinsPrev ? 'mt-1' : 'mt-2.5'}`}
                    >
                      {!me && (joinsNext
                        ? <span className="w-[34px] shrink-0" aria-hidden />
                        : <Avatar id={item.senderId} name={item.senderName} size={34} />)}

                      <div
                        className="swipe relative max-w-[min(480px,82%)]"
                        onPointerDown={e => onPointerDown(e, item)}
                        onPointerMove={onPointerMove}
                        onPointerUp={() => onPointerEnd(() => replyTo(item))}
                        onPointerCancel={() => onPointerEnd(() => {})}
                        onContextMenu={e => { e.preventDefault(); if (!swallowClick.current) openMenu(item, e.clientX, e.clientY); }}
                      >
                        <span className="swipe-hint" aria-hidden><Reply size={18} /></span>
                        <div className={`tg-bubble ${me ? 'me' : 'them'} ${joinsNext ? '' : 'tail'} ${highlightedId === item.id ? 'flash' : ''}`}>
                          {!me && !joinsPrev && <span className="tg-name" style={{ ['--name-l' as any]: nameLight, ['--name-d' as any]: nameDark }}>{item.senderName}</span>}

                          {item.kind === 'msg' ? (
                            <>
                              {item.msg.replyTo && (
                                <button type="button" className="tg-quote quote" onClick={() => onJumpTo(item.msg.replyTo!.type, item.msg.replyTo!.id)} title="Jump to the original">
                                  <span className="flex items-center gap-1 font-semibold text-[var(--accent)]">
                                    {item.msg.replyTo.type === 'file' ? <FileText size={13} className="shrink-0" /> : null}
                                    <span className="truncate">{item.msg.replyTo.name}</span>
                                  </span>
                                  <span className="block truncate opacity-80">{item.msg.replyTo.preview}</span>
                                </button>
                              )}
                              <span dir="auto" data-message-body>{item.msg.message}</span>
                            </>
                          ) : (
                            <div className="tg-doc">
                              <button type="button" className="tg-doc-icon" aria-label={`Download ${displayName}`} title="Download"
                                disabled={downloadingId === item.id} onClick={() => onDownload(item.file)}>
                                {downloadingId === item.id ? <span className="spinner w-5 h-5" /> : <Download size={22} />}
                              </button>
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-[15px] truncate" title={item.file.originalName}>{displayName}</p>
                                <p className="text-[13px] text-[var(--muted)] mono">{formatBytes(item.file.size, 1)}</p>
                              </div>
                            </div>
                          )}

                          {reactions && reactions.length > 0 && (
                            <span className="tg-reactions">
                              {reactions.map(r => {
                                const mine = isMineReaction(r);
                                return (
                                  <button key={r.emoji} type="button" className={`tg-reaction reaction ${mine ? 'is-mine' : ''}`} aria-pressed={mine}
                                    onClick={() => reactTo(item, r.emoji)} title={mine ? 'Remove your reaction' : 'Add this reaction'}>
                                    <span>{r.emoji}</span><span className="text-[13px]">{r.count}</span>
                                  </button>
                                );
                              })}
                            </span>
                          )}

                          <span className="tg-meta">
                            <time dateTime={new Date(item.ts).toISOString()}>{formatClock(item.ts)}</time>
                            {me && <Check size={14} strokeWidth={2.4} aria-label="Sent" />}
                          </span>

                          <button type="button" className="tg-more" aria-label="Message actions" aria-haspopup="menu"
                            onClick={e => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); openMenu(item, me ? r.right - 230 : r.left, r.bottom + 4); }}>
                            <ChevronDown size={16} />
                          </button>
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
        <button type="button" className="jump-latest absolute right-4 bottom-3 z-10 w-12 h-12 rounded-full grid place-items-center bg-[var(--panel)] text-[var(--muted)] shadow-[var(--shadow-md)] animate-rise"
          onClick={() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); setUnseen(0); }}
          aria-label={unseen ? `${unseen} new — jump to latest` : 'Jump to latest'}>
          <ArrowDown size={22} />
          {unseen > 0 && <span className="count-dot">{unseen}</span>}
        </button>
      )}

      {menu && (
        <div className="ctx-menu" role="menu" aria-label="Message actions" style={{ left: menu.x, top: menu.y }}
          onPointerDownCapture={() => { swallowClick.current = false; }}
          onClickCapture={e => { if (swallowClick.current) { e.preventDefault(); e.stopPropagation(); swallowClick.current = false; } }}>
          <div className="ctx-reacts">
            {QUICK_EMOJIS.map(emoji => (
              <button key={emoji} type="button" role="menuitem" aria-label={`React ${emoji}`} onClick={() => { reactTo(menu.item, emoji); setMenu(null); }}>{emoji}</button>
            ))}
          </div>
          <button type="button" role="menuitem" className="menu-item" onClick={() => { replyTo(menu.item); setMenu(null); }}>
            {menu.item.kind === 'msg' ? <Reply size={17} className="text-[var(--muted)]" /> : <MessageSquareQuote size={17} className="text-[var(--muted)]" />}
            {menu.item.kind === 'msg' ? 'Reply' : 'Mention in chat'}
          </button>
          {menu.item.kind === 'msg' ? (
            <button type="button" role="menuitem" className="menu-item" onClick={() => { const it = menu.item; if (it.kind === 'msg') onCopy(it.msg.message); setMenu(null); }}>
              <Copy size={17} className="text-[var(--muted)]" /> Copy text
            </button>
          ) : (
            <button type="button" role="menuitem" className="menu-item" onClick={() => { const it = menu.item; if (it.kind === 'file') onDownload(it.file); setMenu(null); }}>
              <Download size={17} className="text-[var(--muted)]" /> Download
            </button>
          )}
          {menu.item.kind === 'msg' && isMine(menu.item.senderId) && now - menu.item.ts <= DELETE_WINDOW_MS && (
            <button type="button" role="menuitem" className="menu-item is-danger" onClick={() => { onDelete(menu.item.id); setMenu(null); }}>
              <Trash2 size={17} /> Delete for everyone
            </button>
          )}
          {menu.item.kind === 'file' && (isAdmin || menu.item.file.uploaderId === sessionId) && (
            <button type="button" role="menuitem" className="menu-item is-danger" onClick={() => { onDeleteFile(menu.item.id); setMenu(null); }}>
              <Trash2 size={17} /> Delete for everyone
            </button>
          )}
        </div>
      )}
    </div>
  );
});
