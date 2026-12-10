"use client";

import { useRef } from 'react';

const ROOM_INPUT = /^(?:https?:\/\/[^/?#]+\/r\/|\/r\/)?([a-z0-9]{4})\/?(?:[?#].*)?$/i;

/** Pulls a 4-character room code out of a code or an invite link. */
export function parseRoomCode(text: string): string | null {
  const m = text.trim().match(ROOM_INPUT);
  return m ? m[1].toLowerCase() : null;
}

/**
 * Four boxes for a room code. Typing advances, Backspace goes back, arrows move,
 * and pasting a code or an invite link fills every box. Calls onComplete when full.
 */
export function CodeInput({ value, onChange, onComplete, invalid, describedBy }: {
  value: string;
  onChange: (code: string) => void;
  onComplete: (code: string) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const chars = value.padEnd(4, ' ').slice(0, 4).split('');
  const focus = (i: number) => boxes.current[Math.max(0, Math.min(3, i))]?.focus();

  const setAt = (i: number, ch: string) => {
    const next = chars.map((c, j) => (j === i ? ch : c)).join('').replace(/\s+$/, '');
    onChange(next);
    if (next.length === 4 && !next.includes(' ')) onComplete(next.toLowerCase());
  };

  return (
    <div className="grid grid-cols-4 gap-2.5" role="group" aria-label="Room code" aria-describedby={describedBy}>
      {chars.map((ch, i) => (
        <input
          key={i}
          ref={el => { boxes.current[i] = el; }}
          className={`code-box ${ch.trim() ? 'is-filled' : ''}`}
          aria-label={`Room code character ${i + 1} of 4`}
          aria-invalid={invalid || undefined}
          inputMode="text" autoComplete="off" autoCapitalize="characters" spellCheck={false}
          maxLength={1}
          value={ch.trim()}
          onFocus={e => e.currentTarget.select()}
          onChange={e => {
            const v = e.target.value.replace(/[^a-z0-9]/gi, '').slice(-1);
            if (!v) return;
            setAt(i, v.toLowerCase());
            focus(i + 1);
          }}
          onKeyDown={e => {
            if (e.key === 'Backspace') {
              e.preventDefault();
              if (ch.trim()) setAt(i, ' ');
              else { focus(i - 1); setAt(Math.max(0, i - 1), ' '); }
            } else if (e.key === 'ArrowLeft') { e.preventDefault(); focus(i - 1); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); focus(i + 1); }
            else if (e.key === 'Enter' && value.length === 4) onComplete(value.toLowerCase());
          }}
          onPaste={e => {
            const text = e.clipboardData.getData('text');
            const code = parseRoomCode(text) || text.replace(/[^a-z0-9]/gi, '').slice(0, 4).toLowerCase();
            if (!code) return;
            e.preventDefault();
            onChange(code);
            focus(code.length);
            if (code.length === 4) onComplete(code);
          }}
        />
      ))}
    </div>
  );
}
