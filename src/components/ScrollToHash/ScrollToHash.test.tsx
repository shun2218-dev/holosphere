import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { hashTarget, ScrollToHash } from './ScrollToHash';

const IDS = ['songs', 'moments', 'collab'];

describe('hashTarget', () => {
  it('names a section the page has', () => {
    expect(hashTarget('#moments', IDS)).toBe('moments');
  });

  it('is null without a hash, for an empty one, or for an id the page has not', () => {
    expect(hashTarget('', IDS)).toBeNull();
    expect(hashTarget('#', IDS)).toBeNull();
    expect(hashTarget('#games', IDS)).toBeNull();
  });

  it('decodes the hash, and ignores one that cannot be decoded', () => {
    expect(hashTarget('#%6Doments', IDS)).toBe('moments');
    expect(hashTarget('#%E0%A4%A', IDS)).toBeNull();
  });
});

describe('ScrollToHash', () => {
  let scrolled: Array<{ id: string; options: ScrollIntoViewOptions | undefined }>;
  let reduceMotion: boolean;

  beforeEach(() => {
    vi.useFakeTimers();
    scrolled = [];
    reduceMotion = false;
    Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
      scrolled.push({ id: this.id, options: options as ScrollIntoViewOptions });
    };
    window.matchMedia = ((query: string) => ({
      matches: query.includes('reduce') && reduceMotion,
      media: query,
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState(null, '', '/');
    document.body.innerHTML = '';
  });

  const page = (busy: boolean) => (
    <>
      <section id="moments">
        {busy ? <div aria-busy="true" data-testid="skeleton" /> : null}
      </section>
      <ScrollToHash ids={IDS} />
    </>
  );

  it('does nothing without a hash', () => {
    render(page(false));
    vi.advanceTimersByTime(10_000);
    expect(scrolled).toEqual([]);
  });

  it('does nothing for a hash that is not one of its sections', () => {
    window.history.replaceState(null, '', '/#elsewhere');
    render(page(false));
    vi.advanceTimersByTime(10_000);
    expect(scrolled).toEqual([]);
  });

  it('scrolls smoothly to the section straight away when nothing is loading', () => {
    window.history.replaceState(null, '', '/#moments');
    render(page(false));
    expect(scrolled).toEqual([{ id: 'moments', options: { behavior: 'smooth', block: 'start' } }]);
  });

  it('jumps without the animation under prefers-reduced-motion', () => {
    reduceMotion = true;
    window.history.replaceState(null, '', '/#moments');
    render(page(false));
    expect(scrolled).toEqual([{ id: 'moments', options: { behavior: 'auto', block: 'start' } }]);
  });

  it('waits for what is still loading, then scrolls once', async () => {
    window.history.replaceState(null, '', '/#moments');
    const { rerender } = render(page(true));
    expect(scrolled).toEqual([]);
    rerender(page(false));
    // The observer reports the change in a microtask.
    await act(async () => {});
    expect(scrolled.map((s) => s.id)).toEqual(['moments']);
    vi.advanceTimersByTime(10_000);
    expect(scrolled).toHaveLength(1);
  });

  it('scrolls anyway once it has waited long enough', () => {
    window.history.replaceState(null, '', '/#moments');
    render(page(true));
    vi.advanceTimersByTime(8_000);
    expect(scrolled.map((s) => s.id)).toEqual(['moments']);
  });

  it('leaves the page alone once the reader has scrolled', () => {
    window.history.replaceState(null, '', '/#moments');
    render(page(true));
    window.dispatchEvent(new WheelEvent('wheel'));
    vi.advanceTimersByTime(10_000);
    expect(scrolled).toEqual([]);
  });
});
