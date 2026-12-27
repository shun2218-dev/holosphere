import { act, render as renderOnClient } from '@testing-library/react';
import { Activity, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  atTheSection,
  hashTarget,
  type Placement,
  restoresScroll,
  ScrollToHash,
  SECTION_JUMP_KEY,
  stillWhereTheyLanded,
} from './ScrollToHash';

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

const at = (placement: Partial<Placement>): Placement => ({
  scrollY: 0,
  targetTop: 900,
  padding: 72,
  viewportHeight: 800,
  atBottom: false,
  ...placement,
});

describe('atTheSection', () => {
  it('is true with the section at the scroll padding', () => {
    expect(atTheSection(at({ scrollY: 1200, targetTop: 72 }))).toBe(true);
    expect(atTheSection(at({ scrollY: 1200, targetTop: 73 }))).toBe(true);
  });

  it('is true at the end of a page too short to bring the section that high', () => {
    expect(atTheSection(at({ scrollY: 600, targetTop: 400, atBottom: true }))).toBe(true);
  });

  it('is false at the end of the page with the section out of view, or above the line', () => {
    expect(atTheSection(at({ scrollY: 600, targetTop: 900, atBottom: true }))).toBe(false);
    expect(atTheSection(at({ scrollY: 600, targetTop: -300, atBottom: true }))).toBe(false);
  });

  it('is false without the section', () => {
    expect(atTheSection(at({ scrollY: 600, targetTop: null, atBottom: true }))).toBe(false);
  });
});

describe('stillWhereTheyLanded', () => {
  it('is true at the top of the page', () => {
    expect(stillWhereTheyLanded(at({ scrollY: 0 }))).toBe(true);
  });

  it("is true where the browser's own jump put the section", () => {
    expect(stillWhereTheyLanded(at({ scrollY: 1200, targetTop: 72 }))).toBe(true);
    expect(stillWhereTheyLanded(at({ scrollY: 600, targetTop: 400, atBottom: true }))).toBe(true);
  });

  it('is false anywhere else: the reader has scrolled', () => {
    expect(stillWhereTheyLanded(at({ scrollY: 400, targetTop: 500 }))).toBe(false);
    expect(stillWhereTheyLanded(at({ scrollY: 400, targetTop: null }))).toBe(false);
  });
});

describe('restoresScroll', () => {
  it('is true for a reload and for back or forward', () => {
    expect(restoresScroll('reload')).toBe(true);
    expect(restoresScroll('back_forward')).toBe(true);
  });

  it('is false for a new visit, or when the browser does not say', () => {
    expect(restoresScroll('navigate')).toBe(false);
    expect(restoresScroll(undefined)).toBe(false);
  });
});

/** As on a page opened by its address: React takes over the server's HTML. */
function render(ui: ReactNode) {
  const container = document.createElement('div');
  container.innerHTML = renderToString(ui);
  document.body.append(container);
  return renderOnClient(ui, { container, hydrate: true });
}

