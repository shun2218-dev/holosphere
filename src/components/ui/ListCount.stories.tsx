import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { ListCount } from './ListCount';
import { LIST_AFTER_COUNT, LIST_PAGE } from './list-page';

const meta = {
  title: 'UI/ListCount',
  component: ListCount,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <main className={`${LIST_PAGE} pt-5`}>
        <Story />
        <div className={`${LIST_AFTER_COUNT} h-40 bg-surface`} data-testid="list" />
      </main>
    ),
  ],
  args: {
    count: 2380,
    one: ja.music.countOne,
    other: ja.music.countOther,
    order: ja.music.order,
    locale: 'ja',
  },
} satisfies Meta<typeof ListCount>;

export default meta;
type Story = StoryObj<typeof meta>;

/** `/music`, right above the videos. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const line = within(canvasElement).getByTestId('list-count');
    await expect(line).toHaveTextContent('2,380本新しい順');
    await expect(line.getBoundingClientRect().height).toBe(24);
  },
};

/** `/music/songs` in English, with the longest words. It is one line at 320px too. */
export const EnglishPhone: Story = {
  args: {
    count: 1516,
    one: en.songs.countLineOne,
    other: en.songs.countLine,
    order: en.songs.order,
    locale: 'en',
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const line = within(canvasElement).getByTestId('list-count');
    await expect(line.getBoundingClientRect().height).toBe(24);
  },
};

/** One video, in English. */
export const One: Story = {
  args: {
    count: 1,
    one: en.music.countOne,
    other: en.music.countOther,
    order: en.music.order,
    locale: 'en',
  },
};

/** Nothing for an empty list, which says so itself. */
export const Empty: Story = {
  args: { count: 0 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('list-count')).toBeNull();
  },
};
