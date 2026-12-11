"use client";

import { useEffect, useState, type MutableRefObject, type RefObject } from 'react';
import { ArrowUp, X } from 'lucide-react';
import { CHAT_MESSAGE_LIMIT, type ChatReference } from '@droproom/shared';

interface ComposerProps {
  draft: MutableRefObject<string>;
  chatInputRef: RefObject<HTMLTextAreaElement | null>;
  replyingTo: ChatReference | null;
  onCancelReply: () => void;
  onSend: (text: string, reply?: ChatReference) => boolean;
  connected: boolean;
}

export function ChatComposer({ draft, chatInputRef, replyingTo, onCancelReply, onSend, connected }: ComposerProps) {
  const [text, setText] = useState(draft.current);
  const [sendError, setSendError] = useState('');
  const overLimit = text.length > CHAT_MESSAGE_LIMIT;
  const canSend = Boolean(text.trim()) && !overLimit;
  const update = (v: string) => { draft.current = v; setText(v); setSendError(''); };
  // The "not sent" note only applies while offline; clear it once the room is back.
  useEffect(() => { if (connected) setSendError(''); }, [connected]);

  function submit() {
    if (!canSend) return;
    if (!onSend(text, replyingTo || undefined)) { setSendError('Not sent — you’re offline. Your message is kept; send it again once you’re back.'); return; }
    update('');
    onCancelReply();
    chatInputRef.current?.focus();
  }

  return (
    <div className="chat-compose py-3 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-[var(--line)]">
      {replyingTo && (
        <div className="flex items-center gap-2 mb-2 pl-3 pr-1 py-1 rounded-lg bg-[var(--surface)] text-[13px] animate-rise">
          <span className="min-w-0 flex-1 truncate text-[var(--muted)]"><span className="text-[var(--fg)] font-medium">Replying to {replyingTo.name}</span> · {replyingTo.preview}</span>
          <button type="button" onClick={onCancelReply} className="icon-btn icon-btn-sm" aria-label="Cancel reply"><X size={15} /></button>
        </div>
      )}
      <form className="composer flex items-end gap-1 pr-1.5" onSubmit={e => { e.preventDefault(); submit(); }}>
        <label htmlFor="message" className="sr-only">Message</label>
        <textarea
          id="message" ref={chatInputRef} name="message" dir="auto"
          aria-describedby={overLimit || sendError ? 'composer-help' : undefined} aria-invalid={overLimit}
          rows={Math.min(6, text.split(/\n/, 7).length)}
          value={text}
          onChange={e => update(e.target.value)}
          onKeyDown={e => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
            if (window.matchMedia('(pointer: coarse)').matches && !e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            if (!e.repeat) submit();
          }}
          placeholder={replyingTo ? 'Write a reply…' : 'Message'}
        />
        <button className="send-btn mb-1" type="submit" disabled={!canSend} aria-label="Send message"><ArrowUp size={17} /></button>
      </form>
      {(overLimit || sendError) && (
        <p id="composer-help" role="alert" className="mt-1.5 px-1 text-[12px] text-[var(--danger)]">{sendError || `Too long — ${text.length}/${CHAT_MESSAGE_LIMIT}`}</p>
      )}
    </div>
  );
}
