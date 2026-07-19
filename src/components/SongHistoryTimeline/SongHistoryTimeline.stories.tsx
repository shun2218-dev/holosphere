import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { SongHistoryTimeline } from './SongHistoryTimeline';

const meta = {
  title: 'Music/SongHistoryTimeline',
  component: SongHistoryTimeline,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white" style={{ maxWidth: 640 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    talentName: 'Hoshimachi Suisei',
    locale: 'en' as const,
    entries: [],
  },
} satisfies Meta<typeof SongHistoryTimeline>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: a full arc — debut/first cover, first original, latest original. */
export const Populated: Story = {
  args: {
    entries: [
      {
        id: 'cov1',
        title: 'Comet (Cover)',
        startedAt: '2019-05-01T00:00:00Z',
        kind: 'cover',
        milestones: ['debut', 'first_cover'],
        yearLabel: 2019,
      },
      {
        id: 'org1',
        title: 'Stellar Stellar',
        startedAt: '2021-11-01T00:00:00Z',
        kind: 'original',
        milestones: ['first_original'],
        yearLabel: 2021,
      },
      {
        id: 'org2',
        title: 'Bibbidiba',
        startedAt: '2024-05-01T00:00:00Z',
        kind: 'original',
        milestones: ['latest_original'],
        yearLabel: 2024,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-history-flag-debut')).toHaveTextContent('First song');
    await expect(canvas.getByTestId('song-history-flag-first_original')).toBeVisible();
    await expect(canvas.getByTestId('song-history-year-2019')).toBeVisible();
    // No rank/ordinal — a journey, not a leaderboard, and no length-encoded time (G6).
    await expect(canvas.queryByText(/#1|1st place|rank/i)).toBeNull();
  },
};

/** Empty: no music yet → an encouraging note, no timeline. */
export const Empty: Story = {
  args: { entries: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-history-empty')).toBeVisible();
    await expect(canvas.getByText(/when Hoshimachi Suisei sings/)).toBeVisible();
  },
};

/** Edge: a single video that is both the debut and the first cover. */
export const EdgeCases: Story = {
  args: {
    entries: [
      {
        id: 'only',
        title: 'A Whole New World (Cover)',
        startedAt: '2020-03-22T00:00:00Z',
        kind: 'cover',
        milestones: ['debut', 'first_cover'],
        yearLabel: 2020,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-history-only')).toBeVisible();
    await expect(canvas.getByTestId('song-history-flag-debut')).toBeVisible();
    await expect(canvas.getByTestId('song-history-flag-first_cover')).toBeVisible();
  },
};

/** Japanese locale + dictionary labels. */
export const Localized: Story = {
  args: {
    talentName: '星街すいせい',
    locale: 'ja' as const,
    labels: ja.music.talent.history,
    cardLabels: ja.music.card,
    entries: [
      {
        id: 'cov1',
        title: 'コメット (Cover)',
        startedAt: '2019-05-01T00:00:00Z',
        kind: 'cover',
        milestones: ['debut', 'first_cover'],
        yearLabel: 2019,
      },
      {
        id: 'org1',
        title: 'Stellar Stellar',
        startedAt: '2021-11-01T00:00:00Z',
        kind: 'original',
        milestones: ['first_original'],
        yearLabel: 2021,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('歌のあゆみ')).toBeVisible();
    await expect(canvas.getByTestId('song-history-flag-debut')).toHaveTextContent('はじめての歌');
  },
};
