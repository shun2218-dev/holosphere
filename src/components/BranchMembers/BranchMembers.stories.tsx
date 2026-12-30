import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { ENDED_IDS } from '@/data/ended-activities';
import { TALENTS } from '@/data/hololive';
import { ROSTER_ORDER } from '@/data/roster-order';
import { type BranchMember, buildBranchView } from '@/domain/branch/branch-view';
import { BRANCH_LABELS, type BranchId } from '@/domain/types';
import { talentRef } from '@/domain/view/refs';
import { affiliationLabel, talentAffiliationLabel } from '@/i18n/affiliation-label';
import type { Locale } from '@/i18n/config';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { localizedTalentName } from '@/i18n/talent-name';
import { fillTemplate } from '@/utils/template';

import { type BranchMemberItem, BranchMembers, headingWithCount } from './BranchMembers';

const BY_ID = new Map(TALENTS.map((talent) => [talent.id, talent]));
const DICT = { ja, en };

/** The same people as on the branch page, in the same order. */
const view = (branch: BranchId) => buildBranchView(TALENTS, [], branch, ROSTER_ORDER, ENDED_IDS);

const toItems = (members: readonly BranchMember[], locale: Locale): BranchMemberItem[] =>
  members.map((member) => {
    const talent = BY_ID.get(member.talentId);
    return {
      talent: talentRef(
        member.talentId,
        talent ? { name: localizedTalentName(talent, locale), color: talent.color } : null,
        `/${locale}/talents/${member.talentId}`,
      ),
      generation: talentAffiliationLabel(
        { id: member.talentId, generation: member.generation },
        locale,
      ),
    };
  });

/** The two cards as the page builds them. */
function cards(branch: BranchId, locale: Locale) {
  const { members, ended } = view(branch);
  const t = DICT[locale];
  const count = (n: number) =>
    n === 1 ? t.talents.countOne : fillTemplate(t.talents.countOther, { count: String(n) });
  return {
    members: {
      heading: t.branch.membersHeading,
      sub: t.branch.membersSub,
      ariaLabel: fillTemplate(t.branch.membersAria, { branch: BRANCH_LABELS[branch] }),
      members: toItems(members, locale),
      'data-testid': 'branch-members',
    },
    ended: {
      heading: headingWithCount(t.talents.endedHeading, count(ended.length)),
      sub: t.branch.endedSub,
      ariaLabel: fillTemplate(t.branch.endedAria, { branch: BRANCH_LABELS[branch] }),
      members: toItems(ended, locale),
      'data-testid': 'branch-ended',
    },
  };
}

const JP = cards('JP', 'ja');

const meta = {
  title: 'Branches/BranchMembers',
  component: BranchMembers,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-8">
        <Story />
      </div>
    ),
  ],
  args: JP.members,
} satisfies Meta<typeof BranchMembers>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: JP's active members only. 43 people, the number on `/talents` too. */
export const ActiveMembers: Story = {
  play: async ({ canvasElement }) => {
    const list = within(canvasElement).getByTestId('branch-members');
    await expect(within(list).getAllByRole('listitem')).toHaveLength(43);
    // Nobody who graduated is in this list.
    await expect(within(list).queryByRole('link', { name: '湊あくあ' })).toBeNull();
    // Someone in two groups is one row, with both (#654).
    await expect(within(list).getAllByRole('link', { name: '白上フブキ' })).toHaveLength(1);
    await expect(list).toHaveTextContent('白上フブキJP 1期生・ゲーマーズ大神ミオJP ゲーマーズ');
  },
};

/** The graduated section on its own: the count is in the heading, like `/talents`. */
export const Ended: Story = {
  args: JP.ended,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('卒業・活動終了 6人');
    const list = canvas.getByTestId('branch-ended');
    await expect(within(list).getAllByRole('listitem')).toHaveLength(6);
    await expect(within(list).getByRole('link', { name: '湊あくあ' })).toHaveAttribute(
      'href',
      '/ja/talents/minato-aqua',
    );
  },
};

