"use client";

import { memo, useEffect, useState } from 'react';
import {
  FileText, Image as ImageIcon, FileCode, Archive, Music, Film, FileSpreadsheet,
  Download, Trash2, Smile, MessageSquareQuote, Inbox, MoreHorizontal,
} from 'lucide-react';
import type { FileMetadata, ReactionSummary } from '@droproom/shared';
import { formatBytes } from '@/lib/utils';
import { QUICK_EMOJIS, ReactionBar, timeAgo } from './shared';

const KINDS: Record<string, { icon: typeof FileText; color: string }> = {
  image: { icon: ImageIcon, color: '#0ea5e9' },
  video: { icon: Film, color: '#f43f5e' },
  audio: { icon: Music, color: '#a855f7' },
  archive: { icon: Archive, color: '#f59e0b' },
  code: { icon: FileCode, color: '#10b981' },
  sheet: { icon: FileSpreadsheet, color: '#22c55e' },
  doc: { icon: FileText, color: '#3b82f6' },
  other: { icon: FileText, color: '#8b8e87' },
};
const EXT: Record<string, keyof typeof KINDS> = {
  jpg: 'image', jpeg: 'image', png: 'image', gif: 'image', webp: 'image', svg: 'image', heic: 'image', avif: 'image',
  mp4: 'video', mov: 'video', webm: 'video', mkv: 'video', avi: 'video',
  mp3: 'audio', wav: 'audio', ogg: 'audio', m4a: 'audio', flac: 'audio',
  zip: 'archive', tar: 'archive', gz: 'archive', '7z': 'archive', rar: 'archive',
  js: 'code', ts: 'code', tsx: 'code', jsx: 'code', json: 'code', py: 'code', html: 'code', css: 'code', java: 'code', c: 'code', cpp: 'code', go: 'code', rs: 'code', ipynb: 'code',
  csv: 'sheet', xls: 'sheet', xlsx: 'sheet',
  pdf: 'doc', doc: 'doc', docx: 'doc', txt: 'doc', md: 'doc', ppt: 'doc', pptx: 'doc',
};

export function FileKindIcon({ name }: { name: string }) {
  const kind = KINDS[EXT[name.split('.').pop()?.toLowerCase() || ''] || 'other'];
  const Icon = kind.icon;
  return (
    <span className="file-icon" style={{ color: kind.color, background: `color-mix(in srgb, ${kind.color} 13%, transparent)` }}>
      <Icon size={19} />
    </span>
  );
}

interface FileListProps {
  files: FileMetadata[];
  sessionId: string | null;
  isAdmin: boolean;
  highlightedId: string | null;
  downloadingId: string | null;
  onDownload: (file: FileMetadata) => void;
  onDelete: (fileId: string) => void;
  onMention: (file: FileMetadata) => void;
  onReact: (fileId: string, emoji: string) => void;
  /** Narrow layout (sidebar): actions collapse into a menu at every width. */
  compact?: boolean;
}

