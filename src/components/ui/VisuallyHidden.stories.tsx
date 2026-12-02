import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { VisuallyHidden } from './VisuallyHidden';

// The component shows nothing, so a visible line marks where it is. Without
// children it has nothing to hide, so there is no empty state.
const meta = {
  title: 'UI/VisuallyHidden',
  component: VisuallyHidden,
  args: { 'data-testid': 'hidden', children: 'スクリーンリーダー用の説明' },
  decorators: [
    (Story) => (
      <div className="relative p-8">
        <p>この下に、読み上げだけの内容があります。</p>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof VisuallyHidden>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const hidden = within(canvasElement).getByTestId('hidden');
    await expect(hidden).toHaveTextContent('スクリーンリーダー用の説明');
    await expect(hidden.getBoundingClientRect().width).toBe(1);
  },
};

/** A wide table stays clipped, so the page doesn't scroll sideways. */
export const WideTable: Story = {
  args: {
    children: (
      <table>
        <caption>{'とても長い表の説明'.repeat(30)}</caption>
        <tbody>
          <tr>
            {Array.from({ length: 40 }, (_, i) => `列${i + 1}`).map((cell) => (
              <td key={cell}>{cell}</td>
            ))}
          </tr>
        </tbody>
      </table>
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Only a real browser lays the table out, so the widths are checked here.
    await expect(canvas.getByRole('table').getBoundingClientRect().width).toBeGreaterThan(1000);
    await expect(canvas.getByTestId('hidden').getBoundingClientRect().width).toBe(1);
    const { scrollWidth, clientWidth } = document.documentElement;
    await expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  },
};
