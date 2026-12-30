import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// jsdom ships no `matchMedia`. framer-motion's `useReducedMotion` reads it, so the
// Trophy Case's motion island would throw when rendered under the jsdom "unit"
// project. Provide a minimal, no-reduced-motion stub (the Storybook browser project
// uses the real browser implementation).
if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
}

// jsdom has `<dialog>` but not its methods. Only what the menu's logic needs: the top
// layer, Escape and the inert page are the browser's, and the stories test those.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    if (!this.open) return;
    this.open = false;
    queueMicrotask(() => this.dispatchEvent(new Event('close')));
  };
}

// Next's compiler replaces `next/font` calls, and there is no compiler here. A test of the
// layout has a mock of its own for the site's font.
vi.mock('next/font/google', () => ({ Archivo: () => ({ className: 'archivo' }) }));
