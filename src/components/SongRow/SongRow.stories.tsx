import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { songRef } from '@/domain/view/refs';

import { SongRow } from './SongRow';
import { songRows } from './song-row-fixtures';

const PHONE = { viewport: { value: 'mobile1' } };

const meta = {
  title: 'Music/SongRow',
  component: SongRow,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <ul className="max-w-[420px] p-5">
        <li className="border-line border-t">
          <Story />
        </li>
      </ul>
    ),
  ],
  args: songRows('ja', [{ reach: '動画53本、33人' }])[0],
} satisfies Meta<typeof SongRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const picture = (canvasElement: HTMLElement) =>
  within(canvasElement).getByTestId('song-row-art').getBoundingClientRect();

/** The list of songs (`/music/songs`): the whole row is one link. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: /ビビデバ.*動画53本、33人/ });
    await expect(link).toHaveAttribute('href', '/ja/music/songs/song-0');
    await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    const { width, height } = picture(canvasElement);
    await expect(width).toBe(window.innerWidth < 768 ? 96 : 112);
    await expect(width / height).toBeCloseTo(16 / 9, 1);
  },
};

export const PopulatedPhone: Story = { ...Populated, globals: PHONE };

/** A Short: its vertical picture fills the same box, without the dark sides of its file. */
export const Short: Story = {
  args: songRows('ja', [{}, {}, { reach: '動画36本、11人' }])[2],
  play: async ({ canvasElement }) => {
    const box = picture(canvasElement);
    await expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
    const file = within(canvasElement).getByTestId('video-art-Coy8q-hVgSI');
    const { left, right, top, bottom } = file.getBoundingClientRect();
    // The middle 9:16 of the file covers the box from edge to edge.
    const third = ((bottom - top) * 9) / 16;
    const middle = (left + right) / 2;
    await expect(middle - third / 2).toBeLessThanOrEqual(box.left + 1);
    await expect(middle + third / 2).toBeGreaterThanOrEqual(box.right - 1);
    await expect(top).toBeLessThanOrEqual(box.top);
    await expect(bottom).toBeGreaterThanOrEqual(box.bottom);
  },
};

/** 「いま伸びている歌」: only the views it gained, at the right end. */
export const Gain: Story = {
  args: { reach: undefined, gain: '+64万回' },
};

/** 「歌い継がれた曲」: who posted it first, on one line. */
export const Detail: Story = {
  args: { detail: '星街すいせい、白上フブキ、宝鐘マリン ほか30人' },
  globals: PHONE,
};

/** No picture yet, for a song that today's catalog doesn't have: the usual placeholder. */
export const NoPicture: Story = {
  args: { art: null, reach: '動画1本、1人' },
};

/** Boundary: a long name takes two lines and is cut there, and one long word doesn't overflow. */
export const LongName: Story = {
  args: {
    song: songRef(
      'long',
      `a song whose title simply refuses to end ${'Supercalifragilistic'.repeat(4)}`,
      '/en/music/songs/long',
    ),
    reach: '3 versions · 3 singers',
    gain: '+38.4K views',
  },
  globals: PHONE,
  play: async ({ canvasElement }) => {
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
    await expect(
      within(canvasElement)
        .getByText(/refuses/)
        .getBoundingClientRect().height,
    ).toBeLessThan(50);
  },
};
