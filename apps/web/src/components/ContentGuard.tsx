"use client";

import { useEffect } from 'react';

/**
 * Light protection for the interface itself: no right-click / long-press menu, no
 * copying of interface text and no dragging out the logo. Things people share stay
 * fully usable: text boxes, chat messages, file names, links and anything marked
 * `.selectable` (see globals.css for the matching selection rules).
 */
const ALLOWED = 'input, textarea, [contenteditable="true"], .selectable, .msg-text, a[href]';

const allowedTarget = (node: EventTarget | Node | null) => {
  const el = node instanceof Element ? node : (node as Node | null)?.parentElement;
  return !!el?.closest(ALLOWED);
};

export function ContentGuard() {
  useEffect(() => {
    const onMenu = (e: MouseEvent) => { if (!allowedTarget(e.target)) e.preventDefault(); };
    const onCopy = (e: ClipboardEvent) => {
      // Copy buttons, text selected inside a text box, and selected chat/file text are fine.
      const active = document.activeElement;
      if ((active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) && active.selectionStart !== active.selectionEnd) return;
      const sel = document.getSelection();
      if (!sel || sel.isCollapsed) return;
      if (allowedTarget(sel.anchorNode) && allowedTarget(sel.focusNode)) return;
      e.preventDefault();
    };
    const onDrag = (e: DragEvent) => {
      // Uploading by dropping files in is unaffected; this only stops dragging page images/logo out.
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest('svg, img') && !allowedTarget(el)) e.preventDefault();
    };
    document.addEventListener('contextmenu', onMenu);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCopy);
    document.addEventListener('dragstart', onDrag);
    return () => {
      document.removeEventListener('contextmenu', onMenu);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCopy);
      document.removeEventListener('dragstart', onDrag);
    };
  }, []);
  return null;
}
