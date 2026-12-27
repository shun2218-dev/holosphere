import type { MouseEvent } from 'react';

import {
  atTheSection,
  PENDING_SELECTOR,
  placementOf,
  SECTION_JUMP_KEY,
} from '@/components/ScrollToHash/ScrollToHash';

/** Stop following a section that is still being moved by loading content after this long. */
const MAX_FOLLOW_MS = 8000;

/** Ends the jump before this one, if it is still going. */
let stopFollowing: (() => void) | null = null;

/**
 * Scrolls to the section. When something above it loads on the way and moves it, scrolls
 * on to its new place, until the page has loaded. Any input from the reader ends this, and
 * so does the window leaving the section without one (a tap on the iOS status bar, a screen
 * reader, find in page): from then on, the window is theirs.
 */
function scrollTo(section: HTMLElement, page: HTMLElement) {
  stopFollowing?.();
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // Where the section is in the document, however far the window has scrolled.
  const place = () => section.getBoundingClientRect().top + window.scrollY;
  let aimedAt = 0;
  let arrived = false;

  const scroll = () => {
    aimedAt = place();
    // `scrollIntoView` keeps to the page's `scroll-padding-top`, as a plain link does.
    section.scrollIntoView({ behavior: reduce ? 'instant' : 'smooth', block: 'start' });
    arrived = atTheSection(placementOf(section));
  };
  const hasMoved = () => Math.abs(place() - aimedAt) >= 1;
  const onScroll = () => {
    if (atTheSection(placementOf(section))) {
      arrived = true;
      if (!page.querySelector(PENDING_SELECTOR)) stop();
    } else if (arrived && !hasMoved()) {
      stop();
    }
  };
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          // Next has hidden the page: it must not scroll when it shows again.
          if (section.getClientRects().length === 0) stop();
          else if (hasMoved()) scroll();
        });
  const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'popstate'] as const;
  const stop = () => {
    observer?.disconnect();
    window.clearTimeout(timer);
    for (const type of inputs) window.removeEventListener(type, stop);
    document.removeEventListener('scroll', onScroll);
    stopFollowing = null;
  };
  const timer = window.setTimeout(stop, MAX_FOLLOW_MS);
  for (const type of inputs) window.addEventListener(type, stop, { passive: true });
  document.addEventListener('scroll', onScroll, { passive: true });
  observer?.observe(page);
  stopFollowing = stop;

  scroll();
}

/**
 * What every link to a section of its own page does on a click (#548): scrolls there
 * smoothly, or at once with `prefers-reduced-motion`. In code, not with CSS
 * `scroll-behavior`, which would also slow down back, forward and focus.
 *
 * The rest is as after a plain `#id` link: the address gets the hash, back returns to
 * where the reader was, and the keyboard goes on from the section. A click meant for a
 * new tab, or to a section that isn't there, is left to the browser.
 *
 * It looks only in the link's own `<main>`: Next keeps the page you left in the
 * document, hidden, and its section can have the same id and come first (#404).
 */
export function jumpToSection(event: MouseEvent<HTMLAnchorElement>, id: string) {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const page = event.currentTarget.closest('main');
  const section = page?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`);
  if (!page || !section) return;
  event.preventDefault();

  // Before scrolling, so the entry left behind keeps the reader's place. Next adds its
  // own state to ours and learns the new address. A second jump to the same section
  // adds no entry, as with a plain link.
  const hash = `#${id}`;
  const state = { [SECTION_JUMP_KEY]: true };
  if (window.location.hash === hash) window.history.replaceState(state, '', hash);
  else window.history.pushState(state, '', hash);

  if (!section.hasAttribute('tabindex')) {
    section.setAttribute('tabindex', '-1');
    // Only a starting point for the keyboard: a plain link draws no ring there either.
    section.style.outline = 'none';
  }
  section.focus({ preventScroll: true });
  scrollTo(section, page);
}
