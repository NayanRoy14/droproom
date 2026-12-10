"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Reply, Smile, Copy, Check, Trash2, FileText, MessagesSquare } from 'lucide-react';
import type { ChatMessage, ReactionSummary } from '@droproom/shared';
import { QUICK_EMOJIS, ReactionBar, formatClock } from './shared';

const DELETE_WINDOW_MS = 120_000;
const GROUP_GAP_MS = 5 * 60_000;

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
  visible: boolean;
}

export const MessageList = memo(function MessageList({
  messages, sessionId, isAdmin, now, highlightedId, onReply, onReact, onDelete, onCopy, onJumpTo, visible,
}: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const isMeMsg = (m: ChatMessage) => m.senderId === sessionId || (isAdmin && (m.senderId === 'host' || m.senderId === 'admin'));
  const isMineReaction = (r: ReactionSummary) => Boolean((sessionId && r.userIds.includes(sessionId)) || (isAdmin && r.userIds.includes('host')));

  // Keep the view pinned to the newest message unless the reader scrolled up.
  const last = messages[messages.length - 1];
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (stickToBottom.current || (last && isMeMsg(last))) el.scrollTop = el.scrollHeight;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, last?.id]);

  // Hidden panes lose their scroll position; jump to the newest message when shown.
  useLayoutEffect(() => {
    if (visible && scroller.current) {
      scroller.current.scrollTop = scroller.current.scrollHeight;
      stickToBottom.current = true;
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

  return (
    <div
      ref={scroller}
      onScroll={e => {
        const el = e.currentTarget;
        stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
      className="flex-1 overflow-y-auto overscroll-contain px-3 sm:px-5 pt-4 pb-2"
      role="log"
      aria-label="Chat messages"
      aria-live="polite"
    >
      {messages.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center text-center px-4 py-10">
          <div className="w-12 h-12 rounded-2xl grid place-items-center bg-[var(--surface)] text-[var(--muted)] mb-3"><MessagesSquare size={20} /></div>
          <p className="font-medium">No messages yet</p>
          <p className="mt-1 text-[13px] text-[var(--muted)]">Say hello — everyone in the room sees it instantly.</p>
        </div>
      ) : (
        <ol className="flex flex-col">
          {messages.map((msg, i) => {
            const me = isMeMsg(msg);
            const prev = messages[i - 1];
            const startsGroup = !prev || prev.senderId !== msg.senderId || msg.timestamp - prev.timestamp > GROUP_GAP_MS;
            const canDelete = me && now - msg.timestamp <= DELETE_WINDOW_MS;
            const showActions = activeId === msg.id || pickerId === msg.id;
            const hasReactions = Boolean(msg.reactions?.length);

            return (
              <li
                key={msg.id}
                id={`item-${msg.id}`}
                className={`msg relative flex flex-col ${me ? 'items-end is-me' : 'items-start is-them'} ${startsGroup ? 'msg-group-start mt-3 first:mt-0' : 'mt-0.5'} ${showActions ? 'is-active' : ''}`}
              >
                {startsGroup && !me && <span className="text-[12px] font-semibold text-[var(--muted)] mb-1 ml-3">{msg.senderName}</span>}

                <div className={`relative max-w-[85%] sm:max-w-[75%] flex flex-col ${me ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`bubble ${me ? 'bubble-me' : 'bubble-them'} ${highlightedId === msg.id ? 'flash' : ''}`}
                    onClick={() => { if (window.matchMedia('(hover: none)').matches) setActiveId(activeId === msg.id ? null : msg.id); }}
                  >
                    {msg.replyTo && (
                      <button type="button" className="quote" onClick={e => { e.stopPropagation(); onJumpTo(msg.replyTo!.type, msg.replyTo!.id); }} title="Jump to the original">
                        <span className="flex items-center gap-1 font-semibold">
                          {msg.replyTo.type === 'file' ? <FileText size={12} className="shrink-0" /> : <Reply size={12} className="shrink-0" />}
                          <span className="truncate">{msg.replyTo.name}</span>
                        </span>
                        <span className="block truncate opacity-75">{msg.replyTo.preview}</span>
                      </button>
                    )}
                    <span dir="auto" data-message-body>{msg.message}</span>
                    <time dateTime={new Date(msg.timestamp).toISOString()} className="inline-block align-bottom ml-2.5 float-right mt-1.5 text-[10.5px] leading-none opacity-55 select-none tabular-nums">
                      {formatClock(msg.timestamp)}
                    </time>
                  </div>

                  {hasReactions && (
                    <ReactionBar reactions={msg.reactions!} isMine={isMineReaction} onToggle={emoji => onReact(msg.id, emoji)} className={`mt-1 ${me ? 'justify-end' : ''}`} />
                  )}

                  {/* Hover / tap actions */}
                  <div className={`msg-actions absolute z-20 ${i === 0 ? 'top-full mt-1' : '-top-9'} ${me ? 'right-0' : 'left-0'}`}>
                    {pickerId === msg.id ? (
                      QUICK_EMOJIS.map(emoji => (
                        <button key={emoji} type="button" className="w-8 h-8 rounded-lg text-[17px] hover:bg-[var(--hover)]" aria-label={`React ${emoji}`}
                          onClick={() => { onReact(msg.id, emoji); setPickerId(null); setActiveId(null); }}>{emoji}</button>
                      ))
                    ) : (
                      <>
                        <button type="button" className="icon-btn icon-btn-sm" aria-label="Reply" title="Reply" onClick={() => { onReply(msg); setActiveId(null); }}><Reply size={15} /></button>
                        <button type="button" className="icon-btn icon-btn-sm" aria-label="React" title="React" onClick={() => { setPickerId(msg.id); setActiveId(msg.id); }}><Smile size={15} /></button>
                        <button type="button" className="icon-btn icon-btn-sm" aria-label="Copy text" title="Copy" onClick={() => copy(msg)}>
                          {copiedId === msg.id ? <Check size={15} className="text-[var(--success)]" /> : <Copy size={15} />}
                        </button>
                        {canDelete && (
                          <button type="button" className="icon-btn icon-btn-sm is-danger" aria-label="Delete for everyone" title="Delete for everyone (within 2 min)"
                            onClick={() => { onDelete(msg.id); setActiveId(null); }}><Trash2 size={15} /></button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
});
