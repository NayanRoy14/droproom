"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  Users, LogOut, X, Check, Upload, FolderOpen, MessageSquare, UserPlus, WifiOff, Clock, Ban, DoorClosed, Settings2, DoorOpen,
} from 'lucide-react';
import type { ChatMessage, ChatReference, FileMetadata, StorageStats } from '@droproom/shared';
import { MAX_ROOM_LIFETIME_MS } from '@droproom/shared';
import { useRoom } from '@/lib/useRoom';
import { API_URL } from '@/lib/config';
import { formatBytes } from '@/lib/utils';
import { filesFromDataTransfer } from '@/lib/dropFiles';
import { ChatComposer } from '@/components/ChatComposer';
import { FileUpload, type UploadSummary } from '@/components/FileUpload';
import { ThemeToggle } from '@/components/ThemeToggle';
import { DropLogo } from '@/components/DropLogo';
import { Modal, StatusScreen, useToasts } from '@/components/ui';
import { FileList } from '@/components/room/FileList';
import { MessageList } from '@/components/room/MessageList';
import { PeopleDrawer, PeopleList } from '@/components/room/PeopleDrawer';
import { RoomSettingsModal } from '@/components/room/RoomSettingsModal';

const QRCodeModal = dynamic(() => import('@/components/QRCodeModal').then(m => m.QRCodeModal), { ssr: false });

const ADMIN_KEYS = (id: string) => [`dropxyz_admin_${id}`, `droproom_admin_${id}`];

