import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { LIST_PAGE } from '@/components/ui/list-page';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { BranchSongs } from './BranchSongs';

const songs = TALENT_PICTURES.slice(0, 6).map(({ videoId }, index) => ({
  id: videoId,
  title:
    index === 2
      ? 'めにしゅき♡ラッシュっしゅ! - 尾丸ポルカ/不知火フレア/儒烏風亭らでん/虎金妃笑虎(cover) とても長い題名'
      : '【歌ってみた】ファンファーレ(cover)',
  people: index === 1 ? 'アイラニ・イオフィフティーン' : '一条莉々華',
  date: `2026年12月${29 - index}日`,
}));

const meta = {
  title: 'Branches/BranchSongs',
  component: BranchSongs,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className={LIST_PAGE}>
        <Story />
      </div>
    ),
  ],
  args: {
    songs,
    more: { label: 'JP の歌の動画を1,805本すべて見る', href: '/ja/music?branch=jp' },
    labels: ja.branch.songs,
  },
} satisfies Meta<typeof BranchSongs>;

export default meta;
type Story = StoryObj<typeof meta>;

const PHONE = { viewport: { value: 'mobile2' } };
const SMALL_PHONE = { viewport: { value: 'mobile1' } };

/** Nothing is wider than the screen. */
async function fits() {
  const { scrollWidth, clientWidth } = document.documentElement;
  await expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

/** Six on a PC, four on a phone. Each opens YouTube, and none has a view count. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const shown = canvas.getAllByTestId(/^branch-song-/).filter((one) => one.offsetParent);
    await expect(shown).toHaveLength(window.innerWidth < 768 ? 4 : 6);
    await expect(shown[0]).toHaveAttribute(
      'href',
      `https://www.youtube.com/watch?v=${songs[0].id}`,
    );
    await expect(canvas.getByRole('link', { name: /1,805本/ })).toHaveAttribute(
      'href',
      '/ja/music?branch=jp',
    );
    await expect(canvas.queryByText(/回/)).toBeNull();
    await fits();
  },
};

export const PopulatedPhone: Story = { ...Populated, globals: PHONE };

/** One song, in English, on the narrowest phone. */
export const OneOnAPhone: Story = {
  globals: SMALL_PHONE,
  args: {
    songs: [{ ...songs[2], people: 'Airani Iofifteen', date: 'Dec 27, 2026' }],
    more: { label: 'See the ID song video', href: '/en/music?branch=id' },
    labels: en.branch.songs,
  },
  play: async () => fits(),
};

export const Empty: Story = {
  args: { songs: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('heading')).toBeNull();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};
