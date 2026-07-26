import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { SectionCard } from './SectionCard';

const meta = {
  title: 'Home/SectionCard',
  component: SectionCard,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white" style={{ maxWidth: 420 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    href: '/en/talents',
    title: 'Talents',
    body: 'Browse the whole roster by branch, then open a talent for their recent videos, milestones and collaborators.',
    icon: 'star' as const,
  },
} satisfies Meta<typeof SectionCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: the whole card is one link into the section. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByTestId('section-card-star');
    await expect(link).toHaveAttribute('href', '/en/talents');
    // One link only — the glyph and arrow are decorative.
    await expect(canvas.getAllByRole('link')).toHaveLength(1);
  },
};

/** The Music signpost — a different glyph, same shape. */
export const Music: Story = {
  args: {
    href: '/en/music',
    title: 'Music',
    body: 'Every cover and original, searchable — plus which songs get passed down between talents.',
    icon: 'music-note' as const,
  },
};

/** Edge case — a terse body. The arrow stays pinned to the bottom of the card. */
export const ShortBody: Story = {
  args: { title: 'Orbit', body: 'The collaboration map.', icon: 'sparkles' as const },
};

/**
 * Edge case — a long title and body. In a grid the cards are equal height, so
 * this must not overflow its box.
 */
export const LongCopy: Story = {
  args: {
    title: 'Analytics and long-running fandom trends',
    body: 'The big picture: when everyone streams, which branches collaborate with which, what the fandom is watching right now, and how all of that has shifted across the last several years of the archive.',
    icon: 'trending-up' as const,
  },
};

/** Japanese locale copy. */
export const Japanese: Story = {
  args: {
    href: '/ja/talents',
    title: ja.home.cards.talentsTitle,
    body: ja.home.cards.talentsBody,
    icon: 'star' as const,
  },
};
