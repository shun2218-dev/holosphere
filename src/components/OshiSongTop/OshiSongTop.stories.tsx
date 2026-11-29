import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { OshiSongTop, type OshiSongTopRow } from './OshiSongTop';

const meta = {
  title: 'Music/OshiSongTop',
  component: OshiSongTop,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-page p-8 text-white" style={{ maxWidth: 640 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    talentName: 'Hoshimachi Suisei',
    rows: [],
    locale: 'en' as const,
  },
} satisfies Meta<typeof OshiSongTop>;

export default meta;
type Story = StoryObj<typeof meta>;

const row = (
  videoId: string,
  title: string,
  rank: number | null,
  viewCount: number | null,
): OshiSongTopRow => ({
  videoId,
  title,
  startedAt: '2023-06-01T12:00:00.000Z',
  rank,
  viewCount,
});

const TOP5: OshiSongTopRow[] = [
  row('v1', 'Stellar Stellar', 1, 54_000_000),
  row('v2', 'ビビデバ', 2, 17_000_000),
  row('v3', 'フォニイ (Cover)', 3, 6_400_000),
  row('v4', 'GHOST', 4, 4_100_000),
  row('v5', 'Bluerose', 5, 2_200_000),
];

/**
 * The populated TOP5 — the ONE place rank numbers are allowed (own-history
 * comparison). The play test asserts the ranks exist here AND that the framing
 * sub-line states the own-history basis.
 */
export const Top5: Story = {
  args: { rows: TOP5 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('oshi-song-rank-v1')).toHaveTextContent('#1');
    await expect(canvas.getByTestId('oshi-song-rank-v5')).toHaveTextContent('#5');
    // The framing names ONLY this talent — the own-history guardrail in copy.
    await expect(canvas.getByText(/only against Hoshimachi Suisei's own songs/)).toBeVisible();
    // Every row links straight to YouTube.
    await expect(canvas.getByTestId('oshi-song-v1')).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=v1',
    );
  },
};

/** Zero music videos: the encouraging empty state (hard gate G4), no ranks. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('oshi-song-top-empty')).toHaveTextContent(
      /No songs by Hoshimachi Suisei.*Shorts, karaoke and dance covers/,
    );
  },
};

/**
 * Hidden view counts are never ranked (hard gate G8): ranked rows first, then
 * the hidden-count rows carry "—" in both the rank slot and the views slot.
 */
export const HiddenCounts: Story = {
  args: {
    rows: [row('v1', 'Stellar Stellar', 1, 54_000_000), row('v2', 'Members-only song', null, null)],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('oshi-song-rank-v1')).toHaveTextContent('#1');
    await expect(canvas.getByTestId('oshi-song-rank-v2')).toHaveTextContent('—');
    await expect(canvas.getByTestId('oshi-song-rank-v2')).not.toHaveTextContent(/#|0/);
  },
};

/** All counts hidden — every row unranked, list still renders (not empty). */
export const AllHidden: Story = {
  args: {
    rows: [row('v1', 'Song A', null, null), row('v2', 'Song B', null, null)],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('oshi-song-rank-v1')).toHaveTextContent('—');
    await expect(canvas.getByTestId('oshi-song-rank-v2')).toHaveTextContent('—');
  },
};

/** Japanese locale + dictionary labels. */
export const Localized: Story = {
  args: {
    rows: TOP5.slice(0, 2),
    talentName: '星街すいせい',
    labels: ja.music.oshiTop,
    locale: 'ja' as const,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('推しの歌 TOP')).toBeVisible();
    await expect(canvas.getByText(/星街すいせい 自身の楽曲の中だけ/)).toBeVisible();
  },
};
