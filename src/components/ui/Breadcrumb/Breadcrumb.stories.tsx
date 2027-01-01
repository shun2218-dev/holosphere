import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { boxesAreRoomy } from '../focus-box-checks';
import { Breadcrumb } from './Breadcrumb';

const PHONE = { viewport: { value: 'mobile1' } };

const HOME = { name: 'ホーム', path: '/ja' };
const TALENTS = { name: 'タレント', path: '/ja/talents' };
const PEKORA = { name: '兎田ぺこら', path: '/ja/talents/pekora' };
const EN_HOME = { name: 'Home', path: '/en' };

/** One line inside the page, each link 44px high. */
const fitsOneLine: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const nav = canvas.getByTestId('breadcrumb');
  const top = nav.getBoundingClientRect().top;
  await expect(nav.getBoundingClientRect().height).toBe(window.innerWidth < 768 ? 20 : 36);
  await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  const right = nav.getBoundingClientRect().right;
  for (const item of within(nav).getAllByRole('listitem')) {
    const box = item.getBoundingClientRect();
    await expect(box.top).toBeGreaterThanOrEqual(top);
    await expect(box.width).toBeGreaterThan(0);
    await expect(box.right).toBeLessThanOrEqual(right + 1);
  }
  await boxesAreRoomy(within(nav).getAllByRole('link'));
};

const isCut = (element: HTMLElement) => element.scrollWidth > element.clientWidth;

const meta = {
  title: 'UI/Breadcrumb',
  component: Breadcrumb,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: { navLabel: 'パンくずリスト' },
  decorators: [
    (Story, { args }) => (
      <div className="px-5 pt-8 md:px-10">
        <Story />
        <h1 className="mt-2 font-light text-4xl">{args.crumbs?.at(-1)?.name}</h1>
      </div>
    ),
  ],
} satisfies Meta<typeof Breadcrumb>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Under one list: a talent, a branch, a live or a tag. */
export const UnderAList: Story = {
  args: { crumbs: [HOME, TALENTS, { name: 'hololive JP', path: '/ja/branches/jp' }] },
  play: async (context) => {
    await fitsOneLine(context);
    const nav = within(context.canvasElement).getByRole('navigation', { name: 'パンくずリスト' });
    const links = within(nav).getAllByRole('link');
    await expect(links.map((link) => link.getAttribute('href'))).toEqual(['/ja', '/ja/talents']);
    // This page is the last step, and not a link.
    await expect(within(nav).getByText('hololive JP')).toHaveAttribute('aria-current', 'page');
  },
};

/** The deepest pages have four steps: a song, a talent's music and two talents together. */
export const FourSteps: Story = {
  args: { crumbs: [HOME, TALENTS, PEKORA, { name: '歌', path: '/ja/talents/pekora/music' }] },
  play: fitsOneLine,
};

export const FourStepsPhone: Story = { ...FourSteps, globals: PHONE };

/** Too long for the line: only this page's own name is cut. */
export const LongName: Story = {
  args: {
    crumbs: [
      HOME,
      { name: 'ライブ', path: '/ja/lives' },
      {
        name: '湊あくあ アニバーサリーライブ 2020『あくあ色すーぱー☆どり～む♪』',
        path: '/ja/lives/aqua-iro-super-dream',
      },
    ],
  },
  globals: PHONE,
  play: async (context) => {
    await fitsOneLine(context);
    const nav = within(within(context.canvasElement).getByTestId('breadcrumb'));
    await expect(isCut(nav.getByText('ホーム'))).toBe(false);
    await expect(isCut(nav.getByText('ライブ'))).toBe(false);
    await expect(isCut(nav.getByText(/湊あくあ/))).toBe(true);
  },
};

/** Boundary: the longest name twice, in English on the narrowest phone. The parent's is cut too. */
export const LongestNames: Story = {
  args: {
    navLabel: 'Breadcrumb',
    crumbs: [
      EN_HOME,
      { name: 'Talents', path: '/en/talents' },
      { name: 'Elizabeth Rose Bloodflame', path: '/en/talents/elizabeth-rose-bloodflame' },
      {
        name: 'Elizabeth Rose Bloodflame and Hakos Baelz',
        path: '/en/talents/elizabeth-rose-bloodflame/with/hakos-baelz',
      },
    ],
  },
  globals: PHONE,
  play: async (context) => {
    await fitsOneLine(context);
    const nav = within(within(context.canvasElement).getByTestId('breadcrumb'));
    await expect(isCut(nav.getByText('Home'))).toBe(false);
    await expect(isCut(nav.getByText('Talents'))).toBe(false);
    await expect(isCut(nav.getByText('Elizabeth Rose Bloodflame'))).toBe(true);
    await expect(nav.getByText(/Hakos Baelz/).clientWidth).toBeGreaterThanOrEqual(40);
  },
};
