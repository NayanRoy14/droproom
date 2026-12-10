"use client";

import { useState, useCallback, useRef, useEffect } from 'react';
import { Upload, X, Check, AlertCircle } from 'lucide-react';
import { API_URL } from '@/lib/config';
import { formatBytes } from '@/lib/utils';
import { filesFromDataTransfer } from '@/lib/dropFiles';

const MAX_FILE_SIZE = 1024 * 1024 * 1024; // 1 GB
const MAX_ROOM_STORAGE = 2.5 * 1024 * 1024 * 1024; // 2.5 GB

export interface UploadQueueItem {
  id: string;
  file: File;
  name: string;
  size: number;
  progress: number;
  status: 'queued' | 'uploading' | 'completed' | 'error' | 'cancelled';
  error?: string;
  canRetry?: boolean;
  xhr?: XMLHttpRequest;
}

export interface UploadSummary {
  /** Files still uploading or waiting. */
  active: number;
  /** Files in the current batch (excluding removed ones). */
  total: number;
  /** Overall progress of the batch, 0–100, weighted by size. */
  percent: number;
  failed: number;
}

interface FileUploadProps {
  roomId: string;
  sessionId: string;
  onUploadComplete: () => void;
  externalFiles?: File[] | null;
  onClearExternalFiles?: () => void;
  existingTotalBytes?: number;
  storageDisabled?: boolean;
  /** Reports batch progress so other views (e.g. the chat) can show it. */
  onProgress?: (summary: UploadSummary | null) => void;
}

