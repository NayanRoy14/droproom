"use client";

import { memo, useEffect, useState } from 'react';
import { FileText, Image as ImageIcon, FileCode, Archive, Music, Film, FileSpreadsheet, Download, Trash2 } from 'lucide-react';
import type { FileMetadata } from '@droproom/shared';
import { formatBytes } from '@/lib/utils';
import { timeAgo } from './shared';

const EXT: Record<string, typeof FileText> = {
  jpg: ImageIcon, jpeg: ImageIcon, png: ImageIcon, gif: ImageIcon, webp: ImageIcon, svg: ImageIcon, heic: ImageIcon, avif: ImageIcon,
  mp4: Film, mov: Film, webm: Film, mkv: Film, mp3: Music, wav: Music, ogg: Music, m4a: Music, flac: Music,
  zip: Archive, tar: Archive, gz: Archive, '7z': Archive, rar: Archive,
  js: FileCode, ts: FileCode, tsx: FileCode, jsx: FileCode, json: FileCode, py: FileCode, html: FileCode, css: FileCode, ipynb: FileCode,
  csv: FileSpreadsheet, xls: FileSpreadsheet, xlsx: FileSpreadsheet,
};

export function FileKindIcon({ name }: { name: string }) {
  const Icon = EXT[name.split('.').pop()?.toLowerCase() || ''] || FileText;
  return <span className="file-icon"><Icon size={17} /></span>;
}

interface FileListProps {
  files: FileMetadata[];
  sessionId: string | null;
  isAdmin: boolean;
  highlightedId: string | null;
  downloadingId: string | null;
  onDownload: (file: FileMetadata) => void;
  onDelete: (fileId: string) => void;
}

export const FileList = memo(function FileList({ files, sessionId, isAdmin, highlightedId, downloadingId, onDownload, onDelete }: FileListProps) {
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(null), 3500);
    return () => clearTimeout(t);
  }, [confirm]);

  if (files.length === 0) return <p className="text-[13.5px] text-[var(--faint)] px-1">No files yet. Add some with the + button in the message box, or drop them anywhere.</p>;

  return (
    <ul className="-mx-1.5">
      {files.map(file => {
        const name = file.originalName.split('/').pop() || file.originalName;
        const canDelete = isAdmin || file.uploaderId === sessionId;
        return (
          <li key={file.id} id={`item-${file.id}`} className={`file-row ${highlightedId === file.id ? 'flash' : ''}`}>
            <FileKindIcon name={name} />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium truncate" title={file.originalName}>{name}</p>
              <p className="text-[12.5px] text-[var(--muted)] truncate"><span className="mono">{formatBytes(file.size, 1)}</span> · {file.uploaderName}{file.createdAt ? ` · ${timeAgo(file.createdAt)}` : ''}</p>
            </div>
            {canDelete && (confirm === file.id
              ? <button type="button" className="btn btn-sm btn-danger" onClick={() => { setConfirm(null); onDelete(file.id); }}>Delete?</button>
              : <button type="button" className="icon-btn icon-btn-sm is-danger" aria-label={`Delete ${name}`} title="Delete for everyone" onClick={() => setConfirm(file.id)}><Trash2 size={15} /></button>)}
            <button type="button" className="icon-btn icon-btn-sm" aria-label={`Download ${name}`} title="Download" disabled={downloadingId === file.id} onClick={() => onDownload(file)}>
              {downloadingId === file.id ? <span className="spinner w-3.5 h-3.5" /> : <Download size={15} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
});
