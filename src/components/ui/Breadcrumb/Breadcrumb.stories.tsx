import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { Breadcrumb } from './Breadcrumb';

const meta = {
  title: 'UI/Breadcrumb',
  component: Breadcrumb,
  decorators: [
    (Story) => (
      <div className="bg-page p-8 text-white">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Breadcrumb>;

export default meta;
type Story = StoryObj<typeof meta>;

/** From a talent's page back to the roster directory. */
export const BackToTalents: Story = {
  args: { href: '/en/talents', label: 'Back to talents', testId: 'back-to-talents' },
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole('navigation', { name: 'Breadcrumb' });
    await expect(nav).toBeInTheDocument();
    const { height } = within(nav).getByRole('link').getBoundingClientRect();
    await expect(height).toBeGreaterThanOrEqual(44);
  },
};

/** From a song hub back to the catalog. */
export const BackToMusic: Story = {
  args: { href: '/en/music', label: 'Back to Music' },
};

/**
 * Boundary: Japanese copy, which is both longer and wraps differently. The row
 * stays a single inline link with the arrow tight against the first character.
 */
export const Japanese: Story = {
  args: { href: '/ja/talents', label: 'タレント一覧に戻る' },
};

/**
 * Boundary: a label long enough to wrap. The arrow stays with the text rather
 * than being orphaned on its own line.
 */
export const LongLabel: Story = {
  args: {
    href: '/en/music',
    label: 'Back to the full music catalog, including covers, originals and karaoke',
  },
  decorators: [
    (Story) => (
      <div className="max-w-[16rem]">
        <Story />
      </div>
    ),
  ],
};
