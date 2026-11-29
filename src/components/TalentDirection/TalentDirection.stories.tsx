import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentDirection } from './TalentDirection';

const row = (
  group: 'music' | 'game' | 'chatting' | 'shorts' | 'other',
  shares: (number | null)[],
) => ({
  group,
  shares,
  max: Math.max(...shares.map((share) => share ?? 0)),
});

const meta = {
  title: 'Talent/TalentDirection',
  component: TalentDirection,
  parameters: { layout: 'fullscreen' },
  args: {
    locale: 'ja',
    labels: ja.talent.direction,
    latestAt: '2026-10-25T12:00:00.000Z',
    direction: {
      years: [2023, 2024, 2025, 2026],
      highest: { group: 'music', since: 2023 },
      rows: [
        row('music', [6.3, 6.3, 3.5, 7.9]),
        row('game', [73.5, 57.6, 68.4, 58.9]),
        row('chatting', [7.1, 9.4, 9.4, 11.8]),
        row('shorts', [5.1, 14.3, 5.2, 0]),
        row('other', [7.9, 12.5, 13.6, 14.6]),
      ],
    },
  },
  decorators: [
    (Story) => (
      <div className="bg-page p-5 text-ink md:p-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TalentDirection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The partial year and the separate scales are always explained. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading')).toHaveTextContent(
      '2026年は、歌と踊りの割合が2023年以降で最も高い',
    );
    await expect(canvas.getByTestId('direction-note')).toHaveTextContent('10月25日');
    await expect(canvas.getByRole('img', { name: /^歌と踊り: .*2025年 3\.5%/ })).toBeVisible();
    // A measured 0% is shown as 0%.
    await expect(canvas.getByTestId('direction-shorts')).toHaveTextContent('0.0%');
  },
};

/** No clear change, and a year with too little data: "—", never 0%. */
export const GapAndNoSummary: Story = {
  args: {
    locale: 'en',
    labels: en.talent.direction,
    direction: {
      years: [2024, 2025, 2026],
      highest: null,
      rows: [row('game', [80, null, 75]), row('other', [20, null, 25])],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading')).not.toHaveTextContent('highest');
    await expect(canvas.getByRole('img', { name: /^Games: .*2025 —/ })).toBeInTheDocument();
    await expect(canvas.getByTestId('direction-note')).toHaveTextContent('fewer than 10');
  },
};

/** A first year has nothing to compare with. */
export const SingleYear: Story = {
  args: {
    direction: { years: [2026], highest: null, rows: [row('game', [100])] },
  },
};

/** Too few videos: nothing at all, rather than a misleading chart. */
export const Empty: Story = {
  args: { direction: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('talent-direction')).toBeNull();
  },
};
