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
      <div className="p-8" style={{ maxWidth: 360 }}>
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

/** Edge: a lone view milestone past 100M; no anniversary today. */
export const EdgeCases: Story = {
  args: {
    badges: [{ kind: 'view_milestone', threshold: 150_000_000 }],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('anniversary-view_milestone')).toHaveTextContent('150M+ views');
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

/**
 * Japanese tiers above 100万, in the site's count format (`formatCount`, #378): the
 * whole number before 万 with a separator (「1,000万」, 「9,000万」), then 「1億」 and 「1.5億」.
 */
export const LocalizedLargeTiers: Story = {
  args: {
    locale: 'ja' as const,
    labels: ja.music.anniversary,
    badges: [{ kind: 'view_milestone', threshold: 10_000_000 }],
  },
  render: (args) => (
    <div className="flex flex-col gap-3">
      {[2_000_000, 10_000_000, 90_000_000, 100_000_000, 150_000_000].map((threshold) => (
        <div key={threshold} data-testid={`tier-${threshold}`}>
          <AnniversaryBadges {...args} badges={[{ kind: 'view_milestone', threshold }]} />
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('tier-10000000')).toHaveTextContent('1,000万+ 再生');
    await expect(canvas.getByTestId('tier-2000000')).toHaveTextContent('200万+ 再生');
    await expect(canvas.getByTestId('tier-90000000')).toHaveTextContent('9,000万+ 再生');
    await expect(canvas.getByTestId('tier-100000000')).toHaveTextContent('1億+ 再生');
    await expect(canvas.getByTestId('tier-150000000')).toHaveTextContent('1.5億+ 再生');
  },
};
