"use client";

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() || '').join('') || '?';
}

/** Neutral initials circle. `online` adds a small green dot. */
export function Avatar({ name, text, size = 32, online, accent = false }: {
  name: string;
  /** Exact characters instead of initials (e.g. a room code). */
  text?: string;
  size?: number;
  online?: boolean;
  /** Use the accent tint (for "you"). */
  accent?: boolean;
}) {
  return (
    <span className="avatar relative" aria-hidden
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38), ...(accent ? { background: 'var(--accent-soft)', color: 'var(--accent)' } : {}) }}>
      {text ?? initials(name)}
      {online && <span className="absolute -bottom-px -right-px w-2.5 h-2.5 rounded-full bg-[var(--success)] border-2 border-[var(--bg)]" />}
    </span>
  );
}
