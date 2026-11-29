import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type SongVideoItem, SongVideos } from './SongVideos';

const IDS = ['XZvQ8YB01UM', 'wye1FZ0Dp0s', 'VFErP2bkF4Q', '8ZP5eqm4JqM'];
const make = (n: number): SongVideoItem[] =>
  Array.from({ length: n }, (_, i) => ({
    id: i < IDS.length ? IDS[i] : `missing-${i}`,
    title: `ビビデバ #${i + 1}`,
    vertical: i !== 3,
    kind: i === 0 ? 'original' : i % 2 ? 'cover' : 'dance',
    names: '星街すいせい',
    startedAt: '2024-03-22T12:00:00.000Z',
    viewCount: 1_800_000,
  }));

const BASE = '/ja/music/songs/x';
const meta = {
  title: 'Music/SongVideos',
  component: SongVideos,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="min-h-screen bg-page p-5 text-ink md:p-10">
        <Story />
      </div>
    ),
  ],
  args: {
    videos: make(20),
    sort: 'chrono',
    sortHref: `${BASE}?sort=views`,
    chips: [
      { key: 'all', label: 'すべて 20', href: BASE, selected: true },
      { key: 'original', label: 'オリジナル曲 1', href: `${BASE}?kind=original`, selected: false },
      { key: 'cover', label: '歌ってみた 10', href: `${BASE}?kind=cover`, selected: false },
      { key: 'dance', label: '踊ってみた 9', href: `${BASE}?kind=dance`, selected: false },
    ],
    clearHref: null,
    allHref: `${BASE}?all=1`,
    asOf: '2026年10月25日時点のデータ',
    locale: 'ja',
    labels: ja.music.songHub.videos,
    cardLabels: ja.music.card,
  },
} satisfies Meta<typeof SongVideos>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Only the first videos, with a link to the rest. Counts match what is hidden. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelectorAll('[data-testid^="song-video-"]').length).toBe(
      14 * 2, // each item and its view count
    );
    await expect(canvas.getByTestId('song-more')).toHaveTextContent('残りの6本を見る');
    await expect(canvas.getByTestId('song-more')).toHaveAttribute('href', `${BASE}?all=1`);
    await expect(canvas.getByTestId('song-more-phone')).toHaveTextContent('残りの14本を見る');
  },
};

/** Everything, most viewed first: the same list, with no rank numbers. */
export const AllByViews: Story = {
  args: { allHref: null, sort: 'views', sortHref: BASE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelectorAll('li').length).toBe(20);
    await expect(canvas.queryByTestId('song-more')).toBeNull();
    await expect(canvas.getByTestId('song-sort')).toHaveTextContent('投稿順に戻す');
    await expect(canvasElement.textContent).not.toMatch(/#1(?!\d)|1位/);
  },
};

/** More than a phone shows at first, but not more than a wide screen does. */
export const OnlyPhonesNeedMore: Story = {
  args: { videos: make(10) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('song-more')).toBeNull();
    await expect(canvas.getByTestId('song-more-phone')).toHaveTextContent('残りの4本を見る');
  },
};

/** One video with a hidden view count, many people and an anniversary. */
export const SingleVideo: Story = {
  args: {
    videos: [
      {
        ...make(4)[3],
        viewCount: null,
        names: '星街すいせい、さくらみこ、ラプラス・ダークネス、ネリッサ・レイヴンクロフト',
        badges: [{ kind: 'anniversary', years: 2 }],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-video-views-8ZP5eqm4JqM')).toHaveTextContent('—');
    await expect(canvas.queryByTestId('song-sort')).toBeNull();
    await expect(canvas.queryByTestId('song-more-phone')).toBeNull();
  },
};

/** A filter with no videos can always be removed. English text. */
export const Empty: Story = {
  args: {
    videos: [],
    clearHref: BASE,
    locale: 'en',
    labels: en.music.songHub.videos,
    cardLabels: en.music.card,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-videos-empty')).toBeInTheDocument();
    await expect(canvas.getByTestId('song-clear')).toHaveAttribute('href', BASE);
  },
};
