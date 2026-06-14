import '@testing-library/jest-dom/vitest';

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
