import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { InfoTooltip } from './InfoTooltip';

/** A stand-in for `window.visualViewport` that can be zoomed and scrolled. */
function fakeVisualViewport(offsetLeft: number, width: number) {
  const target = new EventTarget();
  return Object.assign(target, { offsetLeft, width });
}

/** Renders the tooltip with its trigger at `left` (client px) and opens it. */
function openAt(left: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ left, right: left + 20, top: 0, bottom: 20, width: 20, height: 20 }) as DOMRect,
  );
  render(<InfoTooltip label="About this">Details</InfoTooltip>);
  fireEvent.focus(screen.getByRole('button', { name: 'About this' }));
  const card = screen.getByRole('tooltip');
  const wrapper = card.parentElement as HTMLElement;
  return { card, wrapper };
}

describe('InfoTooltip placement (#361)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps the card inside the layout viewport when there is no visualViewport', () => {
    vi.stubGlobal('visualViewport', undefined);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(390);
    const { card, wrapper } = openAt(350);
    // 390 - 16 - 288 = 86: the card's left edge, 264px left of the trigger.
    expect(wrapper.style.left).toBe('-264px');
    expect(card.style.maxWidth).toBe('358px');
  });

  it('leaves the card at the trigger when it fits', () => {
    vi.stubGlobal('visualViewport', fakeVisualViewport(0, 1280));
    const { wrapper } = openAt(300);
    expect(wrapper.style.left).toBe('0px');
  });

  it('caps and places the card within the zoomed-in part after pinch-zoom', () => {
    // A 390px phone at 2x zoom, scrolled 100px right: 100..295 is visible.
    const zoom = fakeVisualViewport(100, 195);
    vi.stubGlobal('visualViewport', zoom);
    const { card, wrapper } = openAt(250);
    // Width 195 - 32 = 163; right edge at 295 - 16 = 279, so the left edge is 116.
    expect(card.style.maxWidth).toBe('163px');
    expect(wrapper.style.left).toBe('-134px');

    // Scrolling the zoomed view re-measures.
    act(() => {
      Object.assign(zoom, { offsetLeft: 0 });
      zoom.dispatchEvent(new Event('scroll'));
    });
    // Visible 0..195: left edge at 195 - 16 - 163 = 16.
    expect(wrapper.style.left).toBe('-234px');

    // Zooming out re-measures too.
    act(() => {
      Object.assign(zoom, { width: 390 });
      zoom.dispatchEvent(new Event('resize'));
    });
    expect(card.style.maxWidth).toBe('358px');
    expect(wrapper.style.left).toBe('-164px');
  });
});
