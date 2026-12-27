import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { songRef } from '@/domain/view/refs';
import ja from '@/i18n/dictionaries/ja.json';

import { SongCard } from './SongCard';

const meta = {
  title: 'Music/SongCard',
  component: SongCard,
  decorators: [
    (Story) => (
      <div className="max-w-sm p-8">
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
  play: async ({ canvasElement }) => {
    // One of each is singular in English (#362).
    await expect(within(canvasElement).getByText('1 version · 1 singer')).toBeInTheDocument();
  },
};

/** Boundary (#362): two versions by one talent — plural and singular side by side. */
export const TwoVersionsOneSinger: Story = {
  args: {
    song: songRef('two-takes', 'Two takes', '/en/music/songs/two-takes'),
    versionCount: 2,
    singerCount: 1,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('2 versions · 1 singer')).toBeInTheDocument();
  },
};

/** 「動画53本、33人」 (#531). */
export const Japanese: Story = {
  args: {
    song: songRef('king', 'KING', '/ja/music/songs/king'),
    versionCount: 53,
    singerCount: 33,
    labels: ja.songs,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('動画53本、33人')).toBeInTheDocument();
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
