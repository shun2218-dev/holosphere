import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { LIST_PAGE } from '@/components/ui/list-page';
import { ENDED_ACTIVITIES } from '@/data/ended-activities';
import { TALENTS } from '@/data/hololive';
import { ROSTER_ORDER } from '@/data/roster-order';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { groupTalentsIntoSections } from '@/domain/talent/talent-directory';
import type { Talent } from '@/domain/types';
import { talentAffiliationLabel } from '@/i18n/affiliation-label';
import type { Locale } from '@/i18n/config';
import { localizedTalentName } from '@/i18n/talent-name';

import { TalentSection } from './TalentSection';

/** The same people as on the page, in the same order. */
const { branches, ended } = groupTalentsIntoSections(
  TALENTS,
  new Set(ENDED_ACTIVITIES.map((entry) => entry.talentId)),
  ROSTER_ORDER,
);
const toCards = (talents: readonly Talent[], locale: Locale) =>
  talents.map((talent) => ({
    talent: {
      id: talent.id,
      name: localizedTalentName(talent, locale),
      generation: talentAffiliationLabel(talent, locale),
      color: talent.color,
    },
    href: `/${locale}/talents/${talent.id}`,
    picture: TALENT_PICTURES.find((picture) => picture.talentId === talent.id),
  }));
const cards = toCards(ended, 'ja');

/** The end of JP: FLOW GLOW, then ASOBI★MAWARI-TAI!. */
const newest = branches[0].talents.filter(({ generation }) =>
  ['flowglow', 'asobimawaritai'].includes(generation),
);

const meta = {
  title: 'Talents/TalentSection',
  component: TalentSection,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className={LIST_PAGE}>
        <Story />
      </div>
    ),
  ],
  args: { id: 'ended-activities', heading: '卒業・活動終了', count: `${cards.length}人`, cards },
} satisfies Meta<typeof TalentSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: named after its heading, with one card each, in the given order. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const section = within(canvasElement).getByRole('region', {
      name: `卒業・活動終了 ${cards.length}人`,
    });
    const links = within(section).getAllByRole('link');
    const hrefs = links.map((link) => link.getAttribute('href'));
    await expect(hrefs).toEqual(cards.map((card) => card.href));
    // They debuted on the same day, so they are in the roster file's order.
    const sameDay = ['tsukumo-sana', 'ceres-fauna', 'nanashi-mumei'].map(
      (id) => `/ja/talents/${id}`,
    );
    await expect(hrefs.filter((href) => href && sameDay.includes(href))).toEqual(sameDay);

    // From 768px the pictures and the names start at the heading's edge. On a phone the
    // pictures reach the edges of the screen (#641).
    const edge = section.getBoundingClientRect();
    const wall = within(section).getByRole('list').getBoundingClientRect();
    const isPhone = window.innerWidth < 768;
    await expect([wall.left, wall.right]).toEqual(
      isPhone ? [0, document.documentElement.clientWidth] : [edge.left, edge.right],
    );
    const name = links[0].querySelector('span[style*="color"]') as HTMLElement;
    await expect(name.getBoundingClientRect().left).toBe(
      isPhone ? (window.innerWidth < 640 ? 8 : 14) : edge.left,
    );
  },
};

export const PopulatedPhone: Story = {
  ...Populated,
  globals: { viewport: { value: 'mobile2' } },
};

/** Empty: no heading either. */
export const Empty: Story = {
  args: { count: '0人', cards: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('region')).toBeNull();
    await expect(canvas.queryByRole('heading')).toBeNull();
  },
};

/** One person, who keeps the size of a card in a full row. */
export const OnePerson: Story = {
  args: { count: '1人', cards: cards.slice(0, 1) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = canvas.getByRole('link');
    await expect(card.offsetWidth).toBeLessThan(canvas.getByRole('region').offsetWidth / 2);
  },
};

/** Someone without a picture, who isn't real, next to people with one. */
export const SomeoneWithoutPicture: Story = {
  args: {
    count: '3人',
    cards: [
      ...cards.slice(0, 2),
      {
        talent: { id: 'invented', name: '架空タレント', generation: 'JP 0期生', color: '#4FB286' },
        href: '/ja/talents/invented',
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const last = within(canvasElement).getAllByRole('link')[2];
    await expect(within(last).getByTestId('talent-colour-panel')).toBeEmptyDOMElement();
    await expect(last.querySelector('img')).toBeNull();
  },
};

/** New talents with their pictures, after the unit before them. */
export const NewUnit: Story = {
  args: {
    id: 'branch-JP',
    heading: 'JP',
    count: `${newest.length}人`,
    cards: toCards(newest, 'ja'),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText('JP アソビ★まわり隊！')).toHaveLength(4);
    const last = canvas.getAllByRole('link').slice(-4);
    for (const link of last) {
      await expect(within(link).getByTestId(/^video-art-/)).toBeVisible();
    }
    await expect(last.map((link) => link.getAttribute('href'))).toEqual(
      // In order of their debut, then the roster file.
      ['achichi-mela', 'sorashina-sopia', 'suzuna-tsuzuri', 'hyakuto-kyoko'].map(
        (id) => `/ja/talents/${id}`,
      ),
    );
  },
};

/** A branch's heading leads to the branch's page (#651). The last section's isn't a link. */
export const HeadingLink: Story = {
  args: { ...NewUnit.args, href: '/ja/branches/jp' },
  play: async ({ canvasElement }) => {
    const heading = within(canvasElement).getByRole('heading', { level: 2 });
    const link = within(heading).getByRole('link', { name: `JP ${newest.length}人` });
    await expect(link).toHaveAttribute('href', '/ja/branches/jp');
    // 24px is the least for a target (WCAG 2.5.8).
    await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
  },
};

/** The same unit in English, as wide as on the narrowest phone: nothing is cut off. */
export const NewUnitOnAPhone: Story = {
  parameters: { layout: 'fullscreen' },
  globals: { viewport: { value: 'mobile1' } },
  args: { ...NewUnit.args, count: `${newest.length} talents`, cards: toCards(newest, 'en') },
  play: async ({ canvasElement }) => {
    for (const link of within(canvasElement).getAllByRole('link')) {
      await expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
    }
  },
};

/** The longest heading, on the narrowest phone: it wraps. */
export const LongHeadingOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: { heading: 'Graduated or no longer active', count: `${cards.length} talents` },
  play: async ({ canvasElement }) => {
    const heading = within(canvasElement).getByRole('heading');
    await expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth);
  },
};
