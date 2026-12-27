import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { NewSongs } from './NewSongs';

const n = ja.home.newSongs;

const song = (id: string, title: string, original: boolean, people: string, meta: string) => ({
  id,
  title,
  kind: original ? 'オリジナル曲' : '歌ってみた',
  original,
  people,
  meta,
});

const meta = {
  title: 'Home/NewSongs',
  component: NewSongs,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    id: 'new-songs',
    heading: n.heading,
    lead: n.lead,
    empty: n.empty,
    more: { label: n.more, href: '/ja/music' },
    note: 'Shorts、歌枠、歌のない踊ってみたは除いています。再生数は2026年12月4日に更新。',
    songs: [
      song(
        'VPhLXeU25KA',
        '夢幻 / 虎金妃笑虎・鷹嶺ルイ',
        false,
        '虎金妃笑虎・鷹嶺ルイ',
        '12月2日・7万回',
      ),
      song(
        'kPqmld3_lSs',
        '新世界 / 秘密結社holoX',
        false,
        'ラプラス・ダークネス・鷹嶺ルイ・博衣こよりほか2人',
        '12月1日・18.9万回',
      ),
      song('M1GYqy0tHV0', 'PLAY DICE! / ハコス・ベールズ', true, 'Hakos Baelz', '11月30日・11万回'),
      song('di9NZ6ja_mE', 'My Horizon -TV Size-', true, 'Hakos Baelz', '11月29日・57.6万回'),
      song('DeAD2b1x3tQ', '好きにしてやる / 虎金妃笑虎', true, '虎金妃笑虎', '11月28日・10.9万回'),
    ],
  },
  decorators: [
    (Story) => (
      <div className="min-h-screen bg-page px-5 py-10 md:px-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NewSongs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Five newest songs with their kind: a row on a PC, scrolled sideways on a phone. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: n.heading })).toBeVisible();
    const items = canvas.getAllByRole('listitem');
    await expect(items).toHaveLength(5);
    await expect(items[0]).toHaveTextContent('歌ってみた');
    await expect(items[2]).toHaveTextContent('オリジナル曲');
    await expect(within(items[0]).getByRole('link')).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=VPhLXeU25KA',
    );
    // One 「新しい順にすべて見る」 per size; the visible one opens the catalog.
    const more = canvas.getAllByRole('link', { name: new RegExp(n.more) });
    await expect(more.every((link) => link.getAttribute('href') === '/ja/music')).toBe(true);
  },
};

/** A hidden view count, many people, a very long title, and one song only. */
export const EdgeCases: Story = {
  args: {
    note: null,
    songs: [
      song(
        'missing',
        'とても長い曲名'.repeat(10),
        false,
        'さくらみこ・星街すいせい・白上フブキほか5人',
        '12月3日・—',
      ),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(1);
    await expect(canvas.getByText('12月3日・—')).toBeVisible();
  },
};

/** No songs yet (an empty database): one line, without the order, the link or the note. */
export const Empty: Story = {
  args: { songs: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('新しい歌');
    await expect(canvas.getByText('新しい歌はまだありません。')).toBeVisible();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};

export const EmptyEnglish: Story = {
  args: { songs: [], heading: en.home.newSongs.heading, empty: en.home.newSongs.empty },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('New songs');
    await expect(canvas.getByText('No new songs yet.')).toBeVisible();
  },
};
