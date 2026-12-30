'use client';

import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface HeaderMenu {
  open: boolean;
  /** Opens the menu: the header button's handler. */
  show: () => void;
  /** Closes it: the ×, the page behind, and every link in it. */
  close: () => void;
  /** The `<dialog>`'s `onClose`: the browser closed it (Escape, a phone's back gesture). */
  onClosed: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
  dialogRef: RefObject<HTMLDialogElement | null>;
  /** The first thing to focus in the menu: its ×. */
  closeRef: RefObject<HTMLButtonElement | null>;
}

// The server has no layout to wait for.
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * The header's menu, on a modal `<dialog>` (#636). The browser then keeps the page behind
 * it inert, closes it on Escape and draws it above everything, so none of that is
 * written here. This adds what `showModal` leaves out:
 *  - the page behind doesn't scroll, and doesn't move when its scrollbar goes
 *    (`html[data-menu-open]` in `globals.css`);
 *  - focus starts on the × and goes back to the button, also in Safari, where a click
 *    on a button doesn't focus it;
 *  - back and forward close it. A link closes it by its own click, not by the address
 *    changing: a link to the page shown changes nothing.
 */
export function useHeaderMenu(): HeaderMenu {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const onClosed = useCallback(() => {
    // `close` is told a moment late: by then the menu may be open again.
    if (!dialogRef.current?.open) setOpen(false);
  }, []);

  // After React has taken `inert` off the dialog, and before the browser paints.
  useBrowserLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) {
      // Not in the cleanup below: React puts the focus back where it was after one.
      if (wasOpen.current) triggerRef.current?.focus({ preventScroll: true });
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    const root = document.documentElement;
    root.style.setProperty('--hs-scrollbar', `${window.innerWidth - root.clientWidth}px`);
    root.setAttribute('data-menu-open', '');
    dialog.showModal();
    closeRef.current?.focus({ preventScroll: true });
    window.addEventListener('popstate', close);
    return () => {
      window.removeEventListener('popstate', close);
      dialog.close();
      root.removeAttribute('data-menu-open');
      root.style.removeProperty('--hs-scrollbar');
    };
  }, [open, close]);

  return { open, show, close, onClosed, triggerRef, dialogRef, closeRef };
}
