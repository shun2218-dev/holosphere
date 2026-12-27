import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import type { CSSProperties } from 'react';
import { expect, within } from 'storybook/test';

import { TALENTS } from '@/data/hololive';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { ErrorBand } from './ErrorBand';

const failed = ja.music.talent.list.moreFailed;

const meta = {
  title: 'UI/ErrorBand',
  component: ErrorBand,
  args: { children: failed },
  decorators: [
    (Story) => (
      <div className="p-5">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ErrorBand>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Above the button that tries again. Square, with a line, an icon and white text (#528). */
export const AboveAButton: Story = {
  play: async ({ canvasElement }) => {
    const band = within(canvasElement).getByTestId('error-band');
    const style = getComputedStyle(band);
    await expect(style.borderRadius).toBe('0px');
    await expect(style.borderLeftWidth).toBe('3px');
    await expect(style.color).toBe('rgb(255, 255, 255)');
    const icon = within(band).getByTestId('icon-warning');
    await expect(getComputedStyle(icon).color).toBe(style.borderLeftColor);
  },
};

/** Small, under a row. */
export const UnderARow: Story = {
  args: { size: 'sm', children: ja.talentMoments.copyFailed },
};

/** Trying again: it stays where it is, dimmed. */
export const TryingAgain: Story = {
  args: { busy: true },
};

/** Long text, with a long word: it wraps beside the icon. */
export const LongTextOnAPhone: Story = {
  args: {
    children: `${en.music.talent.list.moreFailed} ${'Supercalifragilisticexpialidocious'.repeat(2)}`,
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async () => {
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** A red, a pink, a yellow, a blue and a pale colour. */
const PAGES = ['mio', 'miko', 'korone', 'sora', 'ayunda-risu'];

/** On the site's colours, then on talents': the band is lighter than any of them. */
export const OnEveryKindOfPage: Story = {
  render: (args) => (
    <div className="flex flex-col">
      {[null, ...PAGES].map((id) => {
        const talent = TALENTS.find((t) => t.id === id);
        const theme = talent ? talentTheme(talent.color) : null;
        const colors = theme
          ? ({ '--hs-page': theme.base, '--hs-accent': theme.accent } as CSSProperties)
          : undefined;
        return (
          <div key={id} style={colors} className="bg-page p-5">
            <p className="mb-3 text-accent text-sm">{talent?.nameJp ?? 'HoloSphere'}</p>
            <ErrorBand {...args} />
          </div>
        );
      })}
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByTestId('error-band')).toHaveLength(6);
  },
};
