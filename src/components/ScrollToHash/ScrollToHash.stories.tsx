import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, waitFor, within } from 'storybook/test';

import { ScrollToHash } from './ScrollToHash';

/** Opens the story as if from a link ending in `hash`, and puts the address back after. */
const withHash = (hash: string) => () => {
  const before = window.location.href;
  window.scrollTo(0, 0);
  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}${window.location.search}${hash}`,
  );
  return () => {
    window.history.replaceState(null, '', before);
    window.scrollTo(0, 0);
  };
};

const meta = {
  title: 'Talent/ScrollToHash',
  component: ScrollToHash,
  parameters: { layout: 'fullscreen' },
  args: { ids: ['views', 'moments'] },
  decorators: [
    (Story) => (
      <div className="flex flex-col gap-8 p-5 text-ink">
        <section id="views" className="h-[120vh] bg-white/[0.04]">
          <h2 className="text-2xl">再生数</h2>
        </section>
        <section id="moments" data-testid="moments" className="h-[120vh] bg-white/[0.04]">
          <h2 className="text-2xl">盛り上がった動画</h2>
        </section>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ScrollToHash>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opened from `…#moments`: the page scrolls once so the section starts at the top. */
export const WithAHash: Story = {
  beforeEach: withHash('#moments'),
  play: async ({ canvasElement }) => {
    const section = within(canvasElement).getByTestId('moments');
    await waitFor(() => expect(Math.abs(section.getBoundingClientRect().top)).toBeLessThan(2), {
      timeout: 3000,
    });
  },
};

/** No hash: the page stays at the top. */
export const WithoutAHash: Story = {
  beforeEach: withHash(''),
  play: async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(window.scrollY).toBe(0);
  },
};

/** A hash for something that isn't one of its sections: also left alone. */
export const AnotherHash: Story = {
  beforeEach: withHash('#elsewhere'),
  play: async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(window.scrollY).toBe(0);
  },
};
