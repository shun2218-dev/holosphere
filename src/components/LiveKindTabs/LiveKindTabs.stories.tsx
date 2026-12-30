import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { LiveKindTabs } from './LiveKindTabs';

const meta = {
  title: 'Lives/LiveKindTabs',
  component: LiveKindTabs,
  args: {
    locale: 'ja',
    choice: { kind: null, talentId: null, view: 'list', year: null },
    counts: { solo: 40, group: 18, fes: 7, tour: 2 },
    labels: ja.lives.kinds,
  },
} satisfies Meta<typeof LiveKindTabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('live-kind-all')).toHaveTextContent('ALL 67');
    await expect(canvas.getByTestId('live-kind-all')).toHaveAttribute('aria-current', 'true');
    await expect(canvas.getByTestId('live-kind-solo')).toHaveAttribute(
      'href',
      '/ja/lives?kind=solo',
    );
    for (const link of canvas.getAllByRole('link')) {
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
};

/** With a performer chosen, the tabs keep them, and a kind with nothing is left out. */
export const WithPerformer: Story = {
  args: {
    locale: 'en',
    labels: en.lives.kinds,
    choice: { kind: 'solo', talentId: 'watame', view: 'list', year: null },
    counts: { solo: 2, group: 0, fes: 5, tour: 0 },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('live-kind-tour')).toBeNull();
    await expect(canvas.getByTestId('live-kind-all')).toHaveAttribute(
      'href',
      '/en/lives?talent=watame',
    );
    await expect(canvas.getByTestId('live-kind-solo')).toHaveAttribute('aria-current', 'true');
  },
};

/** The chosen kind stays, even with nothing in it. */
export const Empty: Story = {
  args: {
    choice: { kind: 'tour', talentId: 'watame', view: 'list', year: null },
    counts: { solo: 0, group: 0, fes: 0, tour: 0 },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('link')).toHaveLength(2);
    await expect(canvas.getByTestId('live-kind-tour')).toHaveTextContent('TOUR 0');
  },
};

/** Every kind on one row, as wide as a 390px phone's page (#641). */
export const OneRowOnAPhone: Story = {
  args: { counts: { solo: 44, group: 23, fes: 8, tour: 4 } },
  decorators: [
    (Story) => (
      <div style={{ width: 350 }}>
        <Story />
      </div>
    ),
  ],
  globals: { viewport: { value: 'mobile2' } },
  play: async ({ canvasElement }) => {
    const tops = within(canvasElement)
      .getAllByRole('link')
      .map((link) => link.getBoundingClientRect().top);
    await expect(tops).toHaveLength(5);
    await expect(new Set(tops).size).toBe(1);
  },
};
