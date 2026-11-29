import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import type { TalentMilestone } from '@/db/mappers';

import { TrophyCase } from './TrophyCase';

const MILESTONES: TalentMilestone[] = [
  {
    kind: 'most_viewed_stream',
    label: 'Most-viewed stream',
    streamId: 'dQw4w9WgXcQ',
    value: 1_240_000,
    achievedAt: '2024-03-04T11:00:00.000Z',
    computedAt: '2026-06-13T18:00:00.000Z',
  },
  {
    kind: 'nth_game_stream',
    label: '100th Minecraft stream',
    streamId: 'oHg5SJYRHA0',
    value: 100,
    achievedAt: '2024-01-02T09:00:00.000Z',
    computedAt: '2026-06-13T18:00:00.000Z',
  },
];

const meta = {
  title: 'Visualizations/TrophyCase',
  component: TrophyCase,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b1226', padding: 24, maxWidth: 820 }}>
        <Story />
      </div>
    ),
  ],
  args: { milestones: MILESTONES, locale: 'en' },
} satisfies Meta<typeof TrophyCase>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('100th Minecraft stream')).toBeInTheDocument();
    await expect(canvas.getByText('1.2M views')).toBeInTheDocument();
  },
};

export const Empty: Story = {
  args: { milestones: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('trophy-case-empty')).toBeInTheDocument();
  },
};

/** A new kind uses the page's accent, and a hidden count is "—", never 0. */
export const UnknownKindAndHiddenCount: Story = {
  args: {
    milestones: [
      { ...MILESTONES[0], value: null },
      { ...MILESTONES[1], kind: 'something_new', label: 'とても長い節目の名前'.repeat(6) },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('trophy-most_viewed_stream')).toHaveTextContent('—');
    // An alpha suffix on `var(--hs-accent)` would be dropped, leaving no background.
    const badge = canvas.getByTestId('trophy-something_new').querySelector('[style]');
    await expect(badge && getComputedStyle(badge).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  },
};
