"use client";

/** Circular gradient avatar with initials; the color is stable per id. */
const PALETTE: [string, string][] = [
  ['#ff885e', '#ff516a'], ['#ffcd6a', '#ffa85c'], ['#82b1ff', '#665fff'], ['#a0de7e', '#54cb68'],
  ['#53edd6', '#28c9b7'], ['#72d5fd', '#2a9ef1'], ['#e0a2f3', '#d669ed'], ['#8ed1c6', '#3a9e94'],
];

// Readable name colors per palette slot: [on light bubbles, on dark bubbles].
const NAME: [string, string][] = [
  ['#c2372f', '#ff9a7a'], ['#9a5a00', '#ffcd6a'], ['#5b5bd6', '#9fb8ff'], ['#2e7d22', '#a0de7e'],
  ['#0d7468', '#53edd6'], ['#1670ad', '#72d5fd'], ['#a845c4', '#e0a2f3'], ['#2d7f75', '#8ed1c6'],
];

function slot(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % PALETTE.length;
}

export function avatarColors(id: string): [string, string] {
  return PALETTE[slot(id)];
}

export function nameColors(id: string): [string, string] {
  return NAME[slot(id)];
}

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() || '').join('') || '?';
}

export function Avatar({ id, name, text, size = 42, online, className = '' }: {
  id: string;
  name: string;
  /** Exact characters to show instead of initials (e.g. a room code). */
  text?: string;
  size?: number;
  online?: boolean;
  className?: string;
}) {
  const [a, b] = avatarColors(id);
  return (
    <span className={`relative inline-grid place-items-center shrink-0 rounded-full text-white font-semibold select-none ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: `linear-gradient(180deg, ${a}, ${b})` }}
      aria-hidden>
      {text ?? initials(name)}
      {online !== undefined && (
        <span className={`absolute bottom-0 right-0 rounded-full border-2 border-[var(--panel)] ${online ? 'bg-[#4fae4e]' : 'hidden'}`}
          style={{ width: Math.max(10, size * 0.28), height: Math.max(10, size * 0.28) }} />
      )}
    </span>
  );
}
