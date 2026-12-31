import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TALENT_PICTURES } from '@/data/talent-pictures';
import type { LivePerson, LiveRowItem } from '@/domain/view/live';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { LiveTimeline } from './LiveTimeline';

const everyone: LivePerson[] = TALENT_PICTURES.slice(0, 14).map((picture, index) => ({
  id: picture.talentId,
  name: `出演者${index + 1}`,
  color: '#50E5F9',
  picture,
  href: `/ja/talents/${picture.talentId}`,
}));

function live(over: Partial<LiveRowItem> & Pick<LiveRowItem, 'slug' | 'title'>): LiveRowItem {
  const people = over.people ?? everyone.slice(0, 1);
  return {
    href: `/ja/lives/${over.slug}`,
    isFes: false,
    date: '01.31',
    startDate: '2024-01-31',
    venue: '東京ガーデンシアター',
    people,
    headCount: people.length,
    ...over,
  };
}

const meta = {
  title: 'Lives/LiveTimeline',
  component: LiveTimeline,
  args: {
    labels: ja.lives,
    clearHref: '/ja/lives',
    upcoming: [],
    years: [
      {
        year: '2024',
        lives: [
          live({
            slug: 'fes',
            title: 'hololive 5th fes. Capture the Moment',
            isFes: true,
            date: '03.16–17',
            startDate: '2024-03-16',
            venue: '幕張メッセ',
            stageCount: 4,
            people: everyone,
            headCount: 52,
          }),
          live({ slug: 'solo', title: '角巻わため 2nd Live「わためぇ Night Fever!!」' }),
          live({ slug: 'group', title: 'hololive Xmas AR LIVE', people: everyone.slice(0, 7) }),
        ],
      },
      { year: '2023', lives: [live({ slug: 'old', title: 'Break your ×××' })] },
    ],
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 md:px-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LiveTimeline>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A fes., a solo live and a group live, under their years. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2, name: '2024 3件' })).toBeVisible();
    const solo = within(canvas.getByTestId('live-solo'));
    await expect(solo.getByRole('link')).toHaveAttribute('href', '/ja/lives/solo');
    await expect(solo.getAllByTestId('talent-avatar')).toHaveLength(1);
    // Four faces, and how many more.
    const group = within(canvas.getByTestId('live-group'));
    await expect(group.getAllByTestId('talent-avatar')).toHaveLength(4);
    await expect(group.getByText('ほか3人')).toBeVisible();
    const fes = within(canvas.getByTestId('live-fes'));
    await expect(fes.getByText('52人が出演')).toBeVisible();
    await expect(fes.getByText(/4公演/)).toBeVisible();
  },
};

