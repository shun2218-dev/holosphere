import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { SongStage, type SongStageItem } from './SongStage';

const SONGS: SongStageItem[] = [
  {
    songKey: 'ビビデバ',
    title: 'ビビデバ',
    href: '/ja/music/songs/a',
    meta: '52本、33人',
    art: [
      { videoId: 'XZvQ8YB01UM', vertical: true },
      { videoId: 'wye1FZ0Dp0s', vertical: true },
      { videoId: 'VFErP2bkF4Q', vertical: true },
    ],
  },
  {
    songKey: 'landscape',
    title: '横長の動画だけの曲',
    href: '/ja/music/songs/b',
    meta: '2本、1人',
    art: [{ videoId: '8ZP5eqm4JqM', vertical: false }],
  },
  {
    songKey: 'long',
    title: 'とても長い曲名がここに入っても枠からはみ出さずに省略されます',
    href: '/ja/music/songs/c',
    meta: '1,234本、74人',
    art: [{ videoId: 'missing-id', vertical: true }],
  },
];

const meta = {
  title: 'Music/SongStage',
  component: SongStage,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: { label: '歌い継がれた曲' },
  decorators: [
    (Story) => (
      <div className="relative isolate min-h-screen overflow-hidden bg-page py-10 text-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SongStage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Keyboard focus opens a song, exactly like pointing at it. */
export const Populated: Story = {
  args: { songs: SONGS },
  play: async ({ canvasElement }) => {
    const items = within(canvasElement).getAllByRole('listitem');
    await expect(items[0]).toHaveAttribute('data-open', 'true');
    within(items[1]).getByRole('link').focus();
    await waitFor(() => expect(items[1]).toHaveAttribute('data-open', 'true'));
    await expect(items[0]).toHaveAttribute('data-open', 'false');
    await userEvent.hover(within(items[0]).getByRole('link'));
    await waitFor(() => expect(items[0]).toHaveAttribute('data-open', 'true'));
  },
};

/** The narrowest window with strips. The open song still shows all its pictures. */
export const NarrowestStage: Story = {
  args: { songs: [...SONGS, { ...SONGS[0], songKey: 'fourth', title: '4曲目' }] },
  parameters: {
    viewport: {
      options: { stage: { name: 'Stage', styles: { width: '1024px', height: '800px' } } },
    },
  },
  globals: { viewport: { value: 'stage', isRotated: false } },
};

/** Too narrow for strips: every song is open, two to a row. */
export const Tablet: Story = {
  args: { songs: SONGS },
  parameters: {
    viewport: {
      options: { tablet: { name: 'Tablet', styles: { width: '768px', height: '1024px' } } },
    },
  },
  globals: { viewport: { value: 'tablet', isRotated: false } },
};

/** One song, one landscape picture. */
export const SingleSong: Story = { args: { songs: [SONGS[1]] } };

/** Nothing derived yet: no empty frame. */
export const Empty: Story = {
  args: { songs: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('list')).toBeNull();
  },
};