export const FileList = memo(function FileList({
  files, sessionId, isAdmin, highlightedId, downloadingId, onDownload, onDelete, onMention, onReact, compact = false,
}: FileListProps) {
  // Classes for 'only in the menu layout' / 'only in the wide layout'.
  const menuOnly = compact ? '' : 'sm:hidden';
  const wideOnly = compact ? 'hidden' : 'max-sm:hidden';
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmDelete) return;
    const t = setTimeout(() => setConfirmDelete(null), 3500);
    return () => clearTimeout(t);
  }, [confirmDelete]);

  useEffect(() => {
    if (!pickerFor) return;
    const close = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.('[data-file-picker]')) setPickerFor(null); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [pickerFor]);

  if (files.length === 0) {
    return (
      <div className="flex flex-col items-center text-center py-12 px-4">
        <div className="w-12 h-12 rounded-2xl grid place-items-center bg-[var(--surface)] text-[var(--muted)] mb-3"><Inbox size={20} /></div>
        <p className="font-medium">No files yet</p>
        <p className="mt-1 text-[13px] text-[var(--muted)] max-w-[30ch]">Anything you share appears here for everyone in the room.</p>
      </div>
    );
  }

  const isMine = (r: ReactionSummary) => Boolean((sessionId && r.userIds.includes(sessionId)) || (isAdmin && r.userIds.includes('host')));

  return (
    <ul className="space-y-2">
      {files.map(file => {
        const canDelete = isAdmin || file.uploaderId === sessionId;
        const displayName = file.originalName.split('/').pop() || file.originalName;
        const folder = file.originalName.includes('/') ? file.originalName.slice(0, file.originalName.lastIndexOf('/')) : '';
        return (
          <li key={file.id} id={`item-${file.id}`} className={`file-row ${compact ? 'compact' : ''} relative animate-rise ${highlightedId === file.id ? "flash" : ""} ${pickerFor === file.id ? "z-10" : ""}`}>
            <FileKindIcon name={displayName} />
            <div className="min-w-0 flex-1">
              <p className="text-[14.5px] font-medium truncate" title={file.originalName}>{displayName}</p>
              <p className="text-[12.5px] text-[var(--muted)] truncate">
                <span className="mono">{formatBytes(file.size, 1)}</span>
                {' · '}{file.uploaderName}
                {file.createdAt ? ` · ${timeAgo(file.createdAt)}` : ''}
                {folder && <span className="text-[var(--faint)]"> · {folder}</span>}
              </p>
              {file.reactions && file.reactions.length > 0 && (
                <ReactionBar reactions={file.reactions} isMine={isMine} onToggle={emoji => onReact(file.id, emoji)} className="mt-1.5" />
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <div className="relative" data-file-picker>
                <button type="button" className={`icon-btn ${menuOnly} ${pickerFor === file.id ? 'is-active' : ''}`} aria-label={`More actions for ${displayName}`} aria-expanded={pickerFor === file.id}
                  onClick={() => setPickerFor(pickerFor === file.id ? null : file.id)}>
                  <MoreHorizontal size={18} />
                </button>
                <button type="button" className={`icon-btn ${wideOnly} ${pickerFor === file.id ? 'is-active' : ''}`} aria-label={`React to ${displayName}`} title="React" aria-expanded={pickerFor === file.id}
                  onClick={() => setPickerFor(pickerFor === file.id ? null : file.id)}>
                  <Smile size={17} />
                </button>
                {pickerFor === file.id && (
                  <div className="popover right-0 top-full mt-1.5 p-1 min-w-[230px]">
                    <div className="flex gap-0.5">
                      {QUICK_EMOJIS.map(emoji => (
                        <button key={emoji} type="button" className="flex-1 h-9 rounded-lg text-[18px] hover:bg-[var(--hover)]" aria-label={`React ${emoji}`}
                          onClick={() => { onReact(file.id, emoji); setPickerFor(null); }}>{emoji}</button>
                      ))}
                    </div>
                    <div className={`${menuOnly} border-t border-[var(--line)] mt-1 pt-1`}>
                      <button type="button" className="menu-item" onClick={() => { setPickerFor(null); onMention(file); }}>
                        <MessageSquareQuote size={16} className="text-[var(--muted)]" /> Mention in chat
                      </button>
                      {canDelete && (
                        <button type="button" className="menu-item is-danger" onClick={() => { setPickerFor(null); setConfirmDelete(file.id); }}>
                          <Trash2 size={16} /> Delete for everyone
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <button type="button" className={`icon-btn ${wideOnly}`} aria-label={`Mention ${displayName} in chat`} title="Mention in chat" onClick={() => onMention(file)}>
                <MessageSquareQuote size={17} />
              </button>
              {canDelete && (
                confirmDelete === file.id ? (
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => { setConfirmDelete(null); onDelete(file.id); }}>Delete?</button>
                ) : (
                  <button type="button" className={`icon-btn is-danger ${wideOnly}`} aria-label={`Delete ${displayName}`} title="Delete for everyone" onClick={() => setConfirmDelete(file.id)}>
                    <Trash2 size={17} />
                  </button>
                )
              )}
              <button type="button" className={`btn btn-secondary btn-sm ml-1 ${compact ? 'w-9 px-0' : 'max-sm:w-9 max-sm:px-0'}`} onClick={() => onDownload(file)} disabled={downloadingId === file.id} aria-label={`Download ${displayName}`} title="Download">
                {downloadingId === file.id ? <span className="spinner w-3.5 h-3.5" /> : <Download size={16} />}
                <span className={wideOnly}>Download</span>
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
});
