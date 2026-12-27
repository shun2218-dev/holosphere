import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type SongVideoItem, SongVideos } from './SongVideos';

const IDS = ['XZvQ8YB01UM', 'wye1FZ0Dp0s', 'VFErP2bkF4Q', '8ZP5eqm4JqM'];
const make = (n: number): SongVideoItem[] =>
  Array.from({ length: n }, (_, i) => ({
    id: i < IDS.length ? IDS[i] : `missing-${i}`,
    title: `ビビデバ 動画${i + 1}`,
    vertical: i !== 3,
    kind: i === 0 ? 'original' : i % 2 ? 'cover' : 'dance',
    talents: [{ id: 'suisei', name: '星街すいせい', href: '/ja/talents/suisei' }],
    startedAt: '2024-03-22T12:00:00.000Z',
    viewCount: 1_800_000,
  }));

const BASE = '/ja/music/songs/x';
/** The text that the page passes in, for the English stories. */
const ENGLISH = {
  chips: [
    { key: 'all', label: 'All 20', href: BASE, selected: true },
    { key: 'original', label: 'Originals 1', href: `${BASE}?kind=original`, selected: false },
    { key: 'cover', label: 'Covers 10', href: `${BASE}?kind=cover`, selected: false },
    { key: 'dance', label: 'Dance covers 9', href: `${BASE}?kind=dance`, selected: false },
  ],
  asOf: 'View counts for all music last updated: Oct 25, 2026',
};

const meta = {
  title: 'Music/SongVideos',
  component: SongVideos,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="min-h-screen p-5 md:p-10">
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
    asOf: '楽曲全体で最後に再生数を更新した日: 2026年10月25日',
    locale: 'ja',
    labels: ja.music.songHub.videos,
    cardLabels: ja.music.card,
    anniversaryLabels: ja.music.anniversary,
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
    // The link keeps the video's title even when its picture can't be loaded.
    const art = canvas.getByTestId('video-art-missing-4');
    await waitFor(() => expect(art.querySelector('img')).toBeNull(), { timeout: 10_000 });
    await expect(canvas.getByRole('link', { name: 'ビビデバ 動画5' })).toBeInTheDocument();
    await expect(canvas.getByTestId('song-kind-all')).toHaveTextContent(/^選択中すべて/);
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
        talents: [
          '星街すいせい',
          'さくらみこ',
          'ラプラス・ダークネス',
          'ネリッサ・レイヴンクロフト',
        ].map((name, i) => ({ id: name, name, href: i === 3 ? null : `/ja/talents/${i}` })),
        badges: [{ kind: 'anniversary', years: 2 }],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-video-views-8ZP5eqm4JqM')).toHaveTextContent('—');
    // Names lead to the talents, and a big group folds.
    await expect(canvas.getByRole('link', { name: '星街すいせい' })).toHaveAttribute(
      'href',
      '/ja/talents/0',
    );
    const fold = canvas.getByText('ほか3人');
    // Our caret, not the browser's: it points down once the names are open.
    const caret = within(fold).getByTestId('icon-caret-down');
    const closed = getComputedStyle(caret).rotate;
    await userEvent.click(fold);
    await waitFor(() => expect(getComputedStyle(caret).rotate).not.toBe(closed));
    await expect(canvas.getByRole('link', { name: 'さくらみこ' })).toBeVisible();
    await expect(canvas.queryByTestId('song-sort')).toBeNull();
    await expect(canvas.queryByTestId('song-more-phone')).toBeNull();
  },
};

/** Three people still fit, so nothing folds. Someone not in the roster is plain text. */
export const ThreePeople: Story = {
  args: {
    videos: [
      {
        ...make(1)[0],
        talents: [
          { id: 'suisei', name: 'Hoshimachi Suisei', href: '/en/talents/suisei' },
          { id: 'miko', name: 'Sakura Miko', href: '/en/talents/miko' },
          { id: 'guest', name: 'guest', href: null },
        ],
      },
    ],
    ...ENGLISH,
    locale: 'en',
    labels: en.music.songHub.videos,
    cardLabels: en.music.card,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector('details')).toBeNull();
    await expect(canvas.getByRole('link', { name: 'Sakura Miko' })).toBeVisible();
    await expect(canvas.getByText(/guest/)).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'guest' })).toBeNull();
  },
};

/** A filter with no videos can always be removed. English text. */
export const Empty: Story = {
  args: {
    videos: [],
    clearHref: BASE,
    ...ENGLISH,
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
