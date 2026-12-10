"use client";

import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import { FileText, Paperclip, Reply, Send, Smile, X } from 'lucide-react';
import { CHAT_MESSAGE_LIMIT, type ChatReference } from '@droproom/shared';

const EMOJI_CATEGORIES = [
  {
    id: 'popular',
    name: 'Frequently Used',
    icon: '🔥',
    emojis: ['👍', '❤️', '😂', '🔥', '👏', '🎉', '🚀', '👀', '💯', '✨', '🙌', '💡', '🤝', '⚡️', '🎯', '💬', '🥹', '🫡', '😍', '🤩', '😎', '🙏', '💪', '🥳']
  },
  {
    id: 'smileys',
    name: 'Smileys & Emotions',
    icon: '😀',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '🥲', '🥹',
      '☺️', '😊', '😇', '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘',
      '😗', '😙', '😚', '😋', '😛', '😝', '😜', '🤪', '🤨', '🧐',
      '🤓', '😎', '🥸', '🤩', '🥳', '😏', '😒', '😞', '😔', '😟',
      '😕', '🙁', '☹️', '😣', '😖', '😫', '😩', '🥺', '😢', '😭',
      '😤', '😠', '😡', '🤬', '🤯', '😳', '🥵', '🥶', '😱', '😨',
      '😰', '😥', '😓', '🤗', '🤔', '🫣', '🤭', '🫢', '🫡', '🤫',
      '🫠', '🤥', '😶', '😐', '😑', '😬', '🫨', '😯', '😦', '😧',
      '😮', '😲', '🥱', '😴', '🤤', '😪', '😵', '😵‍💫', '🤐', '🥴'
    ]
  },
  {
    id: 'gestures',
    name: 'Gestures & People',
    icon: '👍',
    emojis: [
      '👍', '👎', '👊', '✊', '🤛', '🤜', '👏', '🙌', '👐', '🤲',
      '🤝', '🙏', '✍️', '💅', '🤳', '💪', '🦾', '🦿', '🦵', '🦶',
      '👂', '🦻', '👃', '🫀', '🫁', '🧠', '🫱', '🫲', '🫳', '🫴',
      '🤌', '🤏', '✌️', '🤞', '🫰', '🤟', '🤘', '🤙', '👈', '👉',
      '👆', '🖕', '👇', '☝️', '🫵', '👋', '🤚', '🖐️', '✋', '🖖'
    ]
  },
  {
    id: 'hearts',
    name: 'Hearts & Symbols',
    icon: '❤️',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔',
      '❤️‍🔥', '❤️‍🩹', '❣️', '💕', '💞', '💓', '💗', '💖', '💘', '💝',
      '💟', '☮️', '✝️', '☪️', '🕉️', '⚡️', '🔥', '💥', '✨', '🌟',
      '💫', '⭐️', '🎯', '💯', '💢', '✅', '❌', '⚠️', '⛔️', '🚫'
    ]
  },
  {
    id: 'objects',
    name: 'Objects & Food',
    icon: '🎉',
    emojis: [
      '🎉', '🎊', '🎈', '🎂', '🎁', '🏆', '🥇', '🥈', '🥉', '⚽️',
      '🏀', '🏈', '⚾️', '🎾', '🎱', '🏓', '🏸', '📱', '💻', '📷',
      '📁', '🔒', '🔑', '⏱️', '☕️', '🍕', '🍔', '🍟', '🍿', '🍩',
      '🍦', '🍻', '🥂', '🍾', '🎧', '🎸', '🎨', '🚀', '✈️', '🏝️'
    ]
  }
];

interface ComposerProps {
  draft: MutableRefObject<string>;
  chatInputRef: RefObject<HTMLTextAreaElement>;
  replyingTo: ChatReference | null;
  onCancelReply: () => void;
  onSend: (text: string, reply?: ChatReference) => boolean;
  /** Share files from the composer (paperclip). Omit to hide the button. */
  onAttach?: (files: File[]) => void;
  attachDisabled?: boolean;
}

