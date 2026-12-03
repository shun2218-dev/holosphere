import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VideoArt } from './VideoArt';

const image = (container: HTMLElement) => {
  const el = container.querySelector('img');
  if (!el) throw new Error('no image');
  return el;
};

const MAXRES = 'https://i.ytimg.com/vi_webp/abc/maxresdefault.webp';
const SD = 'https://i.ytimg.com/vi_webp/abc/sddefault.webp';
const HQ = 'https://i.ytimg.com/vi/abc/hqdefault.jpg';

/** jsdom never picks a file, so say which one the browser would have chosen. */
const chose = (el: HTMLImageElement, url: string) => {
  Object.defineProperty(el, 'currentSrc', { value: url, configurable: true });
  return el;
};

describe('VideoArt', () => {
  it('loads the YouTube file directly, largest first', () => {
    const { container } = render(<VideoArt videoId="abc" shape="tall" size="lg" />);
    expect(image(container)).toHaveAttribute(
      'src',
      'https://i.ytimg.com/vi_webp/abc/maxresdefault.webp',
    );
    expect(image(container).parentElement).not.toHaveClass('h-[133.34%]');
  });

  it('moves down the list on errors and crops out the bars, then shows the placeholder', () => {
    const { container } = render(<VideoArt videoId="abc" shape="tall" size="lg" />);
    fireEvent.error(image(container));
    expect(image(container).getAttribute('src')).toContain('sddefault');
    expect(image(container).parentElement).toHaveClass('h-[133.34%]');
    fireEvent.error(image(container));
    fireEvent.error(image(container));
    expect(screen.getByTestId('music-thumbnail-fallback')).toBeInTheDocument();
  });

  it('starts again from the best file when the video changes', () => {
    const { container, rerender } = render(<VideoArt videoId="abc" shape="wide" size="lg" />);
    fireEvent.error(image(container));
    rerender(<VideoArt videoId="xyz" shape="wide" size="lg" />);
    expect(image(container).getAttribute('src')).toContain('xyz/maxresdefault');
    rerender(<VideoArt videoId="abc" shape="wide" size="lg" />);
    expect(image(container).getAttribute('src')).toContain('abc/maxresdefault');
  });

  it('starts again when the size changes', () => {
    const { container, rerender } = render(<VideoArt videoId="abc" shape="wide" size="lg" />);
    fireEvent.error(image(container));
    rerender(<VideoArt videoId="abc" shape="wide" size="md" />);
    expect(image(container).getAttribute('src')).toContain('sddefault');
  });

  it('treats the 120px grey placeholder as missing', async () => {
    const { container } = render(<VideoArt videoId="abc" shape="wide" size="lg" />);
    const el = image(container);
    Object.defineProperty(el, 'naturalWidth', { value: 120 });
    fireEvent.load(el);
    // next/image reports a load once the picture has been decoded.
    await waitFor(() => expect(image(container).getAttribute('src')).toContain('sddefault'));
  });

  it('puts the crop in the box, with the same frame for every file', () => {
    const { container } = render(
      <VideoArt
        videoId="abc"
        shape="portrait"
        size="lg"
        crop={{ x: 160, y: 72, width: 320, squareY: 180 }}
        fallback={<span data-testid="own-fallback" />}
      />,
    );
    const frame = () => image(container).closest('span') as HTMLElement;
    const check = () => {
      expect(frame()).toHaveStyle({ width: '400%' });
      expect(frame().style.getPropertyValue('--x')).toBe('-12.5%');
      expect(frame().style.getPropertyValue('--y')).toBe('-10%');
      expect(frame().style.getPropertyValue('--square-y')).toBe('-25%');
      expect(frame()).toHaveClass('aspect-video');
    };
    check();
    fireEvent.error(image(container));
    expect(image(container).getAttribute('src')).toContain('hqdefault');
    check();
    expect(frame()).not.toHaveClass('h-[133.34%]');

    fireEvent.error(image(container));
    fireEvent.error(image(container));
    expect(screen.getByTestId('own-fallback')).toBeInTheDocument();
    expect(screen.queryByTestId('music-thumbnail-fallback')).toBeNull();
  });

  it('crops an upright picture to its 3:4 part at every width', () => {
    const { container } = render(
      <VideoArt
        videoId="abc"
        shape="upright"
        size="lg"
        crop={{ x: 160, y: 72, width: 320, squareY: 180 }}
      />,
    );
    expect(screen.getByTestId('video-art-abc')).toHaveClass('aspect-[3/4]');
    expect(screen.getByTestId('video-art-abc')).not.toHaveClass('aspect-square');
    const frame = image(container).closest('span') as HTMLElement;
    expect(frame.className).toContain('[transform:translate(var(--x),var(--y))]');
    expect(frame.className).not.toContain('--square-y');
    // A smaller file on phones, like a cropped portrait.
    expect(container.querySelector('source')).toHaveAttribute('srcset', MAXRES);
  });

  it('keeps the same full frame for every file in a bleed, with a smaller one on phones', () => {
    const { container } = render(<VideoArt videoId="abc" shape="bleed" size="lg" />);
    expect(container.querySelector('source')).toHaveAttribute('srcset', MAXRES);
    expect(image(container)).toHaveAttribute('src', SD);
    for (const file of [HQ, MAXRES]) {
      expect(image(container).closest('span')).toHaveClass('inset-y-0');
      fireEvent.error(chose(image(container), image(container).src));
      expect(image(container)).toHaveAttribute('src', file);
    }
    fireEvent.error(chose(image(container), MAXRES));
    expect(screen.getByTestId('music-thumbnail-fallback')).toBeInTheDocument();
  });

  it('has one file in a smaller bleed', () => {
    const { container } = render(<VideoArt videoId="abc" shape="bleed" />);
    expect(container.querySelector('picture')).toBeNull();
    expect(image(container)).toHaveAttribute('src', SD);
  });

  it('starts with the smallest file on phones in a small wide picture, with one frame', () => {
    const { container } = render(<VideoArt videoId="abc" shape="wide" size="sm" />);
    const MQ = 'https://i.ytimg.com/vi/abc/mqdefault.jpg';
    expect(container.querySelector('source')).toHaveAttribute('srcset', SD);
    for (const file of [MQ, HQ, SD]) {
      expect(image(container)).toHaveAttribute('src', file);
      expect(image(container).closest('span')).toHaveClass('inset-y-0');
      fireEvent.error(chose(image(container), file));
    }
    expect(screen.getByTestId('music-thumbnail-fallback')).toBeInTheDocument();
  });

  it('has no second file outside a bleed or a cropped portrait', () => {
    for (const shape of ['tall', 'wide', 'fill', 'portrait'] as const) {
      const { container, unmount } = render(<VideoArt videoId="abc" shape={shape} size="lg" />);
      expect(container.querySelector('picture')).toBeNull();
      expect(image(container)).toHaveAttribute('src', MAXRES);
      unmount();
    }
  });

  it('shows the placeholder without an id', () => {
    render(<VideoArt videoId="" shape="wide" />);
    expect(screen.getByTestId('music-thumbnail-fallback')).toBeInTheDocument();
  });
});

