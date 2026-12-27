import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { TALENTS } from '@/data/hololive';
import type { SongGains } from '@/domain/song/song-growth';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentSongs } from './TalentSongs';

const SUISEI = TALENTS.find((talent) => talent.id === 'hoshimachi-suisei')?.color ?? '';

/** Gains by id, each over a whole 7 days. */
const weekly = (views: Record<string, number>): SongGains =>
  Object.fromEntries(Object.entries(views).map(([id, gained]) => [id, { views: gained, days: 7 }]));

const video = (id: string, title: string, viewCount: number | null = 12_704_000) => ({
  id,
  title,
  startedAt: '2025-03-05T12:00:00.000Z',
  viewCount,
});

const labels = (dict: typeof ja) => ({
  growth: dict.talent.songGrowth,
  count: dict.talent.views.count,
  statHidden: dict.music.card.statHidden,
});

const meta = {
  title: 'Talent/TalentSongs',
  component: TalentSongs,
  parameters: { layout: 'fullscreen' },
  args: {
    id: 'top-songs',
    heading: 'よく見られている歌',
    empty: ja.talent.topSongsEmpty,
    columns: 'three',
    locale: 'ja',
    labels: labels(ja),
    videos: [
      video('lGQDHKzLznE', 'ビビデバ / 星街すいせい(official)', 193_400_000),
      // 93% of the way from 6,000万 to 7,000万, so its line takes the accent.
      video('8ZP5eqm4JqM', 'フォニイ / 星街すいせい(Cover)', 69_308_000),
      video('XZvQ8YB01UM', 'Stellar Stellar / 星街すいせい(official)', 57_184_000),
    ],
    gains: weekly({ lGQDHKzLznE: 410_000, '8ZP5eqm4JqM': 52_000, XZvQ8YB01UM: 38_000 }),
  },
  decorators: [
    (Story) => (
      <TalentTheme theme={talentTheme(SUISEI)}>
        <div className="p-5 md:p-10">
          <Story />
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentSongs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The most viewed three: views, 「+41万 この7日」, the line and what is left to 2億. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('top-songs-views-lGQDHKzLznE')).toHaveTextContent('1.93億回');
    await expect(canvas.getByTestId('top-songs-gain-lGQDHKzLznE')).toHaveTextContent(
      '+41万 この7日',
    );
    // The real remaining value, never rounded to the milestone.
    await expect(canvas.getByTestId('top-songs-milestone-lGQDHKzLznE')).toHaveTextContent(
      '2億まで あと660万',
    );
    await expect(canvas.getByTestId('top-songs-milestone-8ZP5eqm4JqM')).toHaveTextContent(
      '7,000万まで あと69.2万',
    );
  },
};