/** Two shows today (#660), a row and a fes., and one that is still to come without a mark. */
export const Today: Story = {
  args: {
    upcoming: [
      live({
        slug: 'today-fes',
        title: 'hololive 8th fes. Brand-New Fanfare',
        isFes: true,
        date: '03.12–14',
        startDate: '2027-03-12',
        mark: '本日開催',
        venue: '幕張メッセ',
        people: everyone,
        headCount: 52,
      }),
      live({
        slug: 'today',
        title: 'hololive RECORDS MUSIC STAGE 2027',
        date: '03.13–14',
        startDate: '2027-03-13',
        mark: '本日開催',
        people: everyone.slice(0, 7),
      }),
      live({
        slug: 'later',
        title: 'Midnight Grand Orchestra 2nd LIVE',
        date: '04.11',
        startDate: '2027-04-11',
      }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const slug of ['today-fes', 'today']) {
      await expect(within(canvas.getByTestId(`live-${slug}`)).getByText('本日開催')).toBeVisible();
    }
    await expect(within(canvas.getByTestId('live-later')).queryByTestId('today-mark')).toBeNull();
    const root = canvasElement.ownerDocument.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

/** The same in English, on a phone. */
export const TodayOnAPhone: Story = {
  args: {
    labels: en.lives,
    upcoming: Today.args?.upcoming?.map((one) => ({ ...one, mark: one.mark && 'Today' })),
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByText('Today')).toHaveLength(2);
    const root = canvasElement.ownerDocument.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

/** What's still to come is first. The year is over the first date, and where it changes. */
export const Upcoming: Story = {
  args: {
    upcoming: [
      live({
        slug: 'next',
        title: '雪花ラミィ1st LIVE “Promesse de neige”',
        date: '02.26',
        startDate: '2027-02-26',
        people: everyone.slice(0, 4),
      }),
      live({
        slug: 'next-fes',
        title: 'hololive 8th fes. Brand-New Fanfare',
        isFes: true,
        date: '03.12–14',
        startDate: '2027-03-12',
        venue: '幕張メッセ',
        stageCount: 4,
        people: everyone,
        headCount: 61,
      }),
      live({ slug: 'year-after', title: 'Next year', date: '01.09', startDate: '2028-01-09' }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const headings = canvas.getAllByRole('heading', { level: 2 });
    await expect(headings.map((heading) => heading.textContent)).toEqual([
      '開催予定 3件',
      '2024 3件',
      '2023 1件',
    ]);
    const dateIn = (slug: string) => canvas.getByTestId(slug).querySelector('time');
    await expect(dateIn('live-next')).toHaveTextContent('2027 02.26');
    await expect(dateIn('live-next-fes')).toHaveTextContent(/^03\.12–14$/);
    await expect(dateIn('live-year-after')).toHaveTextContent('2028 01.09');
    // Under its own year, a past live doesn't repeat it.
    await expect(dateIn('live-solo')).toHaveTextContent(/^01\.31$/);
  },
};

/** Someone whose only live is still to come: there is no year under it. */
export const OnlyUpcomingOnPhone: Story = {
  args: {
    years: [],
    upcoming: [
      live({
        slug: 'only',
        title: 'ときのそら 10th Anniversary Party',
        date: '12.17–18',
        startDate: '2027-12-17',
        venue: '横浜アリーナ',
      }),
    ],
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('lives-empty')).toBeNull();
    await expect(canvas.getByRole('heading', { level: 2, name: '開催予定 1件' })).toBeVisible();
    const root = canvasElement.ownerDocument.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

/** On a phone a fes. shows six faces, and nothing is wider than the screen. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const fes = within(within(canvasElement).getByTestId('live-fes'));
    const visible = fes
      .getAllByTestId('talent-avatar')
      .filter((face) => face.getBoundingClientRect().width > 0);
    await expect(visible).toHaveLength(6);
    const root = canvasElement.ownerDocument.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

/** The names aren't confirmed, nor the venue: only the number of people, and no faces. */
export const NamesUnconfirmed: Story = {
  args: {
    years: [
      {
        year: '2020',
        lives: [
          live({
            slug: 'second-fes',
            title: 'hololive 2nd fes. Beyond the Stage',
            isFes: true,
            venue: null,
            people: [],
            headCount: 28,
          }),
        ],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('28人が出演')).toBeVisible();
    await expect(canvas.getByText('会場は確認できていません')).toBeVisible();
    await expect(canvas.queryAllByTestId('talent-avatar')).toHaveLength(0);
  },
};

/** A guest from outside the roster counts, without a face. A talent without a picture has a colour. */
export const OutsideGuestAndNoPicture: Story = {
  args: {
    labels: en.lives,
    years: [
      {
        year: '2022',
        lives: [
          live({
            slug: 'guest',
            title:
              'A very long title for a live that goes on and on, with “quotes” and averyveryverylongwordwithoutanyspaces',
            date: '07.12–2026.02.27',
            people: [
              { ...everyone[0], picture: undefined } as LivePerson,
              { id: null, name: 'TeddyLoid' },
            ],
          }),
        ],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByTestId('talent-avatar')).toHaveLength(1);
    await expect(canvas.getByText('+1 more')).toBeVisible();
    await expect(canvas.getByText(/TeddyLoid/)).toBeInTheDocument();
  },
};

/** With a talent chosen, a tour has only their days and cities: one, and two in different years. */
export const PartOfATour: Story = {
  args: {
    years: [
      {
        year: '2025',
        lives: [
          live({
            slug: 'two-cities',
            title: 'A tour they joined in two cities',
            date: '12.20、2026.02.27',
            startDate: '2025-12-20',
            venue: 'クアラルンプール、台北',
            people: everyone.slice(0, 9),
          }),
          live({
            slug: 'one-city',
            title: 'hololive English / Indonesia World Tour ’25',
            date: '07.12',
            startDate: '2025-07-12',
            venue: 'シドニー',
            people: everyone.slice(0, 9),
          }),
        ],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('シドニー')).toBeVisible();
    // The longest dates don't reach the title beside them.
    const row = within(canvas.getByTestId('live-two-cities'));
    const date = row.getByText('12.20、2026.02.27');
    const title = row.getByRole('heading', { level: 3 });
    await expect(date.getBoundingClientRect().left + date.scrollWidth).toBeLessThan(
      title.getBoundingClientRect().left,
    );
  },
};

/** The filters leave nothing: it says so, and links to the whole list. */
export const Empty: Story = {
  args: { years: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('この条件に合う公演はありません。')).toBeVisible();
    await expect(canvas.getByRole('link', { name: '絞り込みを外す' })).toHaveAttribute(
      'href',
      '/ja/lives',
    );
  },
};
