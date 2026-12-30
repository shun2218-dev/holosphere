import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { NavBrand } from '@/components/SiteNav/NavBrand';
import { LIST_PAGE } from '@/components/ui/list-page';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { ViewSwitchFallback } from '@/components/ui/ViewSwitch';
import ja from '@/i18n/dictionaries/ja.json';

import { PageLoading } from './PageLoading';

/**
 * A first visit before the page's data has arrived (#618): the site header, then quiet
 * space with no bars or boxes. Navigations inside the site keep the page being left
 * instead (Site/NavProgress), so they never show this.
 */
const meta = {
  title: 'Site/PageLoading',
  component: PageLoading,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="flex flex-col">
        <header className="mx-auto w-full max-w-[1280px] px-5 py-4 md:px-10">
          <NavBrand lang="ja" homeLabel={ja.nav.home} />
        </header>
        <Story />
        <footer className="border-line border-t p-5 text-muted" data-testid="footer">
          {ja.meta.siteDisclaimer}
        </footer>
      </div>
    ),
  ],
} satisfies Meta<typeof PageLoading>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The whole page waits (a talent, a song): the header, then nothing until it's ready. */
export const WholePage: Story = {
  args: { as: 'main' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const area = canvas.getByRole('main');
    await expect(area).toHaveAttribute('aria-busy', 'true');
    // The bar at the top goes on while it is in the page (#497).
    await expect(area).toHaveAttribute('data-loading-placeholder');
    await expect(area).toBeEmptyDOMElement();
    // The footer starts below the window, so it doesn't jump when the page arrives.
    await expect(canvas.getByTestId('footer').getBoundingClientRect().top).toBeGreaterThanOrEqual(
      window.innerHeight,
    );
  },
};

/** The same on a phone. */
export const WholePagePhone: Story = {
  ...WholePage,
  globals: { viewport: { value: 'mobile1' } },
};

/** Under what a page has before its data, its title and its views (`/lives`). */
export const UnderATitle: Story = {
  render: (args) => (
    <main className={LIST_PAGE}>
      <PageHeader
        title={<SectionTitle section="lives" locale="ja" label={ja.lives.title} />}
        views={
          <ViewSwitchFallback
            views={[
              { id: 'list', label: ja.lives.views.list, icon: 'list' },
              { id: 'calendar', label: ja.lives.views.calendar, icon: 'calendar' },
            ]}
          />
        }
      />
      <PageLoading {...args} />
    </main>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('main')).toHaveLength(1);
    await expect(canvas.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(canvasElement.querySelectorAll('[aria-busy="true"]')).toHaveLength(1);
  },
};

/** The same on a phone. */
export const UnderATitlePhone: Story = {
  ...UnderATitle,
  globals: { viewport: { value: 'mobile1' } },
};
