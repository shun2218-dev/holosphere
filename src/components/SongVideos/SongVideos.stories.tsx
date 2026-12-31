import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type SongVideoItem, SongVideos } from './SongVideos';

const IDS = ['XZvQ8YB01UM', 'wye1FZ0Dp0s', 'VFErP2bkF4Q', '8ZP5eqm4JqM'];
/** One in four is a wide video, the rest are Shorts. */
const make = (n: number): SongVideoItem[] =>
  Array.from({ length: n }, (_, i) => ({
    id: i < IDS.length ? IDS[i] : `missing-${i}`,
    title: `ビビデバ 動画${i + 1}`,
    vertical: i % 4 !== 3,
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
    asOf: '歌の再生数は2026年10月25日に更新。',
    locale: 'ja',
    labels: ja.music.songHub.videos,
    cardLabels: ja.music.card,
    anniversaryLabels: ja.music.anniversary,
  },
} satisfies Meta<typeof SongVideos>;

export default meta;
type Story = StoryObj<typeof meta>;

const shownIn = (canvasElement: HTMLElement, shape: 'wide' | 'tall') =>
  [
    ...canvasElement.querySelectorAll<HTMLElement>(`[data-testid="song-videos-${shape}"] li`),
  ].filter((item) => item.checkVisibility()).length;

/** Each picture has the shape of its video, with no blurred box around it (#671). */
const expectShapes = async (canvasElement: HTMLElement) => {
  let seen = 0;
  for (const [shape, ratio] of [
    ['wide', 16 / 9],
    ['tall', 9 / 16],
  ] as const) {
    for (const art of canvasElement.querySelectorAll(
      `[data-testid="song-videos-${shape}"] [data-testid^="video-art-"]`,
    )) {
      const { width, height } = art.getBoundingClientRect();
      if (width === 0) continue;
      seen += 1;
      await expect(width / height).toBeCloseTo(ratio, 1);
    }
  }
  await expect(seen).toBeGreaterThan(0);
  // The old box: a blurred copy behind the picture.
  await expect(canvasElement.querySelector('.blur-md')).toBeNull();
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
};

/**
 * Wide videos, then Shorts. Only the first of each, with one link to the rest. Counts
 * match what is hidden.
 */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
    ).toEqual(['動画 5本', 'Shorts 15本']);
    await expect(shownIn(canvasElement, 'wide')).toBe(5);
    await expect(shownIn(canvasElement, 'tall')).toBe(7);
    await expectShapes(canvasElement);
    // The link keeps the video's title even when its picture can't be loaded.
    const art = canvas.getByTestId('video-art-missing-4');
    await waitFor(() => expect(art.querySelector('img')).toBeNull(), { timeout: 10_000 });
    await expect(canvas.getByRole('link', { name: 'ビビデバ 動画5' })).toBeInTheDocument();
    await expect(canvas.getByTestId('song-kind-all')).toHaveTextContent(/^選択中すべて/);
    await expect(canvas.getByTestId('song-more')).toHaveTextContent('残りの8本を見る');
    await expect(canvas.getByTestId('song-more')).toHaveAttribute('href', `${BASE}?all=1`);
    await expect(canvas.getByTestId('song-more-phone')).toHaveTextContent('残りの13本を見る');
  },
};

/** Two wide videos to a row and three Shorts, and fewer of both at first. */
export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile2' } },
  play: async ({ canvasElement }) => {
    await expect(shownIn(canvasElement, 'wide')).toBe(4);
    await expect(shownIn(canvasElement, 'tall')).toBe(3);
    await expect(within(canvasElement).getByTestId('song-more-phone')).toBeVisible();
    await expectShapes(canvasElement);
  },
};

/** Only Shorts: two rows, and no heading, since there is nothing to tell apart. */
export const OnlyShorts: Story = {
  args: { videos: make(20).filter(({ vertical }) => vertical) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('heading', { level: 3 })).toBeNull();
    await expect(shownIn(canvasElement, 'tall')).toBe(14);
    await expect(canvas.getByTestId('song-more')).toHaveTextContent('残りの1本を見る');
    await expect(canvas.getByTestId('song-more-phone')).toHaveTextContent('残りの9本を見る');
  },
};

export const OnlyShortsOnAPhone: Story = {
  args: OnlyShorts.args,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expect(shownIn(canvasElement, 'tall')).toBe(6);
    await expectShapes(canvasElement);
  },
};

/** Only wide videos: two rows, and no heading. */
export const OnlyWide: Story = {
  args: { videos: make(40).filter(({ vertical }) => !vertical) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('heading', { level: 3 })).toBeNull();
    await expect(shownIn(canvasElement, 'wide')).toBe(8);
    await expect(canvas.getByTestId('song-more')).toHaveTextContent('残りの2本を見る');
    await expectShapes(canvasElement);
  },
};

/** The headings in English. */
export const English: Story = {
  args: { ...ENGLISH, locale: 'en', labels: en.music.songHub.videos, cardLabels: en.music.card },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['Videos 5', 'Shorts 15']);
  },
};

/** On a phone too, nothing stays hidden once every video was asked for. */
export const AllOnAPhone: Story = {
  args: { allHref: null },
  globals: { viewport: { value: 'mobile2' } },
  play: async ({ canvasElement }) => {
    await expect(shownIn(canvasElement, 'wide')).toBe(5);
    await expect(shownIn(canvasElement, 'tall')).toBe(15);
    await expect(within(canvasElement).queryByTestId('song-more-phone')).toBeNull();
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
  args: { videos: make(9) },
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

/** One wide video and one Short: two headings, and no order to change. */
export const OneOfEach: Story = {
  args: { videos: make(4).slice(2) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('heading', { level: 3 })).toHaveLength(2);
    await expect(canvas.queryByTestId('song-sort')).toBeNull();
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