export function ChatComposer({ draft, chatInputRef, replyingTo, onCancelReply, onSend, onAttach, attachDisabled }: ComposerProps) {
  const attachInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(draft.current);
  const [sendError, setSendError] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [activeEmojiCategory, setActiveEmojiCategory] = useState('popular');
  const pickerContainer = useRef<HTMLDivElement>(null);
  const overLimit = text.length > CHAT_MESSAGE_LIMIT;
  const canSend = Boolean(text.trim()) && !overLimit;

  function updateDraft(value: string) {
    draft.current = value;
    setText(value);
    setSendError('');
  }

  useEffect(() => {
    if (!showEmojiPicker) return;
    const closeOutside = (event: PointerEvent) => {
      if (!pickerContainer.current?.contains(event.target as Node)) setShowEmojiPicker(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowEmojiPicker(false);
        chatInputRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [showEmojiPicker, chatInputRef]);

  function handleInsertEmoji(emoji: string) {
    const input = chatInputRef.current;
    if (!input) return;
    const start = input.selectionStart;
    updateDraft(text.slice(0, start) + emoji + text.slice(input.selectionEnd));
    setShowEmojiPicker(false);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  function submit() {
    if (!canSend) return;
    if (!onSend(text, replyingTo || undefined)) {
      setSendError('Reconnecting… your message is kept here, try again in a moment.');
      return;
    }
    updateDraft('');
    onCancelReply();
    setShowEmojiPicker(false);
    chatInputRef.current?.focus();
  }

  const nearLimit = text.length > CHAT_MESSAGE_LIMIT - 200;
  const category = EMOJI_CATEGORIES.find(c => c.id === activeEmojiCategory)!;

  return (
    <div className="px-2 sm:px-4 pt-1.5 pb-[max(10px,env(safe-area-inset-bottom))]">
      <div className="chat-column">
        <form className="tg-composer" onSubmit={e => { e.preventDefault(); submit(); }}>
          <div className="tg-input">
            {replyingTo && (
              <div className="flex items-center gap-3 pl-3 pr-1 pt-2 animate-rise">
                {replyingTo.type === 'file' ? <FileText size={20} className="text-[var(--accent)] shrink-0" /> : <Reply size={20} className="text-[var(--accent)] shrink-0" />}
                <div className="min-w-0 flex-1 border-l-2 border-[var(--accent)] pl-2.5 text-[14px] leading-tight">
                  <p className="font-semibold text-[var(--accent)] truncate">{replyingTo.type === 'file' ? replyingTo.name : `Reply to ${replyingTo.name}`}</p>
                  <p className="text-[var(--muted)] truncate">{replyingTo.preview}</p>
                </div>
                <button type="button" onClick={onCancelReply} className="icon-btn icon-btn-sm" aria-label="Cancel reply" title="Cancel reply"><X size={18} /></button>
              </div>
            )}
            <div className="tg-input-row">
              <div ref={pickerContainer} className="relative">
                <button type="button" onClick={() => setShowEmojiPicker(v => !v)} className={`icon-btn ${showEmojiPicker ? 'is-active' : ''}`}
                  aria-label="Insert emoji" aria-expanded={showEmojiPicker} title="Emoji">
                  <Smile size={23} />
                </button>
          {showEmojiPicker && (
            <div className="popover bottom-full left-0 mb-3 w-[320px] max-w-[calc(100vw-2rem)] overflow-hidden" role="dialog" aria-label="Emoji picker">
              <div className="flex gap-1 p-1.5 border-b border-[var(--line)]">
                {EMOJI_CATEGORIES.map(cat => (
                  <button key={cat.id} type="button" onClick={() => setActiveEmojiCategory(cat.id)} title={cat.name} aria-label={cat.name}
                    className={`flex-1 h-8 rounded-lg text-[17px] transition-colors ${activeEmojiCategory === cat.id ? 'bg-[var(--hover)]' : 'opacity-60 hover:opacity-100'}`}>
                    {cat.icon}
                  </button>
                ))}
              </div>
              <p className="eyebrow px-3 pt-2.5">{category.name}</p>
              <div className="grid grid-cols-8 gap-0.5 p-2 max-h-[210px] overflow-y-auto">
                {category.emojis.map(emoji => (
                  <button key={emoji} type="button" onClick={() => handleInsertEmoji(emoji)} className="h-9 rounded-lg text-[19px] hover:bg-[var(--hover)] transition-colors" aria-label={emoji}>
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}
              </div>

              <textarea
                ref={chatInputRef}
                name="message"
                aria-label="Message"
                aria-describedby="composer-help"
                aria-invalid={overLimit}
                dir="auto"
                rows={Math.min(7, text.split(/\n/, 8).length)}
                value={text}
                onChange={e => updateDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
                  if (window.matchMedia('(pointer: coarse)').matches && !e.ctrlKey && !e.metaKey) return;
                  e.preventDefault();
                  if (!e.repeat) submit();
                }}
                placeholder="Message"
              />

              {onAttach && (
                <>
                  <input ref={attachInput} type="file" multiple className="hidden" onChange={e => {
                    const picked = Array.from(e.target.files || []);
                    e.target.value = '';
                    if (picked.length) onAttach(picked);
                  }} />
                  <button type="button" className="icon-btn" onClick={() => attachInput.current?.click()} disabled={attachDisabled}
                    aria-label="Attach files" title={attachDisabled ? 'Uploads are paused' : 'Attach files'}>
                    <Paperclip size={22} className="-rotate-45" />
                  </button>
                </>
              )}
            </div>
          </div>

          <button className="send-round" type="submit" disabled={!canSend} aria-label="Send message" title="Send">
            <Send size={21} className="translate-x-[1px]" />
          </button>
        </form>

        <p id="composer-help" className={`px-2 pt-1 text-[11.5px] ${overLimit || sendError ? 'text-[var(--danger)]' : 'sr-only'}`}>
          {sendError || (overLimit ? `Too long — ${text.length}/${CHAT_MESSAGE_LIMIT} characters` : nearLimit ? `${text.length}/${CHAT_MESSAGE_LIMIT}` : 'Enter to send, Shift + Enter for a new line')}
        </p>
      </div>
    </div>
  );
}
