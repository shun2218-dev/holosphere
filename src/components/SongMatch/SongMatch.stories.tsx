import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { SongMatch } from './SongMatch';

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
      post: '最初は星街すいせい、2024年3月22日',
      art: { videoId: '8ZP5eqm4JqM', vertical: false },
    },
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] p-5 md:p-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SongMatch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The picture is whole: 46% of the row beside the text, or the full width under it. */
export const Populated: Story = {
  args: { others: [{ title: 'ビビデバ2', href: '/ja/music/songs/y' }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByTestId('song-match-link');
    await expect(link).toHaveAttribute('href', '/ja/music/songs/x');
    // The name is the link's whole accessible name; the counts are its description.
    const heading = canvas.getByRole('heading', { name: 'ビビデバ' });
    await expect(canvas.getByRole('link', { name: 'ビビデバ' })).toContainElement(heading);
    await expect(canvas.getByTestId('song-match-others')).toHaveTextContent('ビビデバ2');

    const art = canvas.getByTestId('video-art-8ZP5eqm4JqM');
    const share = window.matchMedia('(min-width: 48rem)').matches ? 0.46 : 1;
    await expect(art.clientWidth / link.clientWidth).toBeCloseTo(share, 1);
    await expect(art.clientWidth / art.clientHeight).toBeCloseTo(16 / 9, 1);
  },
};

/** The same on a phone, in English. */
export const PhoneInEnglish: Story = {
  ...Populated,
  globals: { viewport: { value: 'mobile1' } },
  args: {
    ...Populated.args,
    song: {
      ...meta.args.song,
      summary: 'Videos: 52, talents: 33',
      post: 'First: Hoshimachi Suisei, Mar 22, 2024',
    },
    othersLabel: 'Other songs',
  },
};

/** The original came after someone's cover or a Short: the text names it, like the picture. */
export const OriginalNotFirst: Story = {
  args: {
    song: { ...meta.args.song, post: 'オリジナル曲は星街すいせい、2024年3月22日' },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('song-match-link')).toHaveAccessibleDescription(
      '33人が参加した動画52本 オリジナル曲は星街すいせい、2024年3月22日',
    );
  },
};

/** The longest one, in English on a phone: it wraps. */
export const OriginalNotFirstInEnglish: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    song: {
      ...meta.args.song,
      summary: 'Videos: 52, talents: 33',
      post: 'Original by Fuwawa Abyssgard and Mococo Abyssgard, Mar 22, 2024',
    },
    othersLabel: 'Other songs',
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

/** Only Shorts: the picture stays vertical, as on the song's page. */
export const OnlyShorts: Story = {
  args: { song: { ...meta.args.song, art: { videoId: 'XZvQ8YB01UM', vertical: true } } },
  play: async ({ canvas }) => {
    const art = canvas.getByTestId('video-art-XZvQ8YB01UM');
    await expect(art.clientWidth / art.clientHeight).toBeCloseTo(9 / 16, 1);
  },
};

/** YouTube has no picture for the video: the placeholder keeps the same box. */
export const NoPicture: Story = {
  args: { song: { ...meta.args.song, art: { videoId: '', vertical: false } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('video-art-placeholder')).toBeVisible();
  },
};

/** No picture, no first post, no other songs: only the name and counts. */
export const Minimal: Story = {
  args: { song: { ...meta.args.song, post: null, art: null } },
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
