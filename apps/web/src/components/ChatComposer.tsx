"use client";

import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import { FileText, Reply, Send, Smile, X } from 'lucide-react';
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
}

export function ChatComposer({ draft, chatInputRef, replyingTo, onCancelReply, onSend }: ComposerProps) {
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

  return (
    <div className="composer-shell">
      {/* Active Reply Banner */}
      {replyingTo && (
        <div className="flex items-center justify-between px-3 py-2 bg-[var(--surface)] border-l-4 border-[var(--accent)] border-y border-r border-[var(--line)] rounded-r-xl mb-2.5 text-xs animate-pop-in shadow-2xs">
          <div className="flex items-center gap-2 min-w-0">
            {replyingTo.type === 'file' ? (
              <FileText className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
            ) : (
              <Reply className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
            )}
            <div className="truncate text-xs">
              <span className="font-semibold text-[var(--accent)]">
                {replyingTo.type === 'file' ? 'Referencing file: ' : 'Replying to '}
                {replyingTo.name}
              </span>
              <span className="text-[var(--muted)] ml-1.5 font-normal">
                · {replyingTo.preview}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            className="w-5 h-5 flex items-center justify-center rounded-md text-[var(--faint)] hover:text-[var(--fg)] hover:bg-[var(--hover)] transition-colors cursor-pointer shrink-0 ml-2"
            title="Cancel reply"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <form className="composer" onSubmit={event => {
        event.preventDefault();
        if (!canSend) return;
        if (!onSend(text, replyingTo || undefined)) {
          setSendError('Reconnecting. Your draft is here when you’re ready to send.');
          return;
        }
        updateDraft('');
        onCancelReply();
        setShowEmojiPicker(false);
        chatInputRef.current?.focus();
      }}>
        <textarea
          ref={chatInputRef}
          name="message"
          aria-label="Message"
          aria-describedby="composer-help"
          aria-invalid={overLimit}
          dir="auto"
          rows={Math.min(5, text.split('\n', 6).length)}
          value={text}
          onChange={event => updateDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            if (window.matchMedia('(pointer: coarse)').matches && !event.ctrlKey && !event.metaKey) return;
            event.preventDefault();
            if (!event.repeat) event.currentTarget.form?.requestSubmit();
          }}
          placeholder={replyingTo ? `Reply to ${replyingTo.name}…` : 'Write a message…'}
        />
        <div className="composer-tools">
          {/* Quick Emoji Picker Button */}
          <div ref={pickerContainer} className="relative emoji-picker-container">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowEmojiPicker(prev => !prev);
              }}
              className={`h-9 w-9 flex items-center justify-center rounded-xl text-[var(--muted)] hover:text-[var(--fg)] hover:bg-[var(--surface)] border border-[var(--line)] transition-all cursor-pointer ${showEmojiPicker ? 'text-[var(--fg)] bg-[var(--surface)] border-[var(--fg)] shadow-xs' : ''}`}
              title="Add emoji quickly"
              aria-label="Add emoji quickly"
            >
              <Smile className="w-5 h-5" />
            </button>

            {showEmojiPicker && (
              <div
                className="absolute bottom-full mb-2 left-0 z-50 bg-[var(--bg)] border border-[var(--line)] rounded-2xl shadow-2xl w-80 max-w-[calc(100vw-2rem)] animate-pop-in overflow-hidden"
              >
                {/* Top Header & Close */}
                <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[var(--line)]/60 text-xs font-medium text-[var(--fg)]">
                  <div className="flex items-center gap-1.5">
                    <Smile className="w-4 h-4 text-[var(--accent)]" />
                    <span>Emojis</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker(false)}
                    className="w-5 h-5 flex items-center justify-center rounded-md hover:text-[var(--fg)] hover:bg-[var(--hover)] transition-colors cursor-pointer text-[var(--faint)]"
                    title="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Emoji categories */}
                <div className="flex items-center justify-around px-2 py-1.5 border-b border-[var(--line)]/50 bg-[var(--surface)]/40 text-base">
                  {EMOJI_CATEGORIES.map(cat => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveEmojiCategory(cat.id)}
                      className={`h-7 w-8 flex items-center justify-center rounded-lg transition-all cursor-pointer ${
                        activeEmojiCategory === cat.id
                          ? 'bg-[var(--bg)] border border-[var(--line)] shadow-2xs scale-110'
                          : 'opacity-60 hover:opacity-100'
                      }`}
                      title={cat.name}
                    >
                      {cat.icon}
                    </button>
                  ))}
                </div>

                {/* Emojis Grid */}
                <div className="p-3 max-h-56 overflow-y-auto">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--faint)] mb-2 px-1">
                    {EMOJI_CATEGORIES.find(c => c.id === activeEmojiCategory)?.name}
                  </div>
                  <div className="grid grid-cols-8 gap-1">
                    {EMOJI_CATEGORIES.find(c => c.id === activeEmojiCategory)?.emojis.map(emoji => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleInsertEmoji(emoji)}
                        className="w-7 h-7 flex items-center justify-center text-sm rounded-lg hover:bg-[var(--hover)] hover:scale-120 active:scale-95 transition-transform cursor-pointer"
                        title={emoji}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>


          <span id="composer-help" className={overLimit || sendError ? 'composer-error' : 'composer-hint'}>
            {sendError || (overLimit ? `Message too long · ${text.length}/${CHAT_MESSAGE_LIMIT}` :
              text.length > CHAT_MESSAGE_LIMIT - 200 ? `${text.length}/${CHAT_MESSAGE_LIMIT}` : <><span className="keyboard-hint">Shift + Enter for a new line</span><span className="touch-hint">Return for a new line</span></>)}
          </span>
          <button className="send-button" type="submit" disabled={!canSend} title="Send message">
            Send <Send size={14} aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  );
}
