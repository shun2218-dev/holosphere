import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { Breadcrumb } from './Breadcrumb/Breadcrumb';
import { PageContainer } from './PageContainer';

// Only the children have content, so there is no empty state.
const meta = {
  title: 'UI/PageContainer',
  component: PageContainer,
  parameters: { layout: 'fullscreen' },
  args: {
    'data-testid': 'page',
    children: (
      <>
        <section>1つ目のセクション</section>
        <section>2つ目のセクション</section>
      </>
    ),
  },
} satisfies Meta<typeof PageContainer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement).getByTestId('page');
    await expect(page.getBoundingClientRect().width).toBeLessThanOrEqual(1280);
  },
};

/** The smaller gap talent pages use. */
export const MediumGap: Story = {
  args: { gap: 'md' },
  play: async ({ canvasElement }) => {
    await expect(getComputedStyle(within(canvasElement).getByTestId('page')).rowGap).toBe('32px');
  },
};

/** With a breadcrumb: it starts at the very top, where the space under the nav would be. */
export const Trail: Story = {
  args: {
    trail: (
      <Breadcrumb
        navLabel="現在地"
        crumbs={[
          { name: 'ホーム', path: '/ja' },
          { name: '歌', path: '/ja/music' },
          { name: 'アイドル', path: '/ja/music/songs/アイドル' },
        ]}
      />
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = canvas.getByTestId('page');
    await expect(getComputedStyle(page).paddingTop).toBe('0px');
    const trail = canvas.getByRole('navigation', { name: '現在地' });
    await expect(trail.getBoundingClientRect().bottom).toBeLessThan(
      canvas.getByText('1つ目のセクション').getBoundingClientRect().top,
    );
  },
};

/** Long text wraps inside the side padding. */
export const LongText: Story = {
  args: { children: <p>{'とても長い説明の文章。'.repeat(30)}</p> },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement).getByTestId('page');
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
  },
};
