import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { MusicThumbnail, MusicThumbnailFallback } from './MusicThumbnail';

const meta = {
  title: 'Music/MusicThumbnail',
  component: MusicThumbnail,
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white" style={{ maxWidth: 360 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MusicThumbnail>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Populated: a real-shaped video id renders the `i.ytimg.com` hqdefault inside a
 * 16:9 box that exists before the bitmap arrives (zero CLS), with `alt=""` — the
 * enclosing card link owns the accessible name, so the image stays decorative.
 */
export const Default: Story = {
  args: { videoId: 'dQw4w9WgXcQ', accentColor: '#5fd0ff' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const wrapper = canvas.getByTestId('music-thumbnail-dQw4w9WgXcQ');
    await expect(wrapper).toHaveClass('aspect-video');
    const img = wrapper.querySelector('img');
    await expect(img).not.toBeNull();
    await expect(img).toHaveAttribute('alt', '');
    await expect(img?.getAttribute('src')).toContain('dQw4w9WgXcQ');
  },
};

/**
 * Empty: no video id — the brand-gradient music-note placeholder renders immediately
 * (the same surface `onError` swaps in for deleted/private videos), still 16:9.
 */
export const Empty: Story = {
  args: { videoId: '' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('music-thumbnail-fallback')).toBeInTheDocument();
    await expect(canvasElement.querySelector('img')).toBeNull();
  },
};

/**
 * Edge case: the exported fallback surface itself, tinted by a talent brand
 * color — deterministic coverage of the `onError` end state without relying on
 * a network failure in CI.
 */
export const EdgeCaseFallbackSurface: StoryObj = {
  render: () => (
    <span className="relative block aspect-video w-full overflow-hidden">
      <MusicThumbnailFallback accentColor="#ff5fa2" />
    </span>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const fallback = canvas.getByTestId('music-thumbnail-fallback');
    await expect(fallback.querySelector('[data-testid="icon-music-note"]')).toBeInTheDocument();
    await expect(fallback).toHaveAttribute('aria-hidden', 'true');
  },
};

/** Localized: the thumbnail is language-free; ja parity means no text to translate. */
export const Localized: Story = {
  args: { videoId: 'dQw4w9WgXcQ', priority: true },
};
