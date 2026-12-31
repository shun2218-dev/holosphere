import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { ErrorBand } from './ErrorBand';
import { StatusMessage } from './StatusMessage';

const failed = ja.talentMoments.copyFailed;

const meta = {
  title: 'UI/StatusMessage',
  component: StatusMessage,
  args: { turn: 0, children: null },
  decorators: [
    (Story) => (
      <div className="p-5">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StatusMessage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before any result: nothing to see, but there, so a screen reader knows the area. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const area = within(canvasElement).getByRole('status');
    await expect(getComputedStyle(area).display).not.toBe('none');
    await expect(area.getBoundingClientRect().height).toBe(0);
  },
};

/** The same failure twice: the second one is new text, so it is read out again. */
export const SameResultTwice: Story = {
  render: function Render() {
    const [turn, setTurn] = useState(0);
    return (
      <>
        <button
          type="button"
          onClick={() => setTurn(turn + 1)}
          className="mb-4 min-h-11 border border-white/50 px-4 text-sm"
        >
          失敗させる
        </button>
        <StatusMessage turn={turn}>
          {turn > 0 ? <ErrorBand size="sm">{failed}</ErrorBand> : null}
        </StatusMessage>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const area = canvas.getByRole('status');
    await userEvent.click(canvas.getByRole('button'));
    const first = canvas.getByText(failed);
    await userEvent.click(canvas.getByRole('button'));
    await expect(canvas.getByText(failed)).not.toBe(first);
    await expect(canvas.getByRole('status')).toBe(area);
  },
};
