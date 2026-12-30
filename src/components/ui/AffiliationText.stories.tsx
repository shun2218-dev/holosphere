import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { AffiliationText } from './AffiliationText';

// It is always given a label: the caller leaves it out for an unknown group, so there is
// no empty state.
const meta = {
  title: 'UI/AffiliationText',
  component: AffiliationText,
  args: { label: 'JP 1期生・ゲーマーズ' },
  decorators: [
    (Story) => (
      <div className="p-8 text-[13px] text-muted">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AffiliationText>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two groups, on one line where there is room (#654). */
export const TwoGroups: Story = {};

/** One group, as for nearly everyone: plain text. */
export const OneGroup: Story = { args: { label: 'JP アソビ★まわり隊！' } };

/** Edge: no room for both. The second group goes to the next line, whole. */
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 90 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = canvas.getByText('JP 1期生・');
    const second = canvas.getByText('ゲーマーズ');
    await expect(first.getClientRects()).toHaveLength(1);
    await expect(second.getClientRects()).toHaveLength(1);
    await expect(second.offsetTop).toBeGreaterThan(first.offsetTop);
  },
};

export const NarrowInEnglish: Story = {
  ...Narrow,
  args: { label: 'JP Gen 1 & Gamers' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Gamers').offsetTop).toBeGreaterThan(
      canvas.getByText('JP Gen 1 &').offsetTop,
    );
  },
};
