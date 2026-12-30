'use client';

import {
  type MouseEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

export interface HeaderMenu {
  open: boolean;
  /** It has been closed, and may still be sliding out: nothing in it may be used. */
  leaving: boolean;
  /** The header button's `onClick`. */
  onOpenClick: (event: MouseEvent) => void;
  /** The ×'s `onClick`. */
  onCloseClick: (event: MouseEvent) => void;
  /** Closes it: the page behind, and every link in it. */
  close: () => void;
  /** The `<dialog>`'s `onClose`: the browser closed it (Escape, a phone's back gesture). */
  onClosed: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
  dialogRef: RefObject<HTMLDialogElement | null>;
  /** The first thing to focus in the menu: its ×. */
  closeRef: RefObject<HTMLButtonElement | null>;
}

/**
 * For a button that also opens or closes a `<dialog>` without React: the browser does it
 * by itself for a press before the page has hydrated. React's own types don't have these
 * attributes yet. A browser that doesn't know them leaves the button to React.
 */
export const dialogCommand = (dialogId: string, command: 'show-modal' | 'close') => ({
  commandfor: dialogId,
  command,
});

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
 *  - it closes when another page or view comes, which can be long after its link was
 *    pressed, with the menu opened again since. Back and forward close it at once. A link
 *    also closes it by its own click: a link to the page shown changes nothing.
 *
 * The buttons also have `dialogCommand`. Once React listens, it does the work alone, and
 * cancels the browser's; a menu the browser opened before that is taken over as it is.
 *
 * `address` is the page shown, its path and query, or null while the query isn't known.
 */
export function useHeaderMenu(address: string | null): HeaderMenu {
  const [state, setState] = useState<'untouched' | 'open' | 'closed'>('untouched');
  const open = state === 'open';
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const shown = useRef(address);

  const close = useCallback(() => setState((now) => (now === 'open' ? 'closed' : now)), []);
  const onOpenClick = useCallback((event: MouseEvent) => {
    event.preventDefault();
    setState('open');
  }, []);
  const onCloseClick = useCallback(
    (event: MouseEvent) => {
      event.preventDefault();
      close();
    },
    [close],
  );
  const onClosed = useCallback(() => {
    // `close` is told a moment late: by then the menu may be open again.
    if (!dialogRef.current?.open) close();
  }, [close]);

  useBrowserLayoutEffect(() => {
    if (dialogRef.current?.open) setState('open');
  }, []);

  useBrowserLayoutEffect(() => {
    const before = shown.current;
    shown.current = address;
    // Learning the query of the page already shown is not a new page.
    if (before !== null && before !== address) close();
  }, [address, close]);

  // After React has taken `inert` off the dialog, and before the browser paints.
  useBrowserLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (state === 'closed') {
      // Not in the cleanup below: React puts the focus back where it was after one.
      triggerRef.current?.focus({ preventScroll: true });
    }
    if (state !== 'open' || !dialog) return;
    const root = document.documentElement;
    root.style.setProperty('--hs-scrollbar', `${window.innerWidth - root.clientWidth}px`);
    root.setAttribute('data-menu-open', '');
    if (!dialog.open) {
      dialog.showModal();
      closeRef.current?.focus({ preventScroll: true });
    }
    window.addEventListener('popstate', close);
    return () => {
      window.removeEventListener('popstate', close);
      dialog.close();
      root.removeAttribute('data-menu-open');
      root.style.removeProperty('--hs-scrollbar');
    };
  }, [state, close]);

  return {
    open,
    leaving: state === 'closed',
    onOpenClick,
    onCloseClick,
    close,
    onClosed,
    triggerRef,
    dialogRef,
    closeRef,
  };
}
