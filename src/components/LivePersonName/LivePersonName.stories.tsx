import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { LivePersonName } from './LivePersonName';

const meta = {
  title: 'Lives/LivePersonName',
  component: LivePersonName,
  args: {
    person: { id: 'pekora', name: '兎田ぺこら', color: '#64b5f6', href: '/ja/talents/pekora' },
    className: 'underline decoration-1 underline-offset-4 hover:text-accent',
  },
  decorators: [
    (Story) => (
      <p className="p-5">
        <Story />
      </p>
    ),
  ],
} satisfies Meta<typeof LivePersonName>;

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

/** A guest who isn't in the roster: only the name. */
export const NotInTheRoster: Story = {
  args: { person: { id: null, name: 'ゲストの名前' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('ゲストの名前')).toBeVisible();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};
