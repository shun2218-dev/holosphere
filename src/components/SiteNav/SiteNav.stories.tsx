import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { SiteNav } from './SiteNav';

const meta = {
  title: 'Navigation/SiteNav',
  component: SiteNav,
  parameters: {
    layout: 'fullscreen',
    // The App Router navigation mock backs usePathname() and next/link.
    nextjs: { appDirectory: true, navigation: { pathname: '/en' } },
  },
} satisfies Meta<typeof SiteNav>;

export default meta;
type Story = StoryObj<typeof meta>;

export const English: Story = {
  args: { lang: 'en', labels: en.nav },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('nav-talents')).toHaveAttribute('href', '/en/talents');
    await expect(canvas.getByTestId('nav-music')).toHaveAttribute('href', '/en/music');
    await expect(canvas.getByTestId('nav-tags')).toHaveAttribute('href', '/en/tags');
    // Nothing is current on the hub itself.
    await expect(canvas.getByTestId('nav-talents')).not.toHaveAttribute('aria-current');
    // The switcher points the other locale at the same path.
    await expect(canvas.getByTestId('lang-ja')).toHaveAttribute('href', '/ja');
  },
};

export const Japanese: Story = {
  args: { lang: 'ja', labels: ja.nav },
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: '/ja/tags' } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('nav-talents')).toHaveTextContent(ja.nav.talents);
    await expect(canvas.getByTestId('nav-music')).toHaveTextContent(ja.nav.music);
    await expect(canvas.getByTestId('nav-tags')).toHaveTextContent(ja.nav.tags);
    await expect(canvas.getByTestId('lang-en')).toHaveAttribute('href', '/en/tags');
    await expect(canvas.getByTestId('lang-ja')).toHaveAttribute('aria-current', 'true');
  },
};

/** Phone width: two sections in the bar, Tags and the language switch in the menu. */
export const MobileMenu: Story = {
  args: { lang: 'ja', labels: ja.nav },
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: '/ja/music' } } },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const toggle = canvasElement.querySelector<HTMLButtonElement>('button[aria-controls]');
    if (!toggle) throw new Error('menu toggle not found');
    const panel = canvasElement.ownerDocument.getElementById(
      toggle.getAttribute('aria-controls') ?? '',
    );
    await expect(panel).toHaveClass('hidden');
    // The menu's first effect closes it, which can undo an early click, so click again.
    // Dispatched directly: the toggle is display:none at desktop test widths.
    await waitFor(() => {
      if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
      return expect(toggle).toHaveAttribute('aria-expanded', 'true');
    });
    await expect(panel).toHaveClass('flex');
    await expect(panel).toHaveTextContent(ja.nav.tags);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(toggle).toHaveAttribute('aria-expanded', 'false'));
    // Leave it open so the story shows the menu's contents.
    toggle.click();
  },
};
