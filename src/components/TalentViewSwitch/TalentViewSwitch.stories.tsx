import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, waitFor, within } from 'storybook/test';

import { showLinkPending } from '@/components/LinkPendingRing/show-pending';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentViewSwitch, TalentViewSwitchFallback } from './TalentViewSwitch';

const JA = { views: ja.talents.views, aria: ja.talents.viewSwitchAria };

const meta = {
  title: 'Talents/TalentViewSwitch',
  component: TalentViewSwitch,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: { locale: 'ja', labels: JA, active: 'roster' },
} satisfies Meta<typeof TalentViewSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 「一覧」 is shown: it is the accent and underlined, and says so to screen readers. */
export const Roster: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-view-roster')).toHaveAttribute('aria-current', 'true');
    await expect(canvas.getByTestId('talent-view-collab')).toHaveAttribute(
      'href',
      '/ja/talents?view=collab',
    );
  },
};

/** 「コラボ」 is shown. */
export const Collab: Story = {
  args: { active: 'collab' },
};

/**
 * 「コラボ」 was pressed and is loading (#490, 押した直後): it turns the accent and a
 * ring spins after it. The tabs don't move.
 */
export const Pending: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tab = canvas.getByTestId('talent-view-collab');
    const next = canvas.getByTestId('talent-view-activity').getBoundingClientRect().left;
    showLinkPending(tab);
    const ring = tab.querySelector('[data-link-pending-ring]') as HTMLElement;
    await waitFor(() => expect(getComputedStyle(ring).opacity).toBe('1'));
    await expect(getComputedStyle(tab).color).toBe(
      getComputedStyle(canvas.getByTestId('talent-view-roster')).color,
    );
    await expect(canvas.getByTestId('talent-view-activity').getBoundingClientRect().left).toBe(
      next,
    );
  },
};

/** The same on a phone. */
export const PendingPhone: Story = {
  ...Pending,
  globals: { viewport: { value: 'mobile1' } },
};

/** The longest labels: English, with the last tab pending at the end of the row. */
export const PendingLastEnglish: Story = {
  args: { locale: 'en', labels: { views: en.talents.views, aria: en.talents.viewSwitchAria } },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    showLinkPending(within(canvasElement).getByTestId('talent-view-activity'));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** Before the real one streams in: the same labels, without links, hidden from screen readers. */
export const Fallback: Story = {
  render: () => <TalentViewSwitchFallback labels={{ views: ja.talents.views }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryAllByRole('link')).toHaveLength(0);
    // A placeholder: the bar at the top goes on while it is in the page (#497).
    await expect(canvasElement.querySelector('[data-loading-placeholder]')).not.toBeNull();
  },
};
