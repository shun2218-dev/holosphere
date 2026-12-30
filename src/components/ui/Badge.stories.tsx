import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { paintedColor } from '@/utils/painted-color';

import { Badge, type BadgeTone } from './Badge';

const meta = {
  title: 'UI/Badge',
  component: Badge,
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A video's anniversary. */
export const Default: Story = {
  args: { tone: 'rose', children: '3周年' },
};

/** Text, then the background's colour and opacity. `Backdrop.test.tsx` uses the same values. */
const TONES: [BadgeTone, string, string, number][] = [
  ['amber', '#fee685', '#ffd230', 0.15],
  ['rose', '#ffccd3', '#ffa1ad', 0.15],
  ['accent', '#0b1226', '#8fe3ff', 1],
  ['plain', '#ffffff', '#ffffff', 0.12],
];

/** The colours each tone really paints, not just its class names. */
export const Tones: Story = {
  args: { tone: 'rose' },
  render: () => (
    <div className="flex flex-wrap gap-2">
      {TONES.map(([tone]) => (
        <Badge key={tone} tone={tone}>
          {tone}
        </Badge>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    for (const [tone, text, background, opacity] of TONES) {
      const style = getComputedStyle(within(canvasElement).getByText(tone));
      await expect(paintedColor(style.color), tone).toEqual(paintedColor(text));
      const painted = paintedColor(style.backgroundColor);
      for (const [i, channel] of paintedColor(background).entries()) {
        await expect(Math.abs(painted[i] - channel * opacity), tone).toBeLessThanOrEqual(1.5);
      }
    }
  },
};
