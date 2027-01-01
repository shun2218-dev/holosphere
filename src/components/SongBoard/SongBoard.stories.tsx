import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { songRows } from '@/components/SongRow/song-row-fixtures';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { SongBoard } from './SongBoard';

const PHONE = { viewport: { value: 'mobile1' } };
const rising = ja.music.rising;
const passed = ja.music.passedDown;

const meta = {
  title: 'Music/SongBoard',
  component: SongBoard,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="max-w-[624px] p-5">
        <Story />
      </div>
    ),
  ],
  args: {
    testId: 'music-rising',
    heading: rising.heading,
    sub: rising.sub,
    listAria: rising.listAria,
    emptyText: rising.empty,
    mobileVisible: 3,
    rows: songRows(
      'ja',
      ['+64万回', '+38.4万回', '+37.2万回', '+29.5万回', '+27.8万回'].map((gain) => ({ gain })),
    ),
    notes: ['2026年6月14日から計測', '2026年12月31日に集計'],
  },
} satisfies Meta<typeof SongBoard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 「いま伸びている歌」: five songs, three on a phone. */
export const Rising: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('いま伸びている歌');
    const list = canvas.getByRole('list', { name: 'いま伸びている歌' });
    const shown = window.innerWidth < 768 ? 3 : 5;
    await expect(within(list).getAllByRole('listitem')).toHaveLength(shown);
    await expect(within(list).getAllByRole('link')[0]).toHaveAttribute(
      'href',
      '/ja/music/songs/song-0',
    );
    await expect(canvas.getByTestId('music-rising-notes')).toHaveTextContent('集計');
    // Songs are in an order, but nobody is "#1".
    await expect(canvas.queryByText(/#1|1位/)).toBeNull();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

export const RisingPhone: Story = { ...Rising, globals: PHONE };

/** 「歌い継がれた曲」: how widely each was sung, and its first three posters, first one first. */
export const PassedDown: Story = {
  args: {
    testId: 'music-passed-down',
    heading: passed.heading,
    sub: passed.sub,
    listAria: passed.listAria,
    emptyText: passed.empty,
    notes: undefined,
    rows: songRows('ja', [
      { reach: '動画53本、33人', detail: '星街すいせい、白上フブキ、宝鐘マリン ほか30人' },
      { reach: '動画41本、23人', detail: '轟はじめ、天音かなた、博衣こより ほか20人' },
      { reach: '動画36本、11人', detail: '博衣こより、AZKi、天音かなた ほか8人' },
      { reach: '動画30本、25人', detail: '天音かなた、博衣こより、桃鈴ねね ほか22人' },
      { reach: '動画28本、23人', detail: 'さくらみこ、クレイジー・オリー、白上フブキ ほか20人' },
    ]),
  },
  play: async ({ canvasElement }) => {
    const first = within(canvasElement).getAllByRole('link')[0];
    await expect(first).toHaveTextContent('動画53本、33人');
    await expect(first).toHaveTextContent('星街すいせい、白上フブキ、宝鐘マリン ほか30人');
  },
};

export const PassedDownPhone: Story = { ...PassedDown, globals: PHONE };

/** In English, with the same gain twice: both show, in the order given. */
export const English: Story = {
  args: {
    heading: en.music.rising.heading,
    sub: en.music.rising.sub,
    listAria: en.music.rising.listAria,
    rows: songRows('en', [{ gain: '+50K views' }, { gain: '+50K views' }]),
    notes: ['Tracking since Jun 14, 2026', 'Calculated on Dec 31, 2026'],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByText('+50K views')).toHaveLength(2);
  },
};

/** Nothing gained views, or nothing is counted yet: it says so, without a box. */
export const Empty: Story = {
  args: { rows: [], notes: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('music-rising-empty')).toHaveTextContent(rising.empty);
    await expect(canvas.queryByRole('list')).toBeNull();
    await expect(canvas.queryByTestId('music-rising-notes')).toBeNull();
  },
};
