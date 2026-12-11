"use client";

import { useCallback, useEffect, useMemo, useRef, useState, use } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  X, Check, Upload, WifiOff, Clock, Ban, DoorClosed, LogOut, FolderOpen, MessageSquare, Users,
} from 'lucide-react';
import type { ChatMessage, ChatReference, FileMetadata, StorageStats } from '@droproom/shared';
import { MAX_ROOM_LIFETIME_MS } from '@droproom/shared';
import { useRoom } from '@/lib/useRoom';
import { API_URL } from '@/lib/config';
import { formatBytes } from '@/lib/utils';
import { filesFromDataTransfer } from '@/lib/dropFiles';
import { ChatComposer } from '@/components/ChatComposer';
import { FileUpload, type UploadSummary } from '@/components/FileUpload';
import { DropLogo } from '@/components/DropLogo';
import { takePendingFiles } from '@/lib/pendingUpload';
import { Modal, StatusScreen, useToasts } from '@/components/ui';
import { FileList } from '@/components/room/FileList';
import { MessageList } from '@/components/room/MessageList';
import { FilesPane } from '@/components/room/FilesPane';
import { ShareBar, HostSettings } from '@/components/room/ShareCard';
import { PeopleList } from '@/components/room/PeopleList';
import { upsertRecentRoom, removeRecentRoom } from '@/lib/recentRooms';
import { copyToClipboard } from '@/lib/browser';

const QRCodeModal = dynamic(() => import('@/components/QRCodeModal').then(m => m.QRCodeModal), { ssr: false });

const ADMIN_KEYS = (id: string) => [`dropxyz_admin_${id}`, `droproom_admin_${id}`];

function readAdminToken(id: string, raw: string) {
  if (typeof window === 'undefined') return undefined;
  try {
    for (const key of [...ADMIN_KEYS(id), ...ADMIN_KEYS(raw)]) {
      const v = localStorage.getItem(key);
      if (v) return v;
    }
  } catch {}
  return undefined;
}

function formatRemainingShort(ms: number) {
  if (ms <= 0) return 'Closing…';
  const m = Math.ceil(ms / 60_000);
  return m < 60 ? `${m}m left` : `${Math.floor(m / 60)}h ${m % 60}m left`;
}

