"use client";

import { useEffect, useState } from 'react';
import { Copy, Check, Share2 } from 'lucide-react';
import { Modal } from './ui';
import { copyToClipboard } from '@/lib/browser';

interface QRCodeModalProps {
  roomId: string;
  isOpen: boolean;
  isHost?: boolean;
  onClose: () => void;
  autoJoin?: boolean;
}

export function QRCodeModal({ roomId, isOpen, onClose, autoJoin = false, isHost = true }: QRCodeModalProps) {
  const [svg, setSvg] = useState('');
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);
  const [copyError, setCopyError] = useState('');
  const [canShare, setCanShare] = useState(false);

  const cleanId = roomId.toLowerCase().trim();
  const roomUrl = typeof window !== 'undefined' ? `${window.location.origin}/r/${cleanId}` : `https://dropxyz.vercel.app/r/${cleanId}`;

  useEffect(() => { setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function'); }, []);

  useEffect(() => {
    if (!isOpen || svg) return;
    let cancelled = false;
    import('qrcode')
      .then(({ default: QRCode }) => QRCode.toString(roomUrl, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#111210', light: '#ffffff' } }))
      .then(out => { if (!cancelled) setSvg(out); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isOpen, roomUrl, svg]);

  async function copy(value: string, which: 'link' | 'code') {
    if (await copyToClipboard(value)) {
      setCopyError('');
      setCopied(which);
      setTimeout(() => setCopied(null), 1800);
    } else {
      setCopyError('Clipboard unavailable — select the link and copy it manually.');
    }
  }

  async function share() {
    try { await navigator.share({ title: 'Join my DropXYZ room', text: `Room code: ${cleanId.toUpperCase()}`, url: roomUrl }); } catch {}
  }

  return (
    <Modal open={isOpen} onClose={onClose} title="Share room" labelledBy="invite-title" maxWidth={380}>
      <div className="modal-body text-center">
        <div className="mx-auto w-[200px] h-[200px] p-3 rounded-2xl bg-white border border-[var(--line)] grid place-items-center">
          {svg
            ? <div className="w-full h-full [&>svg]:w-full [&>svg]:h-full" role="img" aria-label="QR code for the room link" dangerouslySetInnerHTML={{ __html: svg }} />
            : <span className="spinner text-[#111210]" />}
        </div>
        <p className="mt-3 text-[13px] text-[var(--muted)]">
          Scan with a phone camera to open the room.{' '}
          {autoJoin ? <span className="text-[var(--success)]">Anyone with the link joins instantly.</span> : (isHost ? 'You’ll approve each person.' : 'The host approves each person.')}
        </p>

        <div className="mt-5 text-left">
          <p className="eyebrow mb-1.5">Room code</p>
          <button type="button" onClick={() => copy(cleanId, 'code')} className="w-full flex items-center justify-between h-12 px-4 rounded-[12px] bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--line-strong)] transition-colors" title="Copy room code">
            <span className="mono text-[22px] font-semibold tracking-[0.25em] uppercase">{cleanId}</span>
            {copied === 'code' ? <Check size={17} className="text-[var(--success)]" /> : <Copy size={16} className="text-[var(--muted)]" />}
          </button>

          <p className="eyebrow mt-4 mb-1.5">Invite link</p>
          <input readOnly value={roomUrl} onFocus={e => e.currentTarget.select()} className="input mono h-11 text-[13px]" aria-label="Invite link" />
        </div>

        <div className={`mt-4 grid gap-2 ${canShare ? 'grid-cols-2' : ''}`}>
          <button type="button" data-autofocus onClick={() => copy(roomUrl, 'link')} className="btn btn-primary">
            {copied === 'link' ? <><Check size={16} /> Copied</> : <><Copy size={15} /> Copy link</>}
          </button>
          {canShare && <button type="button" onClick={share} className="btn btn-secondary"><Share2 size={15} /> Share</button>}
        </div>
        {copyError && <p role="alert" className="mt-3 text-[13px] text-[var(--danger)]">{copyError}</p>}
      </div>
    </Modal>
  );
}
