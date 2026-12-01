import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';
import { paintedColor } from '@/utils/painted-color';

import { SongHistoryTimeline } from './SongHistoryTimeline';

const meta = {
  title: 'Music/SongHistoryTimeline',
  component: SongHistoryTimeline,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="p-8" style={{ maxWidth: 640 }}>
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
    // Each flag keeps its own colours (`Badge`'s story checks every tone in full).
    for (const [flag, text] of [
      ['debut', '#ffffff'],
      ['first_cover', '#ffffff'],
      ['first_original', '#fee685'],
      ['latest_original', '#a4f4cf'],
    ]) {
      const { color } = getComputedStyle(canvas.getByTestId(`song-history-flag-${flag}`));
      await expect(paintedColor(color), flag).toEqual(paintedColor(text));
    }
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
    await expect(
      canvas.getByText(/No songs by Hoshimachi Suisei.*Shorts, karaoke and dance covers/),
    ).toBeVisible();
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

/**
 * A 踊ってみた debut (#187): the entry badge reads the distinct `dance` label instead of
 * 歌ってみた, even while carrying the "first song" milestone flag.
 */
export const DanceDebut: Story = {
  args: {
    entries: [
      {
        id: 'dance1',
        title: '【踊ってみた】モニタリング / DECO*27',
        startedAt: '2023-02-01T00:00:00Z',
        kind: 'dance',
        milestones: ['debut'],
        yearLabel: 2023,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Dance cover')).toBeVisible();
    await expect(canvas.getByTestId('song-history-flag-debut')).toBeVisible();
  },
};

/** Dance badge in Japanese: reads 踊ってみた, not 歌ってみた. */
export const DanceLocalized: Story = {
  args: {
    locale: 'ja',
    labels: ja.music.talent.history,
    cardLabels: ja.music.card,
    entries: [
      {
        id: 'jadance',
        title: '【踊ってみた】モニタリング / DECO*27',
        startedAt: '2023-02-01T00:00:00Z',
        kind: 'dance',
        milestones: ['debut'],
        yearLabel: 2023,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('踊ってみた')).toBeVisible();
    await expect(canvas.queryByText('歌ってみた')).not.toBeInTheDocument();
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