describe('VideoArt, with a smaller file on phones', () => {
  afterEach(() => vi.unstubAllGlobals());

  const renderCard = () =>
    render(
      <VideoArt
        videoId="abc"
        shape="portrait"
        size="lg"
        crop={{ x: 160, y: 72, width: 320, squareY: 180 }}
        fallback={<span data-testid="own-fallback" />}
      />,
    ).container;
  /** Starts below `sm`. `resize(true)` goes above it. */
  const stubWidth = () => {
    const listeners = new Set<() => void>();
    let matches = false;
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return matches;
      },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }));
    const resize = (wide: boolean) =>
      act(() => {
        matches = wide;
        for (const listener of listeners) listener();
      });
    return { listeners, resize };
  };
  /** [the file from `sm` up, the file below it] */
  const files = (container: HTMLElement) => [
    container.querySelector('source')?.getAttribute('srcset') ?? image(container).src,
    image(container).src,
  ];

  it('offers the largest file only from Tailwind’s sm', () => {
    const container = renderCard();
    expect(files(container)).toEqual([MAXRES, SD]);
    expect(container.querySelector('source')).toHaveAttribute('media', '(min-width: 40rem)');
  });

  it('drops only the file that failed, so the other width keeps its own', () => {
    const phone = renderCard();
    fireEvent.error(chose(image(phone), SD));
    expect(files(phone)).toEqual([MAXRES, HQ]);
    fireEvent.error(chose(image(phone), HQ));
    expect(files(phone)).toEqual([MAXRES, MAXRES]);
    fireEvent.error(image(phone));
    expect(screen.getByTestId('own-fallback')).toBeInTheDocument();
  });

  it('never offers a failed file again after the width changes', () => {
    const container = renderCard();
    fireEvent.error(chose(image(container), MAXRES));
    expect(files(container)).toEqual([SD, SD]);
    fireEvent.error(image(container));
    expect(files(container)).toEqual([HQ, HQ]);
  });

  it('makes a new image when the width changes, so its errors and loads are reported', async () => {
    const { listeners, resize } = stubWidth();
    const container = renderCard();
    const first = image(container);
    resize(true);
    const second = chose(image(container), MAXRES);
    expect(second).not.toBe(first);
    expect(files(container)).toEqual([MAXRES, SD]);

    Object.defineProperty(second, 'naturalWidth', { value: 120 });
    fireEvent.load(second);
    await waitFor(() => expect(files(container)).toEqual([SD, SD]));
    // Both widths now use the same file, so there's nothing left to watch. React stops
    // watching just after it changes the page.
    await waitFor(() => expect(listeners.size).toBe(0));
  });

  it('makes a new image if the width changed while the page was hidden, and only then', () => {
    const { listeners, resize } = stubWidth();
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <VideoArt
          videoId="abc"
          shape="portrait"
          size="lg"
          crop={{ x: 160, y: 72, width: 320, squareY: 180 }}
        />
      </Activity>
    );
    const { container, rerender } = render(page('visible'));
    const first = image(container);
    rerender(page('hidden'));
    expect(listeners.size).toBe(0);
    rerender(page('visible'));
    expect(image(container)).toBe(first);

    rerender(page('hidden'));
    resize(true);
    rerender(page('visible'));
    expect(image(container)).not.toBe(first);
  });
});
