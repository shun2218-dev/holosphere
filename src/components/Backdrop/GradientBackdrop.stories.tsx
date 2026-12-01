import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { GradientBackdrop } from './GradientBackdrop';

const meta = {
  title: 'Layout/GradientBackdrop',
  component: GradientBackdrop,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="relative isolate min-h-[1500px] bg-page p-10 text-ink">
        <Story />
        <p>Text</p>
        <p className="text-muted">Muted text</p>
        <p className="text-accent">A link</p>
      </div>
    ),
  ],
} satisfies Meta<typeof GradientBackdrop>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It takes no data, so it has only one state. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const glow = within(canvasElement).getByTestId('gradient-backdrop');
    await expect(getComputedStyle(glow).backgroundImage).toContain('radial-gradient');
    await expect(glow.getBoundingClientRect().height).toBe(1400);
  },
};
