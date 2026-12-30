import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, waitFor, within } from 'storybook/test';

import {
  checkPendingAvatar,
  inDimmedPage,
  shownOpacity,
} from '@/components/LinkPendingRing/pending-avatar-checks';
import { LIST_PAGE } from '@/components/ui/list-page';
import { TALENTS } from '@/data/hololive';

import { BranchPeople } from './BranchPeople';
import { endedOfBranch, groupsOfBranch, linesOf, NO_PICTURE } from './branch-fixtures';

/** The active members and the people who graduated. */
const everyone = (locale: 'ja' | 'en') =>
  (['JP', 'EN', 'ID'] as const).flatMap((branch) => [
    ...groupsOfBranch(branch, locale).flatMap(({ members }) => members),
    ...endedOfBranch(branch, locale),
  ]);
/** Once each: Fubuki is in two groups. */
const unique = (locale: 'ja' | 'en') => [
  ...new Map(everyone(locale).map((one) => [one.id, one])).values(),
];

const meta = {
  title: 'Branches/BranchPeople',
  component: BranchPeople,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className={LIST_PAGE}>
        <Story />
      </div>
    ),
  ],
  args: { people: groupsOfBranch('JP', 'ja')[0].members },
} satisfies Meta<typeof BranchPeople>;

export default meta;
type Story = StoryObj<typeof meta>;

const PHONE = { viewport: { value: 'mobile2' } };
const SMALL_PHONE = { viewport: { value: 'mobile1' } };

/** No name leaves one letter alone on a line, or is wider than its column (#651). */
async function namesAreWhole(canvasElement: HTMLElement) {
  for (const link of within(canvasElement).getAllByRole('link')) {
    const name = link.lastElementChild as HTMLElement;
    const lines = linesOf(name);
    await expect(
      lines.filter((line) => line.replace('・', '').length < 2),
      lines.join('/'),
    ).toEqual([]);
    await expect(name.scrollWidth, lines.join('/')).toBeLessThanOrEqual(name.clientWidth);
  }
}

/** Five in a row, each a link named once. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole('link');
    await expect(links).toHaveLength(5);
    await expect(links[0]).toHaveAccessibleName('ときのそら');
    const tops = links.map((link) => link.getBoundingClientRect().top);
    await expect(new Set(tops).size).toBe(1);
  },
};

export const PopulatedPhone: Story = { ...Populated, globals: PHONE };

/** The people who graduated: up to eight in a row. */
export const Wide: Story = { args: { people: endedOfBranch('JP', 'ja'), wide: true } };

/** Everyone, on the narrowest phone. */
export const EveryNameOnAPhone: Story = {
  globals: SMALL_PHONE,
  args: { people: unique('ja') },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole('link')).toHaveLength(TALENTS.length);
    await namesAreWhole(canvasElement);
  },
};

export const EveryEnglishNameOnAPhone: Story = {
  globals: SMALL_PHONE,
  args: { people: unique('en') },
  play: async ({ canvasElement }) => namesAreWhole(canvasElement),
};

/** Pressed (#524): a dark veil and a ring cover the アバター, and only that person stays bright. */
export const Pending: Story = {
  ...inDimmedPage,
  play: async ({ canvasElement }) => {
    const [pressed, other] = within(canvasElement).getAllByRole('link');
    const person = await checkPendingAvatar(pressed);
    await expect(shownOpacity(pressed)).toBe(1);
    await waitFor(() => expect(shownOpacity(other)).toBeCloseTo(0.55, 2));
    // As square as the アバター under it.
    const veil = person.querySelector('.link-pending-avatar') as HTMLElement;
    await expect(getComputedStyle(veil).borderRadius).toBe('0px');
  },
};

export const PendingPhone: Story = { ...Pending, globals: PHONE };

/** Someone without a アバター, who isn't real, has a square in their colour. */
export const SomeoneWithoutPicture: Story = {
  globals: PHONE,
  args: { people: [...groupsOfBranch('ID', 'ja')[0].members, NO_PICTURE] },
  play: async ({ canvasElement }) => {
    const last = within(canvasElement).getAllByRole('link')[3];
    await expect(within(last).getByTestId('talent-avatar-colour')).toBeInTheDocument();
    await expect(last.querySelector('img')).toBeNull();
    await namesAreWhole(canvasElement);
  },
};

/** Empty: the page never shows it without people. */
export const Empty: Story = {
  args: { people: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('link')).toBeNull();
  },
};
