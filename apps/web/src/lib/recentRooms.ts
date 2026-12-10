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

function read(): RecentRoom[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]') as RecentRoom[];
    return Array.isArray(list) ? list : [];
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
