import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { showLinkPending } from '@/components/LinkPendingRing/show-pending';
import { TALENT_VIEWS, talentViewHref } from '@/domain/talent/talent-view';
import type { Locale } from '@/i18n/config';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { ViewSwitch, ViewSwitchFallback } from './ViewSwitch';

const talentViews = (locale: Locale) =>
  TALENT_VIEWS.map((id) => ({
    id,
    label: (locale === 'ja' ? ja : en).talents.views[id],
    href: talentViewHref(locale, id),
  }));

const meta = {
  title: 'UI/ViewSwitch',
  component: ViewSwitch,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="flex px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: {
    views: talentViews('ja'),
    active: 'roster',
    label: ja.talents.viewSwitchAria,
    testId: 'talent-view',
    wide: true,
  },
} satisfies Meta<typeof ViewSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One square frame, 46px high, with links that touch and are big enough to press. */
const checkFrame = async (canvasElement: HTMLElement) => {
  const nav = within(canvasElement).getByRole('navigation');
  await expect(nav.getBoundingClientRect().height).toBe(46);
  await expect(getComputedStyle(nav).borderRadius).toBe('0px');
  const boxes = within(nav)
    .getAllByRole('link')
    .map((link) => link.getBoundingClientRect());
  for (const [index, box] of boxes.entries()) {
    await expect(box.width).toBeGreaterThanOrEqual(44);
    await expect(box.height).toBe(44);
    if (index > 0) await expect(box.left).toBeCloseTo(boxes[index - 1].right, 1);
  }
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
};

/** Words: the view shown is filled in, and says so to screen readers. */
export const Words: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('link').map((link) => link.textContent)).toEqual([
      '一覧',
      'アクティビティ',
      'コラボ',
    ]);
    await expect(canvas.getByTestId('talent-view-roster')).toHaveAttribute('aria-current', 'true');
    const collab = canvas.getByTestId('talent-view-collab');
    await expect(collab).not.toHaveAttribute('aria-current');
    await expect(collab).toHaveAttribute('href', '/ja/talents?view=collab');
    await checkFrame(canvasElement);
  },
};

/** On a phone it is as wide as the page. */
export const WordsPhone: Story = {
  ...Words,
  globals: { viewport: { value: 'mobile2' } },
};

/** The longest words on the narrowest phone: one row, nothing cut off. */
export const EnglishOnTheNarrowestPhone: Story = {
  args: { views: talentViews('en'), active: 'collab', label: en.talents.viewSwitchAria },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    for (const link of within(canvasElement).getAllByRole('link')) {
      const words = document.createRange();
      words.selectNodeContents(link.firstChild as Node);
      await expect(words.getBoundingClientRect().width).toBeLessThan(link.clientWidth);
    }
    await checkFrame(canvasElement);
  },
};

/** Icons, as on `/lives`: each link still has a name, also as its tooltip. */
export const Icons: Story = {
  args: {
    views: [
      { id: 'list', label: '一覧', icon: 'list', href: '/ja/lives' },
      { id: 'calendar', label: 'カレンダー', icon: 'calendar', href: '/ja/lives?view=calendar' },
    ],
    active: 'calendar',
    label: ja.lives.views.aria,
    testId: 'live-view',
    wide: false,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const calendar = canvas.getByRole('link', { name: 'カレンダー' });
    await expect(calendar).toHaveAttribute('aria-current', 'true');
    await expect(calendar).toHaveAttribute('title', 'カレンダー');
    await expect(canvas.getByRole('link', { name: '一覧' })).toHaveAttribute('href', '/ja/lives');
    await checkFrame(canvasElement);
  },
};

/** With the keyboard: the ring is outside the link and over the one beside it. */
export const Focused: Story = {
  play: async ({ canvasElement }) => {
    const activity = within(canvasElement).getByTestId('talent-view-activity');
    await userEvent.tab();
    await userEvent.tab();
    await expect(activity).toHaveFocus();
    const { outlineStyle, outlineWidth, zIndex } = getComputedStyle(activity);
    await expect([outlineStyle, outlineWidth, zIndex]).toEqual(['solid', '2px', '10']);
  },
};

/** 「コラボ」 was pressed and is loading (#490): a ring on its corner, and nothing moves. */
export const Pending: Story = {
  play: async ({ canvasElement }) => {
    const collab = within(canvasElement).getByTestId('talent-view-collab');
    const { left, width } = collab.getBoundingClientRect();
    showLinkPending(collab);
    const ring = collab.querySelector('[data-link-pending-ring]') as HTMLElement;
    await waitFor(() => expect(getComputedStyle(ring).opacity).toBe('1'));
    const after = collab.getBoundingClientRect();
    await expect([after.left, after.width]).toEqual([left, width]);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const PendingPhone: Story = {
  ...Pending,
  globals: { viewport: { value: 'mobile1' } },
};

/** Before the real one streams in: as big, without links, hidden from screen readers. */
export const Fallback: Story = {
  render: (args) => (
    <div className="grid w-full justify-items-start gap-4">
      <ViewSwitch {...args} />
      <ViewSwitchFallback views={args.views} wide={args.wide} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('link')).toHaveLength(3);
    const real = canvas.getByRole('navigation').getBoundingClientRect();
    // A placeholder: the bar at the top goes on while it is in the page (#497).
    const fallback = canvasElement.querySelector('[data-loading-placeholder]') as HTMLElement;
    const { width, height } = fallback.getBoundingClientRect();
    await expect([width, height]).toEqual([real.width, real.height]);
  },
};