function formatRemaining(ms: number) {
  if (ms <= 0) return 'Closing…';
  const m = Math.ceil(ms / 60_000);
  if (m < 60) return `${m} min left`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min left`;
}

function playChime() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
    osc.onended = () => ctx.close();
  } catch {}
}

export default function RoomPage(props: { params: Promise<{ id: string }> }) {
  const params = use(props.params);
  const router = useRouter();
  const normalizedId = (params.id || '').toLowerCase().trim();

  const [adminToken, setAdminToken] = useState<string | undefined>(() => readAdminToken(normalizedId, params.id));
  useEffect(() => {
    const stored = readAdminToken(normalizedId, params.id);
    if (stored && stored !== adminToken) setAdminToken(stored);
  }, [normalizedId, params.id, adminToken]);

  const {
    status, rejectReason, joinRequired, lastError, updateSettings, room, participants, messages, files, joinRequests,
    isAdmin, sessionId, sendEvent, sendChatMessage, deleteMessage, deleteFile, toggleReaction, approveJoin, rejectJoin, endRoom,
  } = useRoom(normalizedId, adminToken);

  const { push: pushToast, view: toastView } = useToasts();
  const [displayName, setDisplayName] = useState('');
  const [hasRequested, setHasRequested] = useState(false);
  const [tab, setTab] = useState<'files' | 'chat' | 'people'>('files');
  const [seenCount, setSeenCount] = useState<number | null>(null);
  const [isWide, setIsWide] = useState(false);
  const [showEnd, setShowEnd] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [uploads, setUploads] = useState<UploadSummary | null>(null);
  const [joinFormFallback, setJoinFormFallback] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ChatReference | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [droppedFiles, setDroppedFiles] = useState<File[] | null>(null);
  const [windowDragOver, setWindowDragOver] = useState(false);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const draft = useRef('');
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const dragDepth = useRef(0);
  const prevJoinCount = useRef(0);

  // Phones show one pane at a time (Files / Chat); wide screens show both.
  const setView = useCallback((v: 'files' | 'chat') => setTab(v), []);

  // Layout: side-by-side on large screens, tabs below that.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsWide(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  // Global storage health (only fetched once admitted).
  useEffect(() => {
    if (!room) return;
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch(`${API_URL}/api/storage-stats`);
        if (res.ok && alive) setStorageStats(await res.json());
      } catch {}
    };
    load();
    const t = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, [room]);
  const storageDisabled = storageStats?.state === 'CRITICAL' || storageStats?.state === 'HARD_LIMIT';

  // Unread chat badge for the tabbed (mobile) layout.

  // Chime for new join requests (host).
  useEffect(() => {
    if (isAdmin && joinRequests.length > prevJoinCount.current) playChime();
    prevJoinCount.current = joinRequests.length;
  }, [joinRequests.length, isAdmin]);

  // Window-wide drag & drop of files/folders.
  useEffect(() => {
    if (!room) return;
    const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types?.includes('Files'));
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth.current++; setWindowDragOver(true); };
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setWindowDragOver(false); };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = async (e: DragEvent) => {
      if (!hasFiles(e) || !e.dataTransfer) return;
      e.preventDefault();
      dragDepth.current = 0;
      setWindowDragOver(false);
      if (status !== 'connected') return;
      const dropped = await filesFromDataTransfer(e.dataTransfer);
      if (dropped.length) { setView('files'); setDroppedFiles(dropped); }
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [room, status, setView]);

  const chatVisible = isWide || tab === 'chat';
  useEffect(() => {
    if (room && (seenCount === null || chatVisible)) setSeenCount(messages.length);
  }, [room, chatVisible, messages.length, seenCount]);
  const unread = seenCount === null ? 0 : Math.max(0, messages.length - seenCount);

  const focusComposer = useCallback(() => {
    setView('chat');
    requestAnimationFrame(() => chatInputRef.current?.focus());
  }, [setView]);

  const handleReply = useCallback((msg: ChatMessage) => {
    setReplyingTo({ type: 'message', id: msg.id, name: msg.senderName, preview: msg.message.replace(/\s+/g, ' ').slice(0, 80) });
    focusComposer();
  }, [focusComposer]);


  // Files attached from the chat composer join the same upload queue; they show
  // up in the chat timeline once shared.
  const attachFiles = useCallback((picked: File[]) => setDroppedFiles(picked), []);

  const jumpTo = useCallback((type: 'message' | 'file', id: string) => {
    setView(type === 'file' ? 'files' : 'chat');
    requestAnimationFrame(() => {
      const el = document.getElementById(`item-${id}`);
      if (!el) { pushToast(type === 'file' ? 'That file is no longer in the room.' : 'That message was deleted.'); return; }
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedId(id);
      setTimeout(() => setHighlightedId(null), 1500);
    });
  }, [pushToast, setView]);

  const copyText = useCallback(async (text: string) => {
    if (await copyToClipboard(text)) { pushToast('Copied to clipboard'); return true; }
    pushToast('Clipboard unavailable — select the text to copy it.', 'error'); return false;
  }, [pushToast]);

  const handleDownload = useCallback(async (file: FileMetadata) => {
    setDownloadingId(file.id);
    try {
      const res = await fetch(`${API_URL}/api/rooms/${normalizedId}/download-url/${encodeURIComponent(file.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sessionId || (adminToken ? 'admin' : undefined), adminToken }),
      });
      if (!res.ok) throw new Error();
      const { downloadUrl } = await res.json();
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = file.originalName.split(/[/\\]/).pop() || file.originalName;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      pushToast(`Couldn’t download “${file.originalName.split('/').pop()}”. Try again.`, 'error');
    } finally {
      setDownloadingId(null);
    }
  }, [normalizedId, sessionId, adminToken, pushToast]);

  const handleReact = useCallback((id: string, emoji: string, type: 'message' | 'file') => toggleReaction(id, type, emoji), [toggleReaction]);
  const reactMessage = useCallback((id: string, emoji: string) => handleReact(id, emoji, 'message'), [handleReact]);
  const removeParticipant = useCallback((id: string) => sendEvent({ type: 'REMOVE_PARTICIPANT', payload: { participantId: id } }), [sendEvent]);
  const closeInvite = useCallback(() => setShowInvite(false), []);
  const closeEnd = useCallback(() => setShowEnd(false), []);

  // Files dropped on the home page: the host uploads them once the room is ready.
  useEffect(() => {
    if (!isAdmin || !room) return;
    const pending = takePendingFiles();
    if (pending) setDroppedFiles(pending);
  }, [isAdmin, room]);

  // Keep this room in "Your rooms" (this device only) with its latest activity.
  useEffect(() => {
    if (!room) return;
    const latest = [...messages.map(m => ({ ts: m.timestamp, text: `${m.senderId === sessionId || (isAdmin && m.senderId === 'host') ? 'You' : m.senderName}: ${m.message}` })),
      ...files.map(f => ({ ts: f.createdAt, text: `📎 ${f.originalName.split('/').pop()}` }))].sort((a, b) => b.ts - a.ts)[0];
    upsertRecentRoom({
      id: normalizedId, isHost: isAdmin,
      lastText: latest?.text.replace(/\s+/g, ' ').slice(0, 120),
      lastAt: latest?.ts || room.createdAt,
      expiresAt: room.expiresAt ?? room.createdAt + MAX_ROOM_LIFETIME_MS,
    });
  }, [room, messages, files, isAdmin, sessionId, normalizedId]);
  useEffect(() => {
    if (status === 'ended' || status === 'rejected') removeRecentRoom(normalizedId);
  }, [status, normalizedId]);

  // Server errors (e.g. a rejected setting) surface as toasts.
  useEffect(() => { if (lastError) pushToast(lastError.message, 'error'); }, [lastError, pushToast]);

  // Tell everyone when the host changes how long the room lasts or who can join.
  const prevSettings = useRef<{ extended?: boolean; autoJoin?: boolean } | null>(null);
  useEffect(() => {
    if (!room) return;
    const prev = prevSettings.current;
    prevSettings.current = { extended: room.extended, autoJoin: room.autoJoin };
    if (!prev || isAdmin) return;
    if (prev.extended !== room.extended) pushToast(room.extended ? 'The host extended this room to 24 hours.' : 'The host set this room back to 2 hours.');
    if (prev.autoJoin !== room.autoJoin) pushToast(room.autoJoin ? 'The host opened this room to anyone with the link.' : 'New people now need the host’s approval.');
  }, [room, isAdmin, pushToast]);

  // Guests let in automatically never typed a name; tell them what they're called.
  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current || !room || isAdmin || hasRequested) return;
    const me = participants.find(p => p.id === sessionId);
    if (!me) return;
    greeted.current = true;
    if (/^Guest \d+$/.test(me.displayName)) pushToast(`You joined as ${me.displayName}`);
  }, [room, isAdmin, hasRequested, participants, sessionId, pushToast]);

  // Older workers never send JOIN_REQUIRED; show the name form after a short wait.
  useEffect(() => {
    if (status !== 'connected' || room) return;
    const t = setTimeout(() => setJoinFormFallback(true), 2000);
    return () => clearTimeout(t);
  }, [status, room]);

  const totalBytes = useMemo(() => files.reduce((acc, f) => acc + f.size, 0), [files]);

  // ───────── Pre-room states ─────────
  const home = <button onClick={() => router.push('/')} className="btn btn-primary btn-lg btn-block">Back to DropXYZ</button>;

  if (status === 'ended' && !room) {
    return (
      <StatusScreen icon={<DoorClosed size={22} />} title="Room not found" actions={home}>
        Check the code <span className="selectable mono uppercase text-[var(--fg)]">{normalizedId}</span> — or the room may have already closed.
      </StatusScreen>
    );
  }
  if (status === 'ended') {
    return (
      <StatusScreen icon={<DoorClosed size={22} />} title="This room has closed" actions={home}>
        Its files and messages have been permanently deleted.
      </StatusScreen>
    );
  }
  if (status === 'rejected') {
    return (
      <StatusScreen icon={<Ban size={22} className="text-[var(--danger)]" />} title="You can’t join this room" actions={home}>
        {rejectReason || 'The host declined your request.'}
      </StatusScreen>
    );
  }
  if (!room) {
    if (status === 'connecting' || status === 'disconnected' || (!joinRequired && !joinFormFallback && !hasRequested)) {
      return (
        <main className="min-h-[100dvh] grid place-items-center">
          <div className="flex flex-col items-center gap-3 text-[var(--muted)] animate-fade" role="status">
            <span className="spinner w-5 h-5" />
            <span className="text-sm">{status === 'disconnected' ? 'Reconnecting' : 'Connecting to room'} <span className="mono uppercase text-[var(--fg)]">{normalizedId}</span>…</span>
          </div>
        </main>
      );
    }
    if (hasRequested) {
      return (
        <StatusScreen
          eyebrow={<>Room <span className="mono">{normalizedId.toUpperCase()}</span></>}
          icon={<span className="relative grid place-items-center"><span className="absolute w-3 h-3 rounded-full bg-[var(--accent)] animate-ping-soft" /><Clock size={22} /></span>}
          title="Waiting for the host"
        >
          We’ve asked the host to let you in, <strong className="text-[var(--fg)] font-medium">{displayName.trim()}</strong>. Keep this page open — you’ll enter automatically.
        </StatusScreen>
      );
    }
    return (
      <StatusScreen eyebrow={<>Room <span className="mono">{normalizedId.toUpperCase()}</span></>} title="Join this room">
        <p>Tell the host who you are. They’ll approve your request.</p>
        <form
          className="mt-5 space-y-2.5 text-left"
          onSubmit={e => {
            e.preventDefault();
            const name = displayName.trim();
            if (!name) return;
            if (sendEvent({ type: 'JOIN_REQUEST', payload: { displayName: name } })) setHasRequested(true);
            else pushToast('Still connecting — try again in a moment.', 'error');
          }}
        >
          <label htmlFor="display-name" className="sr-only">Your name</label>
          <input id="display-name" className="input" placeholder="Your name" value={displayName} onChange={e => setDisplayName(e.target.value)} autoFocus maxLength={32} autoComplete="nickname" />
          <button type="submit" disabled={!displayName.trim()} className="btn btn-primary btn-lg btn-block">Ask to join</button>
        </form>
        {toastView}
      </StatusScreen>
    );
  }

  // ───────── Room ─────────
  const onlineCount = participants.filter(p => p.status === 'online').length;
  const expiresAt = room.expiresAt ?? room.createdAt + MAX_ROOM_LIFETIME_MS;
  const remaining = expiresAt - now;
  const reconnecting = status !== 'connected';
  const pendingReq = isAdmin ? joinRequests[0] : undefined;
  const memberCount = participants.length;
  const remainingText = formatRemaining(remaining);

  const peopleList = (
    <PeopleList participants={participants} joinRequests={joinRequests} isAdmin={isAdmin} sessionId={sessionId}
      onApprove={approveJoin} onReject={rejectJoin} onRemove={removeParticipant} />
  );

  const filesPane = (
    <section aria-label="Files" className={`flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden py-4 ${!isWide && tab !== 'files' ? 'hidden' : ''}`}>
      <FilesPane hasFiles={files.length > 0} disabled={storageDisabled} onFiles={attachFiles}
        footer={files.length > 0 ? <p className="px-1 text-[12px] text-[var(--faint)] mono">{files.length} {files.length === 1 ? 'file' : 'files'} · {formatBytes(totalBytes, 1)} of 2.5 GB</p> : null}>
        <FileUpload
          roomId={normalizedId}
          sessionId={sessionId!}
          onUploadComplete={() => {}}
          externalFiles={droppedFiles}
          onClearExternalFiles={() => setDroppedFiles(null)}
          existingTotalBytes={totalBytes}
          storageDisabled={storageDisabled}
          onProgress={setUploads}
        />
        {files.length > 0 && (
          <FileList files={files} sessionId={sessionId} isAdmin={isAdmin} highlightedId={highlightedId} downloadingId={downloadingId}
            onDownload={handleDownload} onDelete={deleteFile} />
        )}
      </FilesPane>
    </section>
  );

  const chat = (
    <>
      <MessageList
        messages={messages}
        sessionId={sessionId}
        isAdmin={isAdmin}
        now={now}
        highlightedId={highlightedId}
        onReply={handleReply}
        onReact={reactMessage}
        onDelete={deleteMessage}
        onCopy={copyText}
        onJumpTo={jumpTo}
      />
      <ChatComposer draft={draft} chatInputRef={chatInputRef} replyingTo={replyingTo} onCancelReply={() => setReplyingTo(null)} onSend={sendChatMessage} connected={status === 'connected'} />
    </>
  );

  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden">
      <header className="shrink-0 border-b border-[var(--line)]" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
       <div className="room-col topbar gap-2 sm:gap-3">
        <Link href="/" className="home-link flex items-center gap-2 font-semibold shrink-0" aria-label="DropXYZ home"><DropLogo size={20} /><span className="max-lg:hidden">DropXYZ</span></Link>
        <span className="h-6 w-px bg-[var(--line)] max-sm:hidden" aria-hidden />
        <ShareBar roomId={normalizedId} onCopy={copyText} onQr={() => setShowInvite(true)} />
        <span className={`ml-auto h-9 shrink-0 inline-flex items-center gap-1.5 px-2 max-[359px]:px-0.5 rounded-lg text-[13px] whitespace-nowrap ${remaining < 10 * 60_000 ? 'text-[var(--warning)]' : 'text-[var(--muted)]'}`} title="Time until the room and its files are deleted">
          <Clock size={14} className="max-[359px]:hidden" /><span>{formatRemainingShort(remaining).replace(' left', '')}<span className="max-sm:hidden"> left</span></span>
        </span>
        {isAdmin
          ? <button type="button" className="btn btn-danger-ghost btn-sm h-9 shrink-0 max-sm:w-9 max-sm:px-0" onClick={() => setShowEnd(true)} aria-label="End room"><LogOut size={15} /><span className="max-sm:hidden">End room</span></button>
          : <button type="button" className="btn btn-ghost btn-sm h-9 shrink-0 max-sm:w-9 max-sm:px-0" onClick={() => router.push('/')} aria-label="Leave room"><LogOut size={15} /><span className="max-sm:hidden">Leave</span></button>}
       </div>
      </header>
      {isAdmin && <HostSettings room={room} now={now} onSettings={updateSettings} />}

      {reconnecting && (
        <div role="status" className="shrink-0 flex items-center justify-center gap-2 px-4 py-1.5 text-[13px] bg-[var(--warning-soft)] text-[var(--warning)]">
          <WifiOff size={14} /> Connection lost — reconnecting…
        </div>
      )}
      {isAdmin && storageStats?.state === 'WARNING' && (
        <div className="shrink-0 px-4 py-1.5 text-[12.5px] text-center bg-[var(--warning-soft)] text-[var(--warning)]">
          Service storage is filling up ({formatBytes(storageStats.totalTrackedBytes, 1)} of 8 GB used).
        </div>
      )}
      {/* On desktop the People card already shows requests with Admit/Decline. */}
      {pendingReq && !isWide && (
        <div role="alertdialog" aria-labelledby="join-req-title" className="shrink-0 border-b border-[var(--line)] bg-[var(--accent-soft)] animate-rise">
         <div className="room-col flex items-center gap-3 py-2">
          <p id="join-req-title" className="min-w-0 flex-1 text-[14px] truncate">
            <span className="font-medium">{pendingReq.displayName}</span> wants to join{joinRequests.length > 1 ? ` · ${joinRequests.length - 1} more waiting` : ''}
          </p>
          <button type="button" onClick={() => rejectJoin(pendingReq.id)} className="btn btn-ghost btn-sm"><X size={15} /> Decline</button>
          <button type="button" onClick={() => approveJoin(pendingReq.id)} className="btn btn-accent btn-sm"><Check size={15} /> Admit</button>
         </div>
        </div>
      )}

      {!isWide && (
        <div className="shrink-0 room-col pt-3">
          <div className="tabs" role="tablist" aria-label="Room">
            <button type="button" role="tab" className="tab" aria-selected={tab === 'files'} onClick={() => setTab('files')}>
              <FolderOpen size={15} /> Files {uploads?.active ? <span className="spinner w-3 h-3 text-[var(--accent)]" aria-label="Uploading" /> : <span className="tab-count">{files.length}</span>}
            </button>
            <button type="button" role="tab" className="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>
              <MessageSquare size={15} /> Chat <span className={`tab-count ${unread ? 'is-unread' : ''}`}>{unread || messages.length}</span>
            </button>
            <button type="button" role="tab" className="tab" aria-selected={tab === 'people'} onClick={() => setTab('people')}>
              <Users size={15} /> People <span className={`tab-count ${isAdmin && joinRequests.length ? 'is-unread' : ''}`}>{isAdmin && joinRequests.length ? joinRequests.length : onlineCount}</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 room-col flex gap-5">
        {filesPane}
        {isWide ? (
          <aside className="chat-panel my-4" aria-label="People and chat">
            <div className="shrink-0 max-h-[38%] overflow-y-auto p-4 border-b border-[var(--line)]">{peopleList}</div>
            <h2 className="shrink-0 px-4 pt-3 text-[13px] font-semibold">Chat</h2>
            <section aria-label="Chat" className="flex-1 min-h-0 flex flex-col">{chat}</section>
          </aside>
        ) : (
          <>
            <section aria-label="Chat" className={`flex-1 min-h-0 flex flex-col ${tab === 'chat' ? '' : 'hidden'}`}>{chat}</section>
            <section aria-label="People" tabIndex={0} className={`flex-1 min-h-0 overflow-y-auto py-4 ${tab === 'people' ? '' : 'hidden'}`}>{peopleList}</section>
          </>
        )}
      </div>

      <Modal open={showEnd} onClose={closeEnd} title="End this room?" labelledBy="end-title" maxWidth={380}>
        <div className="modal-body pt-2">
          <p className="text-sm text-[var(--muted)] leading-relaxed">
            Everyone will be removed, and all {files.length} {files.length === 1 ? 'file' : 'files'} and {messages.length} {messages.length === 1 ? 'message' : 'messages'} will be permanently deleted.
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" onClick={closeEnd} className="btn btn-secondary">Cancel</button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                setShowEnd(false);
                [...ADMIN_KEYS(normalizedId), ...ADMIN_KEYS(params.id)].forEach(k => localStorage.removeItem(k));
                await endRoom();
              }}
            >
              End room
            </button>
          </div>
        </div>
      </Modal>

      {showInvite && <QRCodeModal roomId={normalizedId} isOpen={showInvite} onClose={closeInvite} autoJoin={Boolean(room.autoJoin)} isHost={isAdmin} />}


      {windowDragOver && (
        <div className="fixed inset-0 z-[70] grid place-items-center p-6 bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] backdrop-blur-sm pointer-events-none animate-fade">
          <div className="flex flex-col items-center text-center gap-3 p-10 rounded-[28px] border-2 border-dashed border-[var(--accent)]">
            <span className="w-14 h-14 rounded-2xl grid place-items-center bg-[var(--accent)] text-[var(--accent-fg)]"><Upload size={24} /></span>
            <p className="text-xl font-semibold tracking-tight">Drop to share with the room</p>
            <p className="text-sm text-[var(--muted)]">Files and folders upload right away.</p>
          </div>
        </div>
      )}

      {toastView}
    </div>
  );
}
