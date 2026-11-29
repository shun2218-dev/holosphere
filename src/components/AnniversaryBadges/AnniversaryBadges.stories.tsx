import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';
import { paintedColor } from '@/utils/painted-color';

import { AnniversaryBadges } from './AnniversaryBadges';

const meta = {
  title: 'Music/AnniversaryBadges',
  component: AnniversaryBadges,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-page p-8 text-white" style={{ maxWidth: 360 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    locale: 'en' as const,
    badges: [],
  },
} satisfies Meta<typeof AnniversaryBadges>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: both an anniversary and a view milestone, anniversary first. */
export const Populated: Story = {
  args: {
    badges: [
      { kind: 'anniversary', years: 3 },
      { kind: 'view_milestone', threshold: 1_000_000 },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('anniversary-anniversary')).toHaveTextContent(
      '3-year anniversary',
    );
    await expect(canvas.getByTestId('anniversary-view_milestone')).toHaveTextContent('1M+ views');
    for (const [kind, text] of [
      ['anniversary', '#ffccd3'],
      ['view_milestone', '#fee685'],
    ]) {
      const { color } = getComputedStyle(canvas.getByTestId(`anniversary-${kind}`));
      await expect(paintedColor(color), kind).toEqual(paintedColor(text));
    }
    // No ranking / comparison language — a celebration is a fact, not a leaderboard.
    await expect(canvas.queryByText(/#1|1st place|rank/i)).toBeNull();
  },
};

/** Empty: nothing to celebrate → the component renders nothing at all. */
export const Empty: Story = {
  args: { badges: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('anniversary-badges')).toBeNull();
  },
};

/** Edge: a lone view milestone at the highest tier; no anniversary today. */
export const EdgeCases: Story = {
  args: {
    badges: [{ kind: 'view_milestone', threshold: 100_000_000 }],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('anniversary-view_milestone')).toHaveTextContent('100M+ views');
    await expect(canvas.queryByTestId('anniversary-anniversary')).toBeNull();
  },
};

/** Japanese locale + dictionary labels (周年 / 再生, compact 100万). */
export const Localized: Story = {
  args: {
    locale: 'ja' as const,
    labels: ja.music.anniversary,
    badges: [
      { kind: 'anniversary', years: 5 },
      { kind: 'view_milestone', threshold: 1_000_000 },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('anniversary-anniversary')).toHaveTextContent('5周年');
    await expect(canvas.getByTestId('anniversary-view_milestone')).toHaveTextContent('100万+ 再生');
  },
};
