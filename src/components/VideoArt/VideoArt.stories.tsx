import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect } from 'storybook/test';

import { VideoArt } from './VideoArt';

const meta = {
  title: 'Media/VideoArt',
  component: VideoArt,
  decorators: [
    (Story) => (
      <div className="bg-page p-8">
        <div className="w-64">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof VideoArt>;

export default meta;
type Story = StoryObj<typeof meta>;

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
export const Missing: Story = { args: { videoId: '', shape: 'tall', accentColor: '#FF8FDF' } };