/** Both cards, as `/ja/branches/jp` shows them: the active members, then the rest. */
export const BranchPageJp: Story = {
  render: () => (
    <>
      <BranchMembers {...JP.members} />
      <BranchMembers {...JP.ended} />
    </>
  ),
  play: async ({ canvasElement }) => {
    const headings = within(canvasElement).getAllByRole('heading', { level: 2 });
    await expect(headings.map((heading) => heading.textContent)).toEqual([
      '活動中のタレント',
      '卒業・活動終了 6人',
    ]);
  },
};

/** EN in English: five of its twenty have graduated or ended their activities. */
export const BranchPageEn: Story = {
  render: () => {
    const EN = cards('EN', 'en');
    return (
      <>
        <BranchMembers {...EN.members} />
        <BranchMembers {...EN.ended} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      within(canvas.getByTestId('branch-members')).getAllByRole('listitem'),
    ).toHaveLength(15);
    await expect(
      canvas.getByRole('heading', { name: /Graduated or no longer active/ }),
    ).toHaveTextContent('Graduated or no longer active 5 talents');
  },
};

/** Edge: two groups on the narrowest phone (#654). The label wraps; the name isn't cut. */
export const TwoGroupsOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    ...cards('JP', 'en').members,
    members: cards('JP', 'en').members.members.filter(({ talent }) =>
      ['oozora-subaru', 'fubuki', 'mio'].includes(talent.id),
    ),
  },
  play: async ({ canvasElement }) => {
    const [, fubuki] = within(canvasElement).getAllByRole('listitem');
    await expect(fubuki).toHaveTextContent('Shirakami FubukiJP Gen 1 & Gamers');
    await expect(fubuki.scrollWidth).toBeLessThanOrEqual(fubuki.clientWidth);
    const name = within(fubuki).getByText('Shirakami Fubuki');
    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
  },
};

/** Edge: ID has nobody who graduated, so there is no second card at all. */
export const NoEnded: Story = {
  render: () => {
    const ID = cards('ID', 'ja');
    return (
      <>
        <BranchMembers {...ID.members} />
        <BranchMembers {...ID.ended} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('heading', { level: 2 })).toHaveLength(1);
    await expect(canvas.queryByTestId('branch-ended')).toBeNull();
  },
};

/**
 * Edge: a branch with no active member and only graduates (none today; a branch
 * page built from JP's graduates alone). The members card disappears and the
 * graduates' card stands on its own, still headed and counted.
 */
export const OnlyEnded: Story = {
  render: () => (
    <>
      <BranchMembers {...JP.members} members={[]} />
      <BranchMembers {...JP.ended} />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('branch-members')).toBeNull();
    const headings = canvas.getAllByRole('heading', { level: 2 });
    await expect(headings.map((heading) => heading.textContent)).toEqual(['卒業・活動終了 6人']);
    await expect(within(canvas.getByTestId('branch-ended')).getAllByRole('listitem')).toHaveLength(
      6,
    );
  },
};

/** Empty: with nobody in it, it renders nothing. */
export const Empty: Story = {
  args: { members: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('heading')).toBeNull();
  },
};

/**
 * Edge: one person, with the longest unit name and a long name that has no roster
 * row (it falls back to the ID). The row must still fit a 320px screen.
 */
export const OneLongRow: Story = {
  args: {
    ...JP.ended,
    heading: headingWithCount(ja.talents.endedHeading, ja.talents.countOne),
    members: [
      {
        talent: talentRef(
          'a-very-long-talent-id-without-a-roster-row',
          null,
          '/ja/talents/a-very-long-talent-id-without-a-roster-row',
        ),
        generation: affiliationLabel('asobimawaritai', 'ja'),
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('卒業・活動終了 1人');
    const row = canvas.getByRole('listitem');
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  },
};
