import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import {
  checkPendingAvatar,
  inDimmedPage,
  shownOpacity,
} from '@/components/LinkPendingRing/pending-avatar-checks';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import ja from '@/i18n/dictionaries/ja.json';

import { type CastMember, LiveCast } from './LiveCast';

const people: CastMember[] = TALENT_PICTURES.slice(0, 20).map((picture, index) => ({
  id: picture.talentId,
  name: `出演者${index + 1}`,
  color: '#50E5F9',
  picture,
  href: `/ja/talents/${picture.talentId}`,
  chooseHref: `/ja/lives/fes?talent=${picture.talentId}`,
  isGuest: false,
}));

const meta = {
  title: 'Lives/LiveCast',
  component: LiveCast,
  args: {
    people,
    headCount: 20,
    chosenId: null,
    canChoose: true,
    labels: ja.lives.detail.cast,
  },
} satisfies Meta<typeof LiveCast>;

export default meta;
type Story = StoryObj<typeof meta>;

const visibleIn = (canvasElement: HTMLElement) =>
  within(canvasElement)
    .getAllByRole('link')
    .filter((link) => link.getBoundingClientRect().width > 0);

/** Sixteen until the button shows everyone. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(visibleIn(canvasElement)).toHaveLength(16);
    await userEvent.click(canvas.getByRole('button', { name: '20人をすべて見る' }));
    await expect(visibleIn(canvasElement)).toHaveLength(20);
    await expect(canvas.getByRole('button', { name: 'たたむ' })).toBeVisible();
    await expect(canvas.getByTestId('live-cast-sora')).toHaveAttribute(
      'href',
      '/ja/lives/fes?talent=sora',
    );
  },
};

export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expect(visibleIn(canvasElement)).toHaveLength(8);
  },
};

export const Chosen: Story = {
  args: { people: people.slice(0, 5), headCount: 5, chosenId: people[0].id },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('live-cast-sora')).toHaveAttribute('aria-current', 'true');
    await expect(canvas.queryByTestId('live-cast-more')).toBeNull();
  },
};

/** Pressed (#524): a dark veil and a ring cover the アバター, while the setlist loads. */
export const Pending: Story = {
  play: async ({ canvasElement }) => {
    await checkPendingAvatar(within(canvasElement).getByTestId('live-cast-sora'));
  },
};

export const PendingPhone: Story = {
  ...Pending,
  globals: { viewport: { value: 'mobile1' } },
};

/**
 * With someone chosen, the others' pictures are faded. The one pressed comes back to
 * full strength, and stays so while the rest of the page dims.
 */
export const PendingWhileChosen: Story = {
  args: { people: people.slice(0, 5), headCount: 5, chosenId: people[0].id },
  ...inDimmedPage,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pressed = canvas.getByTestId(`live-cast-${people[2].id}`);
    const person = await checkPendingAvatar(pressed);
    const picture = person.querySelector('[data-testid="talent-avatar"]');
    await waitFor(() => expect(shownOpacity(picture)).toBe(1));
    await expect(shownOpacity(pressed)).toBe(1);
    const chosen = canvas.getByTestId(`live-cast-${people[0].id}`);
    await waitFor(() => expect(shownOpacity(chosen)).toBeCloseTo(0.55, 2));
  },
};

/** No setlist to narrow: each face opens their own page. A guest from outside is a name. */
export const NoSetlist: Story = {
  args: {
    people: [people[0], { id: null, name: 'エルセとさめのぽき', isGuest: true }],
    headCount: 2,
    canChoose: false,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link')).toHaveAttribute('href', '/ja/talents/sora');
    await expect(canvas.queryByText(ja.lives.detail.cast.choose)).toBeNull();
    await expect(canvas.getByText('ゲスト')).toBeVisible();
  },
};

/** The names aren't confirmed, only how many there were. */
export const Empty: Story = {
  args: { people: [], headCount: 28, canChoose: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: '出演者 28人' })).toBeVisible();
    await expect(canvas.getByText('出演者の名前は確認できていません。')).toBeVisible();
  },
};
