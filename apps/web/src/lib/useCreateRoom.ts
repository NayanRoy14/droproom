"use client";

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from './config';
import { setPendingFiles } from './pendingUpload';
import { upsertRecentRoom } from './recentRooms';

/** Creates a room (optionally carrying files to upload) and opens it as host. */
export function useCreateRoom() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const createRoom = useCallback(async (files?: File[]) => {
    if (creating) return;
    setCreating(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/api/rooms`, { method: 'POST' });
      if (!res.ok) throw new Error();
      const { roomId, adminToken } = await res.json();
      localStorage.setItem(`dropxyz_admin_${roomId}`, adminToken);
      upsertRecentRoom({ id: roomId, isHost: true, lastAt: Date.now(), expiresAt: Date.now() + 2 * 3600_000 });
      if (files?.length) setPendingFiles(files);
      router.push(`/r/${roomId}`);
    } catch {
      setError('Couldn’t create a room. Check your connection and try again.');
      setCreating(false);
    }
  }, [creating, router]);

  return { createRoom, creating, error, clearError: () => setError('') };
}
