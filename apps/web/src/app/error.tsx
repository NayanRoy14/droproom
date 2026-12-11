"use client";

import { useEffect } from 'react';

/** Shown instead of a blank "Application error" if anything crashes in the browser. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
    // Code from a newer deploy: reload once to get it (guarded against loops).
    if (/ChunkLoadError|Loading chunk/.test(`${error?.name} ${error?.message}`)) {
      try {
        const last = Number(sessionStorage.getItem('dropxyz_stale_reload')) || 0;
        if (Date.now() - last < 15000) return;
        sessionStorage.setItem('dropxyz_stale_reload', String(Date.now()));
      } catch {}
      location.reload();
    }
  }, [error]);

  const resetAndReload = () => {
    // Clear only this site's saved lists (not admin tokens, so hosts keep their rooms).
    try {
      for (const key of Object.keys(localStorage)) {
        if (key === 'dropxyz_recent_rooms' || key === 'droproom_recent') localStorage.removeItem(key);
      }
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith('dropxyz_removed_')) sessionStorage.removeItem(key);
      }
    } catch {}
    // A full reload is intended here: it resets everything after a crash.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    location.href = '/';
  };

  return (
    <main className="min-h-[100dvh] flex flex-col items-center justify-center px-4 py-10 text-center">
      <h1 className="serif text-[28px] mb-2">Something went wrong</h1>
      <p className="text-[15px] text-[var(--muted)] max-w-sm mb-6">The page hit an error. Try again, or reset the rooms saved in this browser.</p>
      <div className="flex flex-col sm:flex-row gap-2 w-full max-w-xs sm:max-w-none sm:w-auto">
        <button type="button" className="btn btn-primary btn-lg" onClick={() => reset()}>Try again</button>
        <button type="button" className="btn btn-secondary btn-lg" onClick={resetAndReload}>Reset and reload</button>
      </div>
    </main>
  );
}
