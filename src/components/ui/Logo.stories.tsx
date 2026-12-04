import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { MARK_COLOR } from '@/brand/mark';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { talentTheme } from '@/domain/talent/talent-theme';

import { Logo } from './Logo';

/*
 * The logo takes no data, so it has no empty state. Its edge cases are size (the
 * mark at favicon scale, the lockup at a 320px phone) and a talent's page, where
 * the accent changes and the mark must not.
 */
const meta = {
  title: 'UI/Logo',
  component: Logo,
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Logo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Header size — the lockup in the nav (mark 28px, wordmark 18px). */
export const Default: Story = {
  args: { className: 'text-[18px]', 'data-testid': 'logo' },
  play: async ({ canvasElement }) => {
    const logo = within(canvasElement).getByTestId('logo');
    await expect(logo).toHaveTextContent(/^HoloSphere$/);
    await expect(logo.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  },
};

/** Hero scale. */
export const Large: Story = {
  args: { className: 'text-5xl' },
};

const SIZES = [
  { label: '12px', className: 'text-xs' },
  { label: '16px', className: 'text-base' },
  { label: '18px (header)', className: 'text-[18px]' },
  { label: '30px', className: 'text-3xl' },
];

/** The lockup from small to large. The bars must stay apart at the smallest size. */
export const Sizes: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-6">
      {SIZES.map(({ label, className }) => (
        <div key={label} className="flex items-center gap-4">
          <Logo className={className} />
          <span className="text-muted text-xs">{label}</span>
        </div>
      ))}
    </div>
  ),
};

/** The wordmark's box, which `sr-only` shrinks to 1px while keeping it readable. */
const wordmarkOf = (canvasElement: HTMLElement) => {
  const wordmark = canvasElement.querySelector<HTMLElement>('[data-wordmark]');
  if (!wordmark) throw new Error('wordmark not found');
  return wordmark;
};

/**
 * The header's logo on a 320px phone: narrower than 360px, so the mark only. The
 * name stays for screen readers, and the nav links fit beside it.
 */
export const HeaderNarrowScreens: Story = {
  args: { className: 'text-[18px]', markOnlyWhenNarrow: true },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const wordmark = wordmarkOf(canvasElement);
    await expect(wordmark).toHaveTextContent('HoloSphere');
    const style = getComputedStyle(wordmark);
    await expect(style.position).toBe('absolute');
    await expect(wordmark.getBoundingClientRect().width).toBeLessThanOrEqual(1);
  },
};

/** The same logo from 360px up: the whole lockup. */
export const HeaderWideScreens: Story = {
  args: { className: 'text-[18px]', markOnlyWhenNarrow: true },
  play: async ({ canvasElement }) => {
    const wordmark = wordmarkOf(canvasElement);
    await expect(getComputedStyle(wordmark).position).not.toBe('absolute');
    await expect(wordmark.getBoundingClientRect().width).toBeGreaterThan(50);
  },
};

/** On a talent's page the accent turns pink; the mark stays the brand colour. */
export const OnATalentPage: Story = {
  args: { className: 'text-[18px]' },
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="relative isolate">
        <TalentTheme theme={talentTheme('#FF9CB4')}>
          <div className="flex min-h-40 items-center gap-6 p-8">
            <Story />
            <span className="text-accent">Accent</span>
          </div>
        </TalentTheme>
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    for (const rect of canvasElement.querySelectorAll('svg rect')) {
      await expect(rect).toHaveAttribute('fill', MARK_COLOR);
    }
  },
};