export function FileUpload({ 
  roomId, 
  sessionId, 
  onUploadComplete,
  externalFiles,
  onClearExternalFiles,
  existingTotalBytes = 0,
  storageDisabled = false,
  onProgress,
}: FileUploadProps) {
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);

  useEffect(() => {
    if (!onProgress) return;
    const live = queue.filter(i => i.status !== 'cancelled');
    if (!live.length) { onProgress(null); return; }
    const active = live.filter(i => i.status === 'uploading' || i.status === 'queued').length;
    const failed = live.filter(i => i.status === 'error').length;
    const counted = live.filter(i => i.status !== 'error');
    const bytes = counted.reduce((a, i) => a + i.size, 0);
    const done = counted.reduce((a, i) => a + i.size * (i.status === 'completed' ? 1 : i.progress / 100), 0);
    onProgress({ active, total: live.length, failed, percent: bytes ? Math.round((done / bytes) * 100) : 100 });
  }, [queue, onProgress]);
  const [dragOver, setDragOver] = useState(false);
  const [justCompletedCount, setJustCompletedCount] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<UploadQueueItem[]>([]);
  queueRef.current = queue;
  const startingRef = useRef<Set<string>>(new Set());

  const addFilesToQueue = useCallback((files: File[]) => {
    if (!files.length || storageDisabled) return;

    let cumulativeTotal = existingTotalBytes + queueRef.current.reduce((acc, item) => acc + (item.status === 'queued' || item.status === 'uploading' ? item.size : 0), 0);

    const newItems: UploadQueueItem[] = files.map((file) => {
      const isOversized = file.size > MAX_FILE_SIZE;
      const exceedsRoomQuota = cumulativeTotal + file.size > MAX_ROOM_STORAGE;
      if (!isOversized && !exceedsRoomQuota) {
        cumulativeTotal += file.size;
      }
      const displayName = (file as any).webkitRelativePath || file.name;
      
      let errorMsg: string | undefined;
      if (isOversized) {
        errorMsg = 'Exceeds 1 GB max size';
      } else if (exceedsRoomQuota) {
        errorMsg = 'Exceeds 2.5 GB room quota';
      }

      return {
        id: crypto.randomUUID(),
        file,
        name: displayName,
        size: file.size,
        progress: 0,
        status: (isOversized || exceedsRoomQuota) ? 'error' : 'queued',
        error: errorMsg,
        canRetry: exceedsRoomQuota && !isOversized,
      };
    });

    setQueue((prev) => [...prev, ...newItems]);
  }, [existingTotalBytes, storageDisabled]);

  // Process incoming files from external drag-and-drop
  useEffect(() => {
    if (externalFiles && externalFiles.length > 0) {
      if (!storageDisabled) {
        addFilesToQueue(externalFiles);
      }
      onClearExternalFiles?.();
    }
  }, [externalFiles, onClearExternalFiles, addFilesToQueue, storageDisabled]);

  const startUpload = useCallback(async (itemId: string, file: File, name: string) => {
    setQueue((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, status: 'uploading' } : item))
    );

    let canRetry = true;
    let activeReservationId: string | undefined;
    let activeFileId: string | undefined;

    try {
      const adminToken =
        localStorage.getItem(`dropxyz_admin_${roomId}`) ||
        localStorage.getItem(`droproom_admin_${roomId}`);

      // 1. Authorize & generate presigned URL (atomic global storage reservation)
      const res = await fetch(`${API_URL}/api/rooms/${roomId}/upload-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: name,
          size: file.size,
          mimeType: file.type || 'application/octet-stream',
          sessionId,
          adminToken,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        canRetry = res.status >= 500 || res.status === 429 || res.status === 408;
        if (res.status === 507 || errorData?.code === 'STORAGE_LIMIT_REACHED') {
          throw new Error('File sharing is temporarily unavailable (storage safety limit reached)');
        }
        throw new Error(errorData?.error || 'Failed to authorize upload');
      }

      const { uploadUrl, fileId, reservationId, objectKey } = await res.json();
      activeFileId = fileId;
      activeReservationId = reservationId;

      // 2. Direct PUT upload to Cloudflare R2
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();

        setQueue((prev) =>
          prev.map((item) => (item.id === itemId ? { ...item, xhr } : item))
        );

        xhr.open('PUT', uploadUrl);
        xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            const percent = Math.round((e.loaded / e.total) * 100);
            setQueue((prev) =>
              prev.map((item) => (item.id === itemId ? { ...item, progress: percent } : item))
            );
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            reject(new Error(`Upload failed (${xhr.status})`));
          }
        };

        xhr.onerror = () => reject(new Error('Network error during upload'));
        xhr.onabort = () => reject(new Error('Upload cancelled'));
        xhr.send(file);
      });

      // 3. Register file completion with authoritative R2 verification
      // A lost confirmation may already have registered the file.
      canRetry = false;
      const completeRes = await fetch(`${API_URL}/api/rooms/${roomId}/file-complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileId,
          reservationId,
          objectKey,
          originalName: name,
          size: file.size,
          mimeType: file.type || 'application/octet-stream',
          participantId: sessionId || (adminToken ? 'admin' : 'anonymous'),
          adminToken,
          sessionId,
        }),
      });

      if (!completeRes.ok) {
        const errJson = await completeRes.json().catch(() => null);
        throw new Error(errJson?.error || 'Failed to complete upload verification');
      }

      setQueue((prev) =>
        prev.map((item) =>
          item.id === itemId ? { ...item, status: 'completed', progress: 100, xhr: undefined } : item
        )
      );

      onUploadComplete();
    } catch (e: any) {
      if (activeFileId || activeReservationId) {
        try {
          await fetch(`${API_URL}/api/rooms/${roomId}/upload-cancel`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileId: activeFileId, reservationId: activeReservationId }),
          });
        } catch (cancelErr) {}
      }

      if (e.message === 'Upload cancelled') {
        setQueue((prev) => prev.filter((item) => item.id !== itemId));
      } else {
        setQueue((prev) =>
          prev.map((item) =>
            item.id === itemId
              ? { ...item, status: 'error', error: !canRetry && e instanceof TypeError ? 'Confirmation lost. Check the shared files list.' : e.message || 'Upload failed', canRetry, xhr: undefined }
              : item
          )
        );
      }
    } finally {
      startingRef.current.delete(itemId);
    }
  }, [roomId, sessionId, onUploadComplete]);

  // Worker loop for concurrent uploads
  useEffect(() => {
    const activeUploads = queue.filter((item) => item.status === 'uploading');
    const queuedItems = queue.filter(
      (item) => item.status === 'queued' && !startingRef.current.has(item.id)
    );

    // Run up to 2 uploads concurrently
    const availableSlots = 2 - activeUploads.length;
    if (availableSlots > 0 && queuedItems.length > 0) {
      const toStart = queuedItems.slice(0, availableSlots);
      toStart.forEach((item) => {
        startingRef.current.add(item.id);
        startUpload(item.id, item.file, item.name);
      });
    }

    // Check if entire non-empty batch just completed
    const nonErrorItems = queue.filter((item) => item.status !== 'error' && item.status !== 'cancelled');
    if (
      nonErrorItems.length > 0 &&
      nonErrorItems.every((item) => item.status === 'completed') &&
      activeUploads.length === 0 &&
      queuedItems.length === 0
    ) {
      const count = nonErrorItems.length;
      setJustCompletedCount(count);
      const timer = setTimeout(() => {
        setQueue((prev) => prev.filter((item) => item.status !== 'completed'));
        setTimeout(() => setJustCompletedCount(null), 2500);
      }, 1200);
      return () => clearTimeout(timer);
    }
  }, [queue, startUpload]);

  const retryUpload = (itemId: string) => {
    if (storageDisabled) return;
    setQueue(prev => {
      const pendingBytes = prev.reduce((sum, item) =>
        sum + (item.status === 'queued' || item.status === 'uploading' ? item.size : 0), 0);
      return prev.map(item => {
        if (item.id !== itemId || item.status !== 'error' || !item.canRetry) return item;
        if (existingTotalBytes + pendingBytes + item.size > MAX_ROOM_STORAGE) {
          return { ...item, error: 'Exceeds 2.5 GB room quota' };
        }
        return { ...item, status: 'queued', progress: 0, error: undefined, canRetry: undefined };
      });
    });
  };

  const cancelUpload = (itemId: string) => {
    startingRef.current.delete(itemId);
    const item = queueRef.current.find((x) => x.id === itemId);
    if (item?.xhr) {
      item.xhr.abort();
    }
    setQueue((prev) => prev.filter((x) => x.id !== itemId));
  };

  const cancelAll = () => {
    startingRef.current.clear();
    queueRef.current.forEach((item) => {
      if (item.xhr) item.xhr.abort();
    });
    setQueue([]);
  };

  const handleDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const dropped = await filesFromDataTransfer(e.dataTransfer);
    if (dropped.length > 0) addFilesToQueue(dropped);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      addFilesToQueue(Array.from(e.target.files));
      e.target.value = '';
    }
  };

  const activeOrQueued = queue.filter((item) => item.status === 'uploading' || item.status === 'queued');
  const completedCount = queue.filter((i) => i.status === 'completed').length;

  return (
    <div className="space-y-3">
      <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileInput} />
      <input ref={folderInputRef} type="file" {...({ webkitdirectory: '', directory: '' } as any)} multiple className="hidden" onChange={handleFileInput} />

      {storageDisabled ? (
        <div className="alert alert-warning">
          <AlertCircle size={16} className="shrink-0 mt-px" />
          <span>Uploads are paused because the service storage limit was reached. Existing files can still be downloaded.</span>
        </div>
      ) : (
        <div
          className={`dropzone ${dragOver ? 'is-over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <button type="button" onClick={() => fileInputRef.current?.click()} className="w-11 h-11 rounded-xl grid place-items-center bg-[var(--accent-soft)] text-[var(--accent)] shrink-0" aria-label="Choose files to upload">
            <Upload size={19} />
          </button>
          <div className="flex-1 min-w-0">
            <p className="text-[14.5px] font-medium">
              <span className="hidden md:inline">Drop files here or </span>
              <button type="button" onClick={() => fileInputRef.current?.click()} className="text-[var(--accent)] font-semibold hover:underline underline-offset-2">
                <span className="md:hidden">Choose files</span><span className="hidden md:inline">browse</span>
              </button>
              <span className="text-[var(--muted)] font-normal"> · </span>
              <button type="button" onClick={() => folderInputRef.current?.click()} className="text-[var(--muted)] hover:text-[var(--fg)] hover:underline underline-offset-2">folder</button>
            </p>
            <p className="text-[12.5px] text-[var(--muted)] mt-0.5">Up to 1 GB per file · 2.5 GB per room</p>
          </div>
        </div>
      )}

      {queue.length > 0 && (
        <div className="card p-3 animate-rise" aria-live="polite">
          <div className="flex items-center justify-between gap-2 px-1 pb-2">
            <p className="text-[13px] font-medium">
              {activeOrQueued.length > 0 ? `Uploading ${completedCount + 1 > queue.length ? queue.length : completedCount + 1} of ${queue.length}` : `${completedCount} of ${queue.length} uploaded`}
            </p>
            <button type="button" onClick={cancelAll} className="btn btn-ghost btn-sm h-7 px-2 text-[12.5px]">
              {activeOrQueued.length > 0 ? 'Cancel all' : 'Clear'}
            </button>
          </div>
          <ul className="space-y-1 max-h-52 overflow-y-auto">
            {queue.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-1 py-1.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[13.5px] truncate" title={item.name}>{item.name}</span>
                    <span className="mono text-[11.5px] text-[var(--muted)] shrink-0">
                      {item.status === 'uploading' ? `${item.progress}%` : item.status === 'queued' ? 'Waiting' : formatBytes(item.size, 1)}
                    </span>
                  </div>
                  {(item.status === 'uploading' || item.status === 'queued') && (
                    <div className="progress mt-1.5"><span style={{ width: `${item.progress}%` }} /></div>
                  )}
                  {item.status === 'error' && <p className="text-[12px] text-[var(--danger)] mt-0.5">{item.error || 'Upload failed'}</p>}
                </div>
                {item.status === 'completed' && <Check size={16} className="text-[var(--success)] shrink-0" aria-label="Uploaded" />}
                {item.status === 'error' && item.canRetry && (
                  <button type="button" disabled={storageDisabled} onClick={() => retryUpload(item.id)} className="btn btn-secondary btn-sm h-7 px-2.5 text-[12.5px]" aria-label={`Retry ${item.name}`}>
                    Retry
                  </button>
                )}
                {item.status !== 'completed' && (
                  <button type="button" onClick={() => cancelUpload(item.id)} className="icon-btn icon-btn-sm is-danger" aria-label={`Remove ${item.name}`} title="Remove">
                    <X size={15} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {justCompletedCount !== null && queue.length === 0 && (
        <p className="flex items-center gap-2 text-[13px] text-[var(--success)] px-1 animate-rise" role="status">
          <Check size={15} /> {justCompletedCount === 1 ? 'File shared with the room' : `${justCompletedCount} files shared with the room`}
        </p>
      )}
    </div>
  );
}
