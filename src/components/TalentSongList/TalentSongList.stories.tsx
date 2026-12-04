import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { talentTheme } from '@/domain/talent/talent-theme';
import ja from '@/i18n/dictionaries/ja.json';

import { type SongGroupView, type SongRowView, TalentSongList } from './TalentSongList';

const SUISEI = TALENTS.find((talent) => talent.id === 'hoshimachi-suisei')?.color ?? '';
const l = ja.music.talent.list;
const BASE = '/ja/talents/hoshimachi-suisei/music';

const row = (
  id: string,
  title: string,
  over: Partial<SongRowView> & { remaining?: string; progress?: number } = {},
): SongRowView => {
  const { remaining = 'あと356万', progress = 0.11, ...rest } = over;
  return {
    id,
    title,
    kind: 'オリジナル曲',
    original: true,
    date: '10月24日',
    host: null,
    views: '143.7万回',
    viewsHidden: null,
    milestone: { label: '500万まで', remaining, progress, near: progress >= 0.9 },
    hub: { label: 'この曲のページ（動画2本）', href: '/ja/music/songs/x' },
    ...rest,
  };
};

const IDS = [
  '2Z6f4XNNOls',
  'kPqmld3_lSs',
  'M1GYqy0tHV0',
  'di9NZ6ja_mE',
  'DeAD2b1x3tQ',
  '2wClKY6mmyU',
  '1YrG2WGeIJo',
  'U7jrogmL3Ko',
  'Jz2SeJDfml8',
  'pTwFsTxsf4w',
  'TbhDIlbj64Q',
  'VPhLXeU25KA',
  'FVBQM1Y7ukg',
  'UpEPkPg8YP4',
  'jMSXPPSmsVo',
  'JXvOlJOGU5Y',
  'UYEZL13MUFk',
  'BerwUFzdj4U',
  'lGQDHKzLznE',
  'UmN7Fr_Kf-8',
  'pEIo7LHOxK8',
];

/** 30 songs over three years, so 「もっと見る」 shows on both sizes. */
const many = (): SongGroupView[] => {
  const rows = Array.from({ length: 30 }, (_, i) =>
    row(i < IDS.length ? IDS[i] : `missing-${i}`, `歌 ${i + 1}`, {
      kind: i % 3 === 0 ? '歌ってみた' : 'オリジナル曲',
      original: i % 3 !== 0,
      hub:
        i % 3 === 0 ? { label: 'ほかの人の歌も見る（動画10本）', href: '/ja/music/songs/y' } : null,
    }),
  );
  return [
    { key: '2026', heading: '2026年', count: '8本', rows: rows.slice(0, 8) },
    { key: '2025', heading: '2025年', count: '11本', rows: rows.slice(8, 19) },
    { key: '2024', heading: '2024年', count: '11本', rows: rows.slice(19) },
  ];
};

const meta = {
  title: 'Talent/TalentSongList',
  component: TalentSongList,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    heading: l.heading,
    locale: 'ja',
    tabs: [
      { id: 'songs', label: '歌', count: '30', href: BASE, active: true },
      { id: 'shorts', label: 'Shorts', count: '141', href: `${BASE}?tab=shorts`, active: false },
      { id: 'karaoke', label: '歌枠', count: '24', href: `${BASE}?tab=karaoke`, active: false },
    ],
    tabsLabel: l.tabsAria,
    chips: [
      { id: 'all', label: 'すべて', count: '30', href: BASE, active: true },
      {
        id: 'original',
        label: 'オリジナル曲',
        count: '20',
        href: `${BASE}?type=original`,
        active: false,
      },
      { id: 'cover', label: '歌ってみた', count: '10', href: `${BASE}?type=cover`, active: false },
      {
        id: 'solo',
        label: 'ソロ',
        count: '17',
        href: `${BASE}?mode=solo`,
        active: false,
        gapBefore: true,
      },
      { id: 'collab', label: 'コラボ', count: '13', href: `${BASE}?mode=collab`, active: false },
    ],
    chipsLabel: l.filtersAria,
    sort: {
      label: l.sort,
      options: [
        { id: 'new', label: '新しい順', href: BASE, active: true },
        { id: 'views', label: 'よく見られている順', href: `${BASE}?sort=views`, active: false },
      ],
    },
    search: { action: BASE, q: '', hidden: [], label: l.search, submit: l.searchSubmit },
    columns: l.columns,
    groups: many(),
    moreLabel: l.more,
    empty: { text: l.empty, clear: null },
  },
  decorators: [
    (Story) => (
      <TalentTheme theme={talentTheme(SUISEI)}>
        <div className="min-h-screen">
          <PageContainer gap="md">
            <Story />
          </PageContainer>
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentSongList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Many songs, by year. 「もっと見る」 adds rows. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-songs-tab-songs')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(canvas.getByRole('heading', { level: 3, name: /2026年/ })).toBeVisible();
    // 24 rows on a PC at first; the phone hides 12 of them with CSS.
    await expect(canvasElement.querySelectorAll('[data-song-row]')).toHaveLength(24);
    await userEvent.click(canvas.getByTestId('talent-songs-more'));
    await expect(canvasElement.querySelectorAll('[data-song-row]')).toHaveLength(30);
  },
};

