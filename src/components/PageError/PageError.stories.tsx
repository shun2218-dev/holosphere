import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fn, userEvent, within } from 'storybook/test';

import { PageError } from './PageError';

const meta = {
  title: 'Site/PageError',
  component: PageError,
  parameters: { layout: 'fullscreen' },
  args: { lang: 'ja', onRetry: fn() },
  decorators: [
    (Story) => (
      <div className="flex min-h-screen flex-col">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PageError>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A page, or the whole site, couldn't be shown (#528). The icon is in the error red. */
export const Japanese: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      args.lang === 'ja' ? 'ページを表示できませんでした' : 'This page couldn’t be shown',
    );
    await expect(getComputedStyle(canvas.getByTestId('icon-warning')).color).toBe(
      'rgb(255, 90, 90)',
    );
    const button = canvas.getByRole('button');
    await expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await userEvent.click(button);
    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};

export const JapaneseOnAPhone: Story = {
  ...Japanese,
  globals: { viewport: { value: 'mobile1' } },
};

export const English: Story = { ...Japanese, args: { lang: 'en' } };

export const EnglishOnAPhone: Story = { ...JapaneseOnAPhone, args: { lang: 'en' } };

/** Trying again: a ring turns after the button's label until the page is there. */
export const Retrying: Story = {
  args: { onRetry: fn(() => new Promise<void>(() => {})) },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button');
    await userEvent.click(button);
    await expect(button).toHaveAttribute('aria-busy', 'true');
  },
};
