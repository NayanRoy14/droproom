// Rooms this device has hosted or joined, for the "Your rooms" list.
// Stored only in this browser; entries disappear once the room has expired.

export interface RecentRoom {
  id: string;
  isHost: boolean;
  lastText?: string;
  lastAt: number;
  expiresAt: number;
}

const KEY = 'dropxyz_recent_rooms';
const EVENT = 'dropxyz-recent-rooms';

// Data saved by older versions (or edited by hand) can be in any shape: keep only
// entries that look like a room, so a bad entry can never crash the page.
function clean(x: unknown): RecentRoom | null {
  if (!x || typeof x !== 'object') return null;
  const r = x as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.toLowerCase().trim() : '';
  if (!/^[a-z0-9]{4}$/.test(id)) return null;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    id,
    isHost: r.isHost === true,
    lastText: typeof r.lastText === 'string' ? r.lastText.slice(0, 120) : undefined,
    lastAt: num(r.lastAt, 0),
    expiresAt: num(r.expiresAt, 0),
  };
}

function read(): RecentRoom[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (!Array.isArray(list)) return [];
    const seen = new Set<string>();
    return list.map(clean).filter((r): r is RecentRoom => !!r && !seen.has(r.id) && !!seen.add(r.id));
  } catch {
    return [];
  }
}

function write(list: RecentRoom[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30)));
    window.dispatchEvent(new Event(EVENT));
  } catch {}
}

export function getRecentRooms(now = Date.now()): RecentRoom[] {
  return read().filter(r => r.expiresAt > now).sort((a, b) => b.lastAt - a.lastAt);
}

export function upsertRecentRoom(entry: Partial<RecentRoom> & { id: string }) {
  const list = read();
  const i = list.findIndex(r => r.id === entry.id);
  const merged = { ...(i >= 0 ? list[i] : { isHost: false, lastAt: Date.now(), expiresAt: Date.now() + 2 * 3600_000 }), ...entry } as RecentRoom;
  if (i >= 0) list[i] = merged; else list.unshift(merged);
  // Skip the write (and the re-render it triggers) when nothing changed.
  if (i >= 0 && JSON.stringify(read()[i]) === JSON.stringify(merged)) return;
  write(list);
}

export function removeRecentRoom(id: string) {
  write(read().filter(r => r.id !== id));
}

/** Subscribe to changes (this tab and others). */
export function onRecentRoomsChange(fn: () => void) {
  const storage = (e: StorageEvent) => { if (e.key === KEY) fn(); };
  window.addEventListener(EVENT, fn);
  window.addEventListener('storage', storage);
  return () => { window.removeEventListener(EVENT, fn); window.removeEventListener('storage', storage); };
}
