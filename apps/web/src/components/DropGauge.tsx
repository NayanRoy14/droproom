"use client";

import { useId } from 'react';

const DROP = 'M16 1.5C16 1.5 3.5 15.5 3.5 26.5a12.5 12.5 0 0 0 25 0C28.5 15.5 16 1.5 16 1.5Z';
// Two wave periods wide so translating by one period loops seamlessly.
const WAVE = 'M0 3Q4 0 8 3T16 3T24 3T32 3T40 3T48 3T56 3T64 3V44H0Z';

/**
 * The DropXYZ drop as a live gauge: the water level is how much of the room's
 * lifetime is left. Turns ember in the last 10%.
 */
export function DropGauge({ fraction, size = 36, label, className = '' }: {
  /** 0 (expired) … 1 (just created) */
  fraction: number;
  size?: number;
  /** Accessible description, e.g. "1 h 52 min left". */
  label?: string;
  className?: string;
}) {
  const id = useId().replace(/:/g, '');
  const f = Math.max(0, Math.min(1, fraction));
  const low = f < 0.1;
  // Water surface y: full drop spans y≈1.5 (top) … 39 (bottom).
  const top = 1.5 + (1 - f) * 36.5;
  return (
    <svg
      width={size * 0.8} height={size} viewBox="0 0 32 40" className={`drop-gauge shrink-0 ${low ? 'is-low' : ''} ${className}`}
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
    >
      <defs>
        <clipPath id={`drop-${id}`}><path d={DROP} /></clipPath>
      </defs>
      <path d={DROP} className="drop-gauge-shell" />
      <g clipPath={`url(#drop-${id})`}>
        <g transform={`translate(0 ${top - 3})`}>
          <path d={WAVE} className="drop-gauge-water" />
        </g>
      </g>
      <path d={DROP} className="drop-gauge-rim" />
      <ellipse cx="11.5" cy="22" rx="2" ry="4.5" className="drop-gauge-glint" transform="rotate(18 11.5 22)" />
    </svg>
  );
}
