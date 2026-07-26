import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { SiteNav } from './SiteNav';

const meta = {
  title: 'Navigation/SiteNav',
  component: SiteNav,
  parameters: {
    layout: 'fullscreen',
    // The App Router navigation mock backs usePathname() and next/link.
    nextjs: { appDirectory: true, navigation: { pathname: '/en/analytics' } },
  },
} satisfies Meta<typeof SiteNav>;

export default meta;
type Story = StoryObj<typeof meta>;

export const English: Story = {
  args: { lang: 'en', labels: en.nav },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('nav-orbit')).toHaveAttribute('href', '/en/orbit');
    await expect(canvas.getByTestId('nav-talents')).toHaveAttribute('href', '/en/talents');
    await expect(canvas.getByTestId('nav-music')).toHaveAttribute('href', '/en/music');
    await expect(canvas.getByTestId('nav-analytics')).toHaveAttribute('href', '/en/analytics');
    // The analytics tab is current on an analytics path; music is not.
    await expect(canvas.getByTestId('nav-analytics')).toHaveAttribute('aria-current', 'page');
    await expect(canvas.getByTestId('nav-music')).not.toHaveAttribute('aria-current');
    // The switcher points the other locale at the same path.
    await expect(canvas.getByTestId('lang-ja')).toHaveAttribute('href', '/ja/analytics');
  },
};

export const Japanese: Story = {
  args: { lang: 'ja', labels: ja.nav },
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: '/ja/analytics' } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('nav-orbit')).toHaveTextContent(ja.nav.orbit);
    await expect(canvas.getByTestId('nav-talents')).toHaveTextContent(ja.nav.talents);
    await expect(canvas.getByTestId('nav-music')).toHaveTextContent(ja.nav.music);
    await expect(canvas.getByTestId('nav-analytics')).toHaveTextContent(ja.nav.analytics);
    await expect(canvas.getByTestId('lang-en')).toHaveAttribute('href', '/en/analytics');
    await expect(canvas.getByTestId('lang-ja')).toHaveAttribute('aria-current', 'true');
  },
};
