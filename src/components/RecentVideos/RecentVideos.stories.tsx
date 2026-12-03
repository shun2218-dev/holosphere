import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type RecentVideoItem, RecentVideos } from './RecentVideos';

const video = (
  id: string,
  title: string,
  startedAt: string,
  durationMin: number,
  tags: string[],
): RecentVideoItem => ({ id, title, startedAt, durationMin, tags });

/** Six of 星街すいせい's videos, as in the design. */
const SIX: RecentVideoItem[] = [
  video(
    'XZvQ8YB01UM',
    '新曲「#ゾンビゾンビゾンビ」Release 初歌唱の路上ライブの様子をお届け',
    '2026-10-25T03:00:00.000Z',
    1,
    ['shorts'],
  ),
  video(
    '8ZP5eqm4JqM',
    '【雑談】神戸ライブ・路上ライブ・新曲・盛り沢山情報',
    '2026-10-25T12:00:00.000Z',
    98,
    ['chatting'],
  ),
  video(
    'missing-1',
    '【新事業計画⁉ / VRchat】ライブお疲れ＆スタッフからプレゼン資料',
    '2026-10-24T13:00:00.000Z',
    48,
    [],
  ),
  video(
    'X9zw0QF12Kc',
    'ゾンビゾンビゾンビ / 星街すいせい (official)',
    '2026-10-24T09:00:00.000Z',
    3,
    ['original'],
  ),
  video(
    'UpEPkPg8YP4',
    '【歌舞伎町路上ライブ】"ZOMBIE! ZOMBIE!! ZOMBIE!!!"',
    '2026-10-24T05:00:00.000Z',
    40,
    ['singing_stream'],
  ),
  video('missing-2', 'タンポポは耐える。', '2026-10-16T11:00:00.000Z', 65, ['game']),
];

const meta = {
  title: 'Talent/RecentVideos',
  component: RecentVideos,
  parameters: { layout: 'fullscreen' },
  args: {
    videos: SIX,
    headingId: 'recent-heading',
    labels: ja.talent.recentVideos,
    categoryLabels: ja.categoryTrends.chart.categories,
    locale: 'ja' as const,
    today: '2026-12-03',
  },
  decorators: [
    (Story) => (
      <div className="p-5 md:p-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RecentVideos>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Six videos: 3 × 2 on wider screens. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(6);
    await expect(canvas.getByTestId('recent-video-8ZP5eqm4JqM')).toHaveTextContent(
      '雑談・10月25日・1時間38分',
    );
    await expect(canvas.getByTestId('recent-video-missing-1')).toHaveTextContent(
      'その他・10月24日・48分',
    );
  },
};

/** The same on a phone: 2 × 2, so the last two are hidden. */
export const PopulatedOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const items = within(canvasElement).getAllByRole('listitem');
    const visible = items.filter((item) => item.offsetParent !== null);
    await expect(visible).toHaveLength(4);
    const list = within(canvasElement).getByTestId('recent-videos');
    await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
  },
};

/** One video: it keeps its column's width, never the whole row. */
export const OneVideo: Story = {
  args: { videos: SIX.slice(1, 2) },
  play: async ({ canvasElement }) => {
    const item = within(canvasElement).getByRole('listitem');
    const list = within(canvasElement).getByTestId('recent-videos');
    await expect(item.clientWidth).toBeLessThan(list.clientWidth * 0.6);
  },
};

/** Long titles stop after two lines; a video from last year shows its year. */
export const LongTitlesAndLastYear: Story = {
  args: {
    videos: [
      video(
        '8ZP5eqm4JqM',
        '【重大告知】とてつもなく長いタイトルのお知らせ配信です！！！！！ここから先は枠の外にはみ出してはいけません'.repeat(
          2,
        ),
        '2026-01-03T12:00:00.000Z',
        180,
        ['chatting'],
      ),
      video(
        'missing-3',
        'ANextremelyLongWordWithoutAnySpacesThatMustStillWrapInsideItsColumn',
        '2025-12-30T12:00:00.000Z',
        0,
        ['shorts'],
      ),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('recent-video-missing-3')).toHaveTextContent(
      'Shorts・2025年12月30日',
    );
    const list = canvas.getByTestId('recent-videos');
    await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
  },
};

/** No video this year: every date has its year, so none looks recent. */
export const NoVideoThisYear: Story = {
  args: {
    videos: SIX.slice(0, 3).map((video, index) => ({
      ...video,
      startedAt: `2024-0${3 - index}-04T03:00:00.000Z`,
    })),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('recent-video-XZvQ8YB01UM')).toHaveTextContent(
      '2024年3月4日',
    );
  },
};

/** Nothing yet: one line, never an empty grid. */
export const Empty: Story = {
  args: { videos: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('recent-videos-empty')).toHaveTextContent(
      'まだアップロードが記録されていません。',
    );
    await expect(canvas.queryByTestId('recent-videos')).toBeNull();
  },
};

/** In English. */
export const English: Story = {
  args: {
    labels: en.talent.recentVideos,
    categoryLabels: en.categoryTrends.chart.categories,
    locale: 'en' as const,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('recent-video-8ZP5eqm4JqM')).toHaveTextContent(
      'Chatting · Oct 25 · 1h 38m',
    );
  },
};
