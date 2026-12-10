"use client";

import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Reply, Copy, Trash2, Download, ArrowDown, MessageSquareQuote, SmilePlus, Check } from 'lucide-react';
import type { ChatMessage, FileMetadata, ReactionSummary } from '@droproom/shared';
import { formatBytes } from '@/lib/utils';
import { Avatar } from '../Avatar';
import { FileKindIcon } from './FileList';
import { QUICK_EMOJIS, formatClock } from './shared';

const DELETE_WINDOW_MS = 120_000;
const GROUP_GAP_MS = 5 * 60_000;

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
  messages, files, sessionId, isAdmin, now, highlightedId, downloadingId,
  onReply, onMentionFile, onReact, onReactFile, onDelete, onDeleteFile, onDownload, onCopy, onJumpTo,
}: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [atBottom, setAtBottom] = useState(true);

  const isMine = useCallback((id: string) => id === sessionId || (isAdmin && (id === 'host' || id === 'admin')), [sessionId, isAdmin]);
  const mineReaction = (r: ReactionSummary) => Boolean((sessionId && r.userIds.includes(sessionId)) || (isAdmin && r.userIds.includes('host')));

  const items = useMemo<Item[]>(() => [
    ...messages.map(m => ({ kind: 'msg' as const, id: m.id, ts: m.timestamp, senderId: m.senderId, senderName: m.senderName, msg: m })),
    ...files.map(f => ({ kind: 'file' as const, id: f.id, ts: f.createdAt || 0, senderId: f.uploaderId === 'admin' ? 'host' : f.uploaderId, senderName: f.uploaderName, file: f })),
  ].sort((a, b) => a.ts - b.ts), [messages, files]);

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
      <div ref={scroller} className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6" role="log" aria-label="Chat messages" aria-live="polite"
        onScroll={e => { const el = e.currentTarget; const b = el.scrollHeight - el.scrollTop - el.clientHeight < 80; stickToBottom.current = b; setAtBottom(b); if (b) setUnseen(0); }}>
        <div className="chat-column min-h-full flex flex-col justify-end py-6">
          {items.length === 0 ? (
            <div className="my-auto text-center py-16">
              <p className="serif text-[26px]">Nothing here yet</p>
              <p className="mt-2 text-[15px] text-[var(--muted)]">Send a message, or add files with the + button. Everyone in the room sees them right away.</p>
            </div>
          ) : (
            <ol>
              {items.map((item, i) => {
                const me = isMine(item.senderId);
                const prev = items[i - 1];
                const sameDay = !!prev && new Date(prev.ts).toDateString() === new Date(item.ts).toDateString();
                const grouped = sameDay && prev!.senderId === item.senderId && item.ts - prev!.ts <= GROUP_GAP_MS;
                const reactions = item.kind === 'msg' ? item.msg.reactions : item.file.reactions;
                const react = (e: string) => (item.kind === 'msg' ? onReact(item.id, e) : onReactFile(item.id, e));
                const fileName = item.kind === 'file' ? item.file.originalName.split('/').pop() || item.file.originalName : '';
                const canDelete = item.kind === 'msg' ? me && now - item.ts <= DELETE_WINDOW_MS : isAdmin || item.file.uploaderId === sessionId;

                return (
                  <Fragment key={`${item.kind}-${item.id}`}>
                    {!sameDay && <li className="day-divider"><span>{dayLabel(item.ts)}</span></li>}
                    <li
                      id={item.kind === 'file' ? `chat-file-${item.id}` : `item-${item.id}`}
                      data-kind={item.kind}
                      className={`msg ${me ? 'msg-me is-me' : 'msg-them is-them'} ${grouped ? 'mt-0.5' : 'mt-4'} ${activeId === item.id || pickerId === item.id ? 'is-active' : ''} ${highlightedId === item.id ? 'flash' : ''}`}
                      onClick={e => {
                        if (!window.matchMedia('(hover: none)').matches) return;
                        if ((e.target as HTMLElement).closest('button, a')) return;
                        setActiveId(a => (a === item.id ? null : item.id));
                      }}
                    >
                      <div className={`flex gap-3 ${me ? 'justify-end' : ''}`}>
                        {!me && (grouped ? <span className="w-7 shrink-0" aria-hidden /> : <Avatar name={item.senderName} size={28} />)}
                        <div className={`min-w-0 ${me ? 'max-w-[85%] flex flex-col items-end' : 'flex-1'}`}>
                          {!me && !grouped && (
                            <p className="flex items-baseline gap-2 mb-0.5 text-[13.5px]">
                              <span className="font-semibold">{item.senderName}</span>
                              <time className="text-[12px] text-[var(--faint)]" dateTime={new Date(item.ts).toISOString()}>{formatClock(item.ts)}</time>
                            </p>
                          )}

                          {item.kind === 'msg' ? (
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
                          ) : (
                            <button type="button" className="doc mt-0.5" onClick={() => onDownload(item.file)} disabled={downloadingId === item.id} aria-label={`Download ${fileName}`}>
                              <FileKindIcon name={fileName} />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[14.5px] font-medium" title={item.file.originalName}>{fileName}</span>
                                <span className="block text-[12.5px] text-[var(--muted)] mono">{formatBytes(item.file.size, 1)}</span>
                              </span>
                              {downloadingId === item.id ? <span className="spinner w-4 h-4 text-[var(--muted)]" /> : <Download size={17} className="text-[var(--muted)]" />}
                            </button>
                          )}

                          {reactions && reactions.length > 0 && (
                            <div className={`flex flex-wrap gap-1 mt-1.5 ${me ? 'justify-end' : ''}`}>
                              {reactions.map(r => (
                                <button key={r.emoji} type="button" className={`reaction ${mineReaction(r) ? 'is-mine' : ''}`} aria-pressed={mineReaction(r)} onClick={() => react(r.emoji)}>
                                  <span>{r.emoji}</span><span className="mono">{r.count}</span>
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="msg-actions">
                            {me && <time className="px-1.5 text-[12px] text-[var(--faint)]" dateTime={new Date(item.ts).toISOString()}>{formatClock(item.ts)}</time>}
                            {pickerId === item.id ? (
                              QUICK_EMOJIS.map(e => (
                                <button key={e} type="button" className="icon-btn icon-btn-sm text-[16px]" aria-label={`React ${e}`} onClick={() => { react(e); setPickerId(null); setActiveId(null); }}>{e}</button>
                              ))
                            ) : (
                              <>
                                <button type="button" className="icon-btn icon-btn-sm" aria-label={item.kind === 'msg' ? 'Reply' : 'Mention in chat'} title={item.kind === 'msg' ? 'Reply' : 'Mention in chat'}
                                  onClick={() => { if (item.kind === 'msg') onReply(item.msg); else onMentionFile(item.file); setActiveId(null); }}>
                                  {item.kind === 'msg' ? <Reply size={15} /> : <MessageSquareQuote size={15} />}
                                </button>
                                <button type="button" className="icon-btn icon-btn-sm" aria-label="React" title="React" onClick={() => setPickerId(item.id)}><SmilePlus size={15} /></button>
                                {item.kind === 'msg' ? (
                                  <button type="button" className="icon-btn icon-btn-sm" aria-label="Copy text" title="Copy" onClick={() => copy(item.msg)}>
                                    {copiedId === item.id ? <Check size={15} className="text-[var(--success)]" /> : <Copy size={15} />}
                                  </button>
                                ) : (
                                  <button type="button" className="icon-btn icon-btn-sm" aria-label="Download" title="Download" onClick={() => onDownload(item.file)}><Download size={15} /></button>
                                )}
                                {canDelete && (
                                  <button type="button" className="icon-btn icon-btn-sm is-danger" aria-label="Delete for everyone" title="Delete for everyone"
                                    onClick={() => { if (item.kind === 'msg') onDelete(item.id); else onDeleteFile(item.id); setActiveId(null); }}><Trash2 size={15} /></button>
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
