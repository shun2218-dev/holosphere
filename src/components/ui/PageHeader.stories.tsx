import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { PageHeader } from './PageHeader';

const meta = {
  title: 'UI/PageHeader',
  component: PageHeader,
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The song list. */
export const WithIntro: Story = {
  args: { title: ja.songs.title, intro: ja.songs.intro },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: ja.songs.title })).toBeVisible();
    await expect(canvas.getByText(ja.songs.intro)).toBeVisible();
  },
};

/** A branch without a summary has only its name. */
export const TitleOnly: Story = {
  args: { title: 'hololive EN' },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('p')).toBeNull();
  },
};

/** The English text on the narrowest phones wraps, and nothing is wider than the screen. */
export const LongTextOnAPhone: Story = {
  args: { title: en.songs.title, intro: `${en.songs.intro} `.repeat(3) },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const root = canvasElement.ownerDocument.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};
