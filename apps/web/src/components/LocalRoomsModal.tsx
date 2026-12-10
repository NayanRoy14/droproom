"use client";

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ArrowRight, Wifi } from 'lucide-react';
import { API_URL } from '@/lib/config';
import { Modal } from './ui';

interface LocalRoom {
  roomId: string;
  createdAt: number;
  isLocal: boolean;
}

interface LocalRoomsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onJoinRoom: (roomId: string) => void;
  onCreateRoom: () => void;
}

function timeAgo(timestamp: number): string {
  const s = Math.max(1, Math.floor((Date.now() - timestamp) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)} h ago`;
}

export function LocalRoomsModal({ isOpen, onClose, onJoinRoom, onCreateRoom }: LocalRoomsModalProps) {
  const [rooms, setRooms] = useState<LocalRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const scan = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/api/rooms/local`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      setRooms(Array.isArray(data.rooms) ? data.rooms : []);
    } catch {
      setError('Couldn’t look for rooms. Check your connection and try again.');
      setRooms([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (isOpen) scan(); }, [isOpen, scan]);

  return (
    <Modal open={isOpen} onClose={onClose} title="Rooms on this network" labelledBy="local-rooms-title" maxWidth={440}>
      <div className="modal-body pt-1">
        <div className="flex items-center justify-between gap-3 mb-4">
          <p className="text-[13px] text-[var(--muted)]">Rooms created from your current network.</p>
          <button type="button" onClick={scan} disabled={loading} className="btn btn-ghost btn-sm shrink-0" aria-label="Scan again">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        {loading && rooms.length === 0 ? (
          <div className="space-y-2" aria-busy="true" aria-label="Looking for rooms">
            {[0, 1].map(i => <div key={i} className="h-[60px] rounded-[14px] bg-[var(--surface)] animate-pulse" />)}
          </div>
        ) : error ? (
          <div className="alert alert-danger">{error}</div>
        ) : rooms.length === 0 ? (
          <div className="py-8 px-4 text-center rounded-[14px] border border-dashed border-[var(--line-strong)]">
            <div className="mx-auto mb-3 w-10 h-10 rounded-xl grid place-items-center bg-[var(--surface)] text-[var(--muted)]"><Wifi size={18} /></div>
            <p className="font-medium">No rooms nearby</p>
            <p className="mt-1 text-[13px] text-[var(--muted)]">Rooms made on this network will appear here.</p>
            <button type="button" onClick={() => { onClose(); onCreateRoom(); }} className="btn btn-primary btn-sm mt-4">
              Create a room
            </button>
          </div>
        ) : (
          <ul className="space-y-2 max-h-[320px] overflow-y-auto">
            {rooms.map(room => (
              <li key={room.roomId}>
                <button
                  type="button"
                  onClick={() => { onClose(); onJoinRoom(room.roomId); }}
                  className="file-row w-full text-left"
                >
                  <span className="live-dot ml-1" />
                  <span className="flex-1 min-w-0">
                    <span className="mono font-semibold text-[15px] tracking-wider uppercase">{room.roomId}</span>
                    <span className="block text-[12.5px] text-[var(--muted)]">Opened {timeAgo(room.createdAt)}</span>
                  </span>
                  <span className="btn btn-secondary btn-sm pointer-events-none">Ask to join <ArrowRight size={14} /></span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
