import type { Decorator } from '@storybook/nextjs-vite';
import { expect, waitFor } from 'storybook/test';

import { showLinkPending } from './show-pending';

/** For stories: how much of an element shows, with its parents' opacity counted in. */
export const shownOpacity = (element: Element | null): number =>
  element ? Number(getComputedStyle(element).opacity) * shownOpacity(element.parentElement) : 1;

/**
 * Presses `link` and checks the mark on that person's アバター: the veil covers the whole
 * picture, and the ring is 40% as wide, in the middle. Nobody else is marked.
 */
export async function checkPendingAvatar(link: HTMLElement) {
  const person = link.closest('[data-nav-person]') as HTMLElement;
  const veil = person.querySelector('.link-pending-avatar') as HTMLElement;
  showLinkPending(link);
  await waitFor(() => expect(getComputedStyle(veil).opacity).toBe('1'));
  const circle = person.querySelector('[data-testid="talent-avatar"]')?.getBoundingClientRect();
  const { left, top, width, height } = veil.getBoundingClientRect();
  await expect([left, top, width, height]).toEqual([
    circle?.left,
    circle?.top,
    circle?.width,
    circle?.height,
  ]);
  const ring = getComputedStyle(veil, '::after');
  await expect(Number.parseFloat(ring.width)).toBeCloseTo(width * 0.4, 0);
  await expect(Number.parseFloat(ring.left)).toBeCloseTo(width * 0.3, 0);
  await expect(Number.parseFloat(ring.top)).toBeCloseTo(height * 0.3, 0);
  await expect(Number.parseFloat(ring.borderTopWidth)).toBeGreaterThanOrEqual(2);
  const marked = [...document.querySelectorAll('.link-pending-avatar')].filter(
    (other) => getComputedStyle(other).visibility === 'visible',
  );
  await expect(marked).toEqual([veil]);
  return person;
}

/** The page around the story dims as it does while the next one loads. */
export const inDimmedPage = {
  decorators: [
    (Story) => (
      <main>
        <div>
          <Story />
        </div>
      </main>
    ),
  ] satisfies Decorator[],
  beforeEach: () => {
    document.documentElement.setAttribute('data-nav-pending', '');
    return () => document.documentElement.removeAttribute('data-nav-pending');
  },
};
