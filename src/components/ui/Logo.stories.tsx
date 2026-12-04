import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { MARK_COLOR } from '@/brand/mark';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { talentTheme } from '@/domain/talent/talent-theme';

import { Logo, LogoMark } from './Logo';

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

const MARK_SIZES = [
  { px: 16, className: 'size-4' },
  { px: 24, className: 'size-6' },
  { px: 32, className: 'size-8' },
  { px: 64, className: 'size-16' },
  { px: 160, className: 'size-40' },
];

/** The mark alone, from favicon size up. Thin bars must not blur together at 16px. */
export const MarkSizes: Story = {
  render: () => (
    <div className="flex flex-wrap items-end gap-6 text-ink">
      {MARK_SIZES.map(({ px, className }) => (
        <div key={px} className="flex flex-col items-center gap-2">
          <LogoMark sizeClassName={className} />
          <span className="text-muted text-xs">{px}px</span>
        </div>
      ))}
    </div>
  ),
};

/**
 * The header's logo. Under 360px wide it shows the mark only (the name stays for
 * screen readers), so the nav links fit beside it on a 320px phone. Look at it at
 * 320 and at 390 to see both.
 */
export const HeaderNarrowScreens: Story = {
  args: { className: 'text-[18px]', markOnlyWhenNarrow: true, 'data-testid': 'logo' },
  play: async ({ canvasElement }) => {
    const wordmark = canvasElement.querySelector('[data-wordmark]');
    await expect(wordmark).toHaveTextContent('HoloSphere');
    await expect(wordmark).toHaveClass('max-[359px]:sr-only');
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
