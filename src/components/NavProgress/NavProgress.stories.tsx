import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useEffect } from 'react';
import { expect, waitFor, within } from 'storybook/test';

import { showLinkPending } from '@/components/LinkPendingRing/show-pending';
import { TalentViewSwitch } from '@/components/TalentViewSwitch/TalentViewSwitch';
import ja from '@/i18n/dictionaries/ja.json';
import { NavProgressBar } from './NavProgress';
import type { NavPhase } from './nav-progress';

/**
 * The bar is fixed to the top of the window, so each story is a page under it: the
 * view tabs, which stay bright, and the content, which dims while the bar shows
 * (`html[data-nav-pending]`, as `NavProgress` sets it). It stays there, dimmed, until the
 * next page is ready to take its place (#618).
 */
function PageUnderBar({ phase }: { phase: NavPhase }) {
  const dimmed = phase === 'shown';
  useEffect(() => {
    if (!dimmed) return;
    document.documentElement.setAttribute('data-nav-pending', '');
    return () => document.documentElement.removeAttribute('data-nav-pending');
  }, [dimmed]);
  return (
    <>
      <NavProgressBar phase={phase} />
      <main className="mx-auto w-full max-w-[1280px] px-5 pt-6 md:px-10">
        <div data-nav-keep="">
          <TalentViewSwitch
            locale="ja"
            labels={{ views: ja.talents.views, aria: ja.talents.viewSwitchAria }}
            active="roster"
          />
        </div>
        <div className="mt-6 grid gap-4" data-testid="page-content">
          <h1 className="font-light text-[40px] leading-[1.2] tracking-[-0.02em]">星街すいせい</h1>
          <p className="max-w-[60ch] text-muted">
            一緒に出た企画が多いタレントほど、近くに並びます。選ぶと、よく一緒に配信するタレントが周りに並びます。
          </p>
          <div className="grid grid-cols-4 gap-3 md:grid-cols-8">
            {Array.from({ length: 8 }, (_, index) => `tile-${index}`).map((id) => (
              <div key={id} className="aspect-square rounded-full bg-surface" />
            ))}
          </div>
        </div>
      </main>
    </>
  );
}

const meta = {
  title: 'Site/NavProgress',
  component: PageUnderBar,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: { phase: 'shown' },
} satisfies Meta<typeof PageUnderBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Running (「コラボ」を押した直後): a navigation has taken more than 0.1s. The bar runs
 * along the top, the pressed tab spins, and the page under the tabs dims.
 */
export const Running: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    showLinkPending(canvas.getByTestId('talent-view-collab'));
    await expect(canvas.getByTestId('nav-progress')).toHaveAttribute('data-state', 'shown');
    await expect(canvas.getByTestId('nav-progress')).toHaveAttribute('aria-hidden', 'true');
    // The content dims; the tabs don't.
    await waitFor(() =>
      expect(getComputedStyle(canvas.getByTestId('page-content')).opacity).toBe('0.55'),
    );
    const tabs = canvas.getByTestId('talent-view-switch').parentElement as HTMLElement;
    await expect(getComputedStyle(tabs).opacity).toBe('1');
  },
};

/** The same on a phone: the bar spans the window, below the notch where there is one. */
export const RunningPhone: Story = {
  ...Running,
  globals: { viewport: { value: 'mobile1' } },
};

/**
 * Reduced motion: the bar is a still line across the window, and the ring doesn't
 * turn. Turn on "reduce motion" in the system (or emulate it in the browser's dev
 * tools) to see it; without it this is the same as Running.
 */
export const ReducedMotion: Story = {
  ...Running,
};

/** The page has loaded: the bar fades out, and the new page is not dimmed. */
export const Finishing: Story = {
  args: { phase: 'finishing' },
};

/** Empty: no navigation, or one faster than 0.1s. Nothing shows, and nothing dims. */
export const Idle: Story = {
  args: { phase: 'idle' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await expect(canvas.getByTestId('nav-progress')).not.toBeVisible();
    await expect(canvasElement.ownerDocument.documentElement).not.toHaveAttribute(
      'data-nav-pending',
    );
  },
};