function readAdminToken(id: string, raw: string) {
  if (typeof window === 'undefined') return undefined;
  for (const key of [...ADMIN_KEYS(id), ...ADMIN_KEYS(raw)]) {
    const v = localStorage.getItem(key);
    if (v) return v;
  }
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

export default function RoomPage({ params }: { params: { id: string } }) {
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
  const [view, setView] = useState<'files' | 'chat'>('files');
  const [isWide, setIsWide] = useState(false);
  const [showPeople, setShowPeople] = useState(false);
  const [showEnd, setShowEnd] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [sideTab, setSideTab] = useState<'files' | 'people'>('files');
  const [uploads, setUploads] = useState<UploadSummary | null>(null);
  const [joinFormFallback, setJoinFormFallback] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ChatReference | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [droppedFiles, setDroppedFiles] = useState<File[] | null>(null);
  const [windowDragOver, setWindowDragOver] = useState(false);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [seenCount, setSeenCount] = useState<number | null>(null);
  const draft = useRef('');
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const dragDepth = useRef(0);
  const prevJoinCount = useRef(0);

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
  const chatVisible = isWide || view === 'chat';
  useEffect(() => {
    if (room && (seenCount === null || chatVisible)) setSeenCount(messages.length);
  }, [room, chatVisible, messages.length, seenCount]);
  const unread = seenCount === null ? 0 : Math.max(0, messages.length - seenCount);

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
  }, [room, status]);

  const focusComposer = useCallback(() => {
    setView('chat');
    requestAnimationFrame(() => chatInputRef.current?.focus());
  }, []);

  const handleReply = useCallback((msg: ChatMessage) => {
    setReplyingTo({ type: 'message', id: msg.id, name: msg.senderName, preview: msg.message.replace(/\s+/g, ' ').slice(0, 80) });
    focusComposer();
  }, [focusComposer]);

  const handleMention = useCallback((file: FileMetadata) => {
    setReplyingTo({ type: 'file', id: file.id, name: file.originalName.split('/').pop() || file.originalName, preview: formatBytes(file.size, 1) });
    focusComposer();
  }, [focusComposer]);

  // Files attached from the chat composer join the same upload queue; they show
  // up in the chat timeline once shared.
  const attachFiles = useCallback((picked: File[]) => setDroppedFiles(picked), []);

  const jumpTo = useCallback((type: 'message' | 'file', id: string) => {
    // A file appears in the chat timeline too; use that copy when chat is showing.
    const inChat = type === 'file' && chatVisible ? document.getElementById(`chat-file-${id}`) : null;
    if (type === 'file' && !inChat) { setView('files'); setSideTab('files'); }
    requestAnimationFrame(() => {
      const el = inChat || document.getElementById(`item-${id}`);
      if (!el) { pushToast(type === 'file' ? 'That file is no longer in the room.' : 'That message was deleted.'); return; }
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedId(id);
      setTimeout(() => setHighlightedId(null), 1500);
    });
  }, [pushToast, chatVisible, isWide]);

  const copyText = useCallback(async (text: string) => {
    try { await navigator.clipboard.writeText(text); return true; }
    catch { pushToast('Clipboard unavailable — select the text to copy it.', 'error'); return false; }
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
  const reactFile = useCallback((id: string, emoji: string) => handleReact(id, emoji, 'file'), [handleReact]);
  const removeParticipant = useCallback((id: string) => sendEvent({ type: 'REMOVE_PARTICIPANT', payload: { participantId: id } }), [sendEvent]);
  const closePeople = useCallback(() => setShowPeople(false), []);
  const closeInvite = useCallback(() => setShowInvite(false), []);
  const closeEnd = useCallback(() => setShowEnd(false), []);
  const closeSettings = useCallback(() => setShowSettings(false), []);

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
        Check the code <span className="mono uppercase text-[var(--fg)]">{normalizedId}</span> — or the room may have already closed.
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
  const timeLeft = (
    <span className={remaining < 10 * 60_000 ? 'text-[var(--warning)]' : ''} title={`Room and files are deleted at ${new Date(expiresAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`}>
      <span className="sm:hidden">{formatRemainingShort(remaining)}</span>
      <span className="max-sm:hidden">{formatRemaining(remaining)}</span>
    </span>
  );
  const openPeople = () => (isWide ? setSideTab('people') : setShowPeople(true));

  // The Files section stays mounted (only hidden) so running uploads keep their progress.
  const filesSection = (
    <div className="space-y-4">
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
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-[13px] font-semibold">Shared files <span className="text-[var(--muted)] font-normal">· {files.length}</span></h2>
          <span className="mono text-[12px] text-[var(--muted)]">{formatBytes(totalBytes, 1)} of 2.5 GB</span>
        </div>
      )}
      <FileList
        files={files}
        sessionId={sessionId}
        isAdmin={isAdmin}
        highlightedId={highlightedId}
        downloadingId={downloadingId}
        onDownload={handleDownload}
        onDelete={deleteFile}
        onMention={handleMention}
        onReact={reactFile}
        compact={isWide}
      />
    </div>
  );

  const roomBadges = (
    <>
      {isAdmin && <span className="badge">Host</span>}
      {room.autoJoin && (
        <span className="badge bg-[var(--success-soft)] text-[var(--success)]" title="Anyone with the link joins instantly">
          <DoorOpen size={12} className="mr-1" /> Open
        </span>
      )}
    </>
  );

  const sidebar = (
    <aside className="sidebar w-[340px] shrink-0 flex flex-col min-h-0" aria-label="Room">
      <div className="h-14 shrink-0 flex items-center justify-between px-3 border-b border-[var(--line)]">
        <a href="/" className="flex items-center gap-2 px-1.5 h-9 rounded-lg hover:bg-[var(--hover)] transition-colors" aria-label="DropXYZ home" title="DropXYZ home">
          <DropLogo size={22} /><span className="font-semibold tracking-tight">DropXYZ</span>
        </a>
        <ThemeToggle />
      </div>

      <div className="px-3 pt-3">
        <button type="button" onClick={() => setShowInvite(true)} className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--surface)] text-left transition-colors" title="Show invite">
          <span className="room-tile">{normalizedId.slice(0, 2)}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 font-semibold">Room <span className="mono uppercase tracking-[0.12em]">{normalizedId}</span></span>
            <span className="block text-[12.5px] text-[var(--muted)]">{memberCount} {memberCount === 1 ? 'member' : 'members'} · {onlineCount} online</span>
          </span>
        </button>
        <div className="flex flex-wrap gap-1.5 px-2 pt-1.5">{roomBadges}</div>
      </div>

      <div className="px-3 pt-3">
        <div className="seg" role="tablist" aria-label="Sidebar">
          <button type="button" role="tab" aria-selected={sideTab === 'files'} className="seg-btn" onClick={() => setSideTab('files')}>
            <FolderOpen size={15} /> Files <span className="seg-count">{files.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={sideTab === 'people'} className="seg-btn relative" onClick={() => setSideTab('people')}>
            <Users size={15} /> People <span className={`seg-count ${isAdmin && joinRequests.length ? 'is-unread' : ''}`}>{isAdmin && joinRequests.length ? joinRequests.length : onlineCount}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3">
        <div hidden={sideTab !== 'files'}>{filesSection}</div>
        <section hidden={sideTab !== 'people'} aria-labelledby="people-title">
          <h2 id="people-title" className="sr-only">People</h2>
          <PeopleList participants={participants} joinRequests={joinRequests} isAdmin={isAdmin} sessionId={sessionId}
            onApprove={approveJoin} onReject={rejectJoin} onRemove={removeParticipant} />
          <button type="button" onClick={() => setShowInvite(true)} className="btn btn-secondary btn-block mt-4"><UserPlus size={16} /> Invite people</button>
        </section>
      </div>
    </aside>
  );

  const conversationHeader = (
    <header className="shrink-0 border-b border-[var(--line)] bg-[var(--panel)] pt-[env(safe-area-inset-top)]">
      <div className="h-14 flex items-center gap-2 px-2 sm:px-4">
        {!isWide && (
          <a href="/" className="icon-btn shrink-0" aria-label="DropXYZ home" title="DropXYZ home"><DropLogo size={20} /></a>
        )}
        <button type="button" onClick={() => setShowInvite(true)} className="flex items-center gap-2.5 min-w-0 rounded-xl px-1.5 py-1 hover:bg-[var(--surface)] transition-colors text-left" title="Show invite">
          <span className="room-tile sm">{normalizedId.slice(0, 2)}</span>
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 font-semibold leading-tight text-[15px]">
              <span className="truncate">Room <span className="mono uppercase tracking-[0.12em]">{normalizedId}</span></span>
              {!isWide && <span className="max-sm:hidden flex gap-1">{roomBadges}</span>}
            </span>
            <span className="block text-[12px] text-[var(--muted)] leading-tight truncate">
              {room.autoJoin && !isWide && <span className="sm:hidden text-[var(--success)]">Open · </span>}{onlineCount} online · {timeLeft}
            </span>
          </span>
        </button>

        <div className="ml-auto flex items-center gap-0.5 sm:gap-1 shrink-0">
          {!isWide && <span className="max-[420px]:hidden"><ThemeToggle /></span>}
          {isAdmin && (
            <button type="button" onClick={() => setShowSettings(true)} className="icon-btn" aria-label="Room settings" title="Room settings">
              <Settings2 size={17} />
            </button>
          )}
          <button type="button" onClick={() => setShowInvite(true)} className="icon-btn" aria-label="Invite people" title="Invite people">
            <UserPlus size={17} />
          </button>
          <button type="button" onClick={openPeople} className="icon-btn relative" aria-label={`People: ${onlineCount} online${isAdmin && joinRequests.length ? `, ${joinRequests.length} waiting` : ''}`} title="People">
            <Users size={17} />
            {isAdmin && joinRequests.length > 0 && <span className="count-dot">{joinRequests.length}</span>}
          </button>
          {isAdmin ? (
            <button type="button" onClick={() => setShowEnd(true)} className="btn btn-danger-ghost btn-sm max-sm:w-9 max-sm:px-0" aria-label="End room" title="End room for everyone">
              <LogOut size={16} /><span className="max-sm:hidden">End</span>
            </button>
          ) : (
            <button type="button" onClick={() => router.push('/')} className="btn btn-ghost btn-sm max-sm:w-9 max-sm:px-0" aria-label="Leave room" title="Leave room">
              <LogOut size={16} /><span className="max-sm:hidden">Leave</span>
            </button>
          )}
        </div>
      </div>

      {!isWide && (
        <div className="px-3 pb-2.5">
          <div className="seg" role="tablist" aria-label="Room sections">
            <button type="button" role="tab" aria-selected={view === 'files'} className="seg-btn" onClick={() => setView('files')}>
              <FolderOpen size={16} /> Files <span className="seg-count">{files.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={view === 'chat'} className="seg-btn" onClick={() => setView('chat')}>
              <MessageSquare size={16} /> Chat <span className={`seg-count ${unread ? 'is-unread' : ''}`}>{unread || messages.length}</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );

  const chatPane = (
    <section aria-label="Chat" className={`flex-1 min-h-0 flex-col ${chatVisible ? 'flex' : 'hidden'}`}>
      <MessageList
        messages={messages}
        files={files}
        sessionId={sessionId}
        isAdmin={isAdmin}
        now={now}
        highlightedId={highlightedId}
        downloadingId={downloadingId}
        onReply={handleReply}
        onMentionFile={handleMention}
        onReact={reactMessage}
        onReactFile={reactFile}
        onDelete={deleteMessage}
        onDownload={handleDownload}
        onCopy={copyText}
        onJumpTo={jumpTo}
        visible={chatVisible}
      />
      {uploads && (uploads.active > 0 || uploads.failed > 0) && (
        <div className="mx-3 sm:mx-4 mb-1 px-3 py-2 rounded-xl bg-[var(--surface)] text-[12.5px] animate-rise" role="status" aria-live="polite">
          {uploads.active > 0 ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2"><span className="spinner w-3 h-3" /> Uploading {Math.min(uploads.total, uploads.total - uploads.active + 1)} of {uploads.total}</span>
                <span className="mono text-[var(--muted)]">{uploads.percent}%</span>
              </div>
              <div className="progress mt-1.5"><span style={{ width: `${uploads.percent}%` }} /></div>
            </>
          ) : (
            <button type="button" className="text-[var(--danger)] hover:underline" onClick={() => { setView('files'); setSideTab('files'); }}>
              {uploads.failed === 1 ? '1 upload failed' : `${uploads.failed} uploads failed`} — open Files to retry
            </button>
          )}
        </div>
      )}
      <ChatComposer
        draft={draft} chatInputRef={chatInputRef} replyingTo={replyingTo}
        onCancelReply={() => setReplyingTo(null)} onSend={sendChatMessage}
        onAttach={attachFiles} attachDisabled={storageDisabled}
      />
    </section>
  );

  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden">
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

      <div className="flex-1 min-h-0 flex">
        {isWide && sidebar}
        <main className="flex-1 min-w-0 flex flex-col">
          {conversationHeader}
          {!isWide && (
            <section aria-label="Files" className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4" hidden={view !== 'files'}>
              {filesSection}
            </section>
          )}
          {chatPane}
        </main>
      </div>

      {/* Join request card (host) */}
      {pendingReq && !showPeople && (
        <div role="alertdialog" aria-labelledby="join-req-title"
          className="fixed z-40 left-3 right-3 top-[calc(env(safe-area-inset-top)+64px)] sm:left-auto sm:right-5 sm:top-[72px] sm:w-[360px] card shadow-[var(--shadow-lg)] p-4 animate-rise">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-full grid place-items-center bg-[var(--accent-soft)] text-[var(--accent)] shrink-0"><UserPlus size={18} /></span>
            <div className="min-w-0 flex-1">
              <p id="join-req-title" className="font-semibold truncate">{pendingReq.displayName}</p>
              <p className="text-[13px] text-[var(--muted)]">wants to join{joinRequests.length > 1 ? ` · ${joinRequests.length - 1} more waiting` : ''}</p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => rejectJoin(pendingReq.id)} className="btn btn-secondary btn-sm h-9"><X size={15} /> Decline</button>
            <button type="button" onClick={() => approveJoin(pendingReq.id)} className="btn btn-accent btn-sm h-9"><Check size={15} /> Admit</button>
          </div>
        </div>
      )}

      <PeopleDrawer
        open={showPeople && !isWide}
        onClose={closePeople}
        participants={participants}
        joinRequests={joinRequests}
        isAdmin={isAdmin}
        sessionId={sessionId}
        onApprove={approveJoin}
        onReject={rejectJoin}
        onRemove={removeParticipant}
        onInvite={() => { setShowPeople(false); setShowInvite(true); }}
      />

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

      {showInvite && <QRCodeModal roomId={normalizedId} isOpen={showInvite} onClose={closeInvite} autoJoin={Boolean(room.autoJoin)} />}

      {isAdmin && <RoomSettingsModal open={showSettings} onClose={closeSettings} room={room} now={now} onChange={updateSettings} />}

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
