import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { talentViewHref } from '@/domain/talent/talent-view';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentDirection } from './TalentDirection';

const row = (
  group: 'music' | 'game' | 'chatting' | 'shorts' | 'other',
  shares: (number | null)[],
) => ({
  group,
  shares,
  max: Math.max(...shares.map((share) => share ?? 0)),
});

const meta = {
  title: 'Talent/TalentDirection',
  component: TalentDirection,
  parameters: { layout: 'fullscreen' },
  args: {
    locale: 'ja',
    labels: ja.talent.direction,
    activityHref: talentViewHref('ja', 'activity'),
    direction: {
      latestAt: '2026-10-25T12:00:00.000Z',
      years: [2023, 2024, 2025, 2026],
      highest: { group: 'music', since: 2023 },
      rows: [
        row('music', [6.3, 6.3, 3.5, 7.9]),
        row('game', [73.5, 57.6, 68.4, 58.9]),
        row('chatting', [7.1, 9.4, 9.4, 11.8]),
        row('shorts', [5.1, 14.3, 5.2, 0]),
        row('other', [7.9, 12.5, 13.6, 14.6]),
      ],
    },
  },
  decorators: [
    (Story) => (
      <div className="p-5 md:p-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TalentDirection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The partial year and the separate scales are always explained. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading')).toHaveTextContent(
      '2026年は、歌と踊りの割合が2023年以降でいちばん高い',
    );
    // The cut-off comes with the heading, before any chart, and only once.
    const until = canvas.getByTestId('direction-until');
    await expect(until).toHaveTextContent('2026年は10月25日の動画まで');
    await expect(canvas.getByRole('heading').nextElementSibling).toBe(until);
    await expect(canvas.getAllByText(/10月25日/)).toHaveLength(1);
    await expect(canvas.getByTestId('direction-note')).toHaveTextContent('項目ごとに違います');
    // Every talent, month by month, is on the activity view of /talents.
    await expect(
      canvas.getByRole('link', { name: 'ホロライブ全体のアクティビティを見る' }),
    ).toHaveAttribute('href', '/ja/talents?view=activity');
    await expect(
      canvas.getByTestId('direction-activity').getBoundingClientRect().height,
    ).toBeGreaterThanOrEqual(44);
    await expect(canvas.getByRole('img', { name: /^歌と踊り: .*2025年 3\.5%/ })).toBeVisible();
    // A measured 0% is shown as 0%.
    await expect(canvas.getByTestId('direction-shorts')).toHaveTextContent('0.0%');
  },
};

/** Without the link, the note ends after its sentences. */
export const WithoutActivityLink: Story = {
  args: { activityHref: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('direction-activity')).toBeNull();
  },
};

/** The English heading compares with every year from the first one compared. */
export const English: Story = {
  args: { locale: 'en', labels: en.talent.direction },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading')).toHaveTextContent(
      'Song and dance in 2026: a higher share than in any other year from 2023 on',
    );
  },
};

