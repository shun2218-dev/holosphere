import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { BranchSwitch } from '@/components/BranchSwitch/BranchSwitch';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { Breadcrumb } from './Breadcrumb/Breadcrumb';
import { LIST_PAGE } from './list-page';
import { PageHeader } from './PageHeader';
import { SectionTitle } from './SectionTitle';
import { ViewSwitch } from './ViewSwitch';

const music = (dict: typeof ja, lang: string) => (
  <ViewSwitch
    views={[
      { id: 'videos', label: dict.music.views.videos, href: `/${lang}/music` },
      { id: 'songs', label: dict.music.views.songs, href: `/${lang}/music/songs` },
    ]}
    active="videos"
    label={dict.music.views.aria}
    testId="music-view"
  />
);

const talents = (dict: typeof ja, lang: string) => (
  <ViewSwitch
    views={(['roster', 'activity', 'collab'] as const).map((id) => ({
      id,
      label: dict.talents.views[id],
      href: `/${lang}/talents?view=${id}`,
    }))}
    active="roster"
    label={dict.talents.viewSwitchAria}
    testId="talent-view"
    wide
  />
);

const lives = (
  <ViewSwitch
    views={[
      { id: 'list', label: ja.lives.views.list, icon: 'list', href: '/ja/lives' },
      {
        id: 'calendar',
        label: ja.lives.views.calendar,
        icon: 'calendar',
        href: '/ja/lives?view=calendar',
      },
    ]}
    active="list"
    label={ja.lives.views.aria}
    testId="live-view"
  />
);

const meta = {
  title: 'UI/PageHeader',
  component: PageHeader,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <main className={LIST_PAGE}>
        <Story />
        <div className="mt-4 border-line border-t" data-testid="below" />
      </main>
    ),
  ],
  args: {
    title: <SectionTitle section="music" locale="ja" label={ja.music.title} />,
    views: music(ja, 'ja'),
  },
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

const PHONE = { viewport: { value: 'mobile1' } };

const isPhone = () => window.innerWidth < 768;

/** The title always starts at the same height, and nothing is wider than the page. */
const checkRow = async (canvasElement: HTMLElement, lower = 0) => {
  const title = within(canvasElement).getByRole('heading', { level: 1 });
  await expect(title.getBoundingClientRect().top).toBe((isPhone() ? 20 : 36) + lower);
  const root = canvasElement.ownerDocument.documentElement;
  await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
};

/** How far below the title's row the page goes on. */
const heightOf = (canvasElement: HTMLElement) =>
  within(canvasElement).getByTestId('page-header').getBoundingClientRect().height;

/** `/music`: a main section's title, and the switch at the right end. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await checkRow(canvasElement);
    await expect(heightOf(canvasElement)).toBe(isPhone() ? 66 : 104);
    const page = canvas.getByTestId('page-header').getBoundingClientRect();
    await expect(canvas.getByRole('navigation').getBoundingClientRect().right).toBe(page.right);
  },
};

export const PopulatedPhone: Story = { ...Populated, globals: PHONE };

/**
 * It all fits one row. The story tests have another font, so `e2e/list-pages.spec.ts`
 * checks that in the site's own.
 */
export const EnglishPhone: Story = {
  args: {
    title: <SectionTitle section="music" locale="en" label={en.music.title} />,
    views: music(en, 'en'),
  },
  globals: PHONE,
  play: async ({ canvasElement }) => checkRow(canvasElement),
};

/** `/lives`: the views are icons. */
export const Icons: Story = {
  args: {
    title: <SectionTitle section="lives" locale="ja" label={ja.lives.title} />,
    views: lives,
  },
  play: Populated.play,
};

export const IconsPhone: Story = { ...Icons, globals: PHONE };

/** `/talents`: three words get a row to themselves on a phone. */
export const ThreeViews: Story = {
  args: {
    title: <SectionTitle section="talents" locale="en" label={en.talents.heading} />,
    views: talents(en, 'en'),
  },
  play: async ({ canvasElement }) => {
    await checkRow(canvasElement);
    await expect(heightOf(canvasElement)).toBe(isPhone() ? 124 : 104);
  },
};

export const ThreeViewsPhone: Story = { ...ThreeViews, globals: PHONE };

/** `/tags`: the title and a line under it. */
export const TitleAndIntro: Story = {
  args: {
    title: <SectionTitle section="tags" locale="ja" label={ja.tags.title} />,
    views: undefined,
    intro: ja.tags.intro,
  },
  play: async ({ canvasElement }) => checkRow(canvasElement),
};

/** A page inside a list: the trail is at the top, and the title 8px lower than a list's. */
export const WithATrail: Story = {
  args: {
    title: 'hololive EN',
    // A branch's page (#651) has text links there, not a `ViewSwitch`.
    views: <BranchSwitch current="EN" locale="ja" label={ja.branch.switchAria} />,
    trail: (
      <Breadcrumb
        crumbs={[
          { name: ja.nav.homeCrumb, path: '/ja' },
          { name: ja.meta.talentsTitle, path: '/ja/talents' },
          { name: 'hololive EN', path: '/ja/branches/en' },
        ]}
        navLabel={ja.nav.breadcrumb}
      />
    ),
  },
  play: async ({ canvasElement }) => {
    await checkRow(canvasElement, 8);
    const trail = within(canvasElement).getByTestId('breadcrumb');
    await expect(trail.getBoundingClientRect().top).toBe(0);
  },
};

export const WithATrailPhone: Story = { ...WithATrail, globals: PHONE };

/** The longest tags wrap, even one word wider than the page. */
export const LongTitle: Story = {
  args: {
    title: `#${'Supercalifragilistic'.repeat(4)} hololive English -Myth-`,
    views: undefined,
    intro: '1,234 streams, 12 hosts',
  },
  play: async ({ canvasElement }) => checkRow(canvasElement),
};

export const LongTitlePhone: Story = { ...LongTitle, globals: PHONE };
