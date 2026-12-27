import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, waitFor, within } from 'storybook/test';

import { showLinkPending } from '@/components/LinkPendingRing/show-pending';
import ja from '@/i18n/dictionaries/ja.json';
import { fillTemplate } from '@/utils/template';

import { ClearChoiceLink } from './ClearChoiceLink';

const label = (name: string) => fillTemplate(ja.lives.filter.clearOf, { name });

/** Whole pixels: a turning ring's box differs by tiny fractions. */
const centreOf = (element: Element) => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return [Math.round(left + width / 2), Math.round(top + height / 2)];
};

const meta = {
  title: 'Lives/ClearChoiceLink',
  component: ClearChoiceLink,
  parameters: { nextjs: { appDirectory: true } },
  args: { href: '/ja/lives', label: label('角巻わため'), focusId: 'none' },
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ClearChoiceLink>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The × has no background, and its name says who it takes out. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: '角巻わための絞り込みを外す' });
    const box = link.getBoundingClientRect();
    await expect([box.width, box.height]).toEqual([44, 44]);
    await expect(link).toHaveAttribute('title', '角巻わための絞り込みを外す');
  },
};

/** A long name is only in the name and the tooltip, so nothing gets wider. */
export const LongName: Story = {
  args: { label: label('エリザベス・ローズ・ブラッドフレイム') },
};

/** Pressed: the ring spins in the place of the × while the page loads (#612). */
export const Pending: Story = {
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link');
    showLinkPending(link);
    const ring = link.querySelector('[data-link-pending-ring]') as HTMLElement;
    const cross = link.querySelector('svg') as SVGElement;
    await waitFor(() => expect(getComputedStyle(ring).opacity).toBe('1'));
    await waitFor(() => expect(getComputedStyle(cross).opacity).toBe('0'));
    await expect(centreOf(ring)).toEqual(centreOf(cross));
    await expect(centreOf(ring)).toEqual(centreOf(link));
  },
};
