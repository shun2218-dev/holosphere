import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect } from 'storybook/test';

import { VideoArt } from './VideoArt';

const meta = {
  title: 'Media/VideoArt',
  component: VideoArt,
  decorators: [
    (Story) => (
      <div className="p-8">
        <div className="w-64">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof VideoArt>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Keeps the picture's first files, whatever the network does. `VideoArt` never hears
 * whether a file loaded, so it can't move on to the next one.
 */
function ignoreLoading() {
  const stop = (event: Event) => {
    if (event.target instanceof HTMLImageElement) event.stopImmediatePropagation();
  };
  // Capturing on `window` runs before React's own listeners, which are on the image.
  window.addEventListener('load', stop, true);
  window.addEventListener('error', stop, true);
  return () => {
    window.removeEventListener('load', stop, true);
    window.removeEventListener('error', stop, true);
  };
}

/** The middle of a Short: its vertical picture, without the dark sides. */
export const TallShort: Story = { args: { videoId: 'XZvQ8YB01UM', shape: 'tall', size: 'lg' } };

/** A landscape video keeps its whole picture. */
export const Wide: Story = { args: { videoId: '8ZP5eqm4JqM', shape: 'wide', size: 'lg' } };

/** One face out of a wide picture: a square and a smaller file on phones, and 3:4 from `sm`. */
export const Portrait: Story = {
  args: {
    videoId: 'X9zw0QF12Kc',
    shape: 'portrait',
    size: 'lg',
    crop: { x: 176, y: 36, width: 378, squareY: 112 },
  },
  beforeEach: ignoreLoading,
  play: async ({ canvasElement }) => {
    // The shape and the file change at the same width.
    const box = canvasElement.querySelector('[data-testid^="video-art-"]') as HTMLElement;
    const source = canvasElement.querySelector('source') as HTMLSourceElement;
    const isWide = window.matchMedia(source.media).matches;
    await expect(box.clientHeight > box.clientWidth).toBe(isWide);
    await expect(source.srcset).toContain('maxresdefault');
    await expect(canvasElement.querySelector('img')?.src).toContain('sddefault');
  },
};

/** The same face, 3:4 at every width: a small picture in a list on phones. */
export const Upright: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    videoId: 'X9zw0QF12Kc',
    shape: 'upright',
    size: 'lg',
    crop: { x: 176, y: 36, width: 378, squareY: 112 },
    className: 'w-12',
  },
  beforeEach: ignoreLoading,
  play: async ({ canvasElement }) => {
    const box = canvasElement.querySelector('[data-testid^="video-art-"]') as HTMLElement;
    await expect(box.clientHeight / box.clientWidth).toBeCloseTo(4 / 3, 1);
  },
};

/** The same picture on a phone. */
export const PortraitOnAPhone: Story = {
  ...Portrait,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const box = canvasElement.querySelector('[data-testid^="video-art-"]') as HTMLElement;
    await expect(box.clientHeight).toBe(box.clientWidth);
    await expect(canvasElement.querySelector('img')?.src).toContain('sddefault');
  },
};

/** The whole picture, to the page's edges: square corners, and a smaller file on phones. */
export const Bleed: Story = {
  args: { videoId: 'X9zw0QF12Kc', shape: 'bleed', size: 'lg' },
  beforeEach: ignoreLoading,
  play: async ({ canvasElement }) => {
    const box = canvasElement.querySelector('[data-testid^="video-art-"]') as HTMLElement;
    await expect(box.clientWidth / box.clientHeight).toBeCloseTo(16 / 9, 1);
    await expect(getComputedStyle(box).borderRadius).toBe('0px');
    await expect(canvasElement.querySelector('img')?.src).toContain('sddefault');
  },
};

/** A 148px card on phones: the smallest file there, without black bars at any width. */
export const SmallWide: Story = {
  args: { videoId: 'X9zw0QF12Kc', shape: 'wide', size: 'sm' },
  beforeEach: ignoreLoading,
  play: async ({ canvasElement }) => {
    const source = canvasElement.querySelector('source') as HTMLSourceElement;
    await expect(source.srcset).toContain('sddefault');
    await expect(canvasElement.querySelector('img')?.src).toContain('mqdefault');
  },
};

/** The placeholder keeps the same box. */
export const BleedMissing: Story = {
  args: { videoId: '', shape: 'bleed', size: 'lg' },
  play: async ({ canvasElement }) => {
    const box = canvasElement.querySelector('[data-testid^="video-art-"]') as HTMLElement;
    await expect(box.clientWidth / box.clientHeight).toBeCloseTo(16 / 9, 1);
  },
};

/** The caller's own placeholder. */
export const MissingWithFallback: Story = {
  args: {
    videoId: '',
    shape: 'portrait',
    crop: { x: 176, y: 36, width: 378, squareY: 112 },
    fallback: <span className="absolute inset-0 bg-inset" />,
  },
};

/** No picture at all: the placeholder, tinted with the talent's colour. */
export const Missing: Story = { args: { videoId: '', shape: 'tall', accentColor: '#FF9CB4' } };
