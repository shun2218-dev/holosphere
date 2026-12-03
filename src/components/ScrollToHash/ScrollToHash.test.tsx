import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { hashTarget, ScrollToHash, stillWhereTheyLanded } from './ScrollToHash';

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

describe('stillWhereTheyLanded', () => {
  it('is true at the top of the page', () => {
    expect(stillWhereTheyLanded(0, 900, 72)).toBe(true);
  });

  it("is true where the browser's own jump put the section, under the scroll padding", () => {
    expect(stillWhereTheyLanded(1200, 72, 72)).toBe(true);
    expect(stillWhereTheyLanded(1200, 73, 72)).toBe(true);
  });

  it('is false anywhere else: the reader has scrolled', () => {
    expect(stillWhereTheyLanded(400, 500, 72)).toBe(false);
    expect(stillWhereTheyLanded(400, null, 72)).toBe(false);
  });
});

describe('ScrollToHash', () => {
  let scrolled: Array<{ id: string; options: ScrollIntoViewOptions | undefined }>;
  let scrolledElements: Element[];
  let reduceMotion: boolean;
  let sectionTop: number;
  const originalRect = Element.prototype.getBoundingClientRect;

  const setScrollY = (value: number) =>
    Object.defineProperty(window, 'scrollY', { value, configurable: true });

  beforeEach(() => {
    vi.useFakeTimers();
    scrolled = [];
    reduceMotion = false;
    sectionTop = 900;
    setScrollY(0);
    scrolledElements = [];
    Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
      scrolled.push({ id: this.id, options: options as ScrollIntoViewOptions });
      scrolledElements.push(this);
    };
    Element.prototype.getBoundingClientRect = () => ({ top: sectionTop }) as DOMRect;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('reduce') && reduceMotion,
      media: query,
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    vi.useRealTimers();
    Element.prototype.getBoundingClientRect = originalRect;
    setScrollY(0);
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

  it('leaves the page alone when the reader scrolled before it started', () => {
    window.history.replaceState(null, '', '/#moments');
    setScrollY(400);
    render(page(false));
    vi.advanceTimersByTime(10_000);
    expect(scrolled).toEqual([]);
  });

  it("still goes when the browser's own jump is what moved the page", () => {
    window.history.replaceState(null, '', '/#moments');
    setScrollY(1200);
    // `globals.css` is not loaded here, so the scroll padding is 0.
    sectionTop = 0;
    render(page(false));
    expect(scrolled.map((s) => s.id)).toEqual(['moments']);
  });

  it('gives up when the address moves to another hash while it waits', async () => {
    window.history.replaceState(null, '', '/#moments');
    const { rerender } = render(page(true));
    window.history.replaceState(null, '', '/#collab');
    rerender(page(false));
    await act(async () => {});
    vi.advanceTimersByTime(10_000);
    expect(scrolled).toEqual([]);
  });

  it('stops on a back or forward that changes the hash', () => {
    window.history.replaceState(null, '', '/#moments');
    render(page(true));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    vi.advanceTimersByTime(10_000);
    expect(scrolled).toEqual([]);
  });

  /** Elsewhere on the document: a section with the same id, and something loading. */
  const addOutside = () => {
    const outside = document.createElement('div');
    outside.innerHTML = '<section id="moments"></section><div aria-busy="true"></div>';
    document.body.append(outside);
    return outside;
  };

  it('does not scroll to a section outside the page it is placed in', () => {
    window.history.replaceState(null, '', '/#moments');
    addOutside();
    render(
      <>
        <section id="songs" />
        <ScrollToHash ids={IDS} />
      </>,
    );
    vi.advanceTimersByTime(10_000);
    expect(scrolled).toEqual([]);
  });

  it('is not held up by something loading outside its page', () => {
    window.history.replaceState(null, '', '/#moments');
    const outside = addOutside();
    render(page(false));
    expect(scrolledElements).toHaveLength(1);
    expect(outside.contains(scrolledElements[0] ?? null)).toBe(false);
  });
});
