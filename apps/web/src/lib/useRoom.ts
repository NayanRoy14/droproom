"use client";

import { useState, useEffect, useRef, useCallback } from 'react';
import { ClientEvent, ServerEvent, Room, Participant, ChatMessage, FileMetadata, JoinRequest, ChatReference, RoomSettings } from '@droproom/shared';

import { API_URL } from '@/lib/config';
import { uid } from './browser';

export function useRoom(roomId: string, adminToken?: string, participantId?: string) {
  const [room, setRoom] = useState<Room | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [files, setFiles] = useState<FileMetadata[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  
  const [status, setStatus] = useState<'connecting' | 'connected' | 'disconnected' | 'rejected' | 'ended'>('connecting');
  const [rejectReason, setRejectReason] = useState('');
  const [joinRequired, setJoinRequired] = useState(false);
  const [lastError, setLastError] = useState<{ message: string; at: number } | null>(null);
  
  const cleanRoomId = roomId ? roomId.toLowerCase().trim() : '';

  const [sessionIdState, setSessionIdState] = useState<string | null>(() => {
    if (participantId) return participantId;
    if (typeof window !== 'undefined') {
      return sessionStorage.getItem(`dropxyz_session_${cleanRoomId}`) || null;
    }
    return null;
  });
  
  const ws = useRef<WebSocket | null>(null);
  const sessionId = useRef<string | null>(participantId || (typeof window !== 'undefined' ? sessionStorage.getItem(`dropxyz_session_${cleanRoomId}`) : null));
  const isEndedRef = useRef(false);
  const isRejectedRef = useRef(false);
  const reconnectTimerRef = useRef<any>(null);
  const lastSeenRef = useRef(0);
  const connectStartedRef = useRef(0);

  const connect = useCallback(() => {
    if (isEndedRef.current || isRejectedRef.current) return;
    if (!adminToken && typeof window !== 'undefined' && sessionStorage.getItem(`dropxyz_removed_${cleanRoomId}`)) {
      isRejectedRef.current = true;
      setRejectReason('The host removed you from this room.');
      setStatus('rejected');
      return;
    }
    if (ws.current) {
      ws.current.onclose = null;
      ws.current.close();
    }
    
    setStatus('connecting');
    
    let url = new URL(`${API_URL}/api/rooms/${cleanRoomId}/ws`);
    url.protocol = url.protocol.replace('http', 'ws');
    if (adminToken) url.searchParams.set('adminToken', adminToken);
    // Not admitted yet: send a random per-tab guest id so that, in rooms anyone can
    // join, repeated connections from this tab are recognised as the same guest.
    let pid = sessionId.current;
    if (!pid && !adminToken && typeof window !== 'undefined') {
      const key = `dropxyz_guest_${cleanRoomId}`;
      pid = sessionStorage.getItem(key);
      if (!pid) { pid = uid(); sessionStorage.setItem(key, pid); }
    }
    if (pid) url.searchParams.set('participantId', pid);
    
    const socket = new WebSocket(url.toString());
    ws.current = socket;
    connectStartedRef.current = Date.now();
    
    socket.onopen = () => {
      if (isEndedRef.current || isRejectedRef.current) {
        socket.close();
        return;
      }
      lastSeenRef.current = Date.now();
      setStatus('connected');
    };
    
    socket.onmessage = (event) => {
      lastSeenRef.current = Date.now();
      try {
        const data = JSON.parse(event.data) as ServerEvent;
        
        switch (data.type) {
          case 'ROOM_STATE':
            setRoom(data.payload.room);
            setParticipants(data.payload.participants);
            setMessages(data.payload.messages);
            setFiles(data.payload.files);
            if (data.payload.joinRequests) setJoinRequests(data.payload.joinRequests);
            setIsAdmin(data.payload.isAdmin);
            break;
          case 'ROOM_UPDATED':
            setRoom(r => (r ? { ...r, ...data.payload } : r));
            break;
          case 'JOIN_REQUIRED':
            setJoinRequired(true);
            break;
          case 'ERROR':
            setLastError({ message: data.payload?.message || 'Something went wrong.', at: Date.now() });
            break;
          case 'PARTICIPANT_JOINED':
            setParticipants(p => {
              const exists = p.find(x => x.id === data.payload.id);
              if (exists) return p.map(x => x.id === data.payload.id ? data.payload : x);
              return [...p, data.payload];
            });
            setJoinRequests(r => r.filter(x => x.id !== data.payload.id));
            break;
          case 'PARTICIPANT_LEFT':
            setParticipants(p => p.map(x => x.id === data.payload.participantId ? { ...x, status: 'offline' } : x));
            break;
          case 'PARTICIPANT_REMOVED':
            setParticipants(p => p.filter(x => x.id !== data.payload.participantId));
            break;
          case 'CHAT_MESSAGE':
            setMessages(m => [...m, data.payload]);
            break;
          case 'CHAT_DELETED':
            setMessages(m => m.filter(x => x.id !== data.payload.messageId));
            break;
          case 'REACTION_UPDATED':
            if (data.payload.itemType === 'message') {
              setMessages(msgs => msgs.map(m => m.id === data.payload.itemId ? { ...m, reactions: data.payload.reactions } : m));
            } else if (data.payload.itemType === 'file') {
              setFiles(fls => fls.map(f => f.id === data.payload.itemId ? { ...f, reactions: data.payload.reactions } : f));
            }
            break;
          case 'FILE_SHARED':
            setFiles(f => {
              const exists = f.find(x => x.id === data.payload.id);
              if (exists) return f.map(x => x.id === data.payload.id ? data.payload : x);
              return [data.payload, ...f];
            });
            break;
          case 'FILE_REMOVED':
            setFiles(f => f.filter(x => x.id !== data.payload.fileId));
            break;
          case 'JOIN_REQUEST_RECEIVED':
            setJoinRequests(r => {
              if (r.some(x => x.id === data.payload.id)) return r;
              return [...r, data.payload];
            });
            break;
          case 'JOIN_REQUEST_RESOLVED':
            setJoinRequests(r => r.filter(x => x.id !== data.payload.participantId));
            break;
          case 'JOIN_APPROVED':
            setJoinRequired(false);
            sessionId.current = data.payload.sessionId;
            setSessionIdState(data.payload.sessionId);
            if (typeof window !== 'undefined') {
              sessionStorage.setItem(`dropxyz_session_${cleanRoomId}`, data.payload.sessionId);
            }
            break;
          case 'JOIN_REJECTED':
            isRejectedRef.current = true;
            if (reconnectTimerRef.current) {
              clearTimeout(reconnectTimerRef.current);
              reconnectTimerRef.current = null;
            }
            if (typeof window !== 'undefined') {
              sessionStorage.removeItem(`dropxyz_session_${cleanRoomId}`);
              // Stay out after a reload if the host removed this person.
              if (data.payload.removed) sessionStorage.setItem(`dropxyz_removed_${cleanRoomId}`, '1');
            }
            setStatus('rejected');
            setRejectReason(data.payload.reason || 'Admin declined your request.');
            socket.close();
            break;
          case 'ROOM_ENDED':
            isEndedRef.current = true;
            if (reconnectTimerRef.current) {
              clearTimeout(reconnectTimerRef.current);
              reconnectTimerRef.current = null;
            }
            if (typeof window !== 'undefined') {
              sessionStorage.removeItem(`dropxyz_session_${cleanRoomId}`);
            }
            setStatus('ended');
            socket.close();
            break;
        }
      } catch (err) {
        console.error('Failed to parse websocket message', err);
      }
    };
    
    socket.onclose = async () => {
      if (isEndedRef.current || isRejectedRef.current) {
        return;
      }

      try {
        const res = await fetch(`${API_URL}/api/rooms/${cleanRoomId}/info`);
        if (res.status === 410 || res.status === 404) {
          isEndedRef.current = true;
          setStatus('ended');
          return;
        }
      } catch (e) {
        // Network offline or temporary glitch
      }

      if (isEndedRef.current || isRejectedRef.current) {
        return;
      }

      setStatus('disconnected');
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      reconnectTimerRef.current = setTimeout(connect, 2000);
    };
    
    return () => {
      socket.close();
    };
  }, [cleanRoomId, adminToken]);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (ws.current) {
        ws.current.onclose = null;
        ws.current.close();
      }
    };
  }, [connect]);

  // Detect connections that died silently (Wi-Fi drop, network switch, phone asleep):
  // heartbeat while open, react to the browser going offline/online, and re-check when
  // the tab becomes visible again. A dead socket is dropped and reopened right away.
  useEffect(() => {
    const reopen = (delay: number) => {
      if (isEndedRef.current || isRejectedRef.current) return;
      const s = ws.current;
      if (s) { s.onclose = null; s.onmessage = null; try { s.close(); } catch {} }
      ws.current = null;
      setStatus('disconnected');
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(connect, delay);
    };
    const probe = () => {
      const s = ws.current;
      if (!s || s.readyState !== WebSocket.OPEN) { if (s?.readyState !== WebSocket.CONNECTING) reopen(0); return; }
      const sentAt = Date.now();
      try { s.send('{"type":"PING"}'); } catch { reopen(0); return; }
      setTimeout(() => { if (ws.current === s && lastSeenRef.current < sentAt) reopen(0); }, 6000);
    };
    const beat = setInterval(() => {
      const s = ws.current;
      if (s && s.readyState === WebSocket.OPEN && document.visibilityState === 'visible') probe();
    }, 25_000);
    const onOffline = () => reopen(2000);
    const onOnline = () => { if (ws.current?.readyState !== WebSocket.OPEN) reopen(0); else probe(); };
    // A socket stuck "connecting" (seen on flaky mobile networks) is retried.
    const stuck = setInterval(() => {
      const s = ws.current;
      if (s && s.readyState === WebSocket.CONNECTING && Date.now() - connectStartedRef.current > 10_000) reopen(0);
    }, 3000);
    const onVisible = () => { if (document.visibilityState === 'visible') probe(); };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(beat);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      clearInterval(stuck);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [connect]);

  const sendEvent = useCallback((event: ClientEvent) => {
    if (ws.current && ws.current.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify(event));
      return true;
    }
    return false;
  }, []);

  const approveJoin = useCallback((participantId: string) => {
    setJoinRequests(r => r.filter(x => x.id !== participantId));
    sendEvent({ type: 'JOIN_APPROVE', payload: { participantId } });
  }, [sendEvent]);

  const rejectJoin = useCallback((participantId: string) => {
    setJoinRequests(r => r.filter(x => x.id !== participantId));
    sendEvent({ type: 'JOIN_REJECT', payload: { participantId } });
  }, [sendEvent]);

  const endRoom = useCallback(async () => {
    isEndedRef.current = true;
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    setStatus('ended');
    if (ws.current && ws.current.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({ type: 'END_ROOM' }));
    }
    try {
      const cleanRoomId = roomId ? roomId.toLowerCase().trim() : '';
      await fetch(`${API_URL}/api/rooms/${cleanRoomId}/end-room`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminToken })
      });
    } catch (e) {
      // Safe to ignore if connection reset or already closed
    }
    if (ws.current) {
      ws.current.close();
    }
  }, [roomId, adminToken]);

  const sendChatMessage = useCallback((message: string, replyTo?: ChatReference) => {
    return sendEvent({ type: 'CHAT_SEND', payload: { message, replyTo } });
  }, [sendEvent]);

  const deleteMessage = useCallback((messageId: string) => {
    sendEvent({ type: 'CHAT_DELETE', payload: { messageId } });
  }, [sendEvent]);

  const toggleReaction = useCallback((itemId: string, itemType: 'message' | 'file', emoji: string) => {
    sendEvent({ type: 'REACTION_TOGGLE', payload: { itemId, itemType, emoji } });
  }, [sendEvent]);

  const updateSettings = useCallback((settings: Partial<RoomSettings>) => {
    // Optimistic update; the server confirms with ROOM_UPDATED.
    setRoom(r => (r ? { ...r, ...settings } : r));
    return sendEvent({ type: 'ROOM_SETTINGS_UPDATE', payload: settings });
  }, [sendEvent]);

  const deleteFile = useCallback((fileId: string) => {
    sendEvent({ type: 'FILE_DELETE', payload: { fileId } });
  }, [sendEvent]);

  return {
    status,
    rejectReason,
    joinRequired,
    lastError,
    updateSettings,
    room,
    participants,
    messages,
    files,
    joinRequests,
    isAdmin,
    sessionId: sessionIdState || sessionId.current,
    sendEvent,
    sendChatMessage,
    deleteMessage,
    deleteFile,
    toggleReaction,
    approveJoin,
    rejectJoin,
    endRoom
  };
}
