import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentMatches } from './TalentMatches';

const talent = (id: string, name: string, color: string) => ({
  id,
  name,
  color,
  href: `/ja/talents/${id}`,
});

const meta = {
  title: 'Music/TalentMatches',
  component: TalentMatches,
  parameters: { nextjs: { appDirectory: true } },
  args: { heading: 'タレント', talents: [] },
  decorators: [
    (Story) => (
      <div className="bg-page p-8 text-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TalentMatches>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  args: {
    talents: [talent('miko', 'さくらみこ', '#FF8FDF'), talent('suisei', '星街すいせい', '#49E0F4')],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link', { name: 'さくらみこ' })).toHaveAttribute(
      'href',
      '/ja/talents/miko',
    );
  },
};

/** A long name and a very dark colour. */
export const LongName: Story = {
  args: { talents: [talent('nerissa', 'ネリッサ・レイヴンクロフト', '#2233FB')] },
};

export const Empty: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('talent-matches')).toBeNull();
  },
};