/** Early January 2027, with fewer than 10 videos so far: it still ends at 2026. */
export const EarlyJanuary: Story = {
  args: {
    direction: {
      years: [2023, 2024, 2025, 2026],
      latestAt: '2026-12-30T12:00:00.000Z',
      highest: null,
      rows: [
        row('music', [6.3, 6.3, 3.5, 7.9]),
        row('game', [73.5, 57.6, 68.4, 58.9]),
        row('chatting', [7.1, 9.4, 9.4, 11.8]),
        row('shorts', [5.1, 14.3, 5.2, 6.8]),
        row('other', [7.9, 12.5, 13.6, 14.6]),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading')).toHaveTextContent('2026年の動画の内訳');
    await expect(canvas.getByTestId('direction-until')).toHaveTextContent(
      '2026年は12月30日の動画まで',
    );
    await expect(canvas.queryByText(/2027/)).toBeNull();
  },
};

/** The same in English. */
export const EarlyJanuaryEnglish: Story = {
  args: { ...EarlyJanuary.args, locale: 'en', labels: en.talent.direction },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading')).toHaveTextContent('Videos in 2026, by kind');
    await expect(canvas.getByTestId('direction-until')).toHaveTextContent('December 30');
  },
};

/**
 * The newest video went up at 00:30 on 31 December in Japan, still the 30th in
 * UTC: the day is the one in Japan, like the years (#309).
 */
export const NewestJustAfterMidnightInJapan: Story = {
  args: {
    direction: {
      years: [2025, 2026],
      latestAt: '2026-12-30T15:30:00.000Z',
      highest: null,
      rows: [
        row('music', [3.5, 7.9]),
        row('game', [68.4, 58.9]),
        row('chatting', [9.4, 11.8]),
        row('shorts', [5.2, 6.8]),
        row('other', [13.6, 14.6]),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('direction-until')).toHaveTextContent(
      '2026年は12月31日の動画まで',
    );
  },
};

/** No clear change, and a year with too little data: empty, and says why. */
export const GapAndNoSummary: Story = {
  args: {
    locale: 'en',
    labels: en.talent.direction,
    direction: {
      years: [2024, 2025, 2026],
      latestAt: '2026-10-25T12:00:00.000Z',
      highest: null,
      rows: [row('game', [80, null, 75]), row('other', [20, null, 25])],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading')).toHaveTextContent('Videos in 2026, by kind');
    await expect(
      canvas.getByRole('img', { name: /^Games: .*2025 fewer than 10 videos/ }),
    ).toBeInTheDocument();
    await expect(canvas.getByTestId('direction-note')).toHaveTextContent('fewer than 10');
  },
};

/** A small share, 0% and an empty year must all look different. */
export const SmallZeroAndEmpty: Story = {
  args: {
    direction: {
      years: [2023, 2024, 2025, 2026],
      latestAt: '2026-10-25T12:00:00.000Z',
      highest: null,
      rows: [row('game', [90, 0.1, null, 80]), row('shorts', [10, 0, null, 0])],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const slot = (group: string, year: number) =>
      within(canvas.getByTestId(`direction-${group}`)).getByTestId(`direction-year-${year}`);
    const small = slot('game', 2024).children[0];
    await expect(small.getBoundingClientRect().height).toBe(2);
    await expect(getComputedStyle(small).borderTopWidth).toBe('0px');
    await expect(getComputedStyle(small).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');

    for (const year of [2024, 2026]) {
      const zero = slot('shorts', year).children[0];
      const box = zero.getBoundingClientRect();
      await expect([box.width, box.height]).toEqual([6, 6]);
      await expect(getComputedStyle(zero).borderTopWidth).toBe('1px');
      await expect(getComputedStyle(zero).backgroundColor).toBe('rgba(0, 0, 0, 0)');
      await expect(box.bottom).toBe(slot('shorts', year).getBoundingClientRect().bottom);
    }

    await expect(slot('game', 2025)).toBeEmptyDOMElement();
    await expect(
      canvas.getByRole('img', { name: /^Shorts: .*2024年 0\.0%、2025年 動画が10本未満/ }),
    ).toBeInTheDocument();
    await expect(canvas.getByTestId('direction-note')).toHaveTextContent('○は0%の年です。');
  },
};

/**
 * The same in English: the three notes and the link are separate sentences, with
 * a space between each (#431).
 */
export const SmallZeroAndEmptyEnglish: Story = {
  args: {
    ...SmallZeroAndEmpty.args,
    locale: 'en',
    labels: en.talent.direction,
    activityHref: talentViewHref('en', 'activity'),
  },
  play: async ({ canvasElement }) => {
    const note = within(canvasElement).getByTestId('direction-note');
    await expect(note.textContent).toBe(
      'Share of the videos posted that year. Each chart has its own scale. A ring marks 0%. Years with fewer than 10 videos are left empty. Activity across all talents',
    );
    await expect(note.textContent).toContain('0%. Years');
  },
};

/** A first year has nothing to compare with. */
export const SingleYear: Story = {
  args: {
    direction: {
      years: [2026],
      latestAt: '2026-10-25T12:00:00.000Z',
      highest: null,
      rows: [row('game', [100])],
    },
  },
};

/** No year with 10 videos: one line and a heading without a year, not a misleading chart. */
export const Empty: Story = {
  args: { direction: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('動画の内訳');
    await expect(
      canvas.getByText('動画が10本以上の年がまだないため、内訳を表示できません。'),
    ).toBeVisible();
  },
};

export const EmptyEnglish: Story = {
  args: { direction: null, locale: 'en', labels: en.talent.direction },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('Videos by kind');
    await expect(
      canvas.getByText(
        'There is no year with 10 or more videos yet, so the breakdown can’t be shown.',
      ),
    ).toBeVisible();
  },
};
