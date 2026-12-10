"use client";

import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import { ArrowUp, Plus, X, FileUp, FolderUp } from 'lucide-react';
import { CHAT_MESSAGE_LIMIT, type ChatReference } from '@droproom/shared';

interface ComposerProps {
  draft: MutableRefObject<string>;
  chatInputRef: RefObject<HTMLTextAreaElement>;
  replyingTo: ChatReference | null;
  onCancelReply: () => void;
  onSend: (text: string, reply?: ChatReference) => boolean;
  /** Share files or a folder. Omit to hide the + button. */
  onAttach?: (files: File[]) => void;
  attachDisabled?: boolean;
}

export function ChatComposer({ draft, chatInputRef, replyingTo, onCancelReply, onSend, onAttach, attachDisabled }: ComposerProps) {
  const [text, setText] = useState(draft.current);
  const [sendError, setSendError] = useState('');
  const [menu, setMenu] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const overLimit = text.length > CHAT_MESSAGE_LIMIT;
  const canSend = Boolean(text.trim()) && !overLimit;

  const update = (v: string) => { draft.current = v; setText(v); setSendError(''); };

  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [menu]);

  function submit() {
    if (!canSend) return;
    if (!onSend(text, replyingTo || undefined)) { setSendError('Reconnecting — your message is kept here. Try again in a moment.'); return; }
    update('');
    onCancelReply();
    chatInputRef.current?.focus();
  }

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length) onAttach?.(files);
  };

  return (
    <div className="px-3 sm:px-6 pt-2 pb-[max(14px,env(safe-area-inset-bottom))]">
      <form className="chat-column composer" onSubmit={e => { e.preventDefault(); submit(); }}>
        {replyingTo && (
          <div className="flex items-center gap-2 mx-3 mt-3 pl-3 pr-1 py-1.5 rounded-lg bg-[var(--surface)] text-[13px] animate-rise">
            <span className="min-w-0 flex-1 truncate text-[var(--muted)]">
              <span className="text-[var(--fg)] font-medium">{replyingTo.type === 'file' ? replyingTo.name : `Replying to ${replyingTo.name}`}</span>
              {' · '}{replyingTo.preview}
            </span>
            <button type="button" onClick={onCancelReply} className="icon-btn icon-btn-sm" aria-label="Cancel reply"><X size={15} /></button>
          </div>
        )}

        <label htmlFor="message" className="sr-only">Message</label>
        <textarea
          id="message"
          ref={chatInputRef}
          name="message"
          aria-describedby="composer-help"
          aria-invalid={overLimit}
          dir="auto"
          rows={Math.min(8, text.split(/\n/, 9).length)}
          value={text}
          onChange={e => update(e.target.value)}
          onKeyDown={e => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
            if (window.matchMedia('(pointer: coarse)').matches && !e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            if (!e.repeat) submit();
          }}
          placeholder={replyingTo ? 'Write a reply…' : 'Message the room'}
        />

        <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-1">
          {onAttach && (
            <div ref={menuRef} className="relative">
              <input ref={fileInput} type="file" multiple className="hidden" onChange={pick} />
              <input ref={folderInput} type="file" multiple className="hidden" onChange={pick} {...({ webkitdirectory: '', directory: '' } as object)} />
              <button type="button" className={`icon-btn border border-[var(--line)] ${menu ? 'is-active' : ''}`} aria-label="Add files" aria-haspopup="menu" aria-expanded={menu}
                disabled={attachDisabled} title={attachDisabled ? 'Uploads are paused' : 'Add files'} onClick={() => setMenu(m => !m)}>
                <Plus size={18} />
              </button>
              {menu && (
                <div className="popover left-0 bottom-full mb-2 p-1 w-[200px]" role="menu">
                  <button type="button" role="menuitem" className="menu-item" onClick={() => { setMenu(false); fileInput.current?.click(); }}><FileUp size={16} className="text-[var(--muted)]" /> Upload files</button>
                  <button type="button" role="menuitem" className="menu-item" onClick={() => { setMenu(false); folderInput.current?.click(); }}><FolderUp size={16} className="text-[var(--muted)]" /> Upload a folder</button>
                </div>
              )}
            </div>
          )}
          <span id="composer-help" className={`flex-1 text-[12px] ${overLimit || sendError ? 'text-[var(--danger)]' : 'text-[var(--faint)] max-sm:sr-only'}`}>
            {sendError || (overLimit ? `Too long — ${text.length}/${CHAT_MESSAGE_LIMIT}` : 'Enter to send · Shift+Enter for a new line')}
          </span>
          <button className="send-btn" type="submit" disabled={!canSend} aria-label="Send message"><ArrowUp size={18} /></button>
        </div>
      </form>
    </div>
  );
}