/** The four newest originals: two per row on a phone, the gain without 「この7日」. */
export const Originals: Story = {
  args: {
    id: 'recent-originals',
    heading: '最近のオリジナル曲',
    columns: 'four',
    videos: [
      video('2Z6f4XNNOls', 'ゾンビゾンビゾンビ', 1_437_000),
      video('kPqmld3_lSs', 'GUM&DROP', 2_749_000),
      video('M1GYqy0tHV0', '星をみる少女', 1_657_000),
      video('di9NZ6ja_mE', 'Going My Way / AZKi × 星街すいせい', 1_002_000),
    ],
    gains: weekly({
      '2Z6f4XNNOls': 61_000,
      kPqmld3_lSs: 12_000,
      M1GYqy0tHV0: 0,
      di9NZ6ja_mE: 4_100,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('recent-originals-gain-M1GYqy0tHV0')).toHaveTextContent('+0');
    await expect(canvas.getByTestId('recent-originals-milestone-2Z6f4XNNOls')).toHaveTextContent(
      '200万まで あと56.3万',
    );
  },
};

/**
 * Right after the release the nightly rollup is empty: every gain is 「—」, read out
 * as no record, and nothing fails.
 */
export const NoGainsYet: Story = {
  args: { gains: {} },
  play: async ({ canvasElement }) => {
    const gain = within(canvasElement).getByTestId('top-songs-gain-lGQDHKzLznE');
    await expect(gain).toHaveTextContent('— この7日');
    await expect(gain).toHaveTextContent(ja.talent.songGrowth.noneAria);
  },
};

/**
 * A hidden view count (「—」, never 0, and no milestone), a song past 2億 (there is
 * always a next one), a very long title, and 0 views gained.
 */
export const EdgeCases: Story = {
  args: {
    columns: 'four',
    videos: [
      video('missing', 'とても長い曲名'.repeat(12), null),
      video('past', '2億回を超えた歌', 205_000_000),
      video('8ZP5eqm4JqM', '強風オールバック (Cover)', 99_999),
    ],
    gains: weekly({ missing: 1_000, past: 0 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('top-songs-views-missing')).toHaveTextContent('—');
    await expect(canvas.queryByTestId('top-songs-milestone-missing')).toBeNull();
    await expect(canvas.getByTestId('top-songs-milestone-past')).toHaveTextContent(
      '2.5億まで あと4,500万',
    );
    await expect(canvas.getByTestId('top-songs-milestone-8ZP5eqm4JqM')).toHaveTextContent(
      '10万まで あと1',
    );
  },
};

/**
 * Just short of a milestone, the count never reads as if it were there (#546):
 * 「1.96億回」 and 「1.99億回」 beside 「2億まで」, and 「2億」 only from 2億.
 */
export const JustShort: Story = {
  args: {
    columns: 'four',
    videos: [
      video('short', 'あと400万回の歌', 196_000_000),
      video('one', 'あと1回の歌', 199_999_999),
      video('there', 'ちょうど2億回の歌', 200_000_000),
      video('small', 'あと1回で200万回の歌', 1_999_999),
    ],
    gains: weekly({ short: 410_000, one: 1_234_567, there: 123_456_789, small: 12_000 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('top-songs-views-short')).toHaveTextContent('1.96億回');
    await expect(canvas.getByTestId('top-songs-milestone-short')).toHaveTextContent(
      '2億まで あと400万',
    );
    await expect(canvas.getByTestId('top-songs-views-one')).toHaveTextContent('1.99億回');
    await expect(canvas.getByTestId('top-songs-views-there')).toHaveTextContent('2億回');
    await expect(canvas.getByTestId('top-songs-views-small')).toHaveTextContent('199万回');
  },
};

export const JustShortEnglish: Story = {
  args: { ...JustShort.args, locale: 'en', labels: labels(en) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('top-songs-views-short')).toHaveTextContent('196M views');
    await expect(canvas.getByTestId('top-songs-views-one')).toHaveTextContent('199M views');
    await expect(canvas.getByTestId('top-songs-views-there')).toHaveTextContent('200M views');
    await expect(canvas.getByTestId('top-songs-views-small')).toHaveTextContent('1.9M views');
  },
};

export const English: Story = {
  args: { locale: 'en', heading: 'Most-viewed songs', labels: labels(en) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('top-songs-gain-lGQDHKzLznE')).toHaveTextContent(
      '+410K last 7 days',
    );
    await expect(
      within(canvasElement).getByTestId('top-songs-milestone-lGQDHKzLznE'),
    ).toHaveTextContent('to 200M 6.6M to go');
  },
};

/** No original song yet: one line. */
export const Empty: Story = {
  args: {
    id: 'recent-originals',
    heading: ja.talent.recentOriginals,
    empty: ja.talent.recentOriginalsEmpty,
    columns: 'four',
    videos: [],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('最近のオリジナル曲');
    await expect(canvas.getByText('オリジナル曲は、Shorts を除いてまだありません。')).toBeVisible();
  },
};

export const EmptyEnglish: Story = {
  args: {
    id: 'recent-originals',
    heading: en.talent.recentOriginals,
    empty: en.talent.recentOriginalsEmpty,
    columns: 'four',
    videos: [],
    locale: 'en',
    labels: labels(en),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      'Recent original songs',
    );
    await expect(canvas.getByText('No original songs yet, apart from any Shorts.')).toBeVisible();
  },
};

/** Songs, but every view count is hidden or not read yet: none can be the most viewed. */
export const EmptyWithoutViewCounts: Story = {
  args: { videos: [] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('再生数が確認できた歌はまだありません。'),
    ).toBeVisible();
  },
};
