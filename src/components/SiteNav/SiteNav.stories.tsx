import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { type ReactNode, useEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { boxesAreRoomy } from '@/components/ui/focus-box-checks';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { SiteNav } from './SiteNav';

/**
 * Marks when the story's first effects have run: a parent's effects run after its
 * children's. In a built Storybook, `play` can start before them.
 */
function AfterEffects({ children }: { children: ReactNode }) {
  const [ran, setRan] = useState(false);
  useEffect(() => setRan(true), []);
  return <div data-testid={ran ? 'effects-ran' : undefined}>{children}</div>;
}

const meta = {
  title: 'Site/SiteNav',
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
    await expect(canvas.getByTestId('nav-lives')).toHaveAttribute('href', '/en/lives');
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
    await expect(canvas.getByRole('navigation', { name: 'メインメニュー' })).toBeVisible();
    await expect(canvas.getByTestId('nav-talents')).toHaveTextContent(ja.nav.talents);
    await expect(canvas.getByTestId('nav-music')).toHaveTextContent(ja.nav.music);
    await expect(canvas.getByTestId('nav-tags')).toHaveTextContent(ja.nav.tags);
    await expect(canvas.getByTestId('lang-en')).toHaveAttribute('href', '/en/tags');
    await expect(canvas.getByTestId('lang-ja')).toHaveAttribute('aria-current', 'true');
  },
};

/** Phone width: two sections in the bar, Lives, Tags and the language switch in the menu. */
export const MobileMenu: Story = {
  args: { lang: 'ja', labels: ja.nav },
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: '/ja/music' } } },
  globals: { viewport: { value: 'mobile1' } },
  decorators: [
    (Story) => (
      <AfterEffects>
        <Story />
      </AfterEffects>
    ),
  ],
  play: async ({ canvasElement }) => {
    const toggle = canvasElement.querySelector<HTMLButtonElement>('button[aria-controls]');
    if (!toggle) throw new Error('menu toggle not found');
    const panel = canvasElement.ownerDocument.getElementById(
      toggle.getAttribute('aria-controls') ?? '',
    );
    await expect(panel).toHaveClass('hidden');
    // At 320px the brand is the mark only (#439): in the middle of its 44px box (#521).
    await boxesAreRoomy([within(canvasElement).getByTestId('nav-brand')]);
    // The menu's first effect closes it, so wait for that. One click must then open it.
    await within(canvasElement).findByTestId('effects-ran');
    // Dispatched directly: the toggle is display:none at desktop test widths.
    toggle.click();
    await waitFor(() => expect(toggle).toHaveAttribute('aria-expanded', 'true'));
    await expect(panel).toHaveClass('flex');
    await expect(panel).toHaveTextContent(ja.nav.lives);
    await expect(panel).toHaveTextContent(ja.nav.tags);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(toggle).toHaveAttribute('aria-expanded', 'false'));
    // Leave it open so the story shows the menu's contents.
    toggle.click();
  },
};

/** At 320px, the brand reached with the keyboard: the mark is in the middle of the ring. */
export const FocusedBrandPhone: Story = {
  args: { lang: 'ja', labels: ja.nav },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const brand = within(canvasElement).getByTestId('nav-brand');
    await expect(brand.getBoundingClientRect().width).toBeLessThan(44);
    await userEvent.tab();
    await expect(brand).toHaveFocus();
    await boxesAreRoomy([brand]);
    await expect(getComputedStyle(brand, '::before').outlineStyle).toBe('solid');
  },
};
