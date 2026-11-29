import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { paintedColor } from '@/utils/painted-color';

import { Badge, type BadgeTone } from './Badge';

const meta = {
  title: 'UI/Badge',
  component: Badge,
  decorators: [
    (Story) => (
      <div className="bg-page p-8 text-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { children: 'Minecraft' },
};

export const Compact: Story = {
  args: { size: 'sm', children: 'Gamers' },
};

/** Text, then the background's colour and opacity. `Backdrop.test.tsx` uses the same values. */
const TONES: [BadgeTone, string, string, number][] = [
  ['muted', '#c3cde2', '#ffffff', 0.12],
  ['ink', '#ffffff', '#ffffff', 0.12],
  ['accent', '#ffffff', '#8fe3ff', 0.15],
  ['amber', '#fee685', '#ffd230', 0.15],
  ['emerald', '#a4f4cf', '#5ee9b5', 0.15],
  ['rose', '#ffccd3', '#ffa1ad', 0.15],
];

/** The colours each tone really paints, not just its class names. */
export const Tones: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      {TONES.map(([tone]) => (
        <Badge key={tone} tone={tone} size="sm">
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
