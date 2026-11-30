import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { ENDED_ACTIVITIES } from '@/data/ended-activities';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { groupTalentsIntoSections } from '@/domain/talent/talent-directory';

import { TalentSection } from './TalentSection';

/** The same people as on the page, in the same order. */
const { ended } = groupTalentsIntoSections(
  TALENTS,
  new Set(ENDED_ACTIVITIES.map((entry) => entry.talentId)),
);
const cards = ended.map((talent) => ({
  talent: { ...talent, name: talent.nameJp ?? talent.name },
  href: `/ja/talents/${talent.id}`,
  picture: TALENT_PICTURES.find((picture) => picture.talentId === talent.id),
}));

const meta = {
  title: 'Talents/TalentSection',
  component: TalentSection,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-page py-8 text-ink">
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
    // They debuted on the same day, so they are in order of their English names.
    const sameDay = ['ceres-fauna', 'nanashi-mumei', 'tsukumo-sana'].map(
      (id) => `/ja/talents/${id}`,
    );
    await expect(hrefs.filter((href) => href && sameDay.includes(href))).toEqual(sameDay);
  },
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

/** The longest heading, on the narrowest phone: it wraps. */
export const LongHeadingOnAPhone: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
  args: { heading: 'Graduated or ended activities', count: `${cards.length} talents` },
  play: async ({ canvasElement }) => {
    const heading = within(canvasElement).getByRole('heading');
    await expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth);
  },
};
