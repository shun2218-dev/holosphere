import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TALENTS } from '@/data/hololive';
import { ROSTER_ORDER } from '@/data/roster-order';
import { compareByDebut } from '@/domain/talent/talent-directory';
import { talentRef } from '@/domain/view/refs';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type TagTalentItem, TagTalents } from './TagTalents';

/** In the same order as on the page. */
const ROSTER = TALENTS.toSorted((a, b) => compareByDebut(a, b, ROSTER_ORDER));
const talents = (count: number): TagTalentItem[] =>
  ROSTER.slice(0, count).map((talent, index) => ({
    ...talentRef(
      talent.id,
      { name: talent.nameJp ?? talent.name, color: talent.color },
      `/ja/talents/${talent.id}`,
    ),
    streamCount: ((index * 37) % 300) + 1,
  }));

const meta = {
  title: 'Tags/TagTalents',
  component: TagTalents,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="p-5">
        <Story />
      </div>
    ),
  ],
  args: { talents: talents(30), locale: 'ja', labels: ja.tag.talents },
} satisfies Meta<typeof TagTalents>;

export default meta;
type Story = StoryObj<typeof meta>;

const checkLinks = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  const section = canvas.getByTestId('tag-talents');
  await expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth);
  for (const link of canvas.getAllByRole('link')) {
    const { width, height } = link.getBoundingClientRect();
    await expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  }
};

/** Opening the rest keeps focus on the button. The new names come right after it. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rest = canvas.getByTestId('tag-talent-rest');
    await expect(rest).not.toBeVisible();

    const button = canvas.getByText('残りの10人を見る');
    await expect(button.closest('summary')?.getBoundingClientRect().height).toBeGreaterThanOrEqual(
      44,
    );
    // `userEvent` can't focus a `<summary>`, as browsers do.
    button.closest('summary')?.focus();
    button.click();
    await expect(rest).toBeVisible();
    await expect(canvas.getByText('閉じる')).toBeVisible();
    await expect(button).not.toBeVisible();
    await expect(button.closest('summary')).toHaveFocus();
    await expect(button.closest('summary')?.nextElementSibling).toBe(rest);
    // These three debuted on the same day, so they are in the roster file's order.
    const sameDay = ['aki-rosenthal', 'natsuiro-matsuri', 'fubuki'].map(
      (id) => `/ja/talents/${id}`,
    );
    const hrefs = canvas.getAllByRole('link').map((link) => link.getAttribute('href'));
    await expect(hrefs.filter((href) => href && sameDay.includes(href))).toEqual(sameDay);
    await checkLinks(canvasElement);
  },
};

export const English: Story = { args: { locale: 'en', labels: en.tag.talents } };

/** Someone else hosted too, so the list says that they are left out. */
export const OtherHosts: Story = {
  args: { talents: talents(2), hasOtherHosts: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading')).toHaveTextContent('2人');
    await expect(
      canvas.getByText(/タレント一覧に掲載していない配信者は、含めていません/),
    ).toBeVisible();
    await checkLinks(canvasElement);
  },
};

/** No button. */
export const Twenty: Story = {
  args: { talents: talents(20) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('tag-talents-more')).toBeNull();
    await checkLinks(canvasElement);
  },
};

export const One: Story = {
  args: { talents: talents(1), locale: 'en', labels: en.tag.talents },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading')).toHaveTextContent(
      'Streamed by 1 talent',
    );
  },
};

/** 280px is a 320px screen without its margins. One of them has no page. */
export const LongNames: Story = {
  args: {
    talents: [
      { ...talents(1)[0], name: 'とても長い名前のタレント'.repeat(4), streamCount: 12_345 },
      { ...talentRef('someone-who-is-not-in-the-roster'.repeat(3)), streamCount: 1 },
      { ...talents(2)[1], name: 'A' },
    ],
  },
  decorators: [
    (Story) => (
      <div style={{ width: 280 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole('link')).toHaveLength(2);
    await checkLinks(canvasElement);
  },
};

/** No host is a known talent: one line, without 「0人」 or the note on the order. */
export const Empty: Story = {
  args: { talents: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('配信したタレント');
    await expect(
      canvas.getByText('このタグの配信をしたタレントは確認できませんでした。'),
    ).toBeVisible();
    await expect(canvas.queryByText(/0人|デビュー順/)).toBeNull();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};

export const EmptyEnglish: Story = {
  args: { talents: [], locale: 'en', labels: en.tag.talents },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('Streamed by');
    await expect(
      canvas.getByText('No talents on the Talents page have streamed this tag.'),
    ).toBeVisible();
  },
};