/** A few songs: no 「もっと見る」. */
export const Few: Story = {
  args: {
    groups: [
      {
        key: '2026',
        heading: '2026年',
        count: '2本',
        rows: [
          row('2Z6f4XNNOls', 'Going My Way / AZKi × 星街すいせい'),
          row('di9NZ6ja_mE', 'Chatter Chatter / 星街すいせい × 宝鐘マリン', {
            host: { label: '宝鐘マリンのチャンネル', href: '/ja/talents/houshou-marine' },
            remaining: 'あと11.4万',
            progress: 0.97,
          }),
        ],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-songs-more')).toBeNull();
    await expect(canvas.getByText('宝鐘マリンのチャンネル')).toHaveAttribute(
      'href',
      '/ja/talents/houshou-marine',
    );
  },
};

/**
 * The edges: one song, a very long title, a hidden view count ("—", never 0), a
 * song past the last milestone, and a song with no page of its own. Sorted by
 * views, so not cut by year.
 */
export const EdgeCases: Story = {
  args: {
    sort: {
      label: l.sort,
      options: [
        { id: 'new', label: '新しい順', href: BASE, active: false },
        { id: 'views', label: 'よく見られている順', href: `${BASE}?sort=views`, active: true },
      ],
    },
    groups: [
      {
        key: 'all',
        heading: null,
        count: null,
        rows: [
          row('lGQDHKzLznE', 'ビビデバ', {
            date: '2024年3月22日',
            views: '2.1億回',
            milestone: null,
            hub: null,
          }),
          row('missing', 'とても長い曲名'.repeat(10), {
            kind: '歌ってみた',
            original: false,
            date: '2019年1月1日',
            views: '—',
            viewsHidden: l.viewsHidden,
            milestone: null,
            hub: { label: 'ほかの人の歌も見る（動画128本）', href: '/ja/music/songs/z' },
          }),
        ],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('heading', { level: 3 })).toBeNull();
    await expect(canvas.getByTestId('talent-song-views-missing')).toHaveTextContent('—');
    await expect(canvas.getByTestId('talent-song-views-missing')).toHaveTextContent(l.viewsHidden);
    await expect(canvas.queryByTestId('talent-song-milestone-lGQDHKzLznE')).toBeNull();
  },
};

/** A search that finds nothing: say so, and offer to clear it. */
export const NothingMatches: Story = {
  args: {
    search: { action: BASE, q: 'ないきょく', hidden: [], label: l.search, submit: l.searchSubmit },
    chips: [{ id: 'all', label: 'すべて', count: '0', href: BASE, active: true }],
    groups: [],
    empty: { text: l.empty, clear: { label: l.clear, href: BASE } },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-songs-empty')).toHaveTextContent(l.empty);
    await expect(canvas.getByRole('link', { name: l.clear })).toHaveAttribute('href', BASE);
  },
};

/** A dance-covers tab, shown only when they have some. */
export const DanceTab: Story = {
  args: {
    tabs: [
      { id: 'songs', label: '歌', count: '12', href: BASE, active: false },
      { id: 'dance', label: '踊ってみた', count: '1', href: `${BASE}?tab=dance`, active: true },
      { id: 'shorts', label: 'Shorts', count: '3', href: `${BASE}?tab=shorts`, active: false },
    ],
    chips: [{ id: 'all', label: 'すべて', count: '1', href: `${BASE}?tab=dance`, active: true }],
    groups: [
      {
        key: '2025',
        heading: '2025年',
        count: '1本',
        rows: [
          row('pTwFsTxsf4w', 'パンダヒーロー 踊ってみた', { kind: '踊ってみた', original: false }),
        ],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('talent-songs-tab-dance')).toHaveAttribute(
      'aria-current',
      'page',
    );
  },
};
