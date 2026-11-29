import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { SongMatch } from './SongMatch';

const ART = ['XZvQ8YB01UM', 'wye1FZ0Dp0s', 'VFErP2bkF4Q'].map((videoId) => ({
  videoId,
  vertical: true,
}));

const meta = {
  title: 'Music/SongMatch',
  component: SongMatch,
  parameters: { nextjs: { appDirectory: true } },
  args: {
    othersLabel: 'ほかの曲',
    song: {
      title: 'ビビデバ',
      href: '/ja/music/songs/x',
      summary: '33人が参加した動画52本',
      first: '最初は星街すいせい、2024年3月22日',
      art: ART,
    },
  },
  decorators: [
    (Story) => (
      <div className="bg-page p-8 text-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SongMatch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  args: { others: [{ title: 'ビビデバ2', href: '/ja/music/songs/y' }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-match-link')).toHaveAttribute(
      'href',
      '/ja/music/songs/x',
    );
    // The name is the link's whole accessible name; the counts are its description.
    const heading = canvas.getByRole('heading', { name: 'ビビデバ' });
    await expect(canvas.getByRole('link', { name: 'ビビデバ' })).toContainElement(heading);
    await expect(canvas.getByTestId('song-match-others')).toHaveTextContent('ビビデバ2');
  },
};

/** No pictures, no first post, no other songs: only the name and counts. */
export const Minimal: Story = {
  args: { song: { ...meta.args.song, first: null, art: [] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('song-match-others')).toBeNull();
  },
};

/** A very long name steps down in size and wraps. */
export const LongTitle: Story = {
  args: {
    song: {
      ...meta.args.song,
      title: 'とても長い曲名が検索に一致しても画面からはみ出さずに折り返して表示されます',
    },
  },
};
