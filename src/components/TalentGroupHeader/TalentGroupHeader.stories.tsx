import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TALENT_GUTTER } from '@/components/TalentSection/TalentSection';

import { TalentGroupHeader } from './TalentGroupHeader';

const meta = {
  title: 'Talents/TalentGroupHeader',
  component: TalentGroupHeader,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    heading: 'JP アソビ★まわり隊！',
    summary: 'hololive JP・2026年9月デビューの4人',
    clear: { label: 'JP アソビ★まわり隊！ 4人', hint: '絞り込みを外す', href: '/ja/talents' },
    branch: { label: 'JPの49人をすべて見る', href: '/ja/talents?branch=jp' },
    className: `${TALENT_GUTTER} pt-2.5 pb-6 md:pt-3 md:pb-11`,
  },
  decorators: [
    (Story) => (
      <div className="mx-auto w-full max-w-[1280px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TalentGroupHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Where the unit name on 熱千めら's page leads: the unit, a way out, and the whole branch. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      'JP アソビ★まわり隊！',
    );
    await expect(canvas.getByTestId('talent-group-clear')).toHaveAccessibleName(
      'JP アソビ★まわり隊！ 4人 — 絞り込みを外す',
    );
    await expect(canvas.getByTestId('talent-group-clear')).toHaveAttribute('href', '/ja/talents');
    await expect(canvas.getByTestId('talent-group-branch')).toHaveAttribute(
      'href',
      '/ja/talents?branch=jp',
    );
  },
};

/** A generation whose members debuted over two months, on the narrowest phone. */
export const RangeOnTheNarrowestPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    heading: 'JP 0期生',
    summary: 'hololive JP・2017年9月〜2018年3月デビューの4人',
    clear: { label: 'JP 0期生 4人', hint: '絞り込みを外す', href: '/ja/talents' },
  },
  play: async ({ canvasElement }) => {
    const header = within(canvasElement).getByTestId('talent-group-header');
    await expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
  },
};

/**
 * A unit with people who graduated: the counts are every card the page shows (#427),
 * graduates included, so the chip and the list agree.
 */
export const WithGraduates: Story = {
  args: {
    heading: 'EN Myth',
    summary: 'hololive EN・2020年9月デビューの5人',
    clear: { label: 'EN Myth 5人', hint: '絞り込みを外す', href: '/ja/talents' },
    branch: { label: 'ENの20人をすべて見る', href: '/ja/talents?branch=en' },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('talent-group-clear')).toHaveTextContent(
      'EN Myth 5人',
    );
  },
};

/** No line to say (nobody in it): the heading and the way out only. */
export const NoSummary: Story = {
  args: {
    heading: 'EN Myth',
    summary: '',
    clear: { label: 'EN Myth', hint: '絞り込みを外す', href: '/ja/talents' },
    branch: { label: 'ENの20人をすべて見る', href: '/ja/talents?branch=en' },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('talent-group-clear')).toBeVisible();
  },
};

/** The longest unit name in English, on a phone: it wraps, never overflows. */
export const LongNameInEnglish: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    heading: 'JP ASOBI★MAWARI-TAI!',
    summary: 'hololive JP · debuted September 2026 · 4 talents',
    clear: { label: 'JP ASOBI★MAWARI-TAI! 4 talents', hint: 'Remove filter', href: '/en/talents' },
    branch: { label: 'All 49 talents in JP', href: '/en/talents?branch=jp' },
  },
  play: async ({ canvasElement }) => {
    const header = within(canvasElement).getByTestId('talent-group-header');
    await expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
  },
};
