import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { Card } from './Card';
import { PageContainer } from './PageContainer';

// Only the children have content, so there is no empty state.
const meta = {
  title: 'UI/PageContainer',
  component: PageContainer,
  parameters: { layout: 'fullscreen' },
  args: {
    'data-testid': 'page',
    children: (
      <>
        <Card>1つ目のセクション</Card>
        <Card>2つ目のセクション</Card>
      </>
    ),
  },
} satisfies Meta<typeof PageContainer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement).getByTestId('page');
    await expect(page.getBoundingClientRect().width).toBeLessThanOrEqual(1280);
  },
};

/** The smaller gap talent pages use. */
export const MediumGap: Story = {
  args: { gap: 'md' },
  play: async ({ canvasElement }) => {
    await expect(getComputedStyle(within(canvasElement).getByTestId('page')).rowGap).toBe('32px');
  },
};

/** Long text wraps inside the side padding. */
export const LongText: Story = {
  args: { children: <p>{'とても長い説明の文章。'.repeat(30)}</p> },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement).getByTestId('page');
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
  },
};