describe('ScrollToHash', () => {
  let scrolled: Array<{ id: string; options: ScrollIntoViewOptions | undefined }>;
  let scrolledElements: Element[];
  let reduceMotion: boolean;
  let sectionTop: number;
  const originalRect = Element.prototype.getBoundingClientRect;
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  const originalMatchMedia = window.matchMedia;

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
    vi.spyOn(window, 'scrollTo').mockImplementation(() => setScrollY(0));
    window.matchMedia = ((query: string) => ({
      matches: query.includes('reduce') && reduceMotion,
      media: query,
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    vi.useRealTimers();
    Element.prototype.getBoundingClientRect = originalRect;
    Element.prototype.scrollIntoView = originalScrollIntoView;
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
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

  const arrivedBy = (type: string) =>
    vi
      .spyOn(performance, 'getEntriesByType')
      .mockReturnValue([{ type } as unknown as PerformanceEntry]);

  it('does nothing after a reload or back/forward: the browser restores the place', () => {
    for (const type of ['reload', 'back_forward']) {
      arrivedBy(type);
      window.history.replaceState(null, '', '/#moments');
      const { unmount } = render(page(false));
      vi.advanceTimersByTime(10_000);
      unmount();
    }
    expect(scrolled).toEqual([]);
  });

  it('still goes on a new visit', () => {
    arrivedBy('navigate');
    window.history.replaceState(null, '', '/#moments');
    render(page(false));
    expect(scrolled).toHaveLength(1);
  });

  it('leaves the window alone if it moved while waiting, with no input to say so', async () => {
    window.history.replaceState(null, '', '/#moments');
    const { rerender } = render(page(true));
    // The browser puts back an earlier place: no wheel, touch or key.
    setScrollY(300);
    rerender(page(false));
    await act(async () => {});
    vi.advanceTimersByTime(10_000);
    expect(scrolled).toEqual([]);
  });

  it('still goes if the window moved to the section itself while waiting', async () => {
    window.history.replaceState(null, '', '/#moments');
    const { rerender } = render(page(true));
    setScrollY(1200);
    sectionTop = 0;
    rerender(page(false));
    await act(async () => {});
    expect(scrolled.map((s) => s.id)).toEqual(['moments']);
  });

  it('scrolls only once when it is given a new array of the same ids', () => {
    window.history.replaceState(null, '', '/#moments');
    const withIds = (ids: string[]) => (
      <>
        <section id="moments" />
        <ScrollToHash ids={ids} />
      </>
    );
    const { rerender } = render(withIds([...IDS]));
    expect(scrolled).toHaveLength(1);
    // The page renders again with an equal, new array.
    rerender(withIds([...IDS]));
    vi.advanceTimersByTime(10_000);
    expect(scrolled).toHaveLength(1);
  });

  it('leaves an address made by a jump inside the page alone (#548)', () => {
    window.history.replaceState({ [SECTION_JUMP_KEY]: true }, '', '/#moments');
    render(page(false));
    vi.advanceTimersByTime(10_000);
    expect(scrolled).toEqual([]);
  });

  it('does not go again when the ids change while the page is shown (#584)', () => {
    window.history.replaceState(null, '', '/#moments');
    const withIds = (ids: string[]) => (
      <>
        <section id="moments" />
        <ScrollToHash ids={ids} />
      </>
    );
    for (const show of [render, renderOnClient]) {
      scrolled = [];
      const { rerender, unmount } = show(withIds(IDS));
      vi.advanceTimersByTime(10);
      expect(scrolled).toHaveLength(1);
      // Back at the top, reading.
      rerender(withIds([...IDS, 'games']));
      vi.advanceTimersByTime(10_000);
      expect(scrolled).toHaveLength(1);
      expect(document.getElementById('moments')).not.toBeNull();
      unmount();
    }
  });

  describe('on a page a link opens for the first time (#584)', () => {
    beforeEach(() => {
      window.history.replaceState(null, '', '/#moments');
      // Where the page before it was scrolled to.
      setScrollY(64);
    });

    it('goes to the section at once, from the top', () => {
      renderOnClient(page(false));
      expect(scrolled).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
      expect(scrolled).toEqual([{ id: 'moments', options: { behavior: 'auto', block: 'start' } }]);
    });

    it('waits for what is still loading', async () => {
      const { rerender } = renderOnClient(page(true));
      vi.advanceTimersByTime(1);
      expect(window.scrollY).toBe(0);
      expect(scrolled).toEqual([]);
      rerender(page(false));
      await act(async () => {});
      expect(scrolled).toHaveLength(1);
    });

    it.each(['reload', 'back_forward'])('goes there also after a %s earlier in the tab', (type) => {
      arrivedBy(type);
      renderOnClient(page(false));
      vi.advanceTimersByTime(1);
      expect(scrolled.map(({ id }) => id)).toEqual(['moments']);
    });

    it('leaves back to the browser after a reload, even from the top', () => {
      arrivedBy('reload');
      setScrollY(0);
      window.dispatchEvent(new PopStateEvent('popstate'));
      const { unmount } = renderOnClient(page(false));
      vi.advanceTimersByTime(10_000);
      expect(scrolled).toEqual([]);
      window.history.replaceState(null, '', '/music');
      unmount();
    });

    it.each([
      'before',
      'after',
    ])('leaves a reader who went back to the top there, with `popstate` %s it shows (#596)', (when) => {
      arrivedBy('navigate');
      setScrollY(0);
      const pop = () => window.dispatchEvent(new PopStateEvent('popstate'));
      if (when === 'before') pop();
      const { unmount } = renderOnClient(page(false));
      if (when === 'after') pop();
      vi.advanceTimersByTime(10_000);
      expect(scrolled).toEqual([]);
      window.history.replaceState(null, '', '/music');
      unmount();
    });

    it('keeps the ids away on the way back until the browser has put the window back (#596)', () => {
      window.dispatchEvent(new PopStateEvent('popstate'));
      const { container, unmount } = renderOnClient(page(false));
      const section = container.querySelector('section');
      expect(section?.id).toBe('');
      vi.advanceTimersByTime(1);
      expect(section?.id).toBe('moments');
      window.history.replaceState(null, '', '/music');
      unmount();
    });

    it('keeps the ids away when the page is built before our own `popstate` listener runs (#596)', () => {
      const back = window.location.href;
      let id: string | undefined;
      const build = () => {
        // What our listener, run just before this one, has noted is another address.
        window.history.replaceState(null, '', back);
        const { container, unmount } = renderOnClient(page(false));
        id = container.querySelector('section')?.id;
        unmount();
      };
      window.addEventListener('popstate', build, { once: true });
      window.history.replaceState(null, '', '/music');
      window.dispatchEvent(new PopStateEvent('popstate'));
      expect(id).toBe('');
    });

    it('keeps the ids where they are when a link opened it', () => {
      const { container } = renderOnClient(page(false));
      expect(container.querySelector('section')?.id).toBe('moments');
    });

    it('does not start from the top when the window is at the section already', () => {
      sectionTop = 0;
      renderOnClient(page(false));
      vi.advanceTimersByTime(1);
      expect(window.scrollTo).not.toHaveBeenCalled();
    });

    it.each([
      'before',
      'after',
    ])('stays there when it is back or forward, with `popstate` %s it shows', (when) => {
      const pop = () => window.dispatchEvent(new PopStateEvent('popstate'));
      if (when === 'before') pop();
      const { unmount } = renderOnClient(page(false));
      if (when === 'after') pop();
      vi.advanceTimersByTime(10_000);
      expect(window.scrollTo).not.toHaveBeenCalled();
      expect(scrolled).toEqual([]);
      window.history.replaceState(null, '', '/music');
      unmount();
    });
  });

  describe('on a page Next kept hidden (#548)', () => {
    const inActivity = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>{page(false)}</Activity>
    );
    const ids = () => [...document.querySelectorAll('section')].map((section) => section.id);
    /** Shows it, leaves it for another page, then runs `goThere` and shows it again. */
    const leaveAndShow = (goThere: () => void) => {
      const { rerender } = renderOnClient(inActivity('visible'));
      vi.advanceTimersByTime(1);
      window.history.replaceState(null, '', '/music');
      rerender(inActivity('hidden'));
      goThere();
      rerender(inActivity('visible'));
      return rerender;
    };
    const popTo = (url: string) => {
      window.history.replaceState(null, '', url);
      window.dispatchEvent(new PopStateEvent('popstate'));
    };
    const linkTo = (url: string) => window.history.replaceState(null, '', url);

    it('takes the ids away while it is hidden, and puts them back a moment after', () => {
      const { rerender } = renderOnClient(inActivity('visible'));
      const shown = ids();
      expect(shown).toContain('moments');
      rerender(inActivity('hidden'));
      expect(ids().filter(Boolean)).toEqual([]);
      rerender(inActivity('visible'));
      // Not yet: the browser is about to put the window back.
      expect(ids().filter(Boolean)).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(ids()).toEqual(shown);
    });

    it.each([
      ['a link', () => linkTo('/#moments')],
      ['a link, with the hash twice', () => linkTo('/#moments#moments')],
      [
        'a link, after going back to another page',
        () => {
          popTo('/music');
          linkTo('/#moments');
        },
      ],
    ])('goes to the section at once: %s', (_name, goThere) => {
      leaveAndShow(goThere);
      expect(scrolled).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(scrolled).toEqual([{ id: 'moments', options: undefined }]);
    });

    it('leaves the window to the browser on the way back', () => {
      leaveAndShow(() => popTo('/#moments'));
      vi.advanceTimersByTime(1);
      expect(scrolled).toEqual([]);
    });

    it('does so also when `popstate` comes after the page has shown', () => {
      leaveAndShow(() => linkTo('/#moments'));
      popTo('/#moments');
      vi.advanceTimersByTime(1);
      expect(scrolled).toEqual([]);
    });

    it('takes a link for a link after moving back inside the page', () => {
      const { rerender } = renderOnClient(inActivity('visible'));
      vi.advanceTimersByTime(1);
      popTo('/#moments');
      linkTo('/music');
      rerender(inActivity('hidden'));
      linkTo('/#moments');
      rerender(inActivity('visible'));
      vi.advanceTimersByTime(1);
      expect(scrolled[0]).toEqual({ id: 'moments', options: undefined });
    });

    it('takes a link for a link even after an earlier way back to the same address', () => {
      const rerender = leaveAndShow(() => popTo('/#moments'));
      vi.advanceTimersByTime(1);
      linkTo('/music');
      rerender(inActivity('hidden'));
      linkTo('/#moments');
      rerender(inActivity('visible'));
      vi.advanceTimersByTime(1);
      expect(scrolled).toEqual([{ id: 'moments', options: undefined }]);
    });
  });
});
