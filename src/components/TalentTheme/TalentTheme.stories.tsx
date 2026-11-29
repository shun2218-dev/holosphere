import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { talentTheme } from '@/domain/talent/talent-theme';

import { TalentTheme } from './TalentTheme';

const Sample = () => (
  <div className="flex min-h-screen flex-col items-start gap-5 p-10 text-ink">
    <p className="font-light text-5xl text-accent">タレントの名前</p>
    <p className="text-muted">補助の文字</p>
    <button
      type="button"
      className="min-h-12 rounded-control bg-accent px-6 font-medium text-on-accent"
    >
      歌った曲を見る
    </button>
  </div>
);

const meta = {
  title: 'Talent/TalentTheme',
  component: TalentTheme,
  parameters: { layout: 'fullscreen' },
  args: { children: <Sample /> },
  decorators: [
    (Story) => (
      <div className="relative isolate bg-page">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TalentTheme>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A colour that already reads well is used as it is. */
export const Populated: Story = { args: { theme: talentTheme('#FF8FDF') } };

/** The darkest registered colour is lightened until it can be read. */
export const VeryDark: Story = { args: { theme: talentTheme('#351E3B') } };

/** A colour that can't be read as `#rrggbb` keeps the site's colours. */
export const NoTheme: Story = {
  args: { theme: talentTheme('unknown') },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('talent-theme')).toBeNull();
  },
};
