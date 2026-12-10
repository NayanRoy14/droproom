"use client";

import { useRef, useState, type ReactNode } from 'react';
import { Upload } from 'lucide-react';
import { filesFromDataTransfer } from '@/lib/dropFiles';

/** Drop area + choose buttons; feeds the upload queue via onFiles. */
export function FilesPane({ hasFiles, disabled, onFiles, children, footer }: {
  hasFiles: boolean;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  /** Upload queue and file list. */
  children: ReactNode;
  footer?: ReactNode;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length) onFiles(files);
  };

  return (
    <div className="max-w-[860px] mx-auto w-full px-4 sm:px-8 py-6 space-y-5">
      <input ref={fileInput} type="file" multiple className="hidden" onChange={pick} aria-hidden tabIndex={-1} />
      <input ref={folderInput} type="file" multiple className="hidden" onChange={pick} aria-hidden tabIndex={-1} {...({ webkitdirectory: '', directory: '' } as object)} />

      {!disabled && (
        <div
          className={`dropzone ${hasFiles ? '' : 'is-empty'} ${over ? 'is-over' : ''}`}
          onDragOver={e => { e.preventDefault(); e.stopPropagation(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={async e => { e.preventDefault(); e.stopPropagation(); setOver(false); const f = await filesFromDataTransfer(e.dataTransfer); if (f.length) onFiles(f); }}
        >
          <span className={`grid place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)] shrink-0 ${hasFiles ? 'w-9 h-9' : 'w-12 h-12'}`}><Upload size={hasFiles ? 17 : 21} /></span>
          <div className={hasFiles ? 'flex-1 min-w-0' : ''}>
            <p className={hasFiles ? 'text-[14.5px]' : 'serif text-[24px]'}>{hasFiles ? 'Add more files' : 'Drop files here'}</p>
            <p className="text-[13.5px] text-[var(--muted)]">
              <span className="max-sm:hidden">or </span>
              <button type="button" className="text-[var(--accent)] font-medium hover:underline underline-offset-2" onClick={() => fileInput.current?.click()}>choose files</button>
              {' · '}
              <button type="button" className="text-[var(--accent)] font-medium hover:underline underline-offset-2" onClick={() => folderInput.current?.click()}>a folder</button>
              <span className="max-sm:hidden"> — up to 1 GB each</span>
            </p>
          </div>
        </div>
      )}

      {children}
      {footer}
    </div>
  );
}
