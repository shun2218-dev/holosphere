import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { talentRef } from '@/domain/view/refs';

import { TalentName } from './TalentName';

const meta = {
  title: 'Activity/TalentName',
  component: TalentName,
  args: {
    talent: talentRef('pekora', { name: '兎田ぺこら', color: '#88D2FF' }, '/ja/talents/pekora'),
  },
  decorators: [
    (Story) => (
      <p className="p-5 text-[13px]">
        <Story />
      </p>
    ),
  ],
} satisfies Meta<typeof TalentName>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link', { name: '兎田ぺこら' })).toHaveAttribute(
      'href',
      '/ja/talents/pekora',
    );
  },
};

/** Someone with no page here: only the name. */
export const WithoutPage: Story = {
  args: { talent: talentRef('someone') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('someone')).toBeVisible();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};

/** A dark colour is made lighter, so that it can be read. */
export const DarkColour: Story = {
  args: {
    talent: talentRef('dark', { name: 'Dark colour', color: '#1a1a2e' }, '/en/talents/dark'),
  },
};
