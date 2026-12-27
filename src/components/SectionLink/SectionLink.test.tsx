import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SECTION_JUMP_KEY } from '@/components/ScrollToHash/ScrollToHash';

import { SectionLink } from './SectionLink';

function Page({ loading = false }: { loading?: boolean }) {
  return (
    <main>
      <SectionLink section="moments" data-testid="link">
        盛り上がった動画
      </SectionLink>
      {loading ? <div aria-busy="true" data-testid="busy" /> : null}
      <section id="moments" data-testid="own" />
    </main>
  );
}

describe('SectionLink', () => {
  let scrolled: Array<{ element: Element; options: ScrollIntoViewOptions; hash: string }>;
  let sectionTop: number;
  let resized: () => void;
  const { scrollIntoView, getBoundingClientRect } = Element.prototype;
  const { matchMedia } = window;

  beforeEach(() => {
    vi.useFakeTimers();
    scrolled = [];
    sectionTop = 900;
    resized = () => {};
    Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
      scrolled.push({
        element: this,
        options: options as ScrollIntoViewOptions,
        hash: window.location.hash,
      });
    };
    Element.prototype.getBoundingClientRect = () => ({ top: sectionTop }) as DOMRect;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {
          resized = () => {};
        }
      },
    );
  });

  afterEach(() => {
    // Ends a jump that is still being followed.
    vi.runAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Element.prototype.scrollIntoView = scrollIntoView;
    Element.prototype.getBoundingClientRect = getBoundingClientRect;
    window.matchMedia = matchMedia;
    window.history.replaceState(null, '', '/');
  });

  it('is a plain link to the section', () => {
    render(<Page />);
    expect(screen.getByTestId('link')).toHaveAttribute('href', '#moments');
  });

  it('scrolls smoothly, moves the focus without a ring, and puts the hash in the address', () => {
    render(<Page />);
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    expect(fireEvent.click(screen.getByTestId('link'))).toBe(false); // prevented
    const own = screen.getByTestId('own');
    expect(scrolled).toEqual([
      // The address had already changed, so the entry left behind keeps its place.
      { element: own, options: { behavior: 'smooth', block: 'start' }, hash: '#moments' },
    ]);
    expect(own).toHaveFocus();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(own.style.outline).toBe('none');
    expect(window.history.state).toEqual({ [SECTION_JUMP_KEY]: true });
    focus.mockRestore();
  });

  it('jumps at once with reduced motion', () => {
    window.matchMedia = ((query: string) => ({
      matches: query.includes('reduce'),
    })) as unknown as typeof window.matchMedia;
    render(<Page />);
    fireEvent.click(screen.getByTestId('link'));
    expect(scrolled[0].options.behavior).toBe('instant');
  });

  it('adds one history entry for two clicks', () => {
    render(<Page />);
    const before = window.history.length;
    fireEvent.click(screen.getByTestId('link'));
    fireEvent.click(screen.getByTestId('link'));
    expect(window.history.length).toBe(before + 1);
    expect(scrolled).toHaveLength(2);
  });

  it.each([
    ['meta', { metaKey: true }],
    ['ctrl', { ctrlKey: true }],
    ['shift', { shiftKey: true }],
    ['alt', { altKey: true }],
    ['middle button', { button: 1 }],
  ])('leaves a click meant for something else alone: %s', (_name, init) => {
    render(<Page />);
    expect(fireEvent.click(screen.getByTestId('link'), init)).toBe(true);
    expect(scrolled).toEqual([]);
  });

  it('leaves the click to the browser when the section is not there', () => {
    render(
      <main>
        <SectionLink section="moments" data-testid="link">
          盛り上がった動画
        </SectionLink>
      </main>,
    );
    expect(fireEvent.click(screen.getByTestId('link'))).toBe(true);
    expect(scrolled).toEqual([]);
  });

  it("goes to its own page's section when a hidden page's comes first (#404)", () => {
    render(
      <>
        <div hidden>
          <main>
            <section id="moments" />
          </main>
        </div>
        <Page />
      </>,
    );
    fireEvent.click(screen.getByTestId('link'));
    expect(scrolled.map((s) => s.element)).toEqual([screen.getByTestId('own')]);
  });

  it('scrolls on when loading content moves the section, and only then', () => {
    render(<Page />);
    fireEvent.click(screen.getByTestId('link'));
    resized();
    expect(scrolled).toHaveLength(1);
    sectionTop = 1400;
    resized();
    expect(scrolled).toHaveLength(2);
  });

  it('leaves the window alone once the reader does something', () => {
    render(<Page />);
    fireEvent.click(screen.getByTestId('link'));
    fireEvent.wheel(window);
    sectionTop = 1400;
    resized();
    expect(scrolled).toHaveLength(1);
  });

  /** The scroll has stopped with the section at the top of the window. */
  const arrive = () => {
    sectionTop = 0;
    resized();
    document.dispatchEvent(new Event('scrollend'));
  };

  it('stops once it has arrived', () => {
    render(<Page />);
    fireEvent.click(screen.getByTestId('link'));
    arrive();
    const before = scrolled.length;
    sectionTop = 500;
    resized();
    expect(scrolled).toHaveLength(before);
  });

  it('goes on after arriving while something is still loading', () => {
    render(<Page loading />);
    fireEvent.click(screen.getByTestId('link'));
    arrive();
    const before = scrolled.length;
    sectionTop = 500;
    resized();
    expect(scrolled).toHaveLength(before + 1);
  });

  it('is not stopped by the end of an earlier scroll', () => {
    render(<Page />);
    fireEvent.click(screen.getByTestId('link'));
    document.dispatchEvent(new Event('scrollend'));
    sectionTop = 1400;
    resized();
    expect(scrolled).toHaveLength(2);
  });

  it('stops after a while even without a `scrollend`', () => {
    render(<Page />);
    fireEvent.click(screen.getByTestId('link'));
    act(() => vi.advanceTimersByTime(8000));
    sectionTop = 1400;
    resized();
    expect(scrolled).toHaveLength(1);
  });
});
