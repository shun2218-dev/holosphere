import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { songRef } from '@/domain/view/refs';

import { SongCard } from './SongCard';

const meta = {
  title: 'UI/SongCard',
  component: SongCard,
  decorators: [
    (Story) => (
      <div className="max-w-sm bg-[#0b0b14] p-8 text-white">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SongCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A widely covered song, linking to its hub. */
export const Populated: Story = {
  args: {
    song: songRef('phony', 'フォニイ', '/ja/music/songs/phony'),
    versionCount: 12,
    singerCount: 9,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link')).toHaveAttribute(
      'href',
      '/ja/music/songs/phony',
    );
  },
};

/**
 * Empty-ish boundary: a song only one talent has sung. It is still a song — the
 * catalog does not hide it, or the collection would disagree with the hub it
 * links to.
 */
export const SingleVersion: Story = {
  args: {
    song: songRef('solo-original', 'A one-of-a-kind original', '/en/music/songs/solo-original'),
    versionCount: 1,
    singerCount: 1,
  },
};

/** No href: plain content rather than a dead link. */
export const NotLinked: Story = {
  args: { song: songRef('phony', 'フォニイ'), versionCount: 12, singerCount: 9 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('link')).not.toBeInTheDocument();
  },
};

/** Boundary: a title far wider than the card. It truncates rather than reflowing the grid. */
export const LongTitle: Story = {
  args: {
    song: songRef(
      'long',
      'a song whose title simply refuses to end no matter how narrow the column happens to be',
      '/en/music/songs/long',
    ),
    versionCount: 3,
    singerCount: 3,
  },
};
