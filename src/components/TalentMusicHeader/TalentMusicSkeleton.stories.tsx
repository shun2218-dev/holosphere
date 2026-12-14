import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentMusicSkeleton } from './TalentMusicSkeleton';

/**
 * The music page's frame while it streams in. It has no data, so it has no empty
 * or populated states: the stories show it at a desktop and a phone width, where
 * the pictures move from beside the title to above it.
 */
const meta = {
  title: 'Talent/TalentMusicSkeleton',
  component: TalentMusicSkeleton,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="min-h-screen">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TalentMusicSkeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The header's four pictures beside the title, and 歌のあゆみ's four steps. */
export const Desktop: Story = {
  play: async ({ canvasElement }) => {
    const skeleton = within(canvasElement).getByTestId('talent-music-skeleton');
    await expect(skeleton).toHaveAttribute('aria-busy', 'true');
    // The bar at the top goes on while it is in the page (#497).
    await expect(skeleton).toHaveAttribute('data-loading-placeholder');
    // Only places to hold: nothing to read yet.
    await expect(skeleton.textContent).toBe('');
  },
};

/** The narrowest phone: the pictures on top, and nothing overflows. */
export const OnANarrowPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const skeleton = within(canvasElement).getByTestId('talent-music-skeleton');
    await expect(skeleton.scrollWidth).toBeLessThanOrEqual(skeleton.clientWidth);
  },
};
