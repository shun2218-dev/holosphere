import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type TalentLiveItem, TalentLives } from './TalentLives';

const live = (
  slug: string,
  title: string,
  startDate: string,
  date: string,
  place: string,
  isGuest = false,
): TalentLiveItem => ({ slug, href: `/ja/lives/${slug}`, title, startDate, date, place, isGuest });

const upcoming = [
  live(
    'music-stage-2027',
    'hololive RECORDS MUSIC STAGE 2027',
    '2027-01-09',
    '01.09–10',
    'Kアリーナ横浜',
  ),
  live('8th-fes', 'hololive 8th fes. Brand-New Fanfare', '2027-03-12', '03.12–14', '幕張メッセ'),
];
const past = [
  live(
    'serendipity',
    'hololive English 4th Concert -Serendipity-',
    '2026-07-03',
    '07.03–04',
    'Shrine Auditorium（ロサンゼルス）',
    true,
  ),
  live('7th-fes', 'hololive 7th fes. Ridin’ on Dreams', '2026-03-06', '03.06–08', '幕張メッセ'),
  live('6th-fes', 'hololive 6th fes. Color Rise Harmony', '2025-03-08', '03.08–09', '幕張メッセ'),
  live(
    'world-tour-24',
    'hololive STAGE World Tour ’24 Soar!',
    '2024-08-23',
    '08.23–2025.01.18',
    'ニューヨークほか',
  ),
  live('5th-fes', 'hololive 5th fes. Capture the Moment', '2024-03-16', '03.16–17', '幕張メッセ'),
];

const meta = {
  title: 'Talent/TalentLives',
  component: TalentLives,
  args: {
    name: '角巻わため',
    upcoming,
    past,
    allHref: '/ja/lives?talent=watame',
    headingId: 'lives-heading',
    labels: ja.talent.lives,
  },
  decorators: [
    (Story) => (
      // 角巻わため's colours, as on their page.
      <TalentTheme theme={talentTheme('#FFF0A0')}>
        <div className="mx-auto max-w-[944px] p-5 text-ink">
          <Story />
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentLives>;

export default meta;
type Story = StoryObj<typeof meta>;

const datesIn = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll('time')].map((time) => time.textContent);
const fits = async (canvasElement: HTMLElement) => {
  const root = within(canvasElement).getByTestId('talent-lives');
  await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
};

/** What's to come, then the past. The year is there only where it changes. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
    ).toEqual(['開催予定', '開催済み']);
    await expect(datesIn(canvasElement)).toEqual([
      '2027 01.09–10',
      '03.12–14',
      '2026 07.03–04',
      '03.06–08',
      '2025 03.08–09',
      '2024 08.23–2025.01.18',
      '03.16–17',
    ]);
    await expect(canvas.getAllByText('ゲスト')).toHaveLength(1);
    await expect(within(canvas.getByTestId('live-serendipity')).getByText('ゲスト')).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: '角巻わためのライブをすべて見る' }),
    ).toHaveAttribute('href', '/ja/lives?talent=watame');
  },
};

export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => fits(canvasElement),
};

/** A guest at some stops of a tour gets those cities and days, not the whole tour. */
export const GuestOfSomeStops: Story = {
  args: {
    name: 'オーロ・クロニー',
    upcoming: [],
    past: [
      live(
        'world-tour-25',
        'hololive STAGE World Tour ’25 -Synchronize!-',
        '2025-07-12',
        '07.12、2026.02.27',
        'シドニー、台北',
        true,
      ),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('開催予定')).toBeNull();
    await expect(canvas.getByText('シドニー、台北')).toBeVisible();
    await expect(canvas.getByText('ゲスト')).toBeVisible();
  },
};

/** Someone whose only live is still to come. */
export const OnlyUpcoming: Story = {
  args: { past: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText('開催済み')).toBeNull();
  },
};

const longTitle = live(
  'long',
  'HOSHIMACHI SUISEI ARENA TOUR 2026「Once Upon a Stellar」 -A Very Long Subtitle That Has To Wrap-',
  '2026-09-08',
  '09.08–2027.01.12',
  'K-Arena Yokohama and others',
  true,
);

/** English, with a long title, date and name, on the narrowest phone. */
export const EnglishOnAPhone: Story = {
  args: {
    name: 'Elizabeth Rose Bloodflame',
    upcoming: [longTitle],
    past: [
      live(
        '5th-fes',
        'hololive 5th fes. Capture the Moment',
        '2024-03-16',
        '03.16–17',
        'Makuhari Messe',
      ),
    ],
    labels: en.talent.lives,
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await fits(canvasElement);
    await expect(
      within(canvasElement).getByRole('link', {
        name: 'See all of Elizabeth Rose Bloodflame’s lives',
      }),
    ).toBeVisible();
  },
};

/** No lives: nothing at all, on purpose (UI_SPEC §1.6). */
export const Empty: Story = {
  args: { upcoming: [], past: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('talent-lives')).toBeNull();
    await expect(within(canvasElement).queryByRole('heading')).toBeNull();
  },
};

/** The first one is today (#660). */
export const Today: Story = {
  args: { upcoming: [{ ...upcoming[0], mark: '本日開催' }, upcoming[1]] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByText('本日開催')).toHaveLength(1);
    await fits(canvasElement);
  },
};
